import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEvent, reduce, summarizeTool, fmtElapsed, permissionOptions, makeRequest, decisionOutput, describeSuggestion } from './protocol.js';

const base = { session_id: 's1', cwd: '/home/u/dev/ulanzi', workspace: { project_dir: '/home/u/dev/ulanzi' } };
const ev = (name, extra = {}) => ({ ...base, hook_event_name: name, ...extra });
const run = (events, t0 = 1000) => events.reduce((s, e, i) => applyEvent(s, e, { now: t0 + i * 1000, pid: 7 }), null);

test('ciclo normal: prompt → trabalhando → stop → pronto → idle_prompt → aguardando', () => {
  let s = run([ev('SessionStart'), ev('UserPromptSubmit'), ev('PreToolUse', { tool_name: 'Bash' })]);
  assert.equal(s.status, 'working'); assert.equal(s.tool, 'Bash'); assert.equal(s.project, 'ulanzi'); assert.equal(s.pid, 7);
  s = applyEvent(s, ev('Stop'), { now: 9000 });
  assert.equal(s.status, 'done'); assert.equal(s.since, 9000);
  s = applyEvent(s, ev('Notification', { notification_type: 'idle_prompt' }), { now: 70000 });
  assert.equal(s.status, 'waiting'); assert.equal(s.since, 70000);
});

test('PermissionRequest comum vira permission; AskUserQuestion vira question', () => {
  const p = run([ev('UserPromptSubmit'), ev('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'rm -rf x' } })]);
  assert.equal(p.status, 'permission'); assert.equal(p.req.summary, 'rm -rf x');
  const q = run([ev('UserPromptSubmit'), ev('PermissionRequest', { tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'Publicar?' }] } })]);
  assert.equal(q.status, 'question'); assert.equal(q.req.summary, 'Publicar?');
});

test('Notification permission_prompt não rebaixa um pedido já registrado', () => {
  const s = run([ev('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'ls' } }), ev('Notification', { notification_type: 'permission_prompt', message: 'x' })]);
  assert.equal(s.status, 'permission'); assert.equal(s.req.summary, 'ls');
});

test('PostToolUse da mesma tool limpa o pedido; de outra tool (paralela) não', () => {
  const pend = run([ev('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'ls' } })]);
  assert.equal(applyEvent(pend, ev('PostToolUse', { tool_name: 'Read' }), { now: 5000 }).status, 'permission');
  assert.equal(applyEvent(pend, ev('PostToolUse', { tool_name: 'Bash' }), { now: 5000 }).status, 'working');
});

test('SessionEnd remove', () => assert.equal(applyEvent({ id: 's1' }, ev('SessionEnd'), {}), null));

test('reduce: prioridade e desempate', () => {
  const now = 100_000;
  const S = (id, status, since) => ({ id, project: id, status, since, updated: now });
  const vm = reduce([S('a', 'working', 90_000), S('b', 'question', 50_000), S('c', 'permission', 80_000), S('d', 'permission', 60_000), S('e', 'done', 99_000)], now);
  assert.equal(vm.primary.id, 'd'); // permissão mais antiga primeiro
  assert.equal(vm.attention, 3); assert.equal(vm.others, 4); assert.equal(vm.total, 5);
  assert.equal(reduce([S('a', 'working', 1), S('e', 'done', 2)], now).primary.id, 'e');
  assert.equal(reduce([], now).primary, null);
});

test('reduce: TTL esconde sessões velhas', () => {
  const now = 10 * 3600_000;
  assert.equal(reduce([{ id: 'x', status: 'idle', since: 0, updated: 0 }], now).total, 0);
});

test('helpers', () => {
  assert.equal(fmtElapsed(5_000), '5s'); assert.equal(fmtElapsed(125_000), '2m'); assert.equal(fmtElapsed(3_900_000), '1h05');
  assert.equal(summarizeTool('Edit', { file_path: '/a/b/c.js' }), 'c.js');
});

test('permissionOptions usa as sugestões do próprio Claude, sem inventar regras', () => {
  const sug = [{ type: 'addDirectories', directories: ['/tmp'], destination: 'session' }, { type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'npm test:*' }], behavior: 'allow', destination: 'localSettings' }];
  const o = permissionOptions({ permission_suggestions: sug });
  assert.deepEqual(o.map((x) => x.label), ['SIM', 'SIM + PASTA /TMP', 'SIM SEMPRE NPM TEST:*', 'NAO']);
  assert.equal(o[1].hint, 'NA SESSAO'); assert.equal(o[2].hint, 'SEMPRE'); assert.equal(o[2].suggestion, 1);
  assert.equal(describeSuggestion({ type: 'x' }, 0).label, 'SIM + X');
});

test('makeRequest separa permissão de pergunta', () => {
  const p = makeRequest({ session_id: 'abcdefgh1', tool_name: 'Bash', tool_input: { command: 'ls' } }, { now: 5, waitMs: 100 });
  assert.equal(p.kind, 'permission'); assert.equal(p.expires, 105); assert.equal(p.options.length, 2);
  const q = makeRequest({ session_id: 'abcdefgh1', tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'A?', header: 'H', options: [{ label: 'x', description: 'd' }] }] } });
  assert.equal(q.kind, 'question'); assert.deepEqual(q.questions[0].options, [{ label: 'x', hint: 'd' }]); assert.deepEqual(q.options, []);
});

test('decisionOutput: allow simples, com sugestão, respostas de pergunta e deny', () => {
  const payload = { tool_name: 'Bash', permission_suggestions: [{ type: 'addDirectories', directories: ['/tmp'], destination: 'session' }] };
  assert.deepEqual(decisionOutput({ behavior: 'allow' }, payload).hookSpecificOutput.decision, { behavior: 'allow' });
  assert.deepEqual(decisionOutput({ behavior: 'allow', suggestion: 0 }, payload).hookSpecificOutput.decision.updatedPermissions, payload.permission_suggestions);
  assert.equal(decisionOutput({ behavior: 'allow', suggestion: 9 }, payload).hookSpecificOutput.decision.updatedPermissions, undefined); // índice inexistente: ignora
  const ask = { tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'A?' }] } };
  assert.deepEqual(decisionOutput({ behavior: 'allow', answers: { 'A?': 'x', lixo: 3 } }, ask).hookSpecificOutput.decision.updatedInput, { questions: [{ question: 'A?' }], answers: { 'A?': 'x' } });
  assert.equal(decisionOutput({ behavior: 'allow', answers: { 'A?': 'x' } }, payload).hookSpecificOutput.decision.updatedInput, undefined); // answers só valem para AskUserQuestion
  const d = decisionOutput({ behavior: 'deny' }, payload).hookSpecificOutput.decision;
  assert.equal(d.behavior, 'deny'); assert.ok(d.message);
  assert.equal(decisionOutput({ behavior: 'qualquer' }, payload).hookSpecificOutput.decision.behavior, 'deny'); // na dúvida, nega
});
