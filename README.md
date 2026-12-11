# ギャル占い（MVP）

悩みカテゴリー → ギャルタイプを選んで、Claude API（Anthropic）が「運勢・ラッキーアイテム・ギャル語アドバイス」を生成する Web アプリ。

## 構成

```
public/index.html          画面（HTML + Tailwind CDN + Vanilla JS）
functions/api/fortune.js   占いのプログラム（Claude を呼ぶ API。キーはここだけで使う）
public/thermal.js          レシートプリンター（58mm）用の白黒画像を作る
src/worker.js              Cloudflare Workers 用の入口（/api/fortune を占いへ、/api/print を印刷待ちの列へ、ほかは public/ へ）
src/print-queue.js         印刷待ちの列（Durable Object）
printer/print-station.mjs  会場の Mac で動かす印刷係
wrangler.toml              Workers 設定（画面ファイル = public）
```

ブラウザから直接 AI を呼ぶと API キーが丸見えになるので、`/api/fortune` を Pages Functions で中継しています。

## ローカルで動かす

1. Claude API キーを Claude Console（platform.claude.com）で発行
2. `.dev.vars.example` を `.dev.vars` にコピーしてキーを書く
3. 起動

```bash
npx wrangler dev
```

http://localhost:8787 を開く。

※ 静的サーバー（`python3 -m http.server` など）で `public/` を開いた場合は API が無いので、localhost 限定でデモ結果が表示されます。

## Cloudflare に公開（Workers）

ダッシュボードの「Workers & Pages」→「作成」で GitHub のリポジトリを選び、次のように設定する。

| 項目 | 値 |
|---|---|
| プロジェクト名 | `uranai-app`（`wrangler.toml` の `name` と同じにする） |
| ビルド コマンド | `npm install` |
| デプロイ コマンド | `npx wrangler deploy` |
| プレビュー コマンド（本番以外のブランチ） | `npx wrangler versions upload` |

API キーは「設定」→「変数とシークレット」に、種類「シークレット」で `ANTHROPIC_API_KEY` として登録する。

Pages として公開することもできる（ビルド コマンド `npm install`、ビルド出力ディレクトリ `public`）。その場合は `functions/api/fortune.js` が使われる。

## レシートの印刷（パソコンを印刷係にする）

iPad の Safari からは USB のレシートプリンターに直接印刷できないので、Cloudflare を中継して、会場のパソコンから印刷する。

```
iPad「印刷する」→ レシートを 58mm の白黒画像にする → Cloudflare の印刷待ちの列（/api/print）
                                                         ↓ 2秒おきに取りに来る（/api/print/next、合言葉つき）
                         パソコンの印刷係（printer/ フォルダ）→ レシートプリンターへ RAW で送る
```

- 送るのは白黒画像（横 384 ドット）だけ。日本語や絵文字はプリンターのフォントを使わず、画像として印刷する。
- 印刷待ちは最大30枚、30分たったものは捨てる。
- 合言葉 `PRINT_TOKEN` を Cloudflare の「変数とシークレット」に、種類「シークレット」で登録する。

### 本番：Windows（インストール不要）

1. レシートプリンターを USB でつなぎ、「設定」→「Bluetooth とデバイス」→「プリンターとスキャナー」に出てくることを確かめる。
   - 出てこない場合は、付属のドライバ（POS-58 など）を入れるか、「プリンターを追加」→ 手動で追加 → ポート `USB001` → ドライバ「Generic / Text Only」で登録する。
2. `printer` フォルダを Windows パソコンにコピーする。
3. `station.example.json` をコピーして `station.json` を作り、`url`（公開した URL）、`token`（`PRINT_TOKEN` と同じ文字列）、`printer`（手順1で見たプリンター名）を入れる。このファイルは GitHub に載せない。
4. `start-printer.bat` をダブルクリック。黒い画面に「印刷係スタート」と出れば待機中。止めるときは画面を閉じる。

中身は `print-station.ps1`（PowerShell）。Windows の印刷の仕組みに、データを加工せず（RAW）渡している。

### テスト用：Mac

1. プリンターを Mac に登録する（例 `thermal58`。データをそのまま送る「Raw」設定）。
2. `printer/station.json` を上と同じように作る。
3. `node printer/print-station.mjs` で起動。印刷せずにデータだけ確かめるときは `--save フォルダ名` を付ける。

## 利用者の年齢についての注意

利用者は生徒（18歳未満）を想定している。Gemini（AI Studio・Vertex AI とも）の規約は18歳未満が使うアプリへの組み込みを禁じているため、Claude API を使っている。Claude API で18歳未満向けに提供するときの条件（年齢に合った安全対策、AI を使っていることの表示など）は、公開前に Anthropic の最新の規約で確認すること。このアプリでは、AI への指示で学校行事に合わない話題を出さないようにし、レシートに「AI が作った文章」と表示している。

## カスタマイズ

- ジャンル・具体的な悩み・ギャルタイプ: `public/data.js`（画面と API の両方がここを読む）
- ラッキーアイテムの候補: `public/data.js` の `LUCKY_ITEMS`（AI はジャンル別＋共通の候補から1つ選ぶ）
- 贈ることば: `public/data.js` の `QUOTES`（ランダムで1つ表示）
- ギャルの口調: `functions/api/fortune.js` の `PERSONAS`（キーは `data.js` の GALS の id と揃える）
- モデル: 環境変数 `CLAUDE_MODEL`（既定 `claude-haiku-5-5`）
- 出力項目: `fortune.js` の `responseSchema`

## 本番前にやるといいこと

- Tailwind を CDN からビルド版に（Play CDN は開発向け）
- `/api/fortune` にレート制限（Cloudflare の Rate Limiting ルールなど）を付けて API 料金の暴走を防ぐ
