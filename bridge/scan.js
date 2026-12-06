// Varredura das sessões vivas do Claude Code (roda no WSL).
// Fonte: ~/.claude/sessions/<pid>.json — o registro do próprio Claude Code (pid, sessionId, cwd,
// procStart, status). Cobre sessões que ainda não dispararam nenhum hook (ex.: abertas antes da instalação).
//  - cria/atualiza <dir>/sessions/<id>.json só para sessões que NÃO são gerenciadas por hooks (scanned:true)
//  - remove sessões cujo processo morreu e entradas obsoletas do mesmo pid
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const base = (p) => String(p ?? '').split('/').filter(Boolean).pop() || '?';

function atomicWrite(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

/** starttime do processo (campo 22 de /proc/<pid>/stat) ou null se não existe. */
export function procStart(pid, procRoot = '/proc') {
  try {
    const st = fs.readFileSync(path.join(procRoot, String(pid), 'stat'), 'utf8');
    return st.slice(st.lastIndexOf(')') + 2).split(' ')[19] ?? null; // após ") ": campo 3 = índice 0
  } catch { return null; }
}

/**
 * Título da sessão = o que o Windows Terminal usa no nome da aba: a última entrada `ai-title` (automático) ou
 * `custom-title` (/rename) do transcript. Lê só o final do arquivo (o transcript cresce muito).
 */
export function readTitle(file, tail = 256 * 1024) {
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const size = fs.fstatSync(fd).size, len = Math.min(size, tail), buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, size - len);
      let title = null, at = -1;
      for (const m of buf.toString('utf8').matchAll(/"(aiTitle|customTitle)":"((?:[^"\\]|\\.)*)"/g)) {
        if (m.index > at) { at = m.index; try { title = JSON.parse(`"${m[2]}"`); } catch { title = m[2]; } }
      }
      return title;
    } finally { fs.closeSync(fd); }
  } catch { return null; }
}

/** Caminho do transcript pelo padrão do Claude Code: ~/.claude/projects/<cwd com não-alfanuméricos → "-">/<id>.jsonl */
export const transcriptPath = (home, cwd, id) => path.join(home, '.claude', 'projects', String(cwd ?? '').replace(/[^a-zA-Z0-9]/g, '-'), `${id}.jsonl`);

/** Status do registro do Claude → status do plugin. */
export function mapStatus(reg, now) {
  const since = reg.statusUpdatedAt ?? reg.updatedAt ?? reg.startedAt ?? now;
  switch (reg.status) {
    case 'busy': case 'shell': return { status: 'working', since };
    case 'waiting': return { status: 'question', since, req: { tool: null, kind: 'question', summary: 'aguardando você' } };
    case 'idle': return { status: now - since < 90_000 ? 'done' : 'waiting', since };
    default: return { status: 'idle', since };
  }
}

export function scanSessions({ dir, home = os.homedir(), procRoot = '/proc', now = Date.now() }) {
  const sdir = path.join(dir, 'sessions');
  fs.mkdirSync(sdir, { recursive: true });
  const out = { alive: 0, wrote: 0, removed: 0 };

  // pedidos/decisões órfãos (hook morreu antes de limpar)
  for (const sub of ['requests', 'decisions']) {
    const d = path.join(dir, sub);
    let fs2 = []; try { fs2 = fs.readdirSync(d); } catch {}
    for (const f of fs2) { try { if (now - fs.statSync(path.join(d, f)).mtimeMs > 120_000) fs.rmSync(path.join(d, f), { force: true }); } catch {} }
  }

  // 1) registro do Claude → sessões interativas vivas (confere procStart: pid pode ter sido reaproveitado)
  const regDir = path.join(home, '.claude', 'sessions');
  const live = new Map(); // sessionId -> registro
  const pidToId = new Map();
  let files = [];
  try { files = fs.readdirSync(regDir); } catch {}
  for (const f of files) {
    if (!/^\d+\.json$/.test(f)) continue;
    const reg = readJson(path.join(regDir, f));
    if (!reg?.pid || !reg.sessionId || reg.kind === 'bg') continue;
    const start = procStart(reg.pid, procRoot);
    if (start === null || (reg.procStart != null && String(reg.procStart) !== start)) continue;
    live.set(reg.sessionId, reg); pidToId.set(reg.pid, reg.sessionId);
  }
  out.alive = live.size;

  // 2) limpa o que ficou obsoleto
  const current = new Map();
  for (const f of fs.readdirSync(sdir)) {
    if (!f.endsWith('.json')) continue;
    const file = path.join(sdir, f);
    const s = readJson(file);
    if (!s) continue;
    const dead = s.pid && procStart(s.pid, procRoot) === null;
    const superseded = s.pid && pidToId.has(s.pid) && pidToId.get(s.pid) !== s.id; // /resume trocou de sessão
    if (dead || superseded) { fs.rmSync(file, { force: true }); out.removed++; continue; }
    current.set(s.id, s);
  }

  // 2b) métricas da statusline: some junto com a sessão (sem sessão viva nem arquivo de sessão e parada há >10 min)
  const mdir = path.join(dir, 'metrics');
  let mfiles = []; try { mfiles = fs.readdirSync(mdir); } catch {}
  for (const f of mfiles) {
    const id = f.replace(/\.json$/, '');
    if (!f.endsWith('.json') || live.has(id) || current.has(id)) continue;
    const m = readJson(path.join(mdir, f));
    if (!m || now - (m.updated ?? 0) > 10 * 60_000) fs.rmSync(path.join(mdir, f), { force: true });
  }

  // 2c) títulos (nome da aba do terminal) das sessões vivas → <dir>/titles.json
  const titles = {};
  for (const [id, reg] of live) {
    const t = readTitle(current.get(id)?.transcript || transcriptPath(home, reg.cwd, id));
    if (t) titles[id] = t;
  }
  const tfile = path.join(dir, 'titles.json'), tjson = JSON.stringify(titles);
  try { if (fs.readFileSync(tfile, 'utf8') !== tjson) atomicWrite(tfile, tjson); } catch { atomicWrite(tfile, tjson); }

  // 3) cria / atualiza as sessões varridas
  for (const [id, reg] of live) {
    const cur = current.get(id);
    const file = path.join(sdir, `${id}.json`);
    if (cur && !cur.scanned) {
      // gerenciada por hooks: só renova `updated` se estiver parada há tempo (mantém viva no TTL do plugin)
      if (now - cur.updated > 5 * 60_000) { atomicWrite(file, JSON.stringify({ ...cur, updated: now })); out.wrote++; }
      continue;
    }
    const m = mapStatus(reg, now);
    const same = cur && cur.status === m.status;
    atomicWrite(file, JSON.stringify({
      id, project: base(reg.cwd), cwd: reg.cwd ?? '', transcript: '', pid: reg.pid, wt: null, name: reg.name ?? null,
      status: m.status, since: same ? cur.since : m.since, tool: null, req: m.req ?? null, updated: now, scanned: true,
    }));
    out.wrote++;
  }
  return out;
}
