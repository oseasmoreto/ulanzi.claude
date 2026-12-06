import test from 'node:test';
import assert from 'node:assert/strict';
import { metricModel, fmtReset, levelOf } from './metrics.js';

const now = 1_800_000_000_000, at = (h) => Math.floor(now / 1000) + h * 3600;
const usage = (a, b, upd = now) => ({ updated: upd, five_hour: { used_percentage: a, resets_at: at(2.1) }, seven_day: { used_percentage: b, resets_at: at(80) } });

test('limites: valor, barra, reset e nível por limiar', () => {
  const m = metricModel('five', usage(72.4, 13), null, now);
  assert.deepEqual([m.value, m.pct, m.sub, m.level], ['72%', 72.4, 'RESET 2H06', 'warn']);
  assert.equal(metricModel('five', usage(95, 1), null, now).level, 'bad');
  assert.equal(metricModel('five', usage(2, 1), null, now).level, 'ok');
  assert.equal(metricModel('seven', usage(2, 13), null, now).sub, 'RESET 3D8H');
});

test('sem dados / janela já renovada / dado velho', () => {
  assert.equal(metricModel('five', null, null, now).value, '--');
  assert.equal(metricModel('seven', { updated: now, five_hour: null, seven_day: null }, null, now).sub, 'SEM DADOS');
  const old = { updated: now, five_hour: { used_percentage: 50, resets_at: at(-1) }, seven_day: null };
  assert.deepEqual([metricModel('five', old, null, now).value, metricModel('five', old, null, now).sub], ['0%', 'RENOVOU']);
  assert.equal(metricModel('five', usage(10, 1, now - 20 * 60_000), null, now).stale, true);
});

test('contexto e custo seguem a sessão', () => {
  const sm = { updated: now, ctx: 26, cost: 8.995, model: 'Sonnet 5.5' };
  const c = metricModel('context', null, sm, now);
  assert.deepEqual([c.value, c.sub, c.level], ['26%', 'SONNET 5.5', 'ok']);
  assert.equal(metricModel('context', null, { ...sm, ctx: 95 }, now).level, 'bad');
  assert.equal(metricModel('cost', null, sm, now).value, '$8.99');
  assert.equal(metricModel('cost', null, { ...sm, cost: 123.4 }, now).value, '$123');
  assert.equal(metricModel('cost', null, { ...sm, cost: 12.34 }, now).value, '$12.3');
  assert.equal(metricModel('cost', null, null, now).sub, 'SEM SESSAO');
  assert.equal(metricModel('cost', null, { ...sm, updated: now - 3_600_000 }, now).stale, true);
});

test('fmtReset e levelOf', () => {
  assert.deepEqual([fmtReset(45 * 60_000), fmtReset(125 * 60_000), fmtReset(100 * 3600_000)], ['45M', '2H05', '4D4H']);
  assert.deepEqual([levelOf(null), levelOf(69), levelOf(70), levelOf(90)], ['none', 'ok', 'warn', 'bad']);
});
