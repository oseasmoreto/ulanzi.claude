// Renderização do botão: grade pixel → quadros indexados 196x196 → GIF (preferido) ou PNG por quadro.
import { Grid, G, S, SIZE, upscale } from './pixel.js';
import { C, THEMES, paletteFor, drawLogo, drawOption, drawMetric, drawFocus } from './art.js';
import { fmtShort } from './protocol.js';
import { encodeGif } from './gif.js';
import { encodePng } from './png.js';

export const DELAY = 100;
export const LABELS = {
  permission: 'PERMISSAO', question: 'PERGUNTA', done: 'PRONTO', waiting: 'AGUARDANDO',
  working: 'TRABALHANDO', idle: 'OCIOSO', none: 'SEM SESSAO',
};

const clean = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

/** Dados visíveis do botão (a chave de cache nasce daqui). */
export function viewModel(view, now = Date.now()) {
  const s = view.session;
  const status = s ? s.status : 'none';
  return {
    status, label: LABELS[status],
    project: s ? clean(s.project).slice(0, 7) : 'CLAUDE',
    time: s ? fmtShort(now - s.since) : '',
    mode: view.mode, index: view.index, total: view.total, otherAttention: view.otherAttention,
  };
}

export const cacheKey = (m) => [m.status, m.project, m.time, m.mode, m.index, m.total, m.otherAttention].join('|');

function drawHud(g, m) {
  // topo: modo (AUTO ou n/total) à esquerda; sessões que também pedem ação à direita
  g.text(m.mode === 'auto' ? (m.total > 1 ? `AUTO ${m.total}` : 'AUTO') : `${m.index}/${m.total}`, 1, 1, m.mode === 'auto' ? C.GRAY : C.ACCHI);
  if (m.otherAttention > 0) {
    const t = `!${m.otherAttention}`, w = t.length * 4 + 1;
    g.rect(G - w - 1, 0, w + 1, 7, C.RED); g.text(t, G - w + 1, 1, C.WHITE);
  }
  g.text(m.label, 24, 34, m.status === 'none' || m.status === 'idle' ? C.GRAY : C.ACCHI, 'c');
  const room = 12 - (m.time ? m.time.length + 1 : 0); // cabe em 47 px
  g.text(`${m.project.slice(0, room)} ${m.time}`.trim(), 24, 42, C.WHITE, 'c');
}

/** @returns { key, palette, frames: Uint8Array[] (indexados 196x196), delay } */
export function renderFrames(m) {
  const n = (THEMES[m.status] ?? THEMES.none).frames;
  const frames = [];
  for (let f = 0; f < n; f++) {
    const g = new Grid();
    drawLogo(g, m.status, f);
    drawHud(g, m);
    frames.push(upscale(g));
  }
  return { key: cacheKey(m), palette: paletteFor(m.status), frames, delay: DELAY, pngs: [] };
}

export const toGif = (r) => encodeGif(SIZE, SIZE, r.palette, r.frames, r.delay);
export const toGifB64 = (r) => toGif(r).toString('base64');
export const toGifUri = (r) => `data:image/gif;base64,${toGifB64(r)}`;

export function framePng(r, i) {
  if (!r.pngs[i]) {
    const idx = r.frames[i], rgba = new Uint8Array(SIZE * SIZE * 4);
    for (let n = 0; n < idx.length; n++) rgba.set([...r.palette[idx[n]], 255], n * 4);
    r.pngs[i] = encodePng(SIZE, SIZE, rgba).toString('base64');
  }
  return r.pngs[i];
}

// ---- Botões de opção ---------------------------------------------------------------------------
const SAFE = /[A-Z0-9 +/.\-_:!?%<>()=,'"*$]/;
/** Texto compatível com a fonte 3x5: sem acento, maiúsculo, caractere desconhecido vira espaço. */
const flat = (s) => [...clean(s)].map((c) => (SAFE.test(c) ? c : ' ')).join('').replace(/\s+/g, ' ').trim();

/** Quebra por palavra em `n` linhas de até `w` caracteres; palavra longa é cortada; o excesso vira '..'. */
export function wrap(text, w, n) {
  const lines = []; let cur = '';
  for (let word of text.split(' ').filter(Boolean)) {
    while (word.length > w) { if (cur) { lines.push(cur); cur = ''; } lines.push(word.slice(0, w)); word = word.slice(w); }
    if (!cur) cur = word; else if ((cur + ' ' + word).length <= w) cur += ' ' + word; else { lines.push(cur); cur = word; }
  }
  if (cur) lines.push(cur);
  const out = lines.slice(0, n);
  if (lines.length > n) out[n - 1] = out[n - 1].slice(0, w - 2) + '..';
  while (out.length < n) out.push('');
  return out;
}

/**
 * Modelo do botão de opção.
 * slot: nº (1..N) do botão na ordem do deck | option: opção atribuída (ou null) | ctx: { req, step }
 */
export function optionModel(slot, option, ctx = {}) {
  const status = !option ? 'optnone' : option.kind === 'deny' ? 'optdeny' : option.kind === 'allow' ? 'optallow' : 'optchoice';
  const REC = /\s*\((recomendad[oa]|recommended)\)\s*$/i; // marca do Claude: vira dica, não quebra o rótulo
  const recommended = !!option && REC.test(option.label);
  const lines = option ? wrap(flat(option.label.replace(REC, '')), 11, 3) : ['', '', ''];
  const req = ctx.req, step = ctx.step;
  const multi = !!step && step.total > 1;
  return {
    status, slot, lines, hint: option ? flat(recommended ? 'RECOMENDADO' : option.hint).slice(0, 11) : '',
    context: req && option ? flat(step?.header || req.tool || '').slice(0, multi ? 7 : 8) : '',
    step: multi && option ? `${step.i}/${step.total}` : '', rid: req?.rid ?? '',
  };
}

export const optionKey = (m) => ['O', m.status, m.slot, m.rid, m.lines.join('~'), m.hint, m.context, m.step].join('|');

export function renderFocus(note = '') {
  const frames = [];
  for (let f = 0; f < THEMES.focus.frames; f++) { const g = new Grid(); drawFocus(g, f, { note }); frames.push(upscale(g)); }
  return { key: `F|${note}`, palette: paletteFor('focus'), frames, delay: DELAY, pngs: [] };
}

export const metricKey = (m) => ['M', m.kind, m.label, m.value, m.pct, m.sub, m.level, m.stale].join('|');

export function renderMetric(m) {
  const status = `met${m.level}`;
  const g = new Grid(); drawMetric(g, 0, m);
  return { key: metricKey(m), palette: paletteFor(status), frames: [upscale(g)], delay: DELAY, pngs: [] };
}

export function renderOption(m) {
  const n = (THEMES[m.status] ?? THEMES.optnone).frames, frames = [];
  for (let f = 0; f < n; f++) { const g = new Grid(); drawOption(g, f, m); frames.push(upscale(g)); }
  return { key: optionKey(m), palette: paletteFor(m.status), frames, delay: DELAY, pngs: [] };
}
