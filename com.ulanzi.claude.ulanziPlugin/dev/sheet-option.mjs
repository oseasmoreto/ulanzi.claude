// Folha de contato dos botões de opção (5 botões) para um pedido de permissão e uma pergunta.
import fs from 'node:fs';
import { optionModel, renderOption } from '../plugin/render.js';
import { currentOptions, slotsFor } from '../plugin/options.js';
import { makeRequest } from '../plugin/protocol.js';
import { encodePng } from '../plugin/png.js';
import { SIZE } from '../plugin/pixel.js';

const [out, fr = '2'] = process.argv.slice(2);
const perm = makeRequest({ session_id: 'abcdefgh', tool_name: 'Bash', tool_input: { command: 'npm test --coverage' }, permission_suggestions: [
  { type: 'addDirectories', directories: ['/tmp'], destination: 'session' }, { type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
const ask = makeRequest({ session_id: 'abcdefgh', tool_name: 'AskUserQuestion', tool_input: { questions: [
  { question: 'Publicar?', header: 'Publicar', options: [{ label: 'Publicar (Recomendado)' }, { label: 'Ainda não' }, { label: 'Revisar as falas antes' }] }, { question: 'Canal?', header: 'Canal', options: [{ label: 'Beta' }] }] } });
const rows = [[perm, null], [ask, { qi: 0, answers: {} }], [null, null]];
const W = 5 * SIZE + 6 * 8, H = rows.length * SIZE + (rows.length + 1) * 8, sheet = new Uint8Array(W * H * 4);
for (let i = 0; i < W * H; i++) sheet.set([34, 34, 38, 255], i * 4);
rows.forEach(([req, prog], r) => {
  const { options, step } = currentOptions(req, prog);
  slotsFor(options, 5).forEach((o, n) => {
    const x = renderOption(optionModel(n + 1, o, { req, step })), idx = x.frames[Math.min(+fr, x.frames.length - 1)];
    const ox = 8 + n * (SIZE + 8), oy = 8 + r * (SIZE + 8);
    for (let y = 0; y < SIZE; y++) for (let xx = 0; xx < SIZE; xx++) sheet.set([...x.palette[idx[y * SIZE + xx]], 255], ((oy + y) * W + ox + xx) * 4);
  });
});
fs.writeFileSync(out, encodePng(W, H, sheet));
