import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { decodeWslList, createScanner } from './wsl.js';

const utf16 = (s) => Buffer.from(s, 'utf16le');

test('decodeWslList lê a saída UTF-16LE do wsl.exe', () => {
  assert.deepEqual(decodeWslList(utf16('Ubuntu\r\nDebian\r\n')), ['Ubuntu', 'Debian']);
  assert.deepEqual(decodeWslList(utf16('')), []);
});

function setup(running) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-'));
  fs.writeFileSync(path.join(dir, 'bridge.json'), JSON.stringify({ distro: 'Ubuntu', node: '/n/node', scan: '/b/cu-scan.js', channel: '/mnt/c/x' }));
  const calls = [];
  const exec = (file, args, opts, cb) => {
    calls.push(args);
    if (args[0] === '-l') cb(null, utf16(running)); else cb(null, 'ruído\n{"alive":2,"wrote":1,"removed":0}\n');
  };
  return { dir, calls, scanner: createScanner({ dir, exec, platform: 'win32' }) };
}

test('varre quando a distro está ligada e devolve o resultado', async () => {
  const { scanner, calls } = setup('Ubuntu\r\n');
  assert.deepEqual(await scanner.run(true), { alive: 2, wrote: 1, removed: 0 });
  assert.deepEqual(calls[1], ['-d', 'Ubuntu', '-e', '/n/node', '/b/cu-scan.js', '/mnt/c/x']);
});

test('não acorda o WSL: distro desligada → nenhuma varredura', async () => {
  const { scanner, calls } = setup('Debian\r\n');
  assert.equal(await scanner.run(true), null); assert.equal(calls.length, 1);
});

test('fora do Windows, ou sem bridge.json, não faz nada', async () => {
  const { dir } = setup('Ubuntu');
  assert.equal(await createScanner({ dir, platform: 'linux', exec: () => assert.fail() }).run(true), null);
  const vazio = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-'));
  assert.equal(await createScanner({ dir: vazio, platform: 'win32', exec: () => assert.fail() }).run(true), null);
});
