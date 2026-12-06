import UlanziApi from '../plugin-common-node/index.js';
import { pickView, nextSelection } from './view.js';
import { viewModel, cacheKey, renderFrames, optionModel, optionKey, renderOption, metricKey, renderMetric, renderFocus, toGifB64, toGifUri, framePng, DELAY } from './render.js';
import { pickRequest, currentOptions, slotsFor, press, keyOrder } from './options.js';
import { channelDir, readSessions, readRequests, readMetrics, writeDecision, demoSessions, demoRequests } from './channel.js';
import { metricModel, demoMetrics } from './metrics.js';
import { focusTerminal } from './focus.js';
import { createScanner } from './wsl.js';
import { createLog, logLifecycle } from './log.js';

const $UD = new UlanziApi();
const DIR = channelDir();
const TICK_MS = DELAY;       // só o modo PNG precisa desse passo; GIF reenvia apenas quando o conteúdo muda
const READ_MS = 150;
const SCAN_MS = 30_000;
const log = createLog(DIR);
logLifecycle(log);
const keys = new Map();      // context -> { settings, kind, r (render atual), sent }
let selectedId = null;       // GLOBAL e por session_id: null = automático (mais urgente). Nunca um índice.
let cache = { at: 0, list: [], reqs: [], metrics: { usage: null, sessions: {}, titles: {} } };
let focusNote = { text: '', until: 0 }; // aviso curto no botão de foco (ex.: SEM WT)
const handled = new Set();   // pedidos que já decidi (até o hook limpar os arquivos)
const seen = new Set();      // pedidos já vistos (para medir a latência até aparecerem no botão)
const progress = new Map();  // rid -> { qi, answers } (perguntas com várias etapas)

const scanner = createScanner({ dir: DIR, log: (m) => log(m) });

const kindOf = (ctx) => String(ctx).split('___')[0].split('.').pop();
const keyOf = (ctx) => String(ctx).split('___')[1];
const register = (j) => keys.set(j.context, { settings: j.param || {}, kind: kindOf(j.context), r: null, sent: '' });

function sessionsFor(k, now) {
  if (k.settings.demo) return demoSessions(now);
  if (now - cache.at >= READ_MS) {
    cache = { at: now, list: readSessions(DIR), reqs: readRequests(DIR), metrics: readMetrics(DIR) };
    const live = new Set(cache.reqs.map((r) => r.rid));
    for (const r of cache.reqs) if (!seen.has(r.rid)) { seen.add(r.rid); log('pedido visível', r.rid, r.kind, `${now - r.created}ms após o hook`, 'opções:', r.kind === 'question' ? r.questions.map((q) => `[${q.options.map((o) => o.label).join('|')}]`).join(' ') : r.options.map((o) => o.label).join(' | '), `| botões de opção: ${optionContexts().length}`); }
    for (const rid of [...seen]) if (!live.has(rid)) seen.delete(rid);
    for (const rid of [...handled]) if (!live.has(rid)) handled.delete(rid); // o hook já limpou: esquece
    for (const rid of [...progress.keys()]) if (!live.has(rid)) progress.delete(rid);
  }
  return cache.list;
}

const requestFor = (k, now) => {
  const sessions = sessionsFor(k, now);
  return pickRequest(k.settings.demo ? demoRequests(sessions, now) : cache.reqs, sessions, selectedId, now, handled);
};

/** Botões "Opção" ordenados pela posição no deck (linha, depois coluna): o 1º recebe a opção 1, etc. */
const optionContexts = () => [...keys].filter(([, k]) => k.kind === 'option').map(([c]) => c)
  .sort((a, b) => keyOrder(keyOf(a)) - keyOrder(keyOf(b)) || a.localeCompare(b));

function optionFor(ctx, k, now) {
  const order = optionContexts(), slot = order.indexOf(ctx);
  const req = requestFor(k, now);
  const { options, step } = currentOptions(req, req && progress.get(req.rid));
  const option = slotsFor(options, order.length)[slot] ?? null;
  return { req, step, slot, option, model: optionModel(slot + 1, option, { req, step }) };
}

/** Métrica do botão: 5h/7d são da conta; contexto/custo seguem a sessão do botão de status (selectedId ou a mais urgente). */
function metricFor(k, now) {
  const kind = k.settings.metric || 'five';
  const sessions = sessionsFor(k, now);
  if (k.settings.demo) { const d = demoMetrics(now); return metricModel(kind, d.usage, d.session, now); }
  const sid = pickView(sessions, selectedId, now).session?.id;
  return metricModel(kind, cache.metrics.usage, sid ? cache.metrics.sessions[sid] ?? null : null, now);
}

function draw(ctx, k, now) {
  let key;
  if (k.kind === 'focus') {
    key = `F|${focusNote.text}`;
    if (!k.r || k.r.key !== key) k.r = renderFocus(focusNote.text);
  } else if (k.kind === 'metric') {
    const m = metricFor(k, now);
    key = metricKey(m);
    if (!k.r || k.r.key !== key) k.r = renderMetric(m);
  } else if (k.kind === 'option') {
    const m = optionFor(ctx, k, now).model;
    key = optionKey(m);
    if (!k.r || k.r.key !== key) k.r = renderOption(m);
  } else {
    const view = pickView(sessionsFor(k, now), selectedId, now);
    if (selectedId && view.mode === 'auto') selectedId = null; // sessão escolhida acabou → volta ao automático
    const m = viewModel(view, now); key = cacheKey(m);
    if (!k.r || k.r.key !== key) k.r = renderFrames(m); // renderiza só quando o conteúdo visível muda
  }

  const mode = k.settings.iconMode || 'gif';
  if (mode === 'png') { // alternativa: um quadro PNG por vez, com um único timer global
    const i = Math.floor(now / DELAY) % k.r.frames.length, tok = `${key}|png|${i}${k.kind === 'option' ? '|' + Math.floor(now / 6000) : ''}`;
    if (tok === k.sent) return;
    k.sent = tok; $UD.setBaseDataIcon(ctx, framePng(k.r, i), '');
    return;
  }
  // GIF: enviado uma vez por estado; o Studio anima. Botões de opção reenviam a cada 6 s: o Studio/aparelho às
  // vezes ignora uma atualização e o botão ficava com a imagem velha (ex.: "3 NAO" sobrando).
  const tok = `${key}|${mode}${k.kind === 'option' ? '|' + Math.floor(now / 6000) : k.kind === 'metric' ? '|' + Math.floor(now / 30000) : ''}`;
  if (tok === k.sent) return;
  k.sent = tok;
  $UD.setGifDataIcon(ctx, mode === 'gifuri' ? toGifUri(k.r) : toGifB64(k.r), '');
}

const drawAll = () => { const now = Date.now(); for (const [ctx, k] of keys) draw(ctx, k, now); };

function onOptionPress(ctx, k) {
  const { req, option, slot } = optionFor(ctx, k, Date.now());
  if (!req || !option) { log('opção sem pedido/opção', `slot=${slot + 1}`); $UD.showAlert?.(ctx); return; }
  const r = press(req, progress.get(req.rid), option);
  progress.set(req.rid, r.progress);
  log('opção', `slot=${slot + 1}`, option.label, r.decision ? `-> ${JSON.stringify(r.decision)}` : '(próxima etapa)', req.rid);
  if (r.decision && !k.settings.demo) { writeDecision(DIR, req.rid, r.decision); handled.add(req.rid); log('decisão gravada', req.rid); }
  for (const kk of keys.values()) kk.sent = '';
  drawAll();
}

$UD.connect('com.ulanzi.ulanzistudio.claude');
$UD.onConnected?.(() => log('conectado ao Studio'));
$UD.onClose(() => log('conexão com o Studio fechada'));
$UD.onAdd((j) => { log('add', j.context); register(j); scanner.run(true); drawAll(); });
$UD.onClear((j) => (j.param || []).forEach((p) => keys.delete(p.context)));
$UD.onSetActive((j) => { const k = keys.get(j.context); if (k) k.sent = ''; });
const onSettings = (j) => {
  const k = keys.get(j.context); if (!k) return;
  k.settings = j.param || {}; k.sent = '';
  log(`iconMode=${k.settings.iconMode || 'gif'} demo=${!!k.settings.demo}`);
  drawAll();
};
$UD.onParamFromApp(onSettings);
$UD.onParamFromPlugin(onSettings);
$UD.onRun((j) => {
  log('run', j.context, keys.has(j.context) ? 'toque' : 'sem add');
  if (!keys.has(j.context)) { register(j); drawAll(); return; } // 'run' pode chegar sem 'add'
  const k = keys.get(j.context);
  if (k.kind === 'option') { onOptionPress(j.context, k); return; }
  if (k.kind === 'focus') {
    // aba da sessão atual (a selecionada no botão de status, ou a mais urgente): nome da sessão, depois o projeto
    const now = Date.now(), cur = pickView(sessionsFor(k, now), selectedId, now).session;
    const tab = cur ? [cache.metrics.titles[cur.id], cache.metrics.sessions[cur.id]?.name, cur.name, cur.project] : [];
    focusTerminal({ tab }).then((r) => {
      log('focar terminal', r.ok ? (r.tab ? 'ok (aba)' : 'ok (janela)') : `falhou code=${r.code}`, `dicas=${tab.filter(Boolean).join('|')}`);
      if (!r.ok) { focusNote = { text: r.code === 2 ? 'SEM WT' : 'FALHOU', until: Date.now() + 2500 }; setTimeout(() => { focusNote = { text: '', until: 0 }; drawAll(); }, 2600); drawAll(); }
    });
    return;
  }
  if (k.kind === 'metric') { k.sent = ''; drawAll(); return; } // toque: só redesenha com o dado mais novo
  // Status: cicla automático → sessão 1 → 2 → … → automático (vale para todos os botões).
  const now = Date.now();
  selectedId = nextSelection(sessionsFor(k, now), selectedId, now);
  log('seleção ->', selectedId ?? 'auto');
  scanner.run(true).then((r) => r && log('scan', JSON.stringify(r)));
  drawAll();
});

setInterval(drawAll, TICK_MS);
setInterval(() => scanner.run(false), SCAN_MS);
scanner.run(true).then((r) => log('scan inicial', JSON.stringify(r)));
