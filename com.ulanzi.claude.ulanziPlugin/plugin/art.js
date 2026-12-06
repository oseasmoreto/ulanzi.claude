// Arte pixel do botão: o "burst" do Claude animado + selos de estado.
import { Grid, G } from './pixel.js';

// Índices de paleta
export const C = { BG1: 0, BG2: 1, BG3: 2, O: 3, OHI: 4, OLO: 5, WHITE: 6, GRAY: 7, ACC: 8, ACCHI: 9, DARK: 10, DIM: 11, DIMHI: 12, RED: 13 };

export const THEMES = {
  permission: { bg: [[34, 8, 8], [48, 12, 12], [74, 18, 18]], acc: [255, 69, 58], frames: 8 },
  question:   { bg: [[32, 21, 6], [45, 30, 8], [68, 44, 12]], acc: [255, 159, 10], frames: 12 },
  done:       { bg: [[7, 27, 14], [10, 38, 19], [16, 56, 28]], acc: [52, 199, 89], frames: 16 },
  waiting:    { bg: [[28, 26, 6], [39, 36, 8], [58, 52, 12]], acc: [255, 214, 10], frames: 16 },
  working:    { bg: [[11, 17, 33], [15, 23, 46], [22, 34, 66]], acc: [10, 132, 255], frames: 12 },
  optallow:   { bg: [[7, 27, 14], [10, 38, 19], [16, 56, 28]], acc: [52, 199, 89], frames: 8 },
  optdeny:    { bg: [[34, 8, 8], [48, 12, 12], [74, 18, 18]], acc: [255, 69, 58], frames: 8 },
  optchoice:  { bg: [[11, 17, 33], [15, 23, 46], [22, 34, 66]], acc: [10, 132, 255], frames: 8 },
  metok:      { bg: [[11, 17, 33], [15, 23, 46], [22, 34, 66]], acc: [10, 132, 255], frames: 1 },
  metwarn:    { bg: [[32, 21, 6], [45, 30, 8], [68, 44, 12]], acc: [255, 159, 10], frames: 1 },
  metbad:     { bg: [[34, 8, 8], [48, 12, 12], [74, 18, 18]], acc: [255, 69, 58], frames: 1 },
  metnone:    { bg: [[16, 16, 18], [22, 22, 25], [31, 31, 35]], acc: [120, 120, 128], frames: 1 },
  focus:      { bg: [[36, 25, 21], [45, 31, 26], [58, 40, 33]], acc: [217, 119, 87], frames: 16 },
  optnone:    { bg: [[16, 16, 18], [22, 22, 25], [31, 31, 35]], acc: [120, 120, 128], frames: 1 },
  folder:     { bg: [[36, 25, 21], [45, 31, 26], [58, 40, 33]], acc: [217, 119, 87], frames: 16 },
  idle:       { bg: [[16, 16, 18], [22, 22, 25], [31, 31, 35]], acc: [120, 120, 128], frames: 1 },
  none:       { bg: [[12, 12, 13], [17, 17, 19], [25, 25, 28]], acc: [99, 99, 102], frames: 1 },
};

export function paletteFor(status) {
  const t = THEMES[status] ?? THEMES.none;
  const hi = t.acc.map((v) => Math.min(255, v + 70));
  return [...t.bg, [217, 119, 87], [244, 168, 138], [150, 74, 52], [244, 244, 246], [150, 150, 160], t.acc, hi, [10, 10, 12],
    [104, 76, 66], [138, 108, 96], [255, 59, 48]];
}

// Mascote do Claude Code (11x9 unidades, cada unidade = 3 px): corpo, braços de 1 un., olhos 1x2, 4 pernas.
// Medido do print do usuário: pernas nas colunas 1,3,7,9; braços nas linhas 2-3; cor #D47159.
const U = 3;

/**
 * @param o dx,dy  deslocamento em px | arms [yEsq,yDir] = linha do topo de cada braço (0..5)
 *   legs [esq,dir] = linhas de perna (0..2) | eyes 'open'|'left'|'right'|'up'|'squint'|'closed' | dim
 */
function mascot(g, { ox = 6, oy = 4, dx = 0, dy = 0, arms = [2, 2], legs = [2, 2], eyes = 'open', dim = false } = {}) {
  const body = dim ? C.DIM : C.O, ink = C.DARK;
  const cell = (c, r, col) => g.rect(ox + dx + c * U, oy + dy + r * U, U, U, col);
  for (let r = 0; r < 7; r++) for (let c = 1; c <= 9; c++) cell(c, r, body);
  for (let k = 0; k < 2; k++) { cell(k ? 10 : 0, arms[k], body); cell(k ? 10 : 0, arms[k] + 1, body); }
  for (const [cols, n] of [[[1, 3], legs[0]], [[7, 9], legs[1]]]) for (const c of cols) for (let r = 0; r < n; r++) cell(c, 7 + r, body);
  const E = { open: [[2, 2], [2, 3], [8, 2], [8, 3]], left: [[1, 2], [1, 3], [7, 2], [7, 3]], right: [[3, 2], [3, 3], [9, 2], [9, 3]],
    up: [[2, 1], [2, 2], [8, 1], [8, 2]], squint: [[2, 3], [8, 3]], closed: [] }[eyes] ?? [];
  for (const [c, r] of E) cell(c, r, ink);
  if (eyes === 'closed') { cell(2, 3, ink); cell(8, 3, ink); } // olho fechado = traço
}

function shadow(g, w = 24) { g.rect(Math.round(22 - w / 2), 32, w, 2, C.BG3); }

const CHECK = ['......X', '.....XX', 'X...XX.', 'XX.XX..', '.XXX...', '..X....'];
function badge(g, kind, x, y, blinkOn = true) {
  if (!blinkOn) return;
  const col = kind === 'permission' ? C.RED : C.ACC;
  g.disc(x, y, 6, C.DARK); g.disc(x, y, 5, col);
  if (kind === 'permission') g.text('!', x - 1, y - 2, C.WHITE);
  else if (kind === 'question') g.text('?', x - 1, y - 2, C.DARK);
  else if (kind === 'done') g.sprite(CHECK, x - 3, y - 2, { X: C.WHITE });
}

function background(g, f, flash = false) {
  g.fill(flash ? C.BG2 : C.BG1);
  for (let y = 0; y < G; y += 2) g.rect(0, y, G, 1, flash ? C.BG3 : C.BG2); // linhas de varredura
}

const TAU = Math.PI * 2;
const blink = (f, at) => (at.includes(f) ? 'closed' : 'open');

/** Quadro f (0..frames-1) do mascote animado por estado. */
export function drawLogo(g, status, f) {
  const n = (THEMES[status] ?? THEMES.none).frames;
  switch (status) {
    case 'working': { // anda no lugar (pernas alternam), braços "digitam", pisca
      background(g, f);
      const a = ((f >> 1) & 1) === 0, t = f & 1;
      shadow(g);
      mascot(g, { dy: a ? 0 : -1, legs: a ? [2, 1] : [1, 2], arms: [2 + t, 3 - t], eyes: f === 9 ? 'closed' : 'right' });
      break;
    }
    case 'waiting': { // respira, olha para os lados, pisca
      background(g, f);
      shadow(g);
      const look = f < 4 ? 'open' : f < 8 ? 'left' : f < 12 ? 'right' : 'open';
      mascot(g, { dy: f % 16 < 8 ? 0 : 1, eyes: f === 14 || f === 15 ? 'closed' : look });
      break;
    }
    case 'done': { // pulinho de comemoração, braços para cima, olhos felizes, faíscas
      background(g, f);
      const hop = [0, -2, -3, -3, -2, 0, 0, 0][f % 8], up = hop < 0;
      shadow(g, up ? 16 : 24);
      mascot(g, { dy: hop, arms: up ? [0, 0] : [2, 2], eyes: up ? 'squint' : 'open', legs: up ? [1, 1] : [2, 2] });
      for (const [sx, sy, off] of [[3, 7, 0], [43, 9, 5], [41, 26, 9], [3, 24, 13]]) {
        const t = (f + off) % 16;
        if (t < 4) { g.set(sx, sy, C.WHITE); if (t === 1 || t === 2) { g.set(sx - 1, sy, C.ACCHI); g.set(sx + 1, sy, C.ACCHI); g.set(sx, sy - 1, C.ACCHI); g.set(sx, sy + 1, C.ACCHI); } }
      }
      if (f >= 3) badge(g, 'done', 42, 23);
      break;
    }
    case 'permission': { // alerta: treme, braços para cima acenando, olhos arregalados
      const on = (f >> 1) % 2 === 0;
      background(g, f, on);
      shadow(g);
      mascot(g, { dx: on ? -1 : 1, arms: f % 2 ? [0, 1] : [1, 0], eyes: 'open' });
      badge(g, 'permission', 42, 23, on || f % 2 === 0);
      break;
    }
    case 'question': { // coça a cabeça (um braço para cima), olha para cima, balança
      background(g, f);
      shadow(g);
      mascot(g, { dy: Math.round(1.5 * Math.sin(TAU * f / n)), arms: [2, f % 6 < 3 ? 0 : 1], eyes: 'up' });
      badge(g, 'question', 42, 23 - Math.round(1.2 * Math.abs(Math.sin(TAU * f / n))));
      break;
    }
    default: // idle / none: apagado, olhos fechados, parado
      background(g, f);
      shadow(g);
      mascot(g, { dim: true, eyes: 'closed' });
  }
}

/** Botão de opção. m: { status:'optallow'|'optdeny'|'optchoice'|'optnone', slot, lines[3], hint, context, step } */
export function drawOption(g, f, m) {
  const pending = m.status !== 'optnone';
  const pulse = pending && f % 8 < 4;
  background(g, f, false);
  if (pending) {
    const col = pulse ? C.ACCHI : C.ACC;
    g.rect(0, 0, 49, 2, col); g.rect(0, 47, 49, 2, col); g.rect(0, 0, 2, 49, col); g.rect(47, 0, 2, 49, col);
  }
  if (m.context) g.text(m.context, 4, 3, C.GRAY);
  if (m.step) g.text(m.step, 45, 3, C.ACCHI, 'r');
  g.text(String(m.slot), 24, 9, pending ? C.ACCHI : C.DIM, 'c', 3); // número grande da opção
  m.lines.forEach((t, i) => g.text(t, 24, 25 + i * 6, C.WHITE, 'c'));
  if (m.hint) g.text(m.hint, 24, 42, C.ACC, 'c');
}

/** Botão de métrica: rótulo, valor grande, barra de progresso e subtexto. m = metricModel(). */
export function drawMetric(g, f, m) {
  background(g, f, false);
  const dim = m.stale; // dado velho: valor esmaecido
  g.text(m.label, 24, 3, C.GRAY, 'c');
  const w = (m.value.length * 4 - 1) * 3, sc = w <= 47 ? 3 : 2;
  g.text(m.value, 24, sc === 3 ? 11 : 14, m.level === 'none' || dim ? C.GRAY : C.WHITE, 'c', sc);
  if (m.pct != null) { // barra 41 px: contorno + preenchimento
    g.rect(4, 31, 41, 5, C.DIM);
    g.rect(5, 32, 39, 3, C.DARK);
    g.rect(5, 32, Math.round(39 * m.pct / 100), 3, dim ? C.DIMHI : C.ACCHI);
  }
  const sub = dim ? 'DADO ANTIGO' : m.sub; // sem statusline há muito tempo
  if (sub) g.text(sub.slice(0, 12), 24, 40, m.level === 'none' || dim ? C.GRAY : C.ACC, 'c');
}

/** Botão "Focar terminal": mascote espiando de uma janelinha; pisca ao tocar (ok=true/false mostra o resultado). */
export function drawFocus(g, f, m = {}) {
  background(g, f);
  shadow(g, 26);
  mascot(g, { ox: 8, oy: 3, dy: f % 8 < 4 ? 0 : -1, arms: [2, 2], eyes: f === 11 ? 'closed' : 'open' });
  g.text(m.note || 'FOCAR', 24, 36, m.note ? C.RED : C.ACCHI, 'c');
  g.text('TERMINAL', 24, 42, C.GRAY, 'c');
}

/** Ícone da subpasta "Claude Code": mascote acenando e piscando, com o nome embaixo. */
export function drawFolderIcon(g, f) {
  background(g, f);
  shadow(g, 26);
  const t = f % 8 < 4;
  mascot(g, { ox: 8, oy: 3, dy: f % 8 < 4 ? 0 : -1, arms: [2, t ? 0 : 1], eyes: f === 11 ? 'closed' : 'open' });
  g.text('CLAUDE', 24, 36, C.ACCHI, 'c');
  g.text('CODE', 24, 42, C.GRAY, 'c');
}

export { Grid };
