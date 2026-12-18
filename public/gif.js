// GIF89a encoder with adaptive (median-cut) palettes, Floyd-Steinberg dithering and LZW.
class ByteBuf {
  constructor() { this.a = new Uint8Array(1 << 20); this.n = 0; }
  push(v) { if (this.n === this.a.length) { const b = new Uint8Array(this.n * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; }
  bytes(arr) { for (let i = 0; i < arr.length; i++) this.push(arr[i]); }
  u16(v) { this.push(v & 255); this.push(v >> 8 & 255); }
  str(s) { for (const c of s) this.push(c.charCodeAt(0)); }
  done() { return this.a.slice(0, this.n); }
}

export function newHistogram() { return new Uint32Array(32768); }
export function addToHistogram(hist, rgba, step = 1) {
  for (let i = 0; i < rgba.length; i += 4 * step) {
    if (rgba[i + 3] < 128) continue;
    hist[(rgba[i] >> 3) << 10 | (rgba[i + 1] >> 3) << 5 | rgba[i + 2] >> 3]++;
  }
}

// Median cut over a 15-bit colour histogram -> Uint8Array(768) palette.
export function buildPalette(hist) {
  const cols = [];
  for (let k = 0; k < 32768; k++) if (hist[k]) cols.push(k);
  const rgb = k => [(k >> 10) << 3 | 4, (k >> 5 & 31) << 3 | 4, (k & 31) << 3 | 4];
  const mk = list => {
    let min = [255, 255, 255], max = [0, 0, 0], count = 0;
    for (const k of list) {
      const c = rgb(k); count += hist[k];
      for (let i = 0; i < 3; i++) { if (c[i] < min[i]) min[i] = c[i]; if (c[i] > max[i]) max[i] = c[i]; }
    }
    const rng = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    const ch = rng[0] >= rng[1] && rng[0] >= rng[2] ? 0 : rng[1] >= rng[2] ? 1 : 2;
    return { list, count, ch, score: count * (rng[ch] + 1) };
  };
  const boxes = [mk(cols.length ? cols : [0])];
  while (boxes.length < 255) {
    let bi = -1, best = -1;
    boxes.forEach((b, i) => { if (b.list.length > 1 && b.score > best) { best = b.score; bi = i; } });
    if (bi < 0) break;
    const b = boxes[bi], ch = b.ch;
    const key = k => rgb(k)[ch];
    const sorted = b.list.slice().sort((x, y) => key(x) - key(y));
    let acc = 0, cut = 1;
    for (let i = 0; i < sorted.length - 1; i++) { acc += hist[sorted[i]]; cut = i + 1; if (acc >= b.count / 2) break; }
    boxes.splice(bi, 1, mk(sorted.slice(0, cut)), mk(sorted.slice(cut)));
  }
  const pal = new Uint8Array(768);
  boxes.forEach((b, i) => {
    let r = 0, g = 0, bl = 0, n = 0;
    for (const k of b.list) { const c = rgb(k), w = hist[k]; r += c[0] * w; g += c[1] * w; bl += c[2] * w; n += w; }
    n = n || 1;
    pal[i * 3] = r / n; pal[i * 3 + 1] = g / n; pal[i * 3 + 2] = bl / n;
  });
  return pal;
}

// Map RGBA to palette indices with error diffusion.
export function quantizeFrame(rgba, w, h, pal) {
  const cache = new Int16Array(32768).fill(-1);
  const nearest = (r, g, b) => {
    const k = (r >> 3) << 10 | (g >> 3) << 5 | b >> 3;
    let c = cache[k];
    if (c >= 0) return c;
    let bd = 1e9;
    for (let i = 0; i < 256; i++) {
      const dr = pal[i * 3] - r, dg = pal[i * 3 + 1] - g, db = pal[i * 3 + 2] - b;
      const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
      if (d < bd) { bd = d; c = i; }
    }
    return cache[k] = c;
  };
  const idx = new Uint8Array(w * h);
  let cur = new Float32Array((w + 2) * 3), nxt = new Float32Array((w + 2) * 3);
  for (let y = 0; y < h; y++) {
    nxt.fill(0);
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4, a = rgba[p + 3] / 255, o = (x + 1) * 3;
      const v = [0, 1, 2].map(c => Math.max(0, Math.min(255, rgba[p + c] * a + 255 * (1 - a) + cur[o + c])));
      const q = nearest(v[0] | 0, v[1] | 0, v[2] | 0);
      idx[y * w + x] = q;
      for (let c = 0; c < 3; c++) {
        const e = v[c] - pal[q * 3 + c];
        cur[o + 3 + c] += e * 7 / 16;
        nxt[o - 3 + c] += e * 3 / 16; nxt[o + c] += e * 5 / 16; nxt[o + 3 + c] += e / 16;
      }
    }
    [cur, nxt] = [nxt, cur];
  }
  return idx;
}

export class GifWriter {
  constructor(w, h, globalPalette, loop = true) {
    this.w = w; this.h = h; this.g = globalPalette; this.loop = loop; this.o = new ByteBuf(); this.frames = 0;
    const o = this.o;
    o.str('GIF89a'); o.u16(w); o.u16(h); o.push(0xF7); o.push(0); o.push(0);
    o.bytes(globalPalette || new Uint8Array(768));
  }
  addFrame(idx, delayMs, localPalette) {
    const o = this.o;
    if (this.frames === 0 && this.loop) { o.push(0x21); o.push(0xFF); o.push(11); o.str('NETSCAPE2.0'); o.push(3); o.push(1); o.u16(0); o.push(0); }
    o.push(0x21); o.push(0xF9); o.push(4); o.push(0x04); o.u16(Math.max(2, Math.round(delayMs / 10))); o.push(0); o.push(0);
    o.push(0x2C); o.u16(0); o.u16(0); o.u16(this.w); o.u16(this.h);
    if (localPalette) { o.push(0x87); o.bytes(localPalette); } else o.push(0);
    lzw(idx, o);
    this.frames++;
  }
  finish() { this.o.push(0x3B); return this.o.done(); }
}

function lzw(idx, out) {
  out.push(8);
  const clear = 256, end = 257;
  let size = 9, next = 258, dict = new Map();
  let cur = 0, bits = 0, block = [];
  const flush = () => { out.push(block.length); out.bytes(block); block = []; };
  const emit = code => {
    cur |= code << bits; bits += size;
    while (bits >= 8) { block.push(cur & 255); cur >>>= 8; bits -= 8; if (block.length === 255) flush(); }
  };
  emit(clear);
  let prefix = idx[0];
  for (let i = 1; i < idx.length; i++) {
    const k = idx[i], key = prefix * 256 + k, f = dict.get(key);
    if (f !== undefined) { prefix = f; continue; }
    emit(prefix);
    if (next < 4096) { dict.set(key, next++); if (next > (1 << size) && size < 12) size++; }
    else { emit(clear); dict = new Map(); size = 9; next = 258; }
    prefix = k;
  }
  emit(prefix); emit(end);
  if (bits > 0) block.push(cur & 255);
  if (block.length) flush();
  out.push(0);
}
