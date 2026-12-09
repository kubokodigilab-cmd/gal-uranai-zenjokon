# ギャル占い（MVP）

悩みカテゴリー → ギャルタイプを選んで、Gemini API が「運勢・ラッキーアイテム・ギャル語アドバイス」を生成する Web アプリ。

## 構成

```
public/index.html          画面（HTML + Tailwind CDN + Vanilla JS）
functions/api/fortune.js   占いのプログラム（Gemini を呼ぶ API。キーはここだけで使う）
src/worker.js              Cloudflare Workers 用の入口（/api/fortune を占いへ、ほかは public/ へ）
wrangler.toml              Workers 設定（画面ファイル = public）
```

ブラウザから直接 AI を呼ぶと API キーが丸見えになるので、`/api/fortune` を Pages Functions で中継しています。

## ローカルで動かす

1. Gemini API キーを Google AI Studio で発行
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

API キーは「設定」→「変数とシークレット」に、種類「シークレット」で `GEMINI_API_KEY` として登録する。

Pages として公開することもできる（ビルド コマンド `npm install`、ビルド出力ディレクトリ `public`）。その場合は `functions/api/fortune.js` が使われる。

## 利用者の年齢についての注意

Gemini API の利用規約は、キーを使う人が18歳以上であることに加えて、18歳未満に向けたアプリや18歳未満が使う可能性の高いアプリへの組み込みを禁じている（https://ai.google.dev/gemini-api/terms）。生徒が使う場面で公開する前に、規約を確認すること。

## カスタマイズ

- ジャンル・具体的な悩み・ギャルタイプ: `public/data.js`（画面と API の両方がここを読む）
- ラッキーアイテムの候補: `public/data.js` の `LUCKY_ITEMS`（AI はジャンル別＋共通の候補から1つ選ぶ）
- 贈ることば: `public/data.js` の `QUOTES`（ランダムで1つ表示）
- ギャルの口調: `functions/api/fortune.js` の `PERSONAS`（キーは `data.js` の GALS の id と揃える）
- モデル: 環境変数 `GEMINI_MODEL`（既定 `gemini-3.5-flash-lite`）
- 出力項目: `fortune.js` の `RESPONSE_SCHEMA`

## 本番前にやるといいこと

- Tailwind を CDN からビルド版に（Play CDN は開発向け）
- `/api/fortune` にレート制限（Cloudflare の Rate Limiting ルールなど）を付けて API 料金の暴走を防ぐ
