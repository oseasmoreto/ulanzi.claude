#!/usr/bin/env node
// Instala (ou remove com --uninstall) os hooks do claude.ulanzi em ~/.claude/settings.json.
// Backup em settings.json.bak-claude-ulanzi, idempotente, só toca em `hooks` e `statusLine`.
// statusLine: troca a do probe pela nossa (cu-status.js); uma statusline de outra origem é guardada em
// <bridge>/prev-statusline.txt e encadeada (cu-status.js a executa e mostra a saída dela). --uninstall a restaura.
// Uso: node setup-claude.js <bridgeDir> <channelDir>   |   node setup-claude.js --uninstall
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SETTINGS = path.join(os.homedir(), '.claude', 'settings.json');
const TAG = 'cu-hook.js';
const EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Notification', 'PermissionRequest', 'Stop', 'SessionEnd'];
const SL_TAG = 'cu-status.js', PROBE_TAG = 'probe-hooks.js';
const uninstall = process.argv.includes('--uninstall');
const [argBridge, channelDir] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const bridgeDir = argBridge || path.join(os.homedir(), '.claude-ulanzi', 'bridge');
const prevFile = path.join(bridgeDir, 'prev-statusline.txt');
if (!uninstall && (!argBridge || !channelDir)) { console.error('uso: setup-claude.js <bridgeDir> <channelDir> | --uninstall'); process.exit(1); }

const cfg = JSON.parse(fs.readFileSync(SETTINGS, 'utf8'));
const bak = SETTINGS + '.bak-claude-ulanzi';
if (!fs.existsSync(bak)) fs.copyFileSync(SETTINGS, bak);

cfg.hooks = cfg.hooks || {};
for (const ev of EVENTS) {
  const list = (cfg.hooks[ev] || []).filter((g) => !JSON.stringify(g).includes(TAG));
  if (!uninstall) {
    const waitMs = process.env.CU_WAIT_MS === undefined ? 120000 : Number(process.env.CU_WAIT_MS);
    const cmd = `CU_DIR="${channelDir}" CU_WAIT_MS=${waitMs} "${process.execPath}" "${path.join(bridgeDir, TAG)}"`;
    const hook = { type: 'command', command: cmd };
    if (ev === 'PermissionRequest' && waitMs > 0) hook.timeout = Math.ceil(waitMs / 1000) + 10; // o hook espera o botão
    list.push({ matcher: '', hooks: [hook] });
  }
  if (list.length) cfg.hooks[ev] = list; else delete cfg.hooks[ev];
}
if (!Object.keys(cfg.hooks).length) delete cfg.hooks;

const cur = cfg.statusLine, curCmd = typeof cur?.command === 'string' ? cur.command : '';
if (uninstall) {
  if (curCmd.includes(SL_TAG)) {
    let prev = ''; try { prev = fs.readFileSync(prevFile, 'utf8').trim(); } catch {}
    if (prev) cfg.statusLine = { type: 'command', command: prev }; else delete cfg.statusLine;
  }
  fs.rmSync(prevFile, { force: true });
} else if (cur && !curCmd) {
  console.log('! statusLine existente (não é comando) mantida:', JSON.stringify(cur));
} else {
  if (curCmd && !curCmd.includes(SL_TAG) && !curCmd.includes(PROBE_TAG)) { fs.mkdirSync(bridgeDir, { recursive: true }); fs.writeFileSync(prevFile, curCmd); }
  else if (!curCmd.includes(SL_TAG)) fs.rmSync(prevFile, { force: true });
  cfg.statusLine = { type: 'command', command: `CU_DIR="${channelDir}" "${process.execPath}" "${path.join(bridgeDir, SL_TAG)}"` };
}
fs.writeFileSync(SETTINGS, JSON.stringify(cfg, null, 2) + '\n');
console.log(uninstall ? 'hooks e statusline do claude.ulanzi removidos.' : 'hooks e statusline do claude.ulanzi instalados. Reinicie as sessões do Claude Code.');
