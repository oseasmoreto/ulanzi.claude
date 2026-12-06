import test from 'node:test';
import assert from 'node:assert/strict';
import { pickView, nextSelection, stableOrder } from './view.js';

const NOW = 1_000_000;
const S = (id, status, project, since = 1000) => ({ id, project, status, since, updated: NOW });
const list = [S('b', 'working', 'beta'), S('a', 'permission', 'alpha'), S('c', 'done', 'gamma')];

test('automático acompanha a mais urgente', () => {
  const v = pickView(list, null, NOW);
  assert.equal(v.session.id, 'a'); assert.equal(v.mode, 'auto'); assert.equal(v.total, 3); assert.equal(v.index, 1);
});

test('escolha é por id e sobrevive à mudança de prioridades', () => {
  const pinned = pickView(list, 'b', NOW);
  assert.equal(pinned.session.id, 'b'); assert.equal(pinned.mode, 'pin'); assert.equal(pinned.index, 2);
  // 'b' passa a precisar de ação e 'a' vira working: continua em 'b', mesmo a ordem por urgência mudando
  const re = [S('b', 'permission', 'beta'), S('a', 'working', 'alpha'), S('c', 'done', 'gamma')];
  assert.equal(pickView(re, 'b', NOW).session.id, 'b');
  assert.equal(pickView(re, 'b', NOW).index, 2); // índice estável (ordem por projeto), não por urgência
});

test('sessão escolhida que sumiu volta ao automático', () => {
  const v = pickView(list, 'zzz', NOW);
  assert.equal(v.mode, 'auto'); assert.equal(v.session.id, 'a');
});

test('fixada em B, outra sessão pedindo ação aparece no selo mas não troca', () => {
  const v = pickView(list, 'b', NOW);
  assert.equal(v.session.id, 'b'); assert.equal(v.otherAttention, 1);
  assert.equal(pickView(list, null, NOW).otherAttention, 0); // automático já mostra a que pede ação
});

test('toque cicla auto → 1ª → … → auto na ordem estável', () => {
  const order = stableOrder(list).map((s) => s.id);
  assert.deepEqual(order, ['a', 'b', 'c']);
  let sel = null; const seen = [];
  for (let i = 0; i < 4; i++) { sel = nextSelection(list, sel, NOW); seen.push(sel); }
  assert.deepEqual(seen, ['a', 'b', 'c', null]);
  assert.equal(nextSelection([], null, NOW), null);
  assert.equal(nextSelection(list, 'sumiu', NOW), 'a'); // id inválido recomeça da 1ª
});

test('sem sessões', () => {
  const v = pickView([], null, NOW);
  assert.equal(v.session, null); assert.equal(v.total, 0); assert.equal(v.index, 0);
});
