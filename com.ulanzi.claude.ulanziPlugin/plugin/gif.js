// Encoder GIF89a animado (paleta global, LZW) sem dependências.

function lzw(indices, minCode) {
  const clear = 1 << minCode, eoi = clear + 1;
  const out = [];
  let cur = 0, bits = 0;
  const emit = (code, size) => {
    cur |= code << bits; bits += size;
    while (bits >= 8) { out.push(cur & 0xff); cur >>>= 8; bits -= 8; }
  };
  let size = minCode + 1, next = eoi + 1;
  let dict = new Map();
  emit(clear, size);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i], key = (prefix << 8) | k;
    const hit = dict.get(key);
    if (hit !== undefined) { prefix = hit; continue; }
    emit(prefix, size);
    if (next < 4096) {
      dict.set(key, next++);
      if (next - 1 === (1 << size) && size < 12) size++;
    } else {
      emit(clear, size); dict = new Map(); size = minCode + 1; next = eoi + 1;
    }
    prefix = k;
  }
  emit(prefix, size);
  emit(eoi, size);
  if (bits > 0) out.push(cur & 0xff);
  return out;
}

const u16 = (n) => [n & 0xff, (n >> 8) & 0xff];

/**
 * @param {number} w @param {number} h
 * @param {number[][]} palette lista de [r,g,b]
 * @param {Uint8Array[]} frames índices w*h
 * @param {number} delayMs
 */
export function encodeGif(w, h, palette, frames, delayMs = 100) {
  let bitsPal = 1;
  while (1 << bitsPal < palette.length) bitsPal++;
  const pal = [];
  for (let i = 0; i < 1 << bitsPal; i++) pal.push(...(palette[i] ?? [0, 0, 0]));
  const minCode = Math.max(2, bitsPal);
  const b = [...Buffer.from('GIF89a'), ...u16(w), ...u16(h), 0x80 | 0x70 | (bitsPal - 1), 0, 0, ...pal,
    0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0'), 0x03, 0x01, 0x00, 0x00, 0x00];
  for (const f of frames) {
    b.push(0x21, 0xf9, 0x04, 0x00, ...u16(Math.round(delayMs / 10)), 0x00, 0x00);
    b.push(0x2c, 0, 0, 0, 0, ...u16(w), ...u16(h), 0x00, minCode);
    const data = lzw(f, minCode);
    for (let i = 0; i < data.length; i += 255) {
      const chunk = data.slice(i, i + 255);
      b.push(chunk.length, ...chunk);
    }
    b.push(0x00);
  }
  b.push(0x3b);
  return Buffer.from(b);
}
