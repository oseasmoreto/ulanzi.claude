import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SETUP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'setup-claude.js');

function sandbox(statusLine) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cuh-'));
  fs.mkdirSync(path.join(home, '.claude'));
  const cfg = statusLine ? { statusLine } : {};
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify(cfg));
  const bridge = path.join(home, '.claude-ulanzi', 'bridge'); // o mesmo que o instalador usa (e o --uninstall assume)
  const run = (...a) => spawnSync(process.execPath, [SETUP, ...a], { env: { ...process.env, HOME: home }, encoding: 'utf8', timeout: 10000 });
  const read = () => JSON.parse(fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8'));
  return { home, bridge, run, read, prev: path.join(bridge, 'prev-statusline.txt') };
}

test('sem statusline: instala a nossa; --uninstall remove', () => {
  const s = sandbox();
  assert.equal(s.run(s.bridge, '/canal').status, 0);
  assert.match(s.read().statusLine.command, /cu-status\.js/);
  assert.equal(fs.existsSync(s.prev), false);
  s.run('--uninstall');
  assert.equal(s.read().statusLine, undefined);
});

test('statusline do usuário é guardada, encadeada e restaurada (idempotente)', () => {
  const s = sandbox({ type: 'command', command: 'meu-statusline --x' });
  s.run(s.bridge, '/canal'); s.run(s.bridge, '/canal'); // 2ª vez não pode perder a original
  assert.equal(fs.readFileSync(s.prev, 'utf8'), 'meu-statusline --x');
  assert.match(s.read().statusLine.command, /cu-status\.js/);
  s.run('--uninstall');
  assert.deepEqual(s.read().statusLine, { type: 'command', command: 'meu-statusline --x' });
});

test('statusline do probe é substituída sem virar "anterior"', () => {
  const s = sandbox({ type: 'command', command: 'node /x/probe-hooks.js statusline' });
  s.run(s.bridge, '/canal');
  assert.equal(fs.existsSync(s.prev), false);
  assert.match(s.read().statusLine.command, /cu-status\.js/);
});
