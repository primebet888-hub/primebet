// Utilidades compartidas: fetch con reintentos, caché en disco y pool de concurrencia.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CACHE = path.join(ROOT, 'data', 'cache');
fs.mkdirSync(CACHE, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let calls = 0;
export const stats = () => calls;

/**
 * Descarga JSON. Si `permanent` es true, guarda en caché para siempre
 * (partidos ya terminados no cambian); si no, la caché dura `ttlMin` minutos.
 */
// Límite de ritmo común a todas las descargas: ESPN bloquea (HTTP 403/429) si se le piden demasiadas cosas a la vez.
const MAX_ACTIVE = 4, MIN_GAP_MS = 150;
let active = 0, lastStart = 0, pausedUntil = 0; const waiting = [];
async function slot() {
  while (active >= MAX_ACTIVE) await new Promise((r) => waiting.push(r));
  active++;
  for (;;) { const wait = Math.max(pausedUntil - Date.now(), lastStart + MIN_GAP_MS - Date.now()); if (wait <= 0) break; await sleep(wait); }
  lastStart = Date.now();
}
const release = () => { active--; waiting.shift()?.(); };

/**
 * Descarga JSON. Si `permanent` es true, guarda en caché para siempre
 * (partidos ya terminados no cambian); si no, la caché dura `ttlMin` minutos.
 * Si la descarga falla y hay una copia antigua en caché, se usa esa.
 */
export async function getJSON(url, { permanent = false, ttlMin = 30 } = {}) {
  const key = crypto.createHash('md5').update(url).digest('hex');
  const file = path.join(CACHE, key + '.json');
  const cached = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
  if (fs.existsSync(file)) {
    const age = (Date.now() - fs.statSync(file).mtimeMs) / 60000;
    if (permanent || age < ttlMin) { const c = cached(); if (c) return c; }
  }
  for (let i = 0; i < 6; i++) {
    await slot();
    try {
      calls++;
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (PrimeBet data collector)' } });
      if (r.status === 404 || r.status === 400) return null;
      if (r.status === 403 || r.status === 429) { pausedUntil = Math.max(pausedUntil, Date.now() + 20000 * (i + 1)); throw new Error('HTTP ' + r.status + ' (pausa)'); }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      fs.writeFileSync(file, JSON.stringify(j));
      return j;
    } catch (e) {
      if (i === 5) { console.warn('  ! fallo', url, e.message); return fs.existsSync(file) ? cached() : null; }
      await sleep(1000 * (i + 1));
    } finally { release(); }
  }
}

export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

export function days(from, to) {
  const out = []; const d = new Date(from + 'T12:00:00Z'); const end = new Date(to + 'T12:00:00Z');
  while (d <= end) { out.push(d.toISOString().slice(0, 10).replace(/-/g, '')); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
}
export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const num = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
export const americanToDecimal = (a) => { const x = num(a); if (!x) return null; return x > 0 ? 1 + x / 100 : 1 + 100 / -x; };
