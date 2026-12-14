# ギャル占い

5人のギャルから1人を選んで占ってもらう Web アプリ。「悩み占い」（6ジャンル×8つの悩み）と「一日の占い」（星座と今の気分の色）があり、結果はレシート風の画面で出る。iPad の横置きで使うことを想定している。

## 占いのしくみ

- **プログラムが決めること**：運勢ランクとアゲ度。重みつきのくじ引きで、超大吉（20%、95〜100）・大吉（30%、88〜94）・ミニ吉（50%、80〜87）から選ぶ。
- **AI（Claude API、Anthropic）が書くこと**：ランクに合わせたキャッチコピー、運勢、ラッキーカラー、ラッキーアイテムの理由、アドバイス。
- **AI がリストから選ぶこと**：ラッキーアイテムと「今日のアゲ⤴⤴名言」。`public/data.js` の候補の中から、占いの内容に合うものを1つ選ぶ。
- 利用者が文章を入力するところはない。AI に送るのは、選んだ選択肢と日付だけ。占いの結果はサーバーに保存しない（印刷するときだけ、レシートの画像を印刷待ちの列に置き、印刷係が受け取ると消える）。

## いまの状態

- 占い、レシートの画面表示、BGM と効果音：動いている。
- レシートプリンターでの印刷：開発中。印刷用の画像を作って Cloudflare の列に入れ、印刷係が受け取るところまでは確認できたが、実際のプリンターでは正しく印刷できていない（文字化けして途中で止まった）。Mac 用の印刷係には別の形式（`ESC *`）を追加したが、まだ成功を確認していない。Windows 用の印刷係はまだ動かしていない。

## 構成

```
public/index.html          画面（HTML + Tailwind CDN + Vanilla JS）
functions/api/fortune.js   占いのプログラム（Claude を呼ぶ API。キーはここだけで使う）
public/thermal.js          レシートプリンター（58mm）用の白黒画像を作る
src/worker.js              Cloudflare Workers 用の入口（/api/fortune を占いへ、/api/print を印刷待ちの列へ、ほかは public/ へ）
src/print-queue.js         印刷待ちの列（Durable Object）
printer/print-station.ps1  会場の Windows パソコンで動かす印刷係（start-printer.bat から起動）
printer/print-station.mjs  Mac で動かす印刷係（テスト用）
public/data.js             悩み・ギャル・ラッキーアイテム・名言などの選択肢
public/img/、public/audio/ 画像と、BGM・効果音
wrangler.toml              Workers 設定（画面ファイル = public）
```

ブラウザから直接 AI を呼ぶと API キーが丸見えになるので、`/api/fortune` を Cloudflare Workers で中継しています。

## ローカルで動かす

1. Claude API キーを Claude Console（platform.claude.com）で発行
2. `npm install` を実行し、`.dev.vars.example` を `.dev.vars` にコピーしてキーを書く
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

Pages として公開することもできる（ビルド コマンド `npm install`、ビルド出力ディレクトリ `public`）。その場合は `functions/api/fortune.js` が使われ、レシートプリンターへの印刷（`/api/print`）は使えない。

## レシートの印刷（パソコンを印刷係にする・開発中）

iPad の Safari からは USB のレシートプリンターに直接印刷できないので、Cloudflare を中継して、会場のパソコンから印刷する。

```
iPad「印刷する」→ レシートを 58mm の白黒画像にする → Cloudflare の印刷待ちの列（/api/print）
                                                         ↓ 2秒おきに取りに来る（/api/print/next、合言葉つき）
                         パソコンの印刷係（printer/ フォルダ）→ レシートプリンターへ RAW で送る
```

- 送るのは白黒画像（横 384 ドット）だけ。日本語や絵文字はプリンターのフォントを使わず、画像として印刷する。
- 印刷待ちは最大30枚。30分以上たったものは印刷せず、次に列を使うときに捨てる。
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

利用者は生徒（18歳未満）を想定している。開発の途中では Gemini API も試したが、規約で18歳未満が使うアプリへの組み込みが禁じられているため、Claude API に変えた。

Anthropic は、18歳未満が使うサービスに対して、安全対策をとることと、相手が AI だと伝えることなどを求めている（[未成年向けに提供する組織へのガイドライン](https://support.claude.com/en/articles/9307344-responsible-use-of-anthropic-s-models-guidelines-for-organizations-serving-minors)、2026年12月に確認）。このアプリでは次のようにしている。

- 画面の下とレシートに、結果を AI が作っていることを表示する。
- 自由入力をなくし、用意した選択肢だけを AI に送る。
- お酒・タバコ・ギャンブル・性的な話題・暴力・人を傷つける表現を出さないよう、AI に指示する。
- 名前などの個人情報は集めない。

## 素材について

- **画像**（ギャルのイラスト、トップ画像）：生成 AI で作成した。
- **BGM・効果音**：[OpenTracks](https://opentracks.com/) の素材を使っている。素材ファイルの再配布にならないよう、公開用のリポジトリには音声ファイル（`public/audio/`）を入れていない。ファイルがなくても、音が鳴らないだけでアプリは動く。
- **今日のアゲ⤴⤴名言**：66個とも生徒が考えた。
- **占いの文章**：占うたびに AI（Claude）が書く。
- **プログラム**：AI コーディングツール（Claude Code など）と対話しながら作った。

## カスタマイズ

- ジャンル・具体的な悩み・ギャルタイプ: `public/data.js`（画面と API の両方がここを読む）
- ラッキーアイテムの候補: `public/data.js` の `LUCKY_ITEMS`（AI はジャンル別＋共通の候補から1つ選ぶ）
- 今日のアゲ⤴⤴名言: `public/data.js` の `QUOTE_GROUPS`（AI がジャンル別＋共通の候補から1つ選ぶ）
- 運勢ランクの出やすさとアゲ度の範囲: `functions/api/fortune.js` の `RANKS`
- ギャルの口調: `functions/api/fortune.js` の `PERSONAS`（キーは `data.js` の GALS の id と揃える）
- モデル: 環境変数 `CLAUDE_MODEL`（既定 `claude-haiku-5-5`）
- 出力項目: `fortune.js` の `responseSchema`

## 今後の改善

- Tailwind を CDN からビルド版に（Play CDN は開発向け）
