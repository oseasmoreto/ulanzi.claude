// Protocolo compartilhado entre a bridge (WSL, hooks) e o plugin (Windows).
// Puro e testável: sem fs, sem processo. A bridge grava o resultado de applyEvent
// em sessions/<id>.json; o plugin lê todos e chama reduce().
//
// Fonte de verdade: plugin/protocol.js — o install copia para bridge/protocol.js.

export const RANK = { permission: 5, question: 4, done: 3, waiting: 2, working: 1, idle: 0 };
export const ATTENTION = new Set(['permission', 'question']);
export const DEFAULT_TTL_MS = 6 * 3600 * 1000;

const trunc = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const base = (p) => String(p ?? '').split(/[\\/]/).filter(Boolean).pop() || '';

export function projectName(payload) {
  return base(payload?.workspace?.project_dir || payload?.cwd) || '?';
}

/** Resumo curto do que a tool quer fazer (para botão/PI). */
export function summarizeTool(name, input = {}) {
  if (name === 'AskUserQuestion') return trunc(input?.questions?.[0]?.question, 120);
  if (name === 'Bash') return trunc(input.command, 120);
  if (input.file_path) return trunc(base(input.file_path), 80);
  if (input.pattern) return trunc(input.pattern, 80);
  if (input.url) return trunc(input.url, 80);
  return trunc(JSON.stringify(input), 80);
}

/**
 * Aplica um evento de hook a uma sessão.
 * @param prev sessão anterior (ou null)
 * @param payload JSON do hook (hook_event_name, session_id, …)
 * @param ctx { now, pid, wt }
 * @returns sessão nova, ou null para remover (SessionEnd)
 */
export function applyEvent(prev, payload, { now = Date.now(), pid = null, wt = null } = {}) {
  const ev = payload.hook_event_name;
  if (ev === 'SessionEnd') return null;

  const s = {
    id: payload.session_id,
    project: projectName(payload),
    cwd: payload.cwd ?? prev?.cwd ?? '',
    transcript: payload.transcript_path ?? prev?.transcript ?? '',
    pid: pid ?? prev?.pid ?? null,
    wt: wt ?? prev?.wt ?? null,
    status: prev?.status ?? 'idle',
    since: prev?.since ?? now,
    tool: prev?.tool ?? null,
    req: prev?.req ?? null, // pedido pendente { tool, summary, kind }
    updated: now,
  };
  const set = (status, extra = {}) => {
    if (s.status !== status) s.since = now;
    s.status = status;
    Object.assign(s, extra);
  };

  switch (ev) {
    case 'SessionStart':
      set('idle', { tool: null, req: null });
      break;
    case 'UserPromptSubmit':
      set('working', { tool: null, req: null });
      break;
    case 'PreToolUse':
    case 'PostToolUse':
      // Tools paralelas: só limpa o pedido se for a mesma tool que o originou.
      if (s.req && s.req.tool !== payload.tool_name) { s.tool = payload.tool_name; break; }
      set('working', { tool: payload.tool_name ?? null, req: null });
      break;
    case 'PermissionRequest': {
      const q = payload.tool_name === 'AskUserQuestion';
      set(q ? 'question' : 'permission', {
        tool: payload.tool_name,
        req: { tool: payload.tool_name, kind: q ? 'question' : 'permission', summary: summarizeTool(payload.tool_name, payload.tool_input) },
      });
      break;
    }
    case 'Notification': {
      const t = payload.notification_type;
      if (t === 'idle_prompt') { if (s.status === 'done' || s.status === 'idle') set('waiting'); }
      else if (t === 'elicitation_dialog') { if (!ATTENTION.has(s.status)) set('question', { req: { tool: null, kind: 'question', summary: trunc(payload.message, 120) } }); }
      else if (t === 'permission_prompt') { if (!ATTENTION.has(s.status)) set('permission', { req: { tool: null, kind: 'permission', summary: trunc(payload.message, 120) } }); }
      break;
    }
    case 'Stop':
      set('done', { tool: null, req: null });
      break;
    default:
      return prev ? { ...prev, updated: now } : null;
  }
  return s;
}

/**
 * Reduz as sessões à visão do botão.
 * @returns { primary, counts, attention, others, total }
 */
export function reduce(sessions, now = Date.now(), { ttlMs = DEFAULT_TTL_MS } = {}) {
  const live = sessions.filter((s) => s && now - s.updated <= ttlMs);
  const counts = { permission: 0, question: 0, done: 0, waiting: 0, working: 0, idle: 0 };
  for (const s of live) counts[s.status] = (counts[s.status] ?? 0) + 1;

  const sorted = [...live].sort((a, b) => {
    const r = (RANK[b.status] ?? 0) - (RANK[a.status] ?? 0);
    if (r) return r;
    // Pedido pendente: o mais antigo primeiro. Demais: o mais recente.
    return ATTENTION.has(a.status) ? a.since - b.since : b.since - a.since;
  });
  const primary = sorted[0] ?? null;
  const attention = counts.permission + counts.question;
  return { primary, counts, attention, others: Math.max(0, live.length - 1), total: live.length, sorted };
}

export function fmtElapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return `${h}h${String(m % 60).padStart(2, '0')}`;
}

/** Tempo curto para o botão (sem acento): <1M, 5M, 1H05. */
export function fmtShort(ms) {
  const m = Math.floor(Math.max(0, ms) / 60000);
  if (m < 1) return '<1M';
  if (m < 60) return `${m}M`;
  return `${Math.floor(m / 60)}H${String(m % 60).padStart(2, '0')}`;
}

// ---- Opções por botão (permissão e perguntas) -------------------------------------------------
// Fluxo: o hook PermissionRequest grava requests/<rid>.json (com as opções) e ESPERA decisions/<rid>.json;
// o plugin escreve a decisão ao tocar numa opção; o hook responde ao Claude Code. Sem resposta no prazo →
// sem decisão (o diálogo normal do terminal continua valendo).
export const DEFAULT_WAIT_MS = 120_000;

export const isRequest = (payload) => payload?.hook_event_name === 'PermissionRequest';

const up = (s) => String(s ?? '').toUpperCase();
const where = (s) => (s?.destination === 'session' ? 'NA SESSAO' : 'SEMPRE');

/** Uma sugestão do próprio Claude (permission_suggestions) → opção do botão. */
export function describeSuggestion(s, i) {
  const o = { kind: 'allow', suggestion: i, hint: where(s) };
  switch (s?.type) {
    case 'addDirectories': return { ...o, label: `SIM + PASTA /${up(base(s.directories?.[0]))}` };
    case 'setMode': return { ...o, label: s.mode === 'acceptEdits' ? 'SIM + AUTO EDITAR' : `SIM + MODO ${up(s.mode)}` };
    case 'addRules': case 'replaceRules': { const r = s.rules?.[0]; return { ...o, label: `SIM SEMPRE ${up(r?.ruleContent || r?.toolName || '')}`.trim() }; }
    default: return { ...o, label: `SIM + ${up(s?.type)}` };
  }
}

/** Opções de um pedido de permissão: Sim, as sugestões do Claude, Não. */
export function permissionOptions(payload) {
  return [
    { kind: 'allow', label: 'SIM', hint: 'SO ESTA VEZ' },
    ...(payload.permission_suggestions ?? []).map(describeSuggestion),
    { kind: 'deny', label: 'NAO', hint: '' },
  ];
}

export function makeRequest(payload, { now = Date.now(), waitMs = DEFAULT_WAIT_MS, rid } = {}) {
  const question = payload.tool_name === 'AskUserQuestion';
  return {
    rid: rid ?? `${String(payload.session_id).slice(0, 8)}-${now.toString(36)}`,
    session_id: payload.session_id, tool: payload.tool_name, kind: question ? 'question' : 'permission',
    summary: summarizeTool(payload.tool_name, payload.tool_input),
    options: question ? [] : permissionOptions(payload),
    questions: question ? (payload.tool_input?.questions ?? []).map((q) => ({
      question: q.question, header: q.header ?? '', options: (q.options ?? []).map((o) => ({ label: o.label, hint: o.description ?? '' })),
    })) : [],
    created: now, expires: now + waitMs,
  };
}

/**
 * Saída do hook para o Claude Code.
 * decision: { behavior:'allow'|'deny', suggestion?: nº da permission_suggestion, answers?: {pergunta: rótulo} }
 */
export function decisionOutput(decision, payload = {}) {
  if (decision?.behavior !== 'allow') return { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'deny', message: 'Negado pelo botão do Ulanzi' } } };
  const out = { behavior: 'allow' };
  const sug = payload.permission_suggestions?.[decision.suggestion];
  if (Number.isInteger(decision.suggestion) && sug) out.updatedPermissions = [sug];
  if (payload.tool_name === 'AskUserQuestion' && decision.answers && typeof decision.answers === 'object') {
    const answers = Object.fromEntries(Object.entries(decision.answers).filter(([, v]) => typeof v === 'string'));
    out.updatedInput = { ...payload.tool_input, answers };
  }
  return { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: out } };
}
