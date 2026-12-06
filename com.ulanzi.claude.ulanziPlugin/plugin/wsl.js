// Dispara a varredura (cu-scan.js) dentro do WSL a partir do plugin (Windows).
// Só roda se a distro JÁ estiver ligada — nunca acorda o WSL só para varrer.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** `wsl.exe -l --running -q` imprime UTF-16LE. */
export function decodeWslList(buf) {
  return Buffer.from(buf).toString('utf16le').replace(/\0/g, '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

export function createScanner({ dir, log = () => {}, minGapMs = 3000, exec = execFile, platform = process.platform, now = Date.now }) {
  let busy = false, last = 0;
  const execP = (file, args, opts) => new Promise((res, rej) => exec(file, args, { windowsHide: true, ...opts }, (e, out) => (e ? rej(e) : res(out))));

  async function run(force = false) {
    if (platform !== 'win32' || busy) return null;
    if (now() - last < (force ? minGapMs : 0)) return null;
    let cfg;
    try { cfg = JSON.parse(fs.readFileSync(path.join(dir, 'bridge.json'), 'utf8')); } catch { return null; } // bridge não instalada
    busy = true; last = now();
    try {
      const running = decodeWslList(await execP('wsl.exe', ['-l', '--running', '-q'], { encoding: 'buffer', timeout: 5000 }));
      if (!running.includes(cfg.distro)) return null;
      const out = await execP('wsl.exe', ['-d', cfg.distro, '-e', cfg.node, cfg.scan, cfg.channel], { encoding: 'utf8', timeout: 10000 });
      return JSON.parse(String(out).trim().split('\n').pop());
    } catch (e) { log(`scan: ${e.message}`); return null; }
    finally { busy = false; }
  }
  return { run };
}
