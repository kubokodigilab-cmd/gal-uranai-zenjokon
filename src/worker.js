// Cloudflare Workers 用の入口。
// /api/fortune は占いのプログラムへ、/api/print は印刷待ちの列へ、それ以外は public/ の画面ファイルへ回す。
// （Pages として公開する場合は functions/api/fortune.js が使われ、このファイルと印刷の列は使われない）

import { onRequestPost } from '../functions/api/fortune.js';
export { PrintQueue } from './print-queue.js';

const WIDTH = 384; // 58mm 紙の印字幅（ドット）
const MAX_HEIGHT = 3200; // 約40cm。これより長いレシートは受け付けない

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

const queue = (env) => env.PRINT_QUEUE.get(env.PRINT_QUEUE.idFromName('venue'));

// iPad から：印刷するレシートの白黒画像を受け取って列に入れる
async function addPrint(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: '送ったデータの形がヘンかも…' }, 400);
  }
  const { width, height, bits } = body ?? {};
  // 白黒画像（1ドット1ビット）しか受け付けない。プリンターへの命令そのものは送らせない。
  if (width !== WIDTH || !Number.isInteger(height) || height < 1 || height > MAX_HEIGHT || typeof bits !== 'string') {
    return json({ error: 'レシートの画像がうまく作れてないみたい…' }, 400);
  }
  let bytes;
  try {
    bytes = Uint8Array.from(atob(bits), (c) => c.charCodeAt(0));
  } catch {
    return json({ error: 'レシートの画像がうまく作れてないみたい…' }, 400);
  }
  if (bytes.length !== (WIDTH / 8) * height) {
    return json({ error: 'レシートの画像がうまく作れてないみたい…' }, 400);
  }
  const res = await queue(env).add({ width, height, bits });
  if (!res.ok) return json({ error: '印刷待ちがいっぱい！ちょっと待ってからもう一回押してね🙏' }, 429);
  return json({ ok: true, waiting: res.waiting });
}

// 印刷係（会場のパソコン）から：いちばん古いレシートを1枚もらう。合言葉（PRINT_TOKEN）が必要。
async function takePrint(request, env) {
  if (!env.PRINT_TOKEN) return json({ error: 'PRINT_TOKEN が設定されていません' }, 503);
  if (request.headers.get('Authorization') !== `Bearer ${env.PRINT_TOKEN}`) {
    return json({ error: '合言葉が違います' }, 401);
  }
  const job = await queue(env).take();
  if (!job) return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  return json(job);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/fortune') {
      if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
      return onRequestPost({ request, env });
    }
    if (pathname === '/api/print') {
      if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
      return addPrint(request, env);
    }
    if (pathname === '/api/print/next') {
      if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
      return takePrint(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
