// Folha de contato dos botões de métrica em vários níveis/estados.  node dev/sheet-metric.mjs saida.png
import fs from 'node:fs';
import { metricModel } from '../plugin/metrics.js';
import { renderMetric } from '../plugin/render.js';
import { encodePng } from '../plugin/png.js';
import { SIZE } from '../plugin/pixel.js';

const now = Date.now(), r = (h) => Math.floor(now / 1000) + h * 3600;
const u = (a, b) => ({ updated: now, five_hour: { used_percentage: a, resets_at: r(2.1) }, seven_day: { used_percentage: b, resets_at: r(80) } });
const sm = (c, $) => ({ updated: now, ctx: c, cost: $, model: 'Sonnet 5.5' });
const list = [
  metricModel('five', u(2, 13), null, now), metricModel('five', u(72, 13), null, now), metricModel('five', u(100, 13), null, now), metricModel('five', null, null, now),
  metricModel('seven', u(2, 13), null, now), metricModel('context', null, sm(26, 8.99), now), metricModel('context', null, sm(95, 8.99), now), metricModel('cost', null, sm(26, 8.99), now),
  metricModel('cost', null, sm(26, 123.4), now), metricModel('cost', null, { ...sm(26, 8.99), updated: now - 3600e3 }, now), metricModel('context', null, null, now), metricModel('five', { ...u(50, 1), five_hour: { used_percentage: 50, resets_at: r(-1) } }, null, now),
];
const cols = 4, rows = Math.ceil(list.length / cols), W = cols * SIZE + (cols + 1) * 8, H = rows * SIZE + (rows + 1) * 8, sheet = new Uint8Array(W * H * 4);
for (let i = 0; i < W * H; i++) sheet.set([34, 34, 38, 255], i * 4);
list.forEach((m, n) => {
  const x = renderMetric(m), idx = x.frames[0], ox = 8 + (n % cols) * (SIZE + 8), oy = 8 + Math.floor(n / cols) * (SIZE + 8);
  for (let y = 0; y < SIZE; y++) for (let xx = 0; xx < SIZE; xx++) sheet.set([...x.palette[idx[y * SIZE + xx]], 255], ((oy + y) * W + ox + xx) * 4);
});
fs.writeFileSync(process.argv[2] || 'metric-sheet.png', encodePng(W, H, sheet));
