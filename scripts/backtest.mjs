// PrimeBet — prueba con partidos ya jugados (fútbol).
// Para cada día pasado, el modelo solo ve los partidos anteriores a ese día, predice los de ese día
// y luego se compara con lo que pasó de verdad. Así medimos si "80 %" acierta de verdad 8 de cada 10.
// Uso: node scripts/backtest.mjs [días=28]   → escribe data/backtest.json y scripts/calibration.json
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib.mjs';
import { footballLeague, picks, CUPS } from './model.mjs';
import { grade } from './grade.mjs';

const DAYS = +process.argv[2] || 28;
const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'raw.json'), 'utf8'));
const rows = [];
const now = Date.now();
for (const [code, L] of Object.entries(raw.football || {})) {
  if (CUPS.has(code)) continue;
  for (let d = DAYS; d >= 1; d--) {
    const from = new Date(now - d * 864e5); from.setUTCHours(0, 0, 0, 0);
    const to = new Date(from.getTime() + 864e5);
    const day = L.matches.filter((m) => new Date(m.date) >= from && new Date(m.date) < to);
    if (!day.length) continue;
    const hist = L.matches.filter((m) => new Date(m.date) < from);
    const upcoming = day.map((m) => ({ id: m.id, date: m.date, home: { ...m.home, score: undefined, s: undefined }, away: { ...m.away, score: undefined, s: undefined }, ctx: {} }));
    picks.length = 0;
    try { footballLeague(code, { ...L, matches: hist, upcoming }); } catch (e) { continue; }
    const byId = Object.fromEntries(day.map((m) => [m.id, m]));
    for (const p of picks) {
      const g = grade(p, byId[p.eid]); if (g == null) continue;
      rows.push({ d: from.toISOString().slice(0, 10), lg: code, kind: p.kind, cat: p.cat, p: p.p, y: g, hist: p.hist || null });
    }
  }
}

// ---- Informe ----
const BANDS = [0.5, 0.6, 0.7, 0.8, 0.9, 1.01];
const table = (list) => BANDS.slice(0, -1).map((lo, i) => {
  const b = list.filter((r) => r.p >= lo && r.p < BANDS[i + 1]);
  return { band: `${lo * 100}-${Math.round(BANDS[i + 1] * 100)}%`, n: b.length, pred: b.length ? +(b.reduce((s, r) => s + r.p, 0) / b.length).toFixed(3) : null, real: b.length ? +(b.reduce((s, r) => s + r.y, 0) / b.length).toFixed(3) : null };
});
const groups = {};
for (const r of rows) (groups[r.kind + ' · ' + r.cat] ||= []).push(r);
const report = { days: DAYS, n: rows.length, overall: table(rows), byCat: Object.fromEntries(Object.entries(groups).filter(([, l]) => l.length >= 150).map(([k, l]) => [k, table(l)])) };

// ---- Calibración por grupo y franja: corrige la diferencia entre lo previsto y lo real, con prudencia si hay pocos datos ----
const EDGES = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1.01];
function fit(list) {
  const pts = [];
  for (let i = 0; i < EDGES.length - 1; i++) {
    const b = list.filter((r) => r.p >= EDGES[i] && r.p < EDGES[i + 1]); if (!b.length) continue;
    const pred = b.reduce((s, r) => s + r.p, 0) / b.length, real = b.reduce((s, r) => s + r.y, 0) / b.length;
    pts.push([+pred.toFixed(3), +((real - pred) * b.length / (b.length + 250)).toFixed(3)]);
  }
  return pts;
}
export const applyCal = (pts, p) => {
  if (!pts?.length) return p; let d;
  if (p <= pts[0][0]) d = pts[0][1]; else if (p >= pts[pts.length - 1][0]) d = pts[pts.length - 1][1];
  else for (let i = 1; i < pts.length; i++) if (p <= pts[i][0]) { const t = (p - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); d = pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1]); break; }
  return Math.min(0.97, Math.max(0.01, p + d));
};
const brier = (list, f) => list.reduce((s, r) => s + (f(r.p) - r.y) ** 2, 0) / list.length;
// Validación honesta: se ajusta con los días más antiguos y se prueba con los más recientes
const cut = [...new Set(rows.map((r) => r.d))].sort(); const mid = cut[Math.floor(cut.length * 0.6)];
const cal = { football: {} };
const val = [];
for (const [k, l] of Object.entries(groups)) {
  if (l.length < 300) continue;
  const tr = l.filter((r) => r.d < mid), te = l.filter((r) => r.d >= mid); if (tr.length < 150 || te.length < 80) continue;
  const c = fit(tr); const hi = te.filter((r) => r.p >= 0.7);
  const before = brier(te, (p) => p), after = brier(te, (p) => applyCal(c, p));
  val.push({ grupo: k, n: l.length, brierAntes: +before.toFixed(4), brierDespues: +after.toFixed(4), altasAntes: hi.length ? +brier(hi, (p) => p).toFixed(4) : null, altasDespues: hi.length ? +brier(hi, (p) => applyCal(c, p)).toFixed(4) : null });
  if (after < before) cal.football[k] = fit(l); // solo se aplica si mejora en días que no vio
}
report.validation = val;
fs.writeFileSync(path.join(ROOT, 'data', 'bt_rows.json'), JSON.stringify(rows));
fs.writeFileSync(path.join(ROOT, 'data', 'backtest.json'), JSON.stringify(report, null, 1));
fs.writeFileSync(path.join(ROOT, 'scripts', 'calibration.json'), JSON.stringify({ generatedAt: new Date().toISOString(), days: DAYS, ...cal }, null, 1));
console.log(`Backtest fútbol: ${rows.length} selecciones evaluadas en ${DAYS} días`);
console.table(report.overall);
const bri = (l) => +(l.reduce((s, r) => s + (r.p - r.y) ** 2, 0) / l.length).toFixed(5);
console.log('BRIER', JSON.stringify({ todo: bri(rows), equipo: bri(rows.filter((r) => r.kind === 'team')), goles: bri(rows.filter((r) => /Goles|Resultado|Doble|Empate|Hándicap|Ambos|Portería|parte/.test(r.cat))), jugador: bri(rows.filter((r) => r.kind === 'player')) }));
console.table(val);
