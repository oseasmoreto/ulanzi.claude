// Lê o canal de arquivos escrito pela bridge (WSL) — pasta no lado Windows.
import fs from 'node:fs';
import path from 'node:path';
import { makeRequest } from './protocol.js';

export function channelDir(env = process.env) {
  if (env.CU_DIR) return env.CU_DIR;
  if (env.LOCALAPPDATA) return path.join(env.LOCALAPPDATA, 'claude-ulanzi');
  return path.join(env.HOME || '.', '.claude-ulanzi'); // dev fora do Windows
}

export function readSessions(dir) {
  const sdir = path.join(dir, 'sessions');
  let files = [];
  try { files = fs.readdirSync(sdir); } catch { return []; }
  const out = [];
  for (const f of files) {
    if (!f.endsWith('.json')) continue;
    try { out.push(JSON.parse(fs.readFileSync(path.join(sdir, f), 'utf8'))); } catch { /* escrita em curso: ignora, lê no próximo tick */ }
  }
  return out;
}

/** usage.json (conta) + metrics/<sessão>.json (por sessão), escritos pela statusline. */
export function readMetrics(dir) {
  const rd = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
  const sessions = {};
  const mdir = path.join(dir, 'metrics');
  let files = []; try { files = fs.readdirSync(mdir); } catch {}
  for (const f of files) { if (f.endsWith('.json')) { const m = rd(path.join(mdir, f)); if (m?.id) sessions[m.id] = m; } }
  return { usage: rd(path.join(dir, 'usage.json')), sessions, titles: rd(path.join(dir, 'titles.json')) ?? {} };
}

export function readRequests(dir) {
  const rdir = path.join(dir, 'requests');
  let files = []; try { files = fs.readdirSync(rdir); } catch { return []; }
  const out = [];
  for (const f of files) { if (f.endsWith('.json')) { try { out.push(JSON.parse(fs.readFileSync(path.join(rdir, f), 'utf8'))); } catch {} } }
  return out;
}

/** Entrega a decisão ao hook que está esperando (escrita atômica). decision: { behavior, suggestion?, answers? } */
export function writeDecision(dir, rid, decision) {
  const ddir = path.join(dir, 'decisions');
  fs.mkdirSync(ddir, { recursive: true });
  const file = path.join(ddir, `${rid}.json`), tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ ...(typeof decision === 'string' ? { behavior: decision } : decision), at: Date.now() }));
  fs.renameSync(tmp, file);
}

export const demoRequests = (sessions, now = Date.now()) => sessions.filter((s) => ['permission', 'question'].includes(s.status))
  .map((s) => makeRequest(s.status === 'question'
    ? { session_id: s.id, tool_name: 'AskUserQuestion', tool_input: { questions: [
      { question: 'Publicar a versão?', header: 'Publicar', options: [{ label: 'Publicar agora' }, { label: 'Ainda não' }, { label: 'Revisar antes' }] },
      { question: 'Qual canal?', header: 'Canal', options: [{ label: 'Estável' }, { label: 'Beta' }] }] } }
    : { session_id: s.id, tool_name: 'Bash', tool_input: { command: 'npm test --coverage' },
      permission_suggestions: [{ type: 'addDirectories', directories: ['/tmp'], destination: 'session' }, { type: 'setMode', mode: 'acceptEdits', destination: 'session' }] },
  { now: s.since, waitMs: now - s.since + 10_000, rid: `demo-${s.id}` }));

// Demo: ciclo de estados para validar o visual sem o Claude Code.
export function demoSessions(now = Date.now()) {
  const step = Math.floor(now / 4000) % 6;
  const mk = (status, project, ago) => ({ id: project, project, status, since: now - ago, updated: now });
  const sets = [
    [],
    [mk('working', 'ulanzi', 95_000)],
    [mk('working', 'ulanzi', 95_000), mk('permission', 'site', 20_000)],
    [mk('question', 'site', 130_000), mk('working', 'ulanzi', 3_000)],
    [mk('done', 'ulanzi', 12_000)],
    [mk('waiting', 'ulanzi', 400_000)],
  ];
  return sets[step];
}
