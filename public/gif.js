// Minimal GIF89a encoder: 6x6x6 colour cube + Floyd-Steinberg dithering, LZW compressed.
export function encodeGif(frames, w, h, delayMs) {
  const out = [];
  const b = (...v) => out.push(...v);
  const u16 = v => b(v & 255, v >> 8 & 255);
  b(...'GIF89a'.split('').map(c => c.charCodeAt(0)));
  u16(w); u16(h); b(0xF7, 0, 0);
  for (let i = 0; i < 256; i++) {
    if (i < 216) b(Math.floor(i / 36) * 51, Math.floor(i / 6) % 6 * 51, i % 6 * 51);
    else b(0, 0, 0);
  }
  if (frames.length > 1) { b(0x21, 0xFF, 11, ...'NETSCAPE2.0'.split('').map(c => c.charCodeAt(0)), 3, 1, 0, 0, 0); }
  for (const rgba of frames) {
    b(0x21, 0xF9, 4, 0x04); u16(Math.max(2, Math.round(delayMs / 10))); b(0, 0);
    b(0x2C); u16(0); u16(0); u16(w); u16(h); b(0);
    const idx = quantize(rgba, w, h);
    lzw(idx, out);
  }
  b(0x3B);
  return new Uint8Array(out);
}
function quantize(rgba, w, h) {
  const buf = new Float32Array(w * h * 3);
  for (let i = 0, j = 0; i < w * h; i++) {
    const a = rgba[i * 4 + 3] / 255;
    for (let c = 0; c < 3; c++) buf[j++] = rgba[i * 4 + c] * a + 255 * (1 - a);
  }
  const idx = new Uint8Array(w * h);
  const spread = (x, y, e, f) => {
    if (x < 0 || x >= w || y >= h) return;
    for (let c = 0; c < 3; c++) buf[(y * w + x) * 3 + c] += e[c] * f;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y * w + x) * 3;
    const q = [0, 1, 2].map(c => Math.max(0, Math.min(5, Math.round(buf[p + c] / 51))));
    idx[y * w + x] = q[0] * 36 + q[1] * 6 + q[2];
    const e = [0, 1, 2].map(c => buf[p + c] - q[c] * 51);
    spread(x + 1, y, e, 7 / 16); spread(x - 1, y + 1, e, 3 / 16);
    spread(x, y + 1, e, 5 / 16); spread(x + 1, y + 1, e, 1 / 16);
  }
  return idx;
}
function lzw(idx, out) {
  const min = 8; out.push(min);
  const clear = 256, end = 257;
  let size = 9, next = 258, dict = new Map();
  let cur = 0, bits = 0, block = [];
  const emit = code => {
    cur |= code << bits; bits += size;
    while (bits >= 8) {
      block.push(cur & 255); cur >>>= 8; bits -= 8;
      if (block.length === 255) { out.push(255, ...block); block = []; }
    }
  };
  emit(clear);
  let prefix = idx[0];
  for (let i = 1; i < idx.length; i++) {
    const k = idx[i], key = prefix * 256 + k;
    const found = dict.get(key);
    if (found !== undefined) { prefix = found; continue; }
    emit(prefix);
    if (next < 4096) {
      dict.set(key, next++);
      if (next > (1 << size) && size < 12) size++;
    } else { emit(clear); dict = new Map(); size = 9; next = 258; }
    prefix = k;
  }
  emit(prefix); emit(end);
  if (bits > 0) block.push(cur & 255);
  if (block.length) out.push(block.length, ...block);
  out.push(0);
}
