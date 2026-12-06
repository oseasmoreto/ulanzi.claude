// Gera o ícone animado da subpasta do deck. uso: node dev/make-folder-icon.mjs <saida.gif> [folha.png]
import fs from 'node:fs';
import { Grid, upscale, SIZE } from '../plugin/pixel.js';
import { THEMES, paletteFor, drawFolderIcon } from '../plugin/art.js';
import { encodeGif } from '../plugin/gif.js';
import { encodePng } from '../plugin/png.js';

const [out, sheetOut] = process.argv.slice(2);
const n = THEMES.folder.frames, frames = [];
for (let f = 0; f < n; f++) { const g = new Grid(); drawFolderIcon(g, f); frames.push(upscale(g)); }
const pal = paletteFor('folder');
fs.writeFileSync(out, encodeGif(SIZE, SIZE, pal, frames, 120));
if (sheetOut) { // folha com 4 quadros para conferir
  const pick = [0, 4, 8, 11], W = 4 * SIZE + 5 * 8, H = SIZE + 16, s = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) s.set([34, 34, 38, 255], i * 4);
  pick.forEach((fi, k) => { for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) s.set([...pal[frames[fi][y * SIZE + x]], 255], ((8 + y) * W + 8 + k * (SIZE + 8) + x) * 4); });
  fs.writeFileSync(sheetOut, encodePng(W, H, s));
}
console.log('ok', out, n + ' quadros');
