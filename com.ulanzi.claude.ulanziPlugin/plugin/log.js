// Log em arquivo do próprio plugin (<canal>/plugin.log): o log do Studio só diz "finished exitCode=0".
import fs from 'node:fs';
import path from 'node:path';

export function createLog(dir, { max = 256 * 1024 } = {}) {
  const file = path.join(dir, 'plugin.log');
  try { fs.mkdirSync(dir, { recursive: true }); if (fs.statSync(file).size > max) fs.writeFileSync(file, ''); } catch {}
  const log = (...a) => {
    const t = new Date().toISOString().slice(11, 23);
    try { fs.appendFileSync(file, `${t} [${process.pid}] ${a.join(' ')}\n`); } catch {}
  };
  log.file = file;
  return log;
}

/** Registra tudo que pode encerrar o processo, para explicar uma saída "silenciosa". */
export function logLifecycle(log) {
  log('start', `node ${process.version}`, `argv=${process.argv.slice(1).join(' ')}`, `cwd=${process.cwd()}`);
  process.on('exit', (c) => log('exit', `code=${c}`));
  process.on('beforeExit', (c) => log('beforeExit (event loop vazio)', `code=${c}`));
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP', 'SIGBREAK']) { try { process.on(s, () => { log('signal', s); process.exit(0); }); } catch {} }
  process.on('uncaughtException', (e) => { log('uncaughtException', e?.stack || e); process.exit(1); });
  process.on('unhandledRejection', (e) => log('unhandledRejection', e?.stack || e));
}
