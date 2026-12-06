import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extract, line } from './cu-status.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, 'cu-status.js');
const payload = {
  session_id: 'abc', model: { display_name: 'Sonnet 5.5' }, cost: { total_cost_usd: 8.99 },
  context_window: { used_percentage: 26 }, rate_limits: { five_hour: { used_percentage: 2, resets_at: 1800000000 }, seven_day: { used_percentage: 13, resets_at: 1800500000 } },
};

test('extract: pega só o que importa e tolera campos ausentes', () => {
  const x = extract(payload, 5);
  assert.deepEqual(x.metrics, { id: 'abc', updated: 5, ctx: 26, cost: 8.99, model: 'Sonnet 5.5', name: null });
  assert.equal(x.usage.five_hour.used_percentage, 2);
  const y = extract({ session_id: 'abc' }, 5); // assinante sem rate_limits ainda
  assert.equal(y.usage, null); assert.equal(y.metrics.ctx, null);
  assert.deepEqual(extract({}, 5), { usage: null, metrics: null });
  assert.equal(line(payload, x), 'Sonnet 5.5 · ctx 26% · 5h 2% · 7d 13%');
});

function run(dir, input, env = {}) {
  return spawnSync(process.execPath, [SCRIPT], { input, env: { ...process.env, CU_DIR: dir, ...env }, encoding: 'utf8' });
}

test('script grava usage.json e metrics/<sessão>.json e imprime a linha', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cus-'));
  const r = run(dir, JSON.stringify(payload));
  assert.equal(r.status, 0);
  assert.match(r.stdout, /ctx 26%/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'usage.json'), 'utf8')).seven_day.used_percentage, 13);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'metrics', 'abc.json'), 'utf8')).cost, 8.99);
});

test('nunca falha: stdin inválido, vazio ou diretório impossível', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cus-'));
  assert.equal(run(dir, 'isto não é json').status, 0);
  assert.equal(run(dir, '').status, 0);
  const file = path.join(dir, 'arquivo'); fs.writeFileSync(file, 'x'); // canal "dentro" de um arquivo comum: ENOTDIR
  assert.equal(run(path.join(file, 'canal'), JSON.stringify(payload)).status, 0);
});

test('encadeia a statusline anterior (prev-statusline.txt) e mostra a saída dela', () => {
  const b = fs.mkdtempSync(path.join(os.tmpdir(), 'cub-')), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cus-'));
  fs.copyFileSync(SCRIPT, path.join(b, 'cu-status.js'));
  fs.writeFileSync(path.join(b, 'package.json'), '{"type":"module"}');
  fs.writeFileSync(path.join(b, 'prev-statusline.txt'), `node -e "process.stdin.on('data',d=>process.stdout.write('PREV:'+JSON.parse(d).session_id))"`);
  const r = spawnSync(process.execPath, [path.join(b, 'cu-status.js')], { input: JSON.stringify(payload), env: { ...process.env, CU_DIR: dir }, encoding: 'utf8', timeout: 8000 });
  assert.equal(r.stdout, 'PREV:abc');
  assert.ok(fs.existsSync(path.join(dir, 'metrics', 'abc.json'))); // grava as métricas mesmo encadeando
});
