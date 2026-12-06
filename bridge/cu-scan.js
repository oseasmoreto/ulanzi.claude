#!/usr/bin/env node
// Uso: node cu-scan.js <channelDir>   → imprime um JSON {alive, wrote, removed}. Nunca falha.
import { scanSessions } from './scan.js';
try {
  const dir = process.argv[2] || process.env.CU_DIR;
  console.log(JSON.stringify(dir ? scanSessions({ dir }) : { error: 'sem canal' }));
} catch (e) { console.log(JSON.stringify({ error: String(e.message || e) })); }
process.exit(0);
