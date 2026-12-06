import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cu-hook.js');
const fire = (dir, payload) => spawnSync(process.execPath, [HOOK], { input: JSON.stringify(payload), env: { ...process.env, CU_DIR: dir, CU_WAIT_MS: '0' } }); // 0 = não espera o botão
const read = (dir, id) => JSON.parse(fs.readFileSync(path.join(dir, 'sessions', `${id}.json`), 'utf8'));

test('bridge grava, atualiza e remove a sessão; ignora lixo sem falhar', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-'));
  const base = { session_id: 'abc', cwd: '/x/proj', workspace: { project_dir: '/x/proj' } };
  assert.equal(fire(dir, { ...base, hook_event_name: 'UserPromptSubmit' }).status, 0);
  assert.equal(read(dir, 'abc').status, 'working');
  fire(dir, { ...base, hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'ls' } });
  assert.equal(read(dir, 'abc').status, 'permission');
  assert.equal(spawnSync(process.execPath, [HOOK], { input: 'não-json', env: { ...process.env, CU_DIR: dir } }).status, 0);
  fire(dir, { ...base, hook_event_name: 'SessionEnd' });
  assert.equal(fs.existsSync(path.join(dir, 'sessions', 'abc.json')), false);
});

test('hook não varre o canal (uma leitura, uma escrita)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-'));
  fs.mkdirSync(path.join(dir, 'sessions'));
  fs.writeFileSync(path.join(dir, 'sessions', 'dead.json'), JSON.stringify({ id: 'dead', pid: 2147483000, status: 'idle', since: 0, updated: Date.now() }));
  fire(dir, { session_id: 'live', hook_event_name: 'SessionStart', cwd: '/x/y' });
  assert.equal(fs.existsSync(path.join(dir, 'sessions', 'dead.json')), true);
  assert.equal(fs.existsSync(path.join(dir, 'sessions', 'live.json')), true);
});

import { spawn } from 'node:child_process';
import { writeDecision } from '../com.ulanzi.claude.ulanziPlugin/plugin/channel.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function fireAsync(dir, payload, env = {}) {
  const p = spawn(process.execPath, [HOOK], { env: { ...process.env, CU_DIR: dir, ...env } });
  let out = ''; p.stdout.on('data', (d) => (out += d));
  p.stdin.end(JSON.stringify(payload));
  return new Promise((res) => p.on('close', (code) => res({ code, out })));
}
const perm = (extra = {}) => ({ session_id: 'sess1234', hook_event_name: 'PermissionRequest', cwd: '/x/p', tool_name: 'Bash', tool_input: { command: 'npm test' }, ...extra });

test('PermissionRequest: publica o pedido, espera o botão e responde allow', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-'));
  const run = fireAsync(dir, perm(), { CU_WAIT_MS: '5000' });
  const rdir = path.join(dir, 'requests');
  let req; for (let i = 0; i < 50 && !req; i++) { await sleep(50); try { req = JSON.parse(fs.readFileSync(path.join(rdir, fs.readdirSync(rdir)[0]), 'utf8')); } catch {} }
  assert.equal(req.tool, 'Bash'); assert.equal(req.summary, 'npm test'); assert.equal(read(dir, 'sess1234').status, 'permission');
  fs.mkdirSync(path.join(dir, 'decisions'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'decisions', `${req.rid}.json`), JSON.stringify({ behavior: 'allow' }));
  const r = await run;
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(r.out), { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } } });
  assert.deepEqual([fs.readdirSync(rdir).length, fs.readdirSync(path.join(dir, 'decisions')).length], [0, 0]); // limpou
});

test('PermissionRequest: deny leva mensagem; timeout sai sem decisão e limpa o pedido', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-'));
  const run = fireAsync(dir, perm(), { CU_WAIT_MS: '5000' });
  const rdir = path.join(dir, 'requests'); let f;
  for (let i = 0; i < 50 && !f; i++) { await sleep(50); try { f = fs.readdirSync(rdir)[0]; } catch {} }
  fs.mkdirSync(path.join(dir, 'decisions'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'decisions', f), JSON.stringify({ behavior: 'deny' }));
  const d = JSON.parse((await run).out).hookSpecificOutput.decision;
  assert.equal(d.behavior, 'deny'); assert.ok(d.message);

  const t0 = Date.now(), r = await fireAsync(dir, perm(), { CU_WAIT_MS: '400' });
  assert.equal(r.out, ''); assert.equal(r.code, 0); assert.ok(Date.now() - t0 >= 400);
  assert.equal(fs.readdirSync(rdir).length, 0);
});

test('AskUserQuestion publica as perguntas e responde com updatedInput.answers', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-'));
  const input = { questions: [{ question: 'Publicar?', header: 'Pub', options: [{ label: 'Sim', description: 'd' }, { label: 'Não' }] }] };
  const run = fireAsync(dir, perm({ tool_name: 'AskUserQuestion', tool_input: input }), { CU_WAIT_MS: '5000' });
  const rdir = path.join(dir, 'requests'); let req;
  for (let i = 0; i < 50 && !req; i++) { await sleep(50); try { req = JSON.parse(fs.readFileSync(path.join(rdir, fs.readdirSync(rdir)[0]), 'utf8')); } catch {} }
  assert.equal(req.kind, 'question'); assert.equal(req.questions[0].options[1].label, 'Não'); assert.equal(read(dir, 'sess1234').status, 'question');
  fs.mkdirSync(path.join(dir, 'decisions'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'decisions', `${req.rid}.json`), JSON.stringify({ behavior: 'allow', answers: { 'Publicar?': 'Sim' } }));
  const d = JSON.parse((await run).out).hookSpecificOutput.decision;
  assert.deepEqual(d, { behavior: 'allow', updatedInput: { ...input, answers: { 'Publicar?': 'Sim' } } });
});

test('permissão com sugestão: o hook devolve updatedPermissions só da sugestão escolhida', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-'));
  const sug = [{ type: 'addDirectories', directories: ['/tmp'], destination: 'session' }];
  const run = fireAsync(dir, perm({ permission_suggestions: sug }), { CU_WAIT_MS: '5000' });
  const rdir = path.join(dir, 'requests'); let f;
  for (let i = 0; i < 50 && !f; i++) { await sleep(50); try { f = fs.readdirSync(rdir)[0]; } catch {} }
  const req = JSON.parse(fs.readFileSync(path.join(rdir, f), 'utf8'));
  assert.deepEqual(req.options.map((o) => o.label), ['SIM', 'SIM + PASTA /TMP', 'NAO']);
  fs.mkdirSync(path.join(dir, 'decisions'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'decisions', f), JSON.stringify({ behavior: 'allow', suggestion: 0 }));
  assert.deepEqual(JSON.parse((await run).out).hookSpecificOutput.decision, { behavior: 'allow', updatedPermissions: sug });
});

test('CU_WAIT_MS=0 desliga a espera: só monitora', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-'));
  const t0 = Date.now(), r = await fireAsync(dir, perm(), { CU_WAIT_MS: '0' });
  assert.ok(Date.now() - t0 < 2000); assert.equal(r.out, ''); assert.equal(read(dir, 'sess1234').status, 'permission');
  assert.equal(fs.existsSync(path.join(dir, 'requests')), false);
});

test('caminho completo: o plugin grava a decisão (writeDecision) e o hook a lê — permissão e pergunta', async () => {
  // Regressão: writeDecision embrulhava o objeto em {behavior:{...}} e o hook ficava esperando até expirar.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-'));
  const input = { questions: [{ question: 'Qual?', header: 'Q', options: [{ label: 'A' }, { label: 'B' }] }] };
  const waitReq = async () => { const rdir = path.join(dir, 'requests'); for (let i = 0; i < 60; i++) { await sleep(50); try { return JSON.parse(fs.readFileSync(path.join(rdir, fs.readdirSync(rdir)[0]), 'utf8')); } catch {} } };

  let run = fireAsync(dir, perm({ tool_name: 'AskUserQuestion', tool_input: input }), { CU_WAIT_MS: '5000' });
  let req = await waitReq(), t0 = Date.now();
  writeDecision(dir, req.rid, { behavior: 'allow', answers: { 'Qual?': 'B' } });
  let r = await run;
  assert.ok(Date.now() - t0 < 1500, `hook demorou ${Date.now() - t0}ms para ler a decisão`);
  assert.deepEqual(JSON.parse(r.out).hookSpecificOutput.decision, { behavior: 'allow', updatedInput: { ...input, answers: { 'Qual?': 'B' } } });

  run = fireAsync(dir, perm({ permission_suggestions: [{ type: 'addDirectories', directories: ['/tmp'], destination: 'session' }] }), { CU_WAIT_MS: '5000' });
  req = await waitReq(); t0 = Date.now();
  writeDecision(dir, req.rid, { behavior: 'allow', suggestion: 0 });
  r = await run;
  assert.ok(Date.now() - t0 < 1500);
  assert.equal(JSON.parse(r.out).hookSpecificOutput.decision.updatedPermissions[0].type, 'addDirectories');

  run = fireAsync(dir, perm(), { CU_WAIT_MS: '5000' });
  req = await waitReq();
  writeDecision(dir, req.rid, 'deny'); // forma antiga (string) continua aceita
  assert.equal(JSON.parse((await run).out).hookSpecificOutput.decision.behavior, 'deny');
});
