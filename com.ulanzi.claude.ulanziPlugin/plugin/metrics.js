// Botão "Métrica": limite 5h / 7d (conta), contexto e custo (sessão). Puro e testável.
// Dados: usage.json e metrics/<sessão>.json, gravados pela statusline (bridge/cu-status.js).

export const METRICS = { five: 'Limite 5h', seven: 'Limite 7d', context: 'Contexto da sessão', cost: 'Custo da sessão' };
export const STALE_MS = 15 * 60 * 1000; // sem statusline há tanto tempo → dado velho

export const levelOf = (pct) => (pct == null ? 'none' : pct >= 90 ? 'bad' : pct >= 70 ? 'warn' : 'ok');

/** Tempo até o reset: 45M, 2H05, 3D4H. */
export function fmtReset(ms) {
  const m = Math.floor(Math.max(0, ms) / 60000);
  if (m < 60) return `${m}M`;
  if (m < 1440) return `${Math.floor(m / 60)}H${String(m % 60).padStart(2, '0')}`;
  return `${Math.floor(m / 1440)}D${Math.floor((m % 1440) / 60)}H`;
}

const short = (s, n) => String(s ?? '').replace(/^claude\s*/i, '').toUpperCase().slice(0, n);

/**
 * @param kind five | seven | context | cost
 * @param usage { updated, five_hour, seven_day } | null
 * @param sm métricas da sessão { updated, ctx, cost, model } | null
 * @returns { kind, label, value, pct, sub, level, stale }
 */
export function metricModel(kind, usage, sm, now = Date.now()) {
  const none = (label, sub = 'SEM DADOS') => ({ kind, label, value: '--', pct: null, sub, level: 'none', stale: false });
  if (kind === 'five' || kind === 'seven') {
    const label = kind === 'five' ? 'LIMITE 5H' : 'LIMITE 7D';
    const w = usage?.[kind === 'five' ? 'five_hour' : 'seven_day'];
    if (!w) return none(label);
    const left = w.resets_at != null ? w.resets_at * 1000 - now : null;
    if (left !== null && left <= 0) return { ...none(label, 'RENOVOU'), value: '0%', pct: 0, level: 'ok' }; // janela virou; a statusline atualiza no próximo uso
    const pct = Math.max(0, Math.min(100, w.used_percentage));
    return { kind, label, value: `${Math.round(pct)}%`, pct, sub: left === null ? '' : `RESET ${fmtReset(left)}`, level: levelOf(pct), stale: now - usage.updated > STALE_MS };
  }
  if (!sm) return none(kind === 'context' ? 'CONTEXTO' : 'CUSTO', 'SEM SESSAO');
  const stale = now - sm.updated > STALE_MS;
  if (kind === 'context') {
    if (sm.ctx == null) return none('CONTEXTO');
    const pct = Math.max(0, Math.min(100, sm.ctx));
    return { kind, label: 'CONTEXTO', value: `${Math.round(pct)}%`, pct, sub: short(sm.model, 11), level: levelOf(pct), stale };
  }
  if (sm.cost == null) return none('CUSTO');
  const v = sm.cost >= 100 ? sm.cost.toFixed(0) : sm.cost >= 10 ? sm.cost.toFixed(1) : sm.cost.toFixed(2);
  return { kind, label: 'CUSTO', value: `$${v}`, pct: null, sub: short(sm.model, 11), level: 'ok', stale };
}

/** Dados de exemplo para o modo demo (valores variam devagar para conferir cores e barra). */
export function demoMetrics(now = Date.now()) {
  const t = Math.floor(now / 3000) % 4, pct = [12, 55, 78, 94][t];
  return {
    usage: { updated: now, five_hour: { used_percentage: pct, resets_at: Math.floor(now / 1000) + 2 * 3600 + 5 * 60 }, seven_day: { used_percentage: 13, resets_at: Math.floor(now / 1000) + 3 * 86400 } },
    session: { updated: now, ctx: pct, cost: 8.99, model: 'Sonnet 5.5' },
  };
}
