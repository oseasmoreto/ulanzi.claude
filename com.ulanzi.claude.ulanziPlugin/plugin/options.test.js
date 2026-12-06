import test from 'node:test';
import assert from 'node:assert/strict';
import { pickRequest, currentOptions, slotsFor, press, keyOrder } from './options.js';
import { makeRequest } from './protocol.js';
import { optionModel, optionKey, renderOption, toGif, wrap } from './render.js';
import { THEMES } from './art.js';

const NOW = 100_000;
const S = (id, status, project) => ({ id, project, status, since: 0, updated: NOW });
const sessions = [S('a', 'permission', 'alpha'), S('b', 'question', 'beta'), S('c', 'working', 'gamma')];
const perm = (sid, created, sug = []) => ({ ...makeRequest({ session_id: sid, tool_name: 'Bash', tool_input: { command: 'npm test' }, permission_suggestions: sug }, { now: created, waitMs: NOW + 10_000 - created, rid: `p-${sid}` }) });
const ask = (sid, created, qs) => makeRequest({ session_id: sid, tool_name: 'AskUserQuestion', tool_input: { questions: qs } }, { now: created, waitMs: NOW + 10_000 - created, rid: `q-${sid}` });
const Q1 = { question: 'Publicar?', header: 'Publicar', options: [{ label: 'Sim', description: 'x' }, { label: 'Ainda não' }] };
const Q2 = { question: 'Canal?', header: 'Canal', options: [{ label: 'Estável' }, { label: 'Beta' }, { label: 'Dev' }] };

test('pickRequest: mais antigo em automático; só o da sessão fixada quando fixada', () => {
  const reqs = [ask('b', 20, [Q1]), perm('a', 10), perm('c', 5)];
  assert.equal(pickRequest(reqs, sessions, null, NOW).rid, 'p-a');
  assert.equal(pickRequest(reqs, sessions, 'b', NOW).rid, 'q-b');
  assert.equal(pickRequest(reqs, sessions, 'c', NOW), null);
  assert.equal(pickRequest(reqs, sessions, null, NOW, new Set(['p-a'])).rid, 'q-b');
  assert.equal(pickRequest([{ ...perm('a', 1), expires: NOW - 1 }], sessions, null, NOW), null);
});

test('permissão: Sim, sugestões do Claude, Não — e "Não" sempre no último botão', () => {
  const r = perm('a', 1, [{ type: 'addDirectories', directories: ['/tmp'], destination: 'session' }, { type: 'setMode', mode: 'acceptEdits', destination: 'session' }]);
  const { options } = currentOptions(r);
  assert.deepEqual(options.map((o) => o.label), ['SIM', 'SIM + PASTA /TMP', 'SIM + AUTO EDITAR', 'NAO']);
  assert.deepEqual(slotsFor(options, 5).map((o) => o?.label ?? null), ['SIM', 'SIM + PASTA /TMP', 'SIM + AUTO EDITAR', null, 'NAO']);
  assert.deepEqual(slotsFor(options, 3).map((o) => o?.label ?? null), ['SIM', 'SIM + PASTA /TMP', 'NAO']); // poucos botões: sugestões sobram, Não continua
  assert.deepEqual(slotsFor(options, 0), []);
});

test('toque em permissão: allow, allow com sugestão, deny', () => {
  const r = perm('a', 1, [{ type: 'addDirectories', directories: ['/tmp'], destination: 'session' }]);
  const o = currentOptions(r).options;
  assert.deepEqual(press(r, null, o[0]).decision, { behavior: 'allow', suggestion: undefined });
  assert.deepEqual(press(r, null, o[1]).decision, { behavior: 'allow', suggestion: 0 });
  assert.equal(press(r, null, o[2]).decision.behavior, 'deny');
  assert.equal(press(r, null, null).decision, null);
});

test('pergunta com 2 etapas: responde uma por uma e só então decide', () => {
  const r = ask('b', 1, [Q1, Q2]);
  let c = currentOptions(r);
  assert.deepEqual(c.options.map((o) => o.label), ['Sim', 'Ainda não']); assert.deepEqual([c.step.i, c.step.total, c.step.header], [1, 2, 'Publicar']);
  let p = press(r, null, c.options[1]);
  assert.equal(p.decision, null);
  c = currentOptions(r, p.progress);
  assert.deepEqual(c.options.map((o) => o.label), ['Estável', 'Beta', 'Dev']); assert.equal(c.step.i, 2);
  p = press(r, p.progress, c.options[2]);
  assert.deepEqual(p.decision, { behavior: 'allow', answers: { 'Publicar?': 'Ainda não', 'Canal?': 'Dev' } });
});

test('ordem dos botões: linha por linha (coluna_linha)', () => {
  const ks = ['2_1', '0_0', '1_1', '4_0', '0_2'];
  assert.deepEqual([...ks].sort((a, b) => keyOrder(a) - keyOrder(b)), ['0_0', '4_0', '1_1', '2_1', '0_2']);
});

test('modelo e render do botão de opção', () => {
  const r = perm('a', 1, [{ type: 'addDirectories', directories: ['/tmp'], destination: 'session' }]);
  const o = currentOptions(r).options;
  const m = optionModel(2, o[1], { req: r, step: null });
  assert.equal(m.status, 'optallow'); assert.equal(m.slot, 2); assert.equal(m.context, 'BASH'); assert.equal(optionModel(4, null, { req: r }).context, ''); assert.ok(m.lines.every((l) => l.length <= 11));
  assert.equal(optionModel(5, o[2], { req: r }).status, 'optdeny');
  const none = optionModel(4, null, {}); assert.equal(none.status, 'optnone');
  const choice = optionModel(1, { kind: 'choice', label: 'Publicar agora', hint: '' }, { req: ask('b', 1, [Q1, Q2]), step: { i: 1, total: 2, header: 'Publicar' } });
  assert.equal(choice.status, 'optchoice'); assert.equal(choice.step, '1/2');
  for (const mm of [m, none, choice]) { const x = renderOption(mm); assert.equal(x.frames.length, THEMES[mm.status].frames); assert.equal(toGif(x).subarray(0, 6).toString(), 'GIF89a'); }
  assert.notEqual(optionKey(m), optionKey(optionModel(3, o[1], { req: r })));
});

test('wrap quebra por palavra, corta palavra longa e marca excesso', () => {
  assert.deepEqual(wrap('NPM TEST --COVERAGE', 11, 2), ['NPM TEST', '--COVERAGE']);
  assert.deepEqual(wrap('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 11, 2), ['ABCDEFGHIJK', 'LMNOPQRST..']);
  assert.ok(wrap('UM DOIS TRES QUATRO CINCO SEIS SETE', 11, 3).every((l) => l.length <= 11));
});

test('"(Recomendado)" do Claude vira dica, sem quebrar a palavra; rótulo original segue nas respostas', () => {
  const o = { kind: 'choice', label: 'Publicar (Recomendado)', hint: '' };
  const m = optionModel(1, o, { req: ask('b', 1, [Q1]), step: { i: 1, total: 1, header: 'Publicar' } });
  assert.deepEqual(m.lines, ['PUBLICAR', '', '']); assert.equal(m.hint, 'RECOMENDADO');
  assert.equal(press(ask('b', 1, [Q1]), null, o).decision.answers['Publicar?'], 'Publicar (Recomendado)');
});
