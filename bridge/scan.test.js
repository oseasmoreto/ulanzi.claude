import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scanSessions, mapStatus, procStart } from './scan.js';

// /proc falso: <proc>/<pid>/stat com o starttime no campo 22
function fake() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-'));
  const home = path.join(root, 'home'), proc = path.join(root, 'proc'), dir = path.join(root, 'chan');
  fs.mkdirSync(path.join(home, '.claude', 'sessions'), { recursive: true }); fs.mkdirSync(proc); fs.mkdirSync(path.join(dir, 'sessions'), { recursive: true });
  const NOW = 1_000_000_000;
  const addProc = (pid, start) => { fs.mkdirSync(path.join(proc, String(pid))); fs.writeFileSync(path.join(proc, String(pid), 'stat'), `${pid} (cla) ude) S 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 ${start} 23`); };
  const addReg = (pid, o) => fs.writeFileSync(path.join(home, '.claude', 'sessions', `${pid}.json`), JSON.stringify({ pid, kind: 'interactive', procStart: '100', cwd: '/h/proj', startedAt: NOW - 1e6, ...o }));
  const read = (id) => JSON.parse(fs.readFileSync(path.join(dir, 'sessions', `${id}.json`), 'utf8'));
  const has = (id) => fs.existsSync(path.join(dir, 'sessions', `${id}.json`));
  return { home, proc, dir, NOW, addProc, addReg, read, has, scan: () => scanSessions({ dir, home, procRoot: proc, now: NOW }) };
}

test('procStart lê o campo 22 mesmo com ")" no nome do comando', () => {
  const f = fake(); f.addProc(5, 4242);
  assert.equal(procStart(5, f.proc), '4242'); assert.equal(procStart(99, f.proc), null);
});

test('mapStatus', () => {
  const now = 1_000_000;
  assert.equal(mapStatus({ status: 'busy' }, now).status, 'working');
  assert.equal(mapStatus({ status: 'shell' }, now).status, 'working');
  assert.equal(mapStatus({ status: 'waiting' }, now).status, 'question');
  assert.equal(mapStatus({ status: 'idle', statusUpdatedAt: now - 10_000 }, now).status, 'done');
  assert.equal(mapStatus({ status: 'idle', statusUpdatedAt: now - 300_000 }, now).status, 'waiting');
});

test('cria sessão varrida para processo vivo; ignora morto, pid reaproveitado e bg', () => {
  const f = fake();
  f.addProc(10, 100); f.addReg(10, { sessionId: 'A', status: 'busy', name: 'x' });
  f.addReg(11, { sessionId: 'B', status: 'busy' });                       // processo não existe
  f.addProc(12, 999); f.addReg(12, { sessionId: 'C', status: 'busy' });   // starttime diferente (pid reaproveitado)
  f.addProc(13, 100); f.addReg(13, { sessionId: 'D', kind: 'bg', status: 'busy' });
  const r = f.scan();
  assert.equal(r.alive, 1);
  assert.equal(f.read('A').status, 'working'); assert.equal(f.read('A').scanned, true); assert.equal(f.read('A').project, 'proj');
  assert.deepEqual(['B', 'C', 'D'].map(f.has), [false, false, false]);
});

test('não sobrescreve sessão gerenciada por hooks; remove morta e pid trocado por /resume', () => {
  const f = fake();
  f.addProc(10, 100); f.addReg(10, { sessionId: 'NEW', status: 'idle', statusUpdatedAt: f.NOW });
  fs.writeFileSync(path.join(f.dir, 'sessions', 'OLD.json'), JSON.stringify({ id: 'OLD', pid: 10, status: 'working', since: 1, updated: f.NOW }));      // mesmo pid, outra sessão
  fs.writeFileSync(path.join(f.dir, 'sessions', 'GONE.json'), JSON.stringify({ id: 'GONE', pid: 777, status: 'idle', since: 1, updated: f.NOW }));      // processo morto
  fs.writeFileSync(path.join(f.dir, 'sessions', 'HOOK.json'), JSON.stringify({ id: 'HOOK', pid: 20, status: 'permission', since: 5, updated: f.NOW - 10 * 60_000 }));
  f.addProc(20, 100); f.addReg(20, { sessionId: 'HOOK', status: 'idle' });
  f.scan();
  assert.deepEqual(['OLD', 'GONE'].map(f.has), [false, false]);
  const h = f.read('HOOK'); assert.equal(h.status, 'permission'); assert.equal(h.since, 5); assert.equal(h.updated, f.NOW); assert.equal(h.scanned, undefined);
  assert.equal(f.read('NEW').status, 'done');
});

test('varrida preserva `since` quando o status não muda', () => {
  const f = fake();
  f.addProc(10, 100); f.addReg(10, { sessionId: 'A', status: 'busy', statusUpdatedAt: 111 });
  f.scan();
  fs.writeFileSync(path.join(f.dir, 'sessions', 'A.json'), JSON.stringify({ ...f.read('A'), since: 50 }));
  f.scan();
  assert.equal(f.read('A').since, 50);
});

test('readTitle: último ai-title/custom-title do transcript (só o final) e transcriptPath', async () => {
  const { readTitle, transcriptPath } = await import('./scan.js');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cut-')), f = path.join(d, 't.jsonl');
  const line = (o) => JSON.stringify(o) + '\n';
  fs.writeFileSync(f, line({ type: 'ai-title', aiTitle: 'Primeiro' }) + 'x'.repeat(5000) + '\n' + line({ type: 'ai-title', aiTitle: 'Pendências "do" projeto' }));
  assert.equal(readTitle(f), 'Pendências "do" projeto');
  fs.appendFileSync(f, line({ type: 'custom-title', customTitle: 'Nome manual' }));
  assert.equal(readTitle(f), 'Nome manual');
  assert.equal(readTitle(f, 40), 'Nome manual'); // lê só o final do arquivo
  assert.equal(readTitle(path.join(d, 'nao-existe')), null);
  assert.equal(transcriptPath('/h', '/home/u/games/my.game', 'id1'), '/h/.claude/projects/-home-u-games-my-game/id1.jsonl');
});
