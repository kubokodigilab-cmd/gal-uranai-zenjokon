# ギャル占い（MVP）

悩みカテゴリー → ギャルタイプを選んで、Claude API（Anthropic）が「運勢・ラッキーアイテム・ギャル語アドバイス」を生成する Web アプリ。

## 構成

```
public/index.html          画面（HTML + Tailwind CDN + Vanilla JS）
functions/api/fortune.js   Cloudflare Pages Function（Claude を呼ぶ API。キーはここだけで使う）
package.json               Claude の公式ライブラリ（@anthropic-ai/sdk）
src/worker.js              Cloudflare Workers 用の入口（/api/fortune を占いへ、ほかは public/ へ）
wrangler.toml              Workers 設定（画面ファイル = public）
```

ブラウザから直接 AI を呼ぶと API キーが丸見えになるので、`/api/fortune` を Pages Functions で中継しています。

## ローカルで動かす

1. Claude API キーを Claude Console（https://platform.claude.com）で発行
2. `.dev.vars.example` を `.dev.vars` にコピーしてキーを書く
3. ライブラリを入れて起動

```bash
npm install
```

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

## なぜ Gemini ではなく Claude か

利用者が18歳未満（生徒）のため。Gemini API の規約は、18歳未満が使う可能性の高いアプリへの組み込みを禁じている。Anthropic は、安全対策と「AI であること」の表示を条件に、未成年向けの製品への組み込みを認めている。
このアプリでは、自由入力なし・選択肢のみ・候補リストからの選択・レシートへの AI 表示で対応している。API キーは大人（教員・学校）が発行して管理する。

## カスタマイズ

- ジャンル・具体的な悩み・ギャルタイプ: `public/data.js`（画面と API の両方がここを読む）
- ラッキーアイテムの候補: `public/data.js` の `LUCKY_ITEMS`（AI はジャンル別＋共通の候補から1つ選ぶ）
- 贈ることば: `public/data.js` の `QUOTES`（ランダムで1つ表示）
- ギャルの口調: `functions/api/fortune.js` の `PERSONAS`（キーは `data.js` の GALS の id と揃える）
- モデル: 環境変数 `CLAUDE_MODEL`（既定 `claude-opus-5-5`。安く速くしたいときは `claude-haiku-5-5`）
- 出力項目: `fortune.js` の `responseSchema`

## 本番前にやるといいこと

- Tailwind を CDN からビルド版に（Play CDN は開発向け）
- `/api/fortune` にレート制限（Cloudflare の Rate Limiting ルールなど）を付けて API 料金の暴走を防ぐ
