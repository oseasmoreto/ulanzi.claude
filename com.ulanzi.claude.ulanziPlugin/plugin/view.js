// Seleção de sessão: global e por session_id (nunca por índice — a lista reordena a cada mudança de estado).
// selectedId === null → automático (acompanha a mais urgente).
import { reduce, ATTENTION } from './protocol.js';

/** Ordem estável para ciclar e numerar (projeto, depois id). */
export function stableOrder(sessions) {
  return [...sessions].sort((a, b) => (a.project || '').localeCompare(b.project || '') || a.id.localeCompare(b.id));
}

/** @returns { session|null, mode:'auto'|'pin', index, total, otherAttention, vm } */
export function pickView(sessions, selectedId, now = Date.now(), opts) {
  const vm = reduce(sessions, now, opts);
  const live = stableOrder(vm.sorted);
  const pinned = selectedId ? live.find((s) => s.id === selectedId) : null; // sumiu → volta ao automático
  const session = pinned ?? vm.primary;
  const attention = live.filter((s) => ATTENTION.has(s.status) && s.id !== session?.id).length;
  return {
    session, mode: pinned ? 'pin' : 'auto', total: live.length,
    index: session ? live.findIndex((s) => s.id === session.id) + 1 : 0,
    otherAttention: attention, vm,
  };
}

/** Próximo selectedId ao tocar: auto → 1ª → 2ª → … → auto. */
export function nextSelection(sessions, selectedId, now = Date.now(), opts) {
  const live = stableOrder(reduce(sessions, now, opts).sorted);
  if (!live.length) return null;
  if (!selectedId || !live.some((s) => s.id === selectedId)) return live[0].id;
  const i = live.findIndex((s) => s.id === selectedId);
  return i + 1 < live.length ? live[i + 1].id : null;
}
