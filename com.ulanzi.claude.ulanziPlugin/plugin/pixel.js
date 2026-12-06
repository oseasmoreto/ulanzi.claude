// "Canvas" pixel art em JS puro: grade indexada 49x49 (ampliada 4x => 196x196), com fonte 3x5.
// Equivale a um canvas com fillRect para pixel art, sem módulo nativo (o Studio trava .node em uso).
export const G = 49, S = 4, SIZE = G * S;

const GLYPHS = {
  A: '.X./X.X/XXX/X.X/X.X', B: 'XX./X.X/XX./X.X/XX.', C: '.XX/X../X../X../.XX', D: 'XX./X.X/X.X/X.X/XX.',
  E: 'XXX/X../XX./X../XXX', F: 'XXX/X../XX./X../X..', G: '.XX/X../X.X/X.X/.XX', H: 'X.X/X.X/XXX/X.X/X.X',
  I: 'XXX/.X./.X./.X./XXX', J: '..X/..X/..X/X.X/.X.', K: 'X.X/X.X/XX./X.X/X.X', L: 'X../X../X../X../XXX',
  M: 'X.X/XXX/XXX/X.X/X.X', N: 'XXX/X.X/X.X/X.X/X.X', O: '.X./X.X/X.X/X.X/.X.', P: 'XX./X.X/XX./X../X..',
  Q: '.X./X.X/X.X/XX./.XX', R: 'XX./X.X/XX./X.X/X.X', S: '.XX/X../.X./..X/XX.', T: 'XXX/.X./.X./.X./.X.',
  U: 'X.X/X.X/X.X/X.X/XXX', V: 'X.X/X.X/X.X/X.X/.X.', W: 'X.X/X.X/XXX/XXX/X.X', X: 'X.X/X.X/.X./X.X/X.X',
  Y: 'X.X/X.X/.X./.X./.X.', Z: 'XXX/..X/.X./X../XXX',
  0: 'XXX/X.X/X.X/X.X/XXX', 1: '.X./XX./.X./.X./XXX', 2: 'XX./..X/.X./X../XXX', 3: 'XX./..X/.X./..X/XX.',
  4: 'X.X/X.X/XXX/..X/..X', 5: 'XXX/X../XX./..X/XX.', 6: '.XX/X../XXX/X.X/XXX', 7: 'XXX/..X/.X./.X./.X.',
  8: 'XXX/X.X/XXX/X.X/XXX', 9: 'XXX/X.X/XXX/..X/XX.',
  ' ': '.../.../.../.../...', '+': '.../.X./XXX/.X./...', '/': '..X/..X/.X./X../X..', '.': '.../.../.../.../.X.',
  '-': '.../.../XXX/.../...', _: '.../.../.../.../XXX', ':': '.../.X./.../.X./...', '!': '.X./.X./.X./.../.X.',
  '?': 'XX./..X/.X./.../.X.', '%': 'X.X/..X/.X./X../X.X', '<': '..X/.X./X../.X./..X', '>': 'X../.X./..X/.X./X..',
  '(': '.X./X../X../X../.X.', ')': '.X./..X/..X/..X/.X.', '=': '.../XXX/.../XXX/...', ',': '.../.../.../.X./X..', "'": '.X./.X./.../.../...',
  '"': 'X.X/X.X/.../.../...', '*': 'X.X/.X./XXX/.X./X.X', $: '.XX/XX./.X./.XX/XX.',
};
const FONT = Object.fromEntries(Object.entries(GLYPHS).map(([k, v]) => [k, v.split('/')]));

/** Largura em px de um texto (4 px por caractere, sem o espaço final). */
export const textWidth = (s) => Math.max(0, s.length * 4 - 1);

export class Grid {
  constructor() { this.p = new Uint8Array(G * G); }
  fill(c) { this.p.fill(c); }
  set(x, y, c) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < G && y < G) this.p[y * G + x] = c; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); }
  disc(cx, cy, r, c) { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) this.set(cx + x, cy + y, c); }
  /** align: 'l' (x = esquerda) | 'c' (x = centro) | 'r' (x = direita) */
  text(str, x, y, c, align = 'l', sc = 1) {
    const s = String(str).toUpperCase(), w = textWidth(s) * sc;
    let px = align === 'c' ? Math.round(x - w / 2) : align === 'r' ? x - w + sc : x;
    for (const ch of s) {
      (FONT[ch] || FONT[' ']).forEach((row, r) => [...row].forEach((b, k) => b === 'X' && this.rect(px + k * sc, y + r * sc, sc, sc, c)));
      px += 4 * sc;
    }
  }
  /** Sprite por strings: '.' vazio; demais chars mapeados em `map`. */
  sprite(rows, x, y, map) { rows.forEach((row, j) => [...row].forEach((ch, i) => map[ch] != null && this.set(x + i, y + j, map[ch]))); }
}

export function upscale(grid) {
  const out = new Uint8Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) { const sy = (y / S) | 0; for (let x = 0; x < SIZE; x++) out[y * SIZE + x] = grid.p[sy * G + ((x / S) | 0)]; }
  return out;
}
