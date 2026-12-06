import test from 'node:test';
import assert from 'node:assert/strict';
import { viewModel, cacheKey, renderFrames, toGif, toGifB64, toGifUri, framePng, LABELS } from './render.js';
import { THEMES } from './art.js';
import { SIZE, textWidth } from './pixel.js';
import { pickView } from './view.js';

const NOW = 10 * 60_000;
const S = (status, project = 'ulanzi', since = 0) => ({ id: project + status, project, status, since, updated: NOW });
const vmOf = (sessions, sel = null) => viewModel(pickView(sessions, sel, NOW), NOW);

test('todo estado gera o nº de quadros do tema, com GIF89a válido', () => {
  for (const st of Object.keys(THEMES)) {
    const r = renderFrames(vmOf(st === 'none' ? [] : [S(st)]));
    assert.equal(r.frames.length, THEMES[st].frames, st);
    assert.ok(r.frames.every((f) => f.length === SIZE * SIZE));
    const g = toGif(r);
    assert.equal(g.subarray(0, 6).toString(), 'GIF89a'); assert.equal(g.at(-1), 0x3b);
    assert.equal(g.readUInt16LE(6), SIZE);
    // um bloco de controle gráfico (0x21 0xF9) por quadro
    let n = 0; for (let i = 0; i < g.length - 1; i++) if (g[i] === 0x21 && g[i + 1] === 0xf9) n++;
    assert.ok(n >= THEMES[st].frames, `${st}: ${n} blocos`);
  }
});

test('estados que animam têm quadros diferentes; ocioso é estático', () => {
  for (const st of ['working', 'waiting', 'done', 'permission', 'question']) {
    const r = renderFrames(vmOf([S(st)]));
    assert.ok(r.frames.some((f, i) => i && Buffer.compare(Buffer.from(f), Buffer.from(r.frames[0])) !== 0), st);
  }
  assert.equal(renderFrames(vmOf([S('idle')])).frames.length, 1);
});

test('chave de cache só muda com o conteúdo visível (evita reiniciar o GIF)', () => {
  const a = cacheKey(vmOf([S('working', 'ulanzi', NOW - 61_000)]));
  const b = cacheKey(vmOf([S('working', 'ulanzi', NOW - 90_000)])); // ainda "1M"
  const c = cacheKey(vmOf([S('working', 'ulanzi', NOW - 130_000)])); // "2M"
  assert.equal(a, b); assert.notEqual(a, c);
  assert.notEqual(a, cacheKey(vmOf([S('working', 'ulanzi', NOW - 61_000), S('permission', 'x')], 'ulanziworking')));
});

test('viewModel: textos sem acento e cabendo na largura', () => {
  const m = vmOf([S('working', 'Ação-longa-demais', 0)]);
  assert.ok(/^[A-Z0-9 .\-_<>/]*$/.test(m.project)); assert.ok(m.project.length <= 7);
  for (const l of Object.values(LABELS)) assert.ok(textWidth(l) <= 48, l);
  assert.ok(textWidth(`${m.project} ${m.time}`) <= 49);
});

test('saídas: base64 puro, data URI e PNG por quadro', () => {
  const r = renderFrames(vmOf([S('done')]));
  assert.equal(Buffer.from(toGifB64(r), 'base64').subarray(0, 6).toString(), 'GIF89a');
  assert.ok(toGifUri(r).startsWith('data:image/gif;base64,'));
  assert.equal(Buffer.from(framePng(r, 0), 'base64').subarray(1, 4).toString(), 'PNG');
});
