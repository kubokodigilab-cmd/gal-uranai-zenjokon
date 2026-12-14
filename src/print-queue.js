// レシートの印刷待ちの列（Cloudflare Durable Object）。
// iPad が送った白黒画像をここに置き、会場の「印刷係」（パソコンで動かす printer/ のプログラム）が古い順に1枚ずつ取りに来る。
// 取り出しは1か所で順番に処理されるので、同じレシートが2回印刷されることはない。

import { DurableObject } from 'cloudflare:workers';

const MAX_WAITING = 30; // これ以上たまったら受け付けない（いたずら・暴走よけ）
const MAX_AGE_MS = 30 * 60 * 1000; // 30分以上取りに来られなかったレシートは捨てる

export class PrintQueue extends DurableObject {
  async add(job) {
    await this.dropOld();
    const waiting = (await this.ctx.storage.list({ prefix: 'job:' })).size;
    if (waiting >= MAX_WAITING) return { ok: false, waiting };
    const id = `${Date.now().toString().padStart(15, '0')}-${crypto.randomUUID().slice(0, 8)}`;
    await this.ctx.storage.put(`job:${id}`, { ...job, id, at: Date.now() });
    return { ok: true, id, waiting: waiting + 1 };
  }

  // いちばん古いレシートを取り出す（取り出したものは列から消える）
  async take() {
    await this.dropOld();
    const first = await this.ctx.storage.list({ prefix: 'job:', limit: 1 });
    for (const [key, job] of first) {
      await this.ctx.storage.delete(key);
      return job;
    }
    return null;
  }

  async dropOld() {
    const all = await this.ctx.storage.list({ prefix: 'job:' });
    const old = [...all].filter(([, job]) => Date.now() - job.at > MAX_AGE_MS).map(([key]) => key);
    if (old.length) await this.ctx.storage.delete(old);
  }
}
