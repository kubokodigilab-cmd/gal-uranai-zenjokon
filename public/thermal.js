// レシートプリンター（58mm、横 384 ドット）用の白黒画像を作る。
// 画面のレシートは色やグラデーションがあって感熱紙ではつぶれるので、
// 印刷用に白黒で描き直す。日本語は画像として印刷するので、プリンターのフォントは使わない。

export const PRINT_WIDTH = 384; // 58mm 紙の印字幅 48mm × 8 ドット/mm

const PAD = 10;
const INNER = PRINT_WIDTH - PAD * 2;
const ROUND = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif';
const DOT = '"DotGothic16", "Osaka", monospace';

// 絵文字は感熱紙で黒いかたまりになるので、印刷では外す
const stripEmoji = (s) =>
  String(s ?? '')
    // ⤴ は見出し「今日のアゲ⤴⤴名言」で使うので残す
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}‍️⃣]/gu, (c) => (c === '⤴' ? c : ''))
    .replace(/\s{2,}/g, ' ')
    .trim();

// 行頭に来ると読みにくい文字（簡易的な禁則処理）
const NO_LINE_START = '、。，．,.！？!?）)」』】〉》ー〜…・ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ';

function wrap(ctx, text, width) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const ch of Array.from(para)) {
      const next = line + ch;
      if (ctx.measureText(next).width <= width || line === '') {
        line = next;
      } else if (NO_LINE_START.includes(ch)) {
        // 句読点などは前の行にぶら下げる
        line = next;
      } else {
        lines.push(line);
        line = ch;
      }
    }
    lines.push(line);
  }
  return lines;
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// 下書き用の背の高いキャンバスに上から順に描いていき、最後に使った高さで切り出す
class Pen {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = PRINT_WIDTH;
    this.canvas.height = 4000;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.ctx.fillStyle = '#fff';
    this.ctx.fillRect(0, 0, PRINT_WIDTH, this.canvas.height);
    this.ctx.fillStyle = '#000';
    this.ctx.textBaseline = 'top';
    this.y = PAD;
    this.photos = []; // 網点（ディザ）で白黒にする写真部分
  }
  font(size, family = ROUND, weight = 700) {
    this.ctx.font = `${weight} ${size}px ${family}`;
    this.size = size;
  }
  text(str, { size = 22, family = ROUND, weight = 700, align = 'left', gap = 1.35, inset = 0 } = {}) {
    this.font(size, family, weight);
    const s = stripEmoji(str);
    if (!s) return;
    for (const line of wrap(this.ctx, s, INNER - inset * 2)) {
      const w = this.ctx.measureText(line).width;
      const x = align === 'center' ? (PRINT_WIDTH - w) / 2 : align === 'right' ? PRINT_WIDTH - PAD - inset - w : PAD + inset;
      this.ctx.fillText(line, x, this.y);
      this.y += Math.round(size * gap);
    }
  }
  pair(label, value, size = 20) {
    this.font(size, DOT, 400);
    const lw = this.ctx.measureText(label).width;
    this.ctx.fillText(label, PAD, this.y);
    this.font(size, ROUND, 700);
    const lines = wrap(this.ctx, stripEmoji(value), INNER - lw - 12);
    for (const line of lines) {
      this.ctx.fillText(line, PRINT_WIDTH - PAD - this.ctx.measureText(line).width, this.y);
      this.y += Math.round(size * 1.35);
    }
  }
  space(px) { this.y += px; }
  rule(style = 'dash') {
    const ctx = this.ctx, y = this.y + 6;
    if (style === 'double') {
      ctx.fillRect(PAD, y - 2, INNER, 2);
      ctx.fillRect(PAD, y + 2, INNER, 2);
    } else {
      for (let x = PAD; x < PRINT_WIDTH - PAD; x += 12) ctx.fillRect(x, y, 6, 2);
    }
    this.y += 14;
  }
  heading(str) {
    this.space(4);
    this.text(`[ ${str} ]`, { size: 18, family: DOT, weight: 400 });
    this.space(2);
  }
  photo(img, width) {
    const h = Math.round(img.naturalHeight * (width / img.naturalWidth));
    const x = Math.round((PRINT_WIDTH - width) / 2);
    this.ctx.drawImage(img, x, this.y, width, h);
    this.photos.push({ x, y: this.y, w: width, h });
    this.y += h;
  }
  box(top, bottom) {
    const ctx = this.ctx;
    ctx.lineWidth = 3;
    ctx.strokeRect(PAD + 1.5, top, INNER - 3, bottom - top);
  }
  finish() {
    const height = this.y + PAD;
    const out = document.createElement('canvas');
    out.width = PRINT_WIDTH;
    out.height = height;
    out.getContext('2d').drawImage(this.canvas, 0, 0);
    return { canvas: out, photos: this.photos };
  }
}

/**
 * 占い結果から印刷用のキャンバス（白黒にする前）を作る。
 * r: { date, no, galName, galId, rank, title, score, fortune,
 *      luckyItem, luckyItemReason, luckyColor, advice, quote, code }
 */
export async function drawReceipt(r) {
  // Google Fonts は使う文字のぶんだけ読み込まれるので、印刷する文字を指定して待つ
  const allText = Object.values(r).join('') + '★☆[]ー0123456789';
  await Promise.all([
    document.fonts.load(`700 22px "M PLUS Rounded 1c"`, allText),
    document.fonts.load(`800 22px "M PLUS Rounded 1c"`, allText),
    document.fonts.load(`400 22px "DotGothic16"`, allText),
  ]).catch(() => {});
  const galImg = r.galId ? await loadImage(`img/gal-${r.galId}.webp`) : null;

  const p = new Pen();
  p.text('AI GAL FORTUNE', { size: 18, family: DOT, weight: 400, align: 'center' });
  p.text('ギャル占い', { size: 44, weight: 800, align: 'center', gap: 1.2 });
  p.text(`${r.date}  No.${r.no}`, { size: 18, family: DOT, weight: 400, align: 'center' });
  p.rule('double');

  p.text(r.rank, { size: 64, weight: 800, align: 'center', gap: 1.15 });
  p.text(r.title, { size: 24, weight: 800, align: 'center' });
  const filled = Math.round(r.score / 10);
  p.text('★'.repeat(filled) + '☆'.repeat(10 - filled), { size: 26, align: 'center', gap: 1.2 });
  p.text(`アゲ度 ${r.score} / 100`, { size: 20, family: DOT, weight: 400, align: 'center' });
  p.rule();

  p.heading('今日の運勢');
  p.text(r.fortune, { size: 21 });
  p.heading('ラッキーアイテム');
  p.text(r.luckyItem, { size: 26, weight: 800 });
  p.text(r.luckyItemReason, { size: 19 });
  p.space(4);
  p.pair('ラッキーカラー', r.luckyColor);
  p.rule();

  p.heading('ギャルからのアドバイス');
  p.text(r.advice, { size: 21 });
  p.space(8);

  const boxTop = p.y;
  p.space(12);
  p.text('今日のアゲ⤴⤴名言', { size: 22, weight: 800, align: 'center', inset: 12 });
  p.space(4);
  p.text(r.quote, { size: 28, weight: 800, align: 'center', gap: 1.3, inset: 12 });
  p.space(8);
  p.box(boxTop, p.y);
  p.space(10);

  if (galImg) {
    p.photo(galImg, 190);
    p.space(4);
  }
  p.text(r.code, { size: 18, family: DOT, weight: 400, align: 'center' });
  p.text('またのご来店 お待ちしてま〜す', { size: 20, align: 'center' });
  p.text('※この占いはAIが作った文章です', { size: 16, weight: 400, align: 'center', gap: 1.3 });
  p.text('遊びとして楽しんでね', { size: 16, weight: 400, align: 'center' });
  p.space(6);
  return p.finish();
}

/**
 * キャンバスを 1 ドット 1 ビットの白黒データにする（1 = 黒）。
 * 文字はくっきり二値化し、写真部分だけ網点（Floyd–Steinberg ディザ）にする。
 */
export function toMonoBitmap({ canvas, photos = [] }) {
  const w = canvas.width, h = canvas.height;
  const { data } = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h);
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }
  const inPhoto = new Uint8Array(w * h);
  for (const ph of photos) {
    for (let y = ph.y; y < Math.min(h, ph.y + ph.h); y++) {
      for (let x = ph.x; x < Math.min(w, ph.x + ph.w); x++) inPhoto[y * w + x] = 1;
    }
  }
  const bytesPerRow = w / 8;
  const bits = new Uint8Array(bytesPerRow * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let black;
      if (inPhoto[i]) {
        // 感熱紙は濃く出やすいので、少し明るめに寄せてから網点にする
        const old = Math.min(255, gray[i] * 1.1 + 12);
        black = old < 128;
        const err = old - (black ? 0 : 255);
        if (x + 1 < w && inPhoto[i + 1]) gray[i + 1] += (err * 7) / 16;
        if (y + 1 < h) {
          if (x > 0 && inPhoto[i + w - 1]) gray[i + w - 1] += (err * 3) / 16;
          if (inPhoto[i + w]) gray[i + w] += (err * 5) / 16;
          if (x + 1 < w && inPhoto[i + w + 1]) gray[i + w + 1] += err / 16;
        }
      } else {
        black = gray[i] < 160;
      }
      if (black) bits[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return { width: w, height: h, bits };
}

/** 白黒データを、画面で確認するためのキャンバスにする */
export function bitmapToCanvas({ width, height, bits }) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(width, height);
  const bytesPerRow = width / 8;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const on = bits[y * bytesPerRow + (x >> 3)] & (0x80 >> (x & 7));
      const v = on ? 0 : 255;
      const o = (y * width + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = v;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function bitsToBase64(bits) {
  let s = '';
  for (let i = 0; i < bits.length; i += 0x8000) s += String.fromCharCode(...bits.subarray(i, i + 0x8000));
  return btoa(s);
}
