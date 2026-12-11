#!/usr/bin/env node
// 会場の Mac で動かす「印刷係」。
// Cloudflare の印刷待ちの列を数秒おきに見に行き、レシートがあればレシートプリンターで印刷する。
//
// 使い方:
//   node printer/print-station.mjs
// 設定は printer/station.json（station.example.json をコピーして作る。GitHub には載せない）
//   url      … 公開した占いアプリの URL（例 https://uranai-app.xxxx.workers.dev）
//   token    … 合言葉。Cloudflare に登録した PRINT_TOKEN と同じ文字列
//   printer  … Mac に登録したプリンターの名前（「lpstat -p」で確認。既定 thermal58）
//
// 印刷せずにファイルへ書き出して確かめるときは:  node printer/print-station.mjs --save 書き出し先フォルダ

import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const saveDir = args.includes('--save') ? args[args.indexOf('--save') + 1] : null;
const once = args.includes('--once');

let config;
try {
  config = JSON.parse(readFileSync(process.env.STATION_CONFIG || join(here, 'station.json'), 'utf8'));
} catch {
  console.error('printer/station.json が読めません。station.example.json をコピーして作ってください。');
  process.exit(1);
}
const url = String(config.url || '').replace(/\/+$/, '');
const token = config.token;
const printer = config.printer || 'thermal58';
const intervalMs = (config.intervalSeconds || 2) * 1000;
// 安いレシートプリンターは、一度に大きなデータを受け取ると途中で止まることがある。
// そこで、レシートを少しずつ（chunkRows 行ずつ）区切り、間を空けて送る。
const chunkRows = config.chunkRows || 96;
// 画像の送り方。"column"＝ESC *（古い機種でも通じる形式。既定）、"raster"＝GS v 0（新しい機種向け）
const imageMode = config.imageMode || 'column';
const pauseMs = config.pauseMs ?? 400;
if (!url || !token) {
  console.error('station.json の url と token を入れてください。');
  process.exit(1);
}

// 白黒画像（1ドット1ビット）を、ESC/POS の命令の小分けにする（送る順に並んだ Buffer の配列）
function toEscPosChunks({ width, height, bits }) {
  const data = Buffer.from(bits, 'base64');
  const bytesPerRow = width / 8;
  const dot = (x, y) => y < height && (data[y * bytesPerRow + (x >> 3)] & (0x80 >> (x & 7)));
  const chunks = [];
  const step = imageMode === 'raster' ? chunkRows : Math.max(24, Math.floor(chunkRows / 24) * 24);
  for (let y0 = 0; y0 < height; y0 += step) {
    const rows = Math.min(step, height - y0);
    const parts = [];
    if (y0 === 0) parts.push(Buffer.from([0x1b, 0x40])); // ESC @  初期化（最初だけ）
    if (imageMode === 'raster') {
      // GS v 0  ラスター画像（横1行ずつ並べた形式）
      parts.push(Buffer.from([0x1d, 0x76, 0x30, 0x00, bytesPerRow & 0xff, bytesPerRow >> 8, rows & 0xff, rows >> 8]));
      parts.push(data.subarray(y0 * bytesPerRow, (y0 + rows) * bytesPerRow));
    } else {
      // ESC *  ビットイメージ（縦24ドットの帯を、左から1列ずつ送る形式）
      parts.push(Buffer.from([0x1b, 0x33, 24])); // ESC 3 24  行送りを24ドットに（帯と帯の間にすき間を作らない）
      for (let y = y0; y < y0 + rows; y += 24) {
        const band = Buffer.alloc(5 + width * 3 + 1);
        band.set([0x1b, 0x2a, 33, width & 0xff, width >> 8]); // ESC * 33  24ドット倍密度
        let o = 5;
        for (let x = 0; x < width; x++) {
          for (let k = 0; k < 3; k++) {
            let b = 0;
            for (let i = 0; i < 8; i++) if (dot(x, y + k * 8 + i)) b |= 0x80 >> i;
            band[o++] = b;
          }
        }
        band[o] = 0x0a; // LF  帯を印刷して次へ
        parts.push(band);
      }
      parts.push(Buffer.from([0x1b, 0x32])); // ESC 2  行送りを元に戻す
    }
    chunks.push(Buffer.concat(parts));
  }
  chunks.push(Buffer.from([0x1b, 0x64, 0x05])); // ESC d 5  5行送って切り取りやすくする
  return chunks;
}

function printRaw(buf) {
  return new Promise((resolve, reject) => {
    const lp = spawn('lp', ['-d', printer, '-o', 'raw'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let err = '';
    lp.stderr.on('data', (d) => (err += d));
    lp.on('error', reject);
    lp.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.trim() || `lp が終了コード ${code} で止まりました`))));
    lp.stdin.end(buf);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toLocaleTimeString('ja-JP');

async function takeJob() {
  const res = await fetch(`${url}/api/print/next`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 204) return null;
  if (res.status === 401) throw Object.assign(new Error('合言葉（token）が Cloudflare の PRINT_TOKEN と違います'), { fatal: true });
  if (!res.ok) throw new Error(`受け取りに失敗しました（${res.status}）: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

console.log(`[${now()}] 印刷係スタート：${url} を見張っています（プリンター：${saveDir ? `ファイル書き出し → ${saveDir}` : printer}）`);
console.log('止めるときは control + C');

let lastError = '';
for (;;) {
  try {
    const job = await takeJob();
    lastError = '';
    if (job) {
      const chunks = toEscPosChunks(job);
      if (saveDir) {
        mkdirSync(saveDir, { recursive: true });
        const file = join(saveDir, `receipt-${job.id}.bin`);
        writeFileSync(file, Buffer.concat(chunks));
        console.log(`[${now()}] 書き出しました：${file}（${job.height} ドット）`);
      } else {
        for (const chunk of chunks) {
          await printRaw(chunk);
          await sleep(pauseMs);
        }
        console.log(`[${now()}] 印刷しました（長さ ${Math.round(job.height / 8)}mm、${chunks.length}回に分けて送信）`);
      }
      if (once) break;
      continue; // 続けて待っているものがあればすぐ取りに行く
    }
    if (once) { console.log('印刷待ちはありません'); break; }
  } catch (err) {
    if (err.fatal) { console.error(`[${now()}] ${err.message}`); process.exit(1); }
    // 同じエラーを何度も出さない
    if (err.message !== lastError) console.error(`[${now()}] ${err.message}（そのまま見張りを続けます）`);
    lastError = err.message;
  }
  await sleep(intervalMs);
}
