# ギャル占い（MVP）

悩みカテゴリー → ギャルタイプを選んで、Gemini API が「運勢・ラッキーアイテム・ギャル語アドバイス」を生成する Web アプリ。

## 構成

```
public/index.html          画面（HTML + Tailwind CDN + Vanilla JS）
functions/api/fortune.js   Cloudflare Pages Function（Gemini を呼ぶ API。キーはここだけで使う）
wrangler.toml              Pages 設定（出力ディレクトリ = public）
```

ブラウザから直接 Gemini を呼ぶと API キーが丸見えになるので、`/api/fortune` を Pages Functions で中継しています。

## ローカルで動かす

1. Gemini API キーを Google AI Studio で発行
2. `.dev.vars.example` を `.dev.vars` にコピーしてキーを書く
3. 起動

```bash
npx wrangler pages dev
```

http://localhost:8788 を開く。

※ 静的サーバー（`python3 -m http.server` など）で `public/` を開いた場合は API が無いので、localhost 限定でデモ結果が表示されます。

## Cloudflare Pages に公開

```bash
npx wrangler pages deploy
```

初回はプロジェクト作成を聞かれるので `gal-uranai` で作成。その後、API キーを本番のシークレットに登録：

```bash
npx wrangler pages secret put GEMINI_API_KEY
```

（ダッシュボードの Settings → Variables and Secrets からでも可。GitHub 連携の場合は Build output directory を `public` に）

## カスタマイズ

- ジャンル・具体的な悩み・ギャルタイプ: `public/data.js`（画面と API の両方がここを読む）
- ラッキーアイテムの候補: `public/data.js` の `LUCKY_ITEMS`（AI はジャンル別＋共通の候補から1つ選ぶ）
- 贈ることば: `public/data.js` の `QUOTES`（ランダムで1つ表示）
- ギャルの口調: `functions/api/fortune.js` の `PERSONAS`（キーは `data.js` の GALS の id と揃える）
- モデル: 環境変数 `GEMINI_MODEL`（既定 `gemini-2.5-flash`）
- 出力項目: `fortune.js` の `RESPONSE_SCHEMA`

## 本番前にやるといいこと

- Tailwind を CDN からビルド版に（Play CDN は開発向け）
- `/api/fortune` にレート制限（Cloudflare の Rate Limiting ルールなど）を付けて API 料金の暴走を防ぐ
