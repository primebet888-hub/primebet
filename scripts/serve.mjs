// Servidor de PrimeBet: sirve la web en http://localhost:5173 y actualiza los datos solo.
// - Cada UPDATE_MIN minutos (15 por defecto) descarga lo nuevo y recalcula las probabilidades.
// - Si hay partidos en juego o recién terminados, acelera a cada 5 minutos.
// - La web detecta la versión nueva y se refresca sin recargar la página.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { ROOT } from './lib.mjs';

const PUB = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const port = +process.env.PORT || 5173;
const UPDATE_MIN = +process.env.UPDATE_MIN || 15;
const AUTO = process.env.NO_AUTO_UPDATE ? false : true;
const status = { running: false, last: null, lastOk: null, lastError: null, next: null };

const gzCache = new Map(); // ruta → { mtime, buf }
function gz(file) {
  const m = fs.statSync(file).mtimeMs; const c = gzCache.get(file);
  if (c && c.mtime === m) return c.buf;
  const buf = zlib.gzipSync(fs.readFileSync(file), { level: 6 }); gzCache.set(file, { mtime: m, buf }); return buf;
}

http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/api/status') { res.writeHead(200, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' }); return res.end(JSON.stringify(status)); }
  if (url === '/api/update' && req.method === 'POST') { runUpdate('manual'); res.writeHead(202); return res.end('{}'); }
  const p = decodeURIComponent(url).split('/').filter((x) => x && x !== '..').join(path.sep);
  const file = path.join(PUB, p || 'index.html');
  if (!file.startsWith(PUB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('No encontrado'); }
  const type = TYPES[path.extname(file)] || 'application/octet-stream';
  const headers = { 'Content-Type': type, 'Cache-Control': 'no-cache' };
  if (/gzip/.test(req.headers['accept-encoding'] || '') && /text|json|javascript/.test(type)) {
    res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip' }); return res.end(gz(file));
  }
  res.writeHead(200, headers); fs.createReadStream(file).pipe(res);
}).listen(port, async () => {
  console.log(`PrimeBet en http://localhost:${port}${AUTO ? ` · actualización automática cada ${UPDATE_MIN} min` : ''}`);
  const { networkInterfaces } = await import('node:os');
  const ips = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  for (const ip of ips) console.log(`  En tu misma WiFi: http://${ip}:${port}`);
});

function run(script) {
  return new Promise((resolve, reject) => {
    const ch = spawn(process.execPath, [path.join(ROOT, 'scripts', script)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; ch.stdout.on('data', (d) => (out += d)); ch.stderr.on('data', (d) => (out += d));
    ch.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(out.slice(-500) || 'código ' + code))));
  });
}

// ¿Hay algún partido en juego o que empezó hace menos de 4 h? Entonces actualizamos más a menudo.
function liveWindow() {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'raw.json'), 'utf8'));
    const now = Date.now(); const ups = [];
    for (const L of Object.values(v.football || {})) ups.push(...L.upcoming);
    ups.push(...(v.nba?.upcoming || []));
    return ups.some((u) => { const t = new Date(u.date).getTime(); return t < now + 10 * 60e3 && t > now - 4 * 3600e3; });
  } catch { return false; }
}

let timer = null;
async function runUpdate(reason = 'programada') {
  if (status.running) return;
  status.running = true; status.last = new Date().toISOString();
  console.log(`[${new Date().toLocaleTimeString()}] Actualizando datos (${reason})…`);
  try {
    await run('collect.mjs');
    const out = await run('model.mjs');
    status.lastOk = new Date().toISOString(); status.lastError = null;
    console.log(out.split('\n')[0]);
  } catch (e) { status.lastError = e.message; console.warn('  ! Error al actualizar:', e.message); }
  status.running = false;
  schedule();
}
function schedule() {
  if (!AUTO) return;
  clearTimeout(timer);
  const min = liveWindow() ? Math.min(5, UPDATE_MIN) : UPDATE_MIN;
  status.next = new Date(Date.now() + min * 60e3).toISOString();
  timer = setTimeout(() => runUpdate(min < UPDATE_MIN ? 'partidos en juego' : 'programada'), min * 60e3);
}
if (AUTO) {
  // Primera actualización al arrancar si los datos tienen más de 10 minutos.
  const v = path.join(PUB, 'version.json');
  const age = fs.existsSync(v) ? (Date.now() - fs.statSync(v).mtimeMs) / 60e3 : 1e9;
  if (age > 10) runUpdate('al arrancar'); else schedule();
}
