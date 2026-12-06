// Gera uma folha de contato PNG dos estados (um quadro de cada) para conferir o visual sem o Studio.
// uso: node dev/sheet.mjs <saida.png> [quadro]
import fs from 'node:fs';
import { renderFrames } from '../plugin/render.js';
import { encodePng } from '../plugin/png.js';
import { SIZE } from '../plugin/pixel.js';

const [out, fr = '3'] = process.argv.slice(2);
const base = { project: 'ULANZI', time: '2M', mode: 'auto', index: 1, total: 2, otherAttention: 0 };
const cases = [
  { status: 'working', label: 'TRABALHANDO' }, { status: 'permission', label: 'PERMISSAO', otherAttention: 1 },
  { status: 'question', label: 'PERGUNTA', mode: 'pin', index: 2, total: 3 }, { status: 'done', label: 'PRONTO' },
  { status: 'waiting', label: 'AGUARDANDO', time: '14M' }, { status: 'idle', label: 'OCIOSO' },
  { status: 'none', label: 'SEM SESSAO', project: 'CLAUDE', time: '', total: 0, index: 0 },
  { status: 'working', label: 'TRABALHANDO', project: 'ROLE.COF', time: '1H05', total: 4 },
];
const cols = 4, rows = 2, W = cols * SIZE + (cols + 1) * 8, H = rows * SIZE + (rows + 1) * 8;
const sheet = new Uint8Array(W * H * 4);
for (let i = 0; i < W * H; i++) sheet.set([34, 34, 38, 255], i * 4);
cases.forEach((c, n) => {
  const r = renderFrames({ ...base, ...c });
  const idx = r.frames[Math.min(+fr, r.frames.length - 1)];
  const ox = 8 + (n % cols) * (SIZE + 8), oy = 8 + Math.floor(n / cols) * (SIZE + 8);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) sheet.set([...r.palette[idx[y * SIZE + x]], 255], ((oy + y) * W + ox + x) * 4);
});
fs.writeFileSync(out, encodePng(W, H, sheet));
console.log('ok', out, W + 'x' + H);
