import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { focusTerminal, FOCUS_SCRIPT } from './focus.js';

const fake = (code) => (cmd, args) => { const e = new EventEmitter(); e.args = [cmd, args]; e.kill = () => {}; setImmediate(() => e.emit('exit', code)); return e; };

test('foco: sucesso, sem terminal aberto, recusa do Windows', async () => {
  assert.deepEqual(await focusTerminal({ spawn: fake(0), platform: 'win32' }), { ok: true, code: 0, tab: false });
  assert.deepEqual(await focusTerminal({ spawn: fake(2), platform: 'win32' }), { ok: false, code: 2, tab: false });
  assert.equal((await focusTerminal({ spawn: fake(3), platform: 'win32' })).ok, false);
});

test('foco: passa as dicas de aba por CU_TAB e distingue aba achada de só janela', async () => {
  let env; const spawn = (c, a, o) => { env = o.env.CU_TAB; return fake(0)(c, a); };
  const r = await focusTerminal({ spawn, platform: 'win32', tab: ['Manjando do projeto', null, 'ulanzi'] });
  assert.equal(env, 'Manjando do projeto|ulanzi'); assert.equal(r.tab, true);
  const r5 = await focusTerminal({ spawn: fake(5), platform: 'win32', tab: ['x'] });
  assert.deepEqual([r5.ok, r5.tab], [true, false]); // janela focada, aba não achada
});

test('foco: fora do Windows ou falha ao iniciar não quebra', async () => {
  assert.equal((await focusTerminal({ spawn: fake(0), platform: 'linux' })).code, -1);
  const boom = () => { throw new Error('x'); };
  assert.equal((await focusTerminal({ spawn: boom, platform: 'win32' })).code, -2);
  assert.match(FOCUS_SCRIPT, /WindowsTerminal/);
});
