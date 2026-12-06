// Botões de opção: o pedido pendente (permissão ou pergunta) vira uma lista de opções distribuída pelos
// botões "Opção" na ordem em que estão no deck (linha por linha). O botão mostra exatamente o que decide.

/** Qual pedido está ativo. Fixada: só o da sessão fixada. Automático: o mais antigo de todas. */
export function pickRequest(requests, sessions, selectedId, now = Date.now(), handled = new Set()) {
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const waiting = (r) => ['permission', 'question'].includes(byId.get(r.session_id)?.status);
  const valid = requests.filter((r) => r.expires > now && !handled.has(r.rid) && waiting(r));
  const pool = selectedId && byId.has(selectedId) ? valid.filter((r) => r.session_id === selectedId) : valid;
  if (!pool.length) return null;
  const r = [...pool].sort((a, b) => a.created - b.created)[0];
  return { ...r, project: byId.get(r.session_id).project, count: pool.length };
}

/** Opções visíveis agora + passo atual (perguntas com várias etapas). progress: { qi, answers } */
export function currentOptions(req, progress = { qi: 0, answers: {} }) {
  if (!req) return { options: [], step: null };
  if (req.kind !== 'question') return { options: req.options ?? [], step: null };
  const q = req.questions?.[progress.qi];
  if (!q) return { options: [], step: null };
  return {
    options: q.options.map((o) => ({ kind: 'choice', label: o.label, hint: '' })),
    step: { i: progress.qi + 1, total: req.questions.length, header: q.header, question: q.question },
  };
}

/** Distribui as opções por `n` botões. "NAO" fica sempre no último botão (posição previsível). */
export function slotsFor(options, n) {
  const slots = Array(n).fill(null);
  const deny = options.find((o) => o.kind === 'deny');
  const rest = options.filter((o) => o !== deny);
  rest.slice(0, deny ? Math.max(0, n - 1) : n).forEach((o, i) => { slots[i] = o; });
  if (deny && n > 0) slots[n - 1] = deny;
  return slots;
}

/** Aplica um toque. Retorna { decision, progress }; decision != null encerra o pedido. */
export function press(req, progress, option) {
  const p = progress ?? { qi: 0, answers: {} };
  if (!req || !option) return { decision: null, progress: p };
  if (req.kind !== 'question') return { decision: { behavior: option.kind === 'deny' ? 'deny' : 'allow', suggestion: option.suggestion }, progress: p };
  const q = req.questions[p.qi];
  const answers = { ...p.answers, [q.question]: option.label };
  if (p.qi + 1 >= req.questions.length) return { decision: { behavior: 'allow', answers }, progress: { qi: p.qi + 1, answers } };
  return { decision: null, progress: { qi: p.qi + 1, answers } };
}

/** Posição do botão no deck: "coluna_linha" → ordem de leitura (linha, depois coluna). */
export const keyOrder = (key) => { const [c, r] = String(key).split('_').map(Number); return (r || 0) * 100 + (c || 0); };
