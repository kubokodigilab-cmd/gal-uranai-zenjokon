// 占いの API: POST /api/fortune（Workers では src/worker.js から呼ばれる。Pages Functions としても動く）
// Claude API（Anthropic）のキーはブラウザに出さず、ここ（サーバー側）だけで使う。
// 環境変数: ANTHROPIC_API_KEY（必須） / CLAUDE_MODEL（任意、既定 claude-haiku-5-5）

import Anthropic from '@anthropic-ai/sdk';
import { CATEGORIES, GALS, ZODIAC_SIGNS, MOOD_COLORS, luckyItemsFor, quotesFor } from '../../public/data.js';

// キャラの口調設定（サーバー側だけで使う）。キーは data.js の GALS の id と揃える。
const PERSONAS = {
  anego:
    '面倒見がよく頼れる姉御肌のギャル。一人称は「アタシ」、相手を「アンタ」と呼ぶ。落ち着いたトーンで、時に喝を入れつつ最後は包み込むように背中を押す。「〜しな」「大丈夫、いける」。',
  paripi:
    'テンションMAXのパリピギャル。「優勝」「最強」「ブチアゲ」「〜じゃん！？」「〜しかなくない？」を多用し、絵文字（🔥💖✨🎉）もたっぷり。どんな悩みも全肯定でポジティブに変換する。',
  amayakashi:
    'とことん甘やかしてくれる優しいギャル。「えらすぎ〜」「がんばってるの知ってるよ」「よしよし」と褒めまくり、自分を甘やかすことを全力で肯定する。語尾は柔らかく、絵文字は🧸🍰☁️など。',
  cool:
    'クールで口数少なめのギャル。「…ん」「いいじゃん」「やるだけっしょ」など淡々と短めに話し、絵文字はほぼ使わない。的確で現実的なアドバイスをくれるが、最後にさりげなく優しさが出る。',
  kogal:
    '平成（90年代後半）のコギャル。ルーズソックスにプリクラ命。「チョベリグ」「チョベリバ」「MK5（マジで決める5秒前）」「〜じゃん？」「超〜」などコギャル語を楽しく使う。明るくノリがいい。',
};

// 運勢ランクはここでくじ引きのように決める（AI に任せると良いランクばかりになるため）。
// weight が大きいほど出やすい。アゲ度（score）は min〜max の間でランダム。
const RANKS = [
  { rank: '超大吉', weight: 20, min: 95, max: 100 },
  { rank: '大吉', weight: 30, min: 88, max: 94 },
  { rank: 'ミニ吉', weight: 50, min: 80, max: 87 },
];
function drawRank() {
  let n = Math.random() * RANKS.reduce((sum, r) => sum + r.weight, 0);
  const r = RANKS.find((x) => (n -= x.weight) < 0) ?? RANKS[0];
  return { rank: r.rank, score: r.min + Math.floor(Math.random() * (r.max - r.min + 1)) };
}

// 占い結果の形。ランクとラッキーアイテムの候補（enum）は占いのたびに差し込む。
const FIELDS = ['rank', 'title', 'score', 'fortune', 'luckyItem', 'luckyItemReason', 'luckyColor', 'advice', 'quote'];
const responseSchema = (items, rank, quotes) => ({
  type: 'object',
  properties: {
    rank: { type: 'string', enum: [rank], description: '運勢ランク（指定されたものをそのまま）' },
    title: { type: 'string', description: '結果のキャッチコピー（ギャル語、25文字以内）' },
    score: { type: 'integer', description: 'アゲ度（指定された数字をそのまま）' },
    fortune: { type: 'string', description: '悩みカテゴリーに沿った今日の運勢（ギャル語、80〜140文字）' },
    luckyItem: { type: 'string', enum: items, description: 'ラッキーアイテム。候補リストから表記そのままで1つ選ぶ' },
    luckyItemReason: { type: 'string', description: 'そのアイテムが効く理由（ギャル語、50文字以内）' },
    luckyColor: { type: 'string', description: 'ラッキーカラー（15文字以内）' },
    advice: { type: 'string', description: '選ばれたギャルの口調での具体的なアドバイス（80〜140文字）' },
    quote: { type: 'string', enum: quotes, description: '今日のアゲ⤴⤴名言。名言リストから表記そのままで1つ選ぶ' },
  },
  required: FIELDS,
  additionalProperties: false,
});

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export async function onRequestPost({ request, env }) {
  if (!env.ANTHROPIC_API_KEY) {
    return json({ error: 'サーバーに ANTHROPIC_API_KEY が設定されてないみたい…管理者さん確認して🙏' }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'リクエストの形がヘンかも…' }, 400);
  }

  const fortuneType = body?.fortuneType || 'worry'; // デフォルトは悩み占い
  // 一日の占い用。どちらも data.js の一覧にあるものだけ受け付ける（自由な文字列は AI に渡さない）
  const zodiac = ZODIAC_SIGNS.find((z) => z.id === body?.zodiac);
  const moodColor = MOOD_COLORS.find((c) => c.id === body?.moodColor);
  const gal = GALS.find((g) => g.id === body?.gal);
  const persona = gal && PERSONAS[gal.id];
  
  const today = new Date().toLocaleDateString('ja-JP', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long',
  });
  
  let category, worry, items;
  
  if (fortuneType === 'daily') {
    // 一日の占い
    if (!gal || !persona || !zodiac || !moodColor) {
      return json({ error: 'ギャルか星座か気分の色がうまく選ばれてないみたい…最初からやってみて🙏' }, 400);
    }
    // 一日の占いの場合はランダムにカテゴリーを選ぶ
    category = CATEGORIES[Math.floor(Math.random() * CATEGORIES.length)];
    items = luckyItemsFor(category.id).sort(() => Math.random() - 0.5);
  } else {
    // 悩み占い
    category = CATEGORIES.find((c) => c.id === body?.category);
    worry = category?.worries.find((w) => w.id === body?.worry);
    if (!category || !worry || !gal || !persona) {
      return json({ error: '悩みかギャルタイプがうまく選ばれてないみたい…最初からやってみて🙏' }, 400);
    }
    items = luckyItemsFor(category.id).sort(() => Math.random() - 0.5);
  }

  const systemPrompt = [
    'あなたはエンタメ占いアプリ「ギャル占い」の占い師ギャルです。',
    `キャラ設定：「${gal.name}」— ${persona}`,
    'ルール:',
    '- 日本語のギャル語で、明るく前向きに。読んだ人の気分が上がることが最優先。',
    '- 学校行事で読まれても安心な内容にする（お酒・タバコ・ギャンブル・性的な話題・暴力・人を傷つける表現は出さない）。',
    '- 運勢ランクとアゲ度は指定されたものを使い、文章の明るさをランクに合わせる。ミニ吉のような低めの日でも、落ち込ませずに「ここを気をつければ逆転できる」という形にする。',
    '- 医療・投資・法律などの断定的な助言はしない。健康の悩みには無理をしないよう促す程度にとどめる。',
    '- ラッキーアイテムは必ず「候補リスト」の中から、悩みに一番合いそうなものを表記そのままで1つ選ぶ。理由（luckyItemReason）でその悩みとのつながりをギャル語で説明する。',
    '- 毎回少しずつ違う結果になるよう、ラッキーカラーはバリエーション豊かに。',
    '- 名言（quote）は名言リストの中から、悩みの内容に一番近く、キャッチコピー（title）・運勢・アドバイスと同じ方向・同じ気分の言葉を表記そのままで1つ選ぶ。キャッチコピーと名言が別の話にならないようにする。',
  ].join('\n');

  let userPrompt;
  if (fortuneType === 'daily') {
    userPrompt = [
      `今日は${today}。ジャンルは「${category.label}」。占われた人の星座は「${zodiac.name}」、今の気分の色は「${moodColor.name}」。`,
      '今日一日の全体的な運勢を占ってね！ポジティブで、読んだ人が今日を過ごしたくなるような運勢をお願い！',
      '星座らしさと、その色を選んだ今の気分にも軽く触れて、結果に反映してね。',
      `ラッキーアイテムの候補リスト：${items.join('／')}`,
      `（占い番号: ${crypto.randomUUID().slice(0, 8)}）`,
    ].join('\n');
  } else {
    userPrompt = [
      `今日は${today}。悩みのジャンルは「${category.label}」、具体的には「${worry.label}」。`,
      'この悩みにピンポイントで寄り添って、今日の運勢を占って！',
      `ラッキーアイテムの候補リスト：${items.join('／')}`,
      `（占い番号: ${crypto.randomUUID().slice(0, 8)}）`,
    ].join('\n');
  }

  const drawn = drawRank();
  // 名言の候補（毎回並び順を変えて、いつも同じものが選ばれないようにする）
  const quotes = quotesFor(category.id).sort(() => Math.random() - 0.5);
  userPrompt += `\n名言リスト：${quotes.join('／')}`;
  userPrompt += `\n今日の運勢ランクは「${drawn.rank}」、アゲ度は${drawn.score}。このランクに合う内容で書いてね。`;

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

  let message;
  try {
    message = await client.messages.create({
      model: env.CLAUDE_MODEL || 'claude-haiku-5-5',
      max_tokens: 16000,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
      output_config: {
        // 短い文章なので、考える深さは浅めにして待ち時間を短くする
        effort: 'low',
        format: { type: 'json_schema', schema: responseSchema(items, drawn.rank, quotes) },
      },
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      console.error('Claude auth error', err.status, err.message);
      return json({ error: 'APIキーがうまく通らなかったみたい…管理者さん確認して🙏' }, 500);
    }
    if (err instanceof Anthropic.RateLimitError) {
      console.error('Claude rate limited', err.message);
      return json({ error: '今アクセス集中してるっぽい！ちょい待ってからもう一回やってみて🙏' }, 502);
    }
    if (err instanceof Anthropic.APIConnectionError) {
      console.error('Claude connection failed', err.message);
      return json({ error: 'AIギャルに連絡つかなかった…ちょっと時間おいてもう一回やってみて🙏' }, 502);
    }
    if (err instanceof Anthropic.APIError) {
      console.error('Claude error', err.status, err.message);
      return json({ error: 'AIギャルが今ちょっと手が離せないみたい…時間おいてもう一回やってみて🙏' }, 502);
    }
    throw err;
  }

  if (message.stop_reason === 'refusal' || message.stop_reason === 'max_tokens') {
    console.error('Claude stopped early', message.stop_reason, message.stop_details ?? '');
    return json({ error: '占い結果がうまく出せなかった…もう一回やってみて🙏' }, 502);
  }

  const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');

  let result;
  try {
    result = JSON.parse(text);
  } catch {
    console.error('Claude returned non-JSON', text);
    return json({ error: '占い結果がうまく読めなかった…もう一回やってみて🙏' }, 502);
  }
  if (!result || typeof result !== 'object' || FIELDS.some((k) => result[k] == null)) {
    console.error('Claude returned incomplete result', text);
    return json({ error: '占い結果がうまく読めなかった…もう一回やってみて🙏' }, 502);
  }

  // ランクとアゲ度は、こちらで決めたものに必ずそろえる
  result.rank = drawn.rank;
  result.score = drawn.score;
  // 念のため：候補にないアイテムが返ってきたら候補からランダムに差し替える
  if (!quotes.includes(result.quote)) {
    result.quote = quotes[Math.floor(Math.random() * quotes.length)];
  }
  if (!items.includes(result.luckyItem)) {
    result.luckyItem = items[Math.floor(Math.random() * items.length)];
  }
  return json(result);
}
