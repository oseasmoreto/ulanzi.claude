#!/usr/bin/env node
// Bridge (roda no WSL, chamada pelos hooks do Claude Code).
// Lê o payload do hook no stdin e atualiza <CU_DIR>/sessions/<session_id>.json.
// Limpeza de sessões mortas fica com cu-scan.js (o hook roda a cada tool call: uma leitura, uma escrita).
// NUNCA falha o Claude: qualquer erro → exit 0 sem saída (sem decisão).
import fs from 'node:fs';
import path from 'node:path';

const proto = await import('./protocol.js').catch(() => import('../com.ulanzi.claude.ulanziPlugin/plugin/protocol.js'));

const DIR = process.env.CU_DIR;

function readStdin() { try { return fs.readFileSync(0, 'utf8'); } catch { return ''; } }

// Acha o pid do `claude` subindo a árvore de processos (o ppid do hook pode ser um shell).
function findClaudePid(start = process.ppid) {
  let pid = start;
  for (let i = 0; i < 6 && pid > 1; i++) {
    try {
      const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0')[0];
      if (/(^|\/)claude(\.exe)?$/.test(cmd) || cmd.includes('/claude/versions/')) return pid;
      pid = +fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ')[1];
    } catch { break; }
  }
  return start;
}

function atomicWrite(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Publica o pedido e espera o botão. Sem resposta no prazo: sai sem decisão (vale o diálogo do terminal). */
async function awaitDecision(payload) {
  const waitMs = process.env.CU_WAIT_MS === undefined ? proto.DEFAULT_WAIT_MS : Number(process.env.CU_WAIT_MS);
  if (!(waitMs > 0)) return; // CU_WAIT_MS=0 desliga a aprovação por botão (só monitora)
  const req = proto.makeRequest(payload, { waitMs });
  const rdir = path.join(DIR, 'requests'), ddir = path.join(DIR, 'decisions');
  fs.mkdirSync(rdir, { recursive: true }); fs.mkdirSync(ddir, { recursive: true });
  const rfile = path.join(rdir, `${req.rid}.json`), dfile = path.join(ddir, `${req.rid}.json`);
  atomicWrite(rfile, JSON.stringify(req));
  try {
    while (Date.now() < req.expires) {
      let d = null;
      try { d = JSON.parse(fs.readFileSync(dfile, 'utf8')); } catch {}
      if (d && (d.behavior === 'allow' || d.behavior === 'deny')) {
        process.stdout.write(JSON.stringify(proto.decisionOutput(d, payload)));
        return;
      }
      await sleep(100);
    }
  } finally { fs.rmSync(rfile, { force: true }); fs.rmSync(dfile, { force: true }); }
}

try {
  if (!DIR) process.exit(0);
  let payload;
  try { payload = JSON.parse(readStdin()); } catch { process.exit(0); }
  if (!payload?.session_id || !payload.hook_event_name) process.exit(0);

  const sdir = path.join(DIR, 'sessions');
  fs.mkdirSync(sdir, { recursive: true });
  const file = path.join(sdir, `${payload.session_id}.json`);

  let prev = null;
  try { prev = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}

  const next = proto.applyEvent(prev, payload, { now: Date.now(), pid: findClaudePid(), wt: process.env.WT_SESSION || null });
  if (next) atomicWrite(file, JSON.stringify(next));
  else fs.rmSync(file, { force: true });

  if (proto.isRequest(payload)) await awaitDecision(payload);

} catch { /* silêncio */ }
process.exit(0);
