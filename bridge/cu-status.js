#!/usr/bin/env node
// Statusline do Claude Code (roda no WSL a cada atualização da tela).
// Lê o JSON no stdin e grava, no canal:
//   usage.json              limites da conta (rate_limits 5h / 7d)
//   metrics/<session>.json  contexto, custo e modelo da sessão
// Imprime a linha de status: encadeia a statusline anterior do usuário (prev-statusline.txt, ao lado deste
// arquivo) ou, sem ela, uma linha curta própria. NUNCA falha o Claude: qualquer erro → exit 0.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = process.env.CU_DIR;
const REWRITE_MS = 30_000; // reescreve mesmo sem mudança, para o "updated" mostrar que está vivo

export function extract(p, now = Date.now()) {
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const win = (w) => (w && num(w.used_percentage) !== null ? { used_percentage: w.used_percentage, resets_at: num(w.resets_at) } : null);
  const rate = { five_hour: win(p?.rate_limits?.five_hour), seven_day: win(p?.rate_limits?.seven_day) };
  return {
    usage: rate.five_hour || rate.seven_day ? { updated: now, ...rate } : null,
    metrics: p?.session_id ? {
      id: p.session_id, updated: now,
      ctx: num(p.context_window?.used_percentage), cost: num(p.cost?.total_cost_usd),
      model: p.model?.display_name ?? p.model?.id ?? null, name: typeof p.session_name === 'string' ? p.session_name : null, // o Windows Terminal titula a aba com isto
    } : null,
  };
}

/** Linha própria (sem statusline anterior). */
export function line(p, x) {
  const parts = [x.metrics?.model, x.metrics?.ctx != null && `ctx ${Math.round(x.metrics.ctx)}%`,
    x.usage?.five_hour && `5h ${Math.round(x.usage.five_hour.used_percentage)}%`, x.usage?.seven_day && `7d ${Math.round(x.usage.seven_day.used_percentage)}%`];
  return parts.filter(Boolean).join(' · ');
}

function writeIfChanged(file, obj) {
  const strip = (o) => JSON.stringify({ ...o, updated: 0 });
  try {
    const old = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (strip(old) === strip(obj) && obj.updated - old.updated < REWRITE_MS) return;
  } catch { /* não existe ainda */ }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj));
  fs.renameSync(tmp, file);
}

function main() {
  let raw = ''; try { raw = fs.readFileSync(0, 'utf8'); } catch {}
  let p = {}; try { p = JSON.parse(raw); } catch {}
  const x = extract(p);
  if (DIR) {
    try { if (x.usage) writeIfChanged(path.join(DIR, 'usage.json'), x.usage); } catch {}
    try { if (x.metrics) writeIfChanged(path.join(DIR, 'metrics', `${x.metrics.id}.json`), x.metrics); } catch {}
  }
  let prev = ''; try { prev = fs.readFileSync(path.join(HERE, 'prev-statusline.txt'), 'utf8').trim(); } catch {}
  if (prev) {
    const r = spawnSync('sh', ['-c', prev], { input: raw, encoding: 'utf8', timeout: 4000 });
    if (r.stdout) { process.stdout.write(r.stdout); return; }
  }
  process.stdout.write(line(p, x));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try { main(); } catch {}
  process.exit(0);
}
