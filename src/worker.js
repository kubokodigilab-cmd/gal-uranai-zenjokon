// Cloudflare Workers 用の入口。
// /api/fortune は占いのプログラムへ、それ以外は public/ の画面ファイルへ回す。
// （Pages として公開する場合は functions/api/fortune.js がそのまま使われ、このファイルは使われない）

import { onRequestPost } from '../functions/api/fortune.js';

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/fortune') {
      if (request.method !== 'POST') {
        return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
      }
      return onRequestPost({ request, env });
    }
    return env.ASSETS.fetch(request);
  },
};
