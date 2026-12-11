# 会場の Windows パソコンで動かす「印刷係」（PowerShell 版。インストール不要）。
# Cloudflare の印刷待ちの列を数秒おきに見に行き、レシートがあればレシートプリンターで印刷する。
#
# 使い方: 同じフォルダの start-printer.bat をダブルクリック
# 設定は同じフォルダの station.json（station.example.json をコピーして作る。GitHub には載せない）
#   url      … 公開した占いアプリの URL（例 https://uranai-app.xxxx.workers.dev）
#   token    … 合言葉。Cloudflare に登録した PRINT_TOKEN と同じ文字列
#   printer  … Windows の「プリンターとスキャナー」に出ているレシートプリンターの名前
#
# 印刷せずにファイルへ書き出して確かめるとき:  start-printer.bat -Save 書き出し先フォルダ
# 1回だけ見に行って終わるとき:                 start-printer.bat -Once

param(
  [string]$Save = '',
  [switch]$Once
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$configPath = if ($env:STATION_CONFIG) { $env:STATION_CONFIG } else { Join-Path $here 'station.json' }
if (-not (Test-Path $configPath)) {
  Write-Host "station.json が見つかりません。station.example.json をコピーして station.json を作ってください。" -ForegroundColor Red
  exit 1
}
$config = Get-Content -Raw -Encoding UTF8 $configPath | ConvertFrom-Json
$url = ([string]$config.url).TrimEnd('/')
$token = [string]$config.token
$printer = if ($config.printer) { [string]$config.printer } else { 'POS-58' }
$interval = if ($config.intervalSeconds) { [int]$config.intervalSeconds } else { 2 }
# 安いレシートプリンターは、一度に大きなデータを受け取ると途中で止まることがある。
# そこで、レシートを少しずつ（chunkRows 行ずつ）区切り、間を空けて送る。
$chunkRows = if ($config.chunkRows) { [int]$config.chunkRows } else { 64 }
$pauseMs = if ($null -ne $config.pauseMs) { [int]$config.pauseMs } else { 400 }
if (-not $url -or -not $token) {
  Write-Host "station.json の url と token を入れてください。" -ForegroundColor Red
  exit 1
}

# Windows の印刷の仕組み（winspool）に、データを加工せずそのまま（RAW）渡す
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class GalRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }
  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool ClosePrinter(IntPtr handle);
  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern int StartDocPrinter(IntPtr handle, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFO info);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndDocPrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool StartPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool WritePrinter(IntPtr handle, byte[] data, int count, out int written);

  public static void Send(string printer, byte[] data) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) {
      throw new Exception("OpenPrinter failed (error " + Marshal.GetLastWin32Error() + ")");
    }
    try {
      DOCINFO info = new DOCINFO();
      info.pDocName = "Gal Fortune Receipt";
      info.pDataType = "RAW";
      if (StartDocPrinter(h, 1, info) == 0) {
        throw new Exception("StartDocPrinter failed (error " + Marshal.GetLastWin32Error() + ")");
      }
      try {
        StartPagePrinter(h);
        int written;
        if (!WritePrinter(h, data, data.Length, out written) || written != data.Length) {
          throw new Exception("WritePrinter failed (error " + Marshal.GetLastWin32Error() + ")");
        }
        EndPagePrinter(h);
      } finally {
        EndDocPrinter(h);
      }
    } finally {
      ClosePrinter(h);
    }
  }
}
"@

# 白黒画像（1ドット1ビット）を、ESC/POS の命令の小分けにする（送る順に並んだ byte[] の配列）
function ConvertTo-EscPosChunks($job) {
  $bits = [Convert]::FromBase64String([string]$job.bits)
  $width = [int]$job.width
  $height = [int]$job.height
  $bpr = [int]($width / 8)
  $chunks = New-Object System.Collections.ArrayList
  for ($y = 0; $y -lt $height; $y += $chunkRows) {
    $rows = [Math]::Min($chunkRows, $height - $y)
    $ms = New-Object System.IO.MemoryStream
    if ($y -eq 0) { $ms.Write([byte[]](0x1B, 0x40), 0, 2) }   # ESC @  初期化（最初だけ）
    $head = [byte[]](0x1D, 0x76, 0x30, 0x00, ($bpr -band 0xFF), ($bpr -shr 8), ($rows -band 0xFF), ($rows -shr 8))
    $ms.Write($head, 0, $head.Length)                          # GS v 0  ラスター画像
    $ms.Write($bits, $y * $bpr, $rows * $bpr)
    [void]$chunks.Add($ms.ToArray())
  }
  [void]$chunks.Add([byte[]](0x1B, 0x64, 0x05))              # ESC d 5  5行送る
  return ,$chunks
}

# いちばん古いレシートを1枚もらう。なければ $null
function Get-NextReceipt {
  try {
    $res = Invoke-WebRequest -Uri "$url/api/print/next" -Method Post -Headers @{ Authorization = "Bearer $token" } -UseBasicParsing -TimeoutSec 20
  } catch {
    $resp = $_.Exception.Response
    if ($resp -and [int]$resp.StatusCode -eq 401) {
      throw (New-Object System.UnauthorizedAccessException '合言葉（token）が Cloudflare の PRINT_TOKEN と違います')
    }
    throw
  }
  if ([int]$res.StatusCode -eq 204) { return $null }
  $text = [Text.Encoding]::UTF8.GetString($res.RawContentStream.ToArray())
  return ($text | ConvertFrom-Json)
}

function Now { (Get-Date).ToString('HH:mm:ss') }

if (-not $Save) {
  $names = @(Get-Printer | ForEach-Object { $_.Name })
  if ($names -notcontains $printer) {
    Write-Host "プリンター「$printer」が見つかりません。station.json の printer を、次のどれかに直してください:" -ForegroundColor Red
    $names | ForEach-Object { Write-Host "  $_" }
    exit 1
  }
}

$target = if ($Save) { "ファイル書き出し → $Save" } else { $printer }
Write-Host "[$(Now)] 印刷係スタート：$url を見張っています（プリンター：$target）"
Write-Host "止めるときは、この画面を閉じるか Ctrl + C"

$lastError = ''
while ($true) {
  try {
    $job = Get-NextReceipt
    $lastError = ''
    if ($job) {
      $chunks = ConvertTo-EscPosChunks $job
      if ($Save) {
        New-Item -ItemType Directory -Force -Path $Save | Out-Null
        $file = Join-Path $Save "receipt-$($job.id).bin"
        $all = New-Object System.IO.MemoryStream
        foreach ($c in $chunks) { $all.Write($c, 0, $c.Length) }
        [IO.File]::WriteAllBytes($file, $all.ToArray())
        Write-Host "[$(Now)] 書き出しました：$file（$($job.height) ドット）"
      } else {
        foreach ($c in $chunks) {
          [GalRawPrinter]::Send($printer, [byte[]]$c)
          Start-Sleep -Milliseconds $pauseMs
        }
        Write-Host "[$(Now)] 印刷しました（長さ $([Math]::Round($job.height / 8))mm、$($chunks.Count)回に分けて送信）" -ForegroundColor Green
      }
      if ($Once) { break }
      continue
    }
    if ($Once) { Write-Host '印刷待ちはありません'; break }
  } catch [System.UnauthorizedAccessException] {
    Write-Host "[$(Now)] $($_.Exception.Message)" -ForegroundColor Red
    exit 1
  } catch {
    $msg = $_.Exception.Message
    if ($msg -ne $lastError) { Write-Host "[$(Now)] $msg（そのまま見張りを続けます）" -ForegroundColor Yellow }
    $lastError = $msg
  }
  Start-Sleep -Seconds $interval
}
