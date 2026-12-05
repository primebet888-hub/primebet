// PrimeBet — motor de probabilidades. Lee data/raw.json y genera public/data.js
// Uso: node scripts/model.mjs
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { grade } from './grade.mjs';
import { ROOT } from './lib.mjs';
import { clamp, sum, mean, variance, wmean, poisPmf, poisGE, countGE, normCdf, normGE, hitRate, blend, cap, r3, r2, r1 } from './stats.mjs';

const NOW = new Date().toISOString();
export const CUPS = new Set(['uefa.champions', 'uefa.europa', 'uefa.europa.conf', 'esp.copa_del_rey']);
export const picks = []; // todas las selecciones de próximos eventos
const fair = (p) => r2(1 / Math.max(p, 0.01));
const shrink = (x, n, k = 6) => (x * n + 1 * k) / (n + k); // factor → 1 con poca muestra
const pct = (vals, k) => `${vals.filter((x) => x >= k).length}/${vals.length}`;
const fmtLine = (x) => String(x).replace('.', ',');
const TIERS = [0.95, 0.9, 0.8, 0.7, 0.6, 0.5];

// Mezcla el modelo propio (35 %) con la probabilidad del mercado sin margen (65 %) cuando hay cuotas reales.
function withMarket(list) {
  const groups = {}; for (const m of list) if (m.o && m.g) (groups[m.g] ||= []).push(m);
  for (const g of Object.values(groups)) {
    if (g.length < 2) continue;
    const tot = sum(g.map((m) => 1 / m.o));
    for (const m of g) { m.mkt = (1 / m.o) / tot; m.p = 0.35 * m.p + 0.65 * m.mkt; }
  }
  return list;
}
const finalize = (list) => withMarket(list).map(({ k, lab, cat, p, o, model, mkt }) => ({ k, lab, cat, p: r3(cap(p)), model: r3(model), mkt: mkt ? r3(mkt) : null, fair: fair(cap(p)), odds: o ? r2(o) : null, edge: o ? r3(cap(p) * o - 1) : null }));

// Por jugador y estadística: para cada escalón de probabilidad (95, 90, 80, 70, 60, 50 %) nos quedamos con la línea más alta que lo supera.
function prune(cands) {
  const by = {}; for (const c of cands) (by[c.grp] ||= []).push(c);
  const keep = [];
  for (const arr of Object.values(by)) {
    arr.sort((a, b) => b.line - a.line);
    const sel = new Set(); for (const t of TIERS) { const c = arr.find((x) => x.p >= t); if (c) sel.add(c); }
    for (const c of sel) { delete c.grp; keep.push(c); }
  }
  return keep;
}

// Mercados "más/menos de X,5" alrededor de la media esperada.
function overUnder(name, cat, m, v, prefix = '', span = [-3, 3]) {
  const out = []; const base = Math.floor(m);
  for (let d = span[0]; d <= span[1]; d++) {
    const L = base + d + 0.5; if (L < 0.5) continue;
    const pO = countGE(Math.ceil(L), m, v);
    out.push({ k: `${prefix}o${L}`, lab: `Más de ${fmtLine(L)} ${name}`, cat, p: pO }, { k: `${prefix}u${L}`, lab: `Menos de ${fmtLine(L)} ${name}`, cat, p: 1 - pO });
  }
  return out;
}
function pushTeamPicks(sport, league, ev, label, markets, note) {
  for (const m of markets) if (m.p >= 0.5) picks.push({ sport, league, eid: ev.id, date: ev.date, match: label, who: 'Partido', mk: m.k, lab: m.lab, cat: m.cat, p: m.p, fair: m.fair, odds: m.odds, edge: m.edge, kind: 'team', note });
}
const daysBetween = (a, b) => (new Date(b) - new Date(a)) / 864e5;

// =====================================================================
// FÚTBOL
// =====================================================================
const FB_MARKETS = [
  // [clave, umbral, etiqueta, categoría]
  ['sh', 1, 'Al menos 1 remate', 'Remates'], ['sh', 2, '2+ remates', 'Remates'], ['sh', 3, '3+ remates', 'Remates'], ['sh', 4, '4+ remates', 'Remates'], ['sh', 5, '5+ remates', 'Remates'],
  ['sot', 1, 'Al menos 1 remate a puerta', 'Remates a puerta'], ['sot', 2, '2+ remates a puerta', 'Remates a puerta'], ['sot', 3, '3+ remates a puerta', 'Remates a puerta'],
  ['g', 1, 'Marca gol', 'Goleador'], ['g', 2, 'Marca 2+ goles', 'Goleador'], ['a', 1, 'Da una asistencia', 'Asistencias'], ['ga', 1, 'Gol o asistencia', 'Goleador'],
  ['fc', 1, 'Comete al menos 1 falta', 'Faltas'], ['fc', 2, 'Comete 2+ faltas', 'Faltas'], ['fc', 3, 'Comete 3+ faltas', 'Faltas'],
  ['fs', 1, 'Recibe al menos 1 falta', 'Faltas recibidas'], ['fs', 2, 'Recibe 2+ faltas', 'Faltas recibidas'], ['fs', 3, 'Recibe 3+ faltas', 'Faltas recibidas'], ['fs', 4, 'Recibe 4+ faltas', 'Faltas recibidas'],
  ['yc', 1, 'Ve tarjeta', 'Tarjetas'], ['off', 1, 'Cae en fuera de juego', 'Fueras de juego'], ['off', 2, '2+ fueras de juego', 'Fueras de juego'],
  ['tk', 1, 'Al menos 1 entrada', 'Entradas'], ['tk', 2, '2+ entradas', 'Entradas'], ['tk', 3, '3+ entradas', 'Entradas'], ['tk', 4, '4+ entradas', 'Entradas'],
];
const GK_MARKETS = [['sv', 1, 'Al menos 1 parada'], ['sv', 2, '2+ paradas'], ['sv', 3, '3+ paradas'], ['sv', 4, '4+ paradas'], ['sv', 5, '5+ paradas']];
const FB_OPP_KEY = { sh: 'shA', sot: 'sotA', g: 'gA', a: 'gA', ga: 'gA', fc: 'fsA', fs: 'fcA', yc: 'ycF', off: 'offA', sv: 'sotFor' };
// Frases que indican vuelta o buena noticia: no cuentan como baja.
const OK_RE = /(return|back in|back from|ease|fit again|recovered|cleared|available|scores|scored|starts|boost)/i;
const INJ_RE = /(injur|out for|out until|ruled out|sidelined|hamstring|knee|ankle|calf|thigh|groin|muscle|surgery|fracture|bruis|concuss|sprain|strain|illness|will miss|to miss|doubt|lesi|baja|suspen|\bban\b|banned)/i;

export function footballLeague(code, L) {
  const teams = {}; const players = {};
  const T = (t) => (teams[t.id] ||= { id: t.id, abbr: t.abbr, name: t.name, logo: t.logo, games: [] });
  let htGoals = 0, ftGoalsWithHt = 0;
  for (const m of L.matches) {
    if (m.ht?.[0] != null && m.ht?.[1] != null) { htGoals += m.ht[0] + m.ht[1]; ftGoalsWithHt += m.home.score + m.away.score; }
    for (const [me, op, home] of [[m.home, m.away, 1], [m.away, m.home, 0]]) {
      const s = me.s, o = op.s;
      T(me).games.push({ id: m.id, d: m.date, home, opp: op.abbr, oppId: op.id, gf: me.score, ga: op.score,
        sh: s.sh || 0, shA: o.sh || 0, sot: s.sot || 0, sotA: o.sot || 0, cor: s.cor || 0, corA: o.cor || 0,
        fc: s.fc || 0, fcA: o.fc || 0, yc: s.yc || 0, ycA: o.yc || 0, off: s.off || 0, offA: o.off || 0,
        pos: s.pos || 0, pa: s.pa || 0, pt: s.pt || 0, tk: s.tk || 0, tkw: s.tkw || 0, int: s.int || 0, clr: s.clr || 0, cr: s.cr || 0, sv: s.sv || 0 });
    }
    for (const p of m.players) {
      const isHome = p.t === m.home.id; const opp = isHome ? m.away : m.home;
      const P = (players[p.id] ||= { id: p.id, n: p.n, pos: p.pos, t: p.t, log: [] });
      P.t = p.t; P.pos = p.pos || P.pos;
      P.log.push({ mid: m.id, d: m.date, opp: opp.abbr, oppId: opp.id, home: isHome ? 1 : 0, st: p.st,
        g: p.g || 0, a: p.a || 0, sh: p.sh || 0, sot: p.sot || 0, fc: p.fc || 0, fs: p.fs || 0, off: p.off || 0, yc: p.yc || 0, rc: p.rc || 0, sv: p.sv || 0, tk: p.tk ?? null });
    }
  }
  const htRatio = ftGoalsWithHt > 50 ? htGoals / ftGoalsWithHt : 0.44;
  const tl = Object.values(teams);
  const KEYS = ['gf', 'ga', 'sh', 'shA', 'sot', 'sotA', 'cor', 'corA', 'fc', 'fcA', 'yc', 'ycA', 'off', 'offA', 'pos', 'pa', 'pt', 'tk', 'tkw', 'int', 'clr', 'cr', 'sv'];
  for (const t of tl) {
    t.games.sort((a, b) => a.d.localeCompare(b.d));
    const g = t.games, n = g.length; t.n = n;
    t.avg = {}; t.var = {};
    for (const k of KEYS) { const vals = g.map((x) => x[k]); t.avg[k] = mean(vals); t.var[k] = variance(vals); }
    t.avg.ycF = t.avg.ycA; t.avg.fsA = t.avg.fcA; t.avg.gA = t.avg.ga; t.avg.sotFor = t.avg.sot;
    t.form = g.slice(-5).map((x) => (x.gf > x.ga ? 'G' : x.gf === x.ga ? 'E' : 'P')).join('');
    t.pts = sum(g.map((x) => (x.gf > x.ga ? 3 : x.gf === x.ga ? 1 : 0)));
    const rec = (arr) => `${arr.filter((x) => x.gf > x.ga).length}-${arr.filter((x) => x.gf === x.ga).length}-${arr.filter((x) => x.gf < x.ga).length}`;
    t.homeRec = rec(g.filter((x) => x.home)); t.awayRec = rec(g.filter((x) => !x.home));
    t.cleanSheets = g.filter((x) => x.ga === 0).length; t.btts = g.filter((x) => x.gf > 0 && x.ga > 0).length; t.over25 = g.filter((x) => x.gf + x.ga >= 3).length;
  }
  const lg = {}; for (const k of ['gf', 'sh', 'sot', 'cor', 'fc', 'yc', 'off']) lg[k] = mean(tl.map((t) => t.avg[k]));
  Object.assign(lg, { shA: lg.sh, sotA: lg.sot, gA: lg.gf, fsA: lg.fc, fcA: lg.fc, ycF: lg.yc, offA: lg.off, corA: lg.cor, sotFor: lg.sot });
  const nM = L.matches.length || 1;
  lg.homeGoals = sum(L.matches.map((m) => m.home.score)) / nM; lg.awayGoals = sum(L.matches.map((m) => m.away.score)) / nM;
  lg.homeShots = sum(L.matches.map((m) => m.home.s.sh || 0)) / nM; lg.awayShots = sum(L.matches.map((m) => m.away.s.sh || 0)) / nM;
  lg.htRatio = htRatio;
  const homeShotF = lg.homeShots && lg.awayShots ? Math.sqrt(lg.homeShots / lg.awayShots) : 1.05;
  const conv = sum(tl.map((t) => t.avg.gf)) / Math.max(sum(tl.map((t) => t.avg.sot)), 1);
  for (const t of tl) {
    const attG = t.avg.gf / (lg.gf || 1), attS = (t.avg.sot * conv) / (lg.gf || 1);
    const defG = t.avg.ga / (lg.gf || 1), defS = (t.avg.sotA * conv) / (lg.gf || 1);
    t.att = shrink(0.5 * attG + 0.5 * attS, t.n); t.def = shrink(0.5 * defG + 0.5 * defS, t.n);
  }
  const oppFactor = (oppId, key) => { const o = teams[oppId]; if (!o || !lg[key]) return 1; return clamp(shrink(o.avg[key] / lg[key], o.n), 0.6, 1.6); };
  // Esperanza de una estadística de equipo contra un rival concreto
  const expStat = (X, Y, k, kA) => (X.avg[k] * Y.avg[kA]) / (lg[k] || 1);

  // Noticias de lesiones de toda la liga (ESPN publica titulares como "X (hamstring) out until January")
  const injuryNews = [];
  // Partimos cada noticia en frases/cláusulas: solo cuenta si el nombre y la palabra de lesión van en la misma.
  for (const u of L.upcoming) for (const a of u.ctx?.news || []) for (const cl of `${a.h}. ${a.d}`.split(/[.;:]\s+|\s+but\s+|\s+as\s+|,\s+while\s+/i)) if (INJ_RE.test(cl) && !OK_RE.test(cl)) injuryNews.push(cl.trim());
  const newsFlag = (P, teamName) => {
    const sur = P.n.split(' ').pop(); const club = teamName.split(' ')[0];
    return injuryNews.find((t) => t.includes(P.n) || (sur.length >= 4 && t.includes(sur) && t.includes(club)));
  };

  const events = [];
  for (const u of L.upcoming) {
    const H = teams[u.home.id], A = teams[u.away.id]; if (!H || !A || H.n < 3 || A.n < 3) continue;
    const lh = lg.homeGoals * H.att * A.def, la = lg.awayGoals * A.att * H.def;
    const grid = (a, b) => { const g = []; for (let i = 0; i < 11; i++) for (let j = 0; j < 11; j++) g.push([i, j, poisPmf(i, a) * poisPmf(j, b)]); return g; };
    const G = grid(lh, la); const P = (f) => sum(G.filter(([i, j]) => f(i, j)).map((x) => x[2]));
    const pH = P((i, j) => i > j), pD = P((i, j) => i === j), pA = P((i, j) => i < j);
    const GH = grid(lh * htRatio, la * htRatio); const PH = (f) => sum(GH.filter(([i, j]) => f(i, j)).map((x) => x[2]));
    const odds = u.odds || {};
    const hn = H.name, an = A.name;
    const mk = [
      { k: '1', lab: `Gana ${hn}`, cat: 'Resultado', p: pH, o: odds.home, g: 'ml' }, { k: 'X', lab: 'Empate', cat: 'Resultado', p: pD, o: odds.draw, g: 'ml' }, { k: '2', lab: `Gana ${an}`, cat: 'Resultado', p: pA, o: odds.away, g: 'ml' },
      { k: '1X', lab: `${hn} o empate`, cat: 'Doble oportunidad', p: pH + pD }, { k: 'X2', lab: `${an} o empate`, cat: 'Doble oportunidad', p: pA + pD }, { k: '12', lab: 'No hay empate', cat: 'Doble oportunidad', p: pH + pA },
      { k: 'dnb1', lab: `${hn} (empate anula)`, cat: 'Empate anula', p: pH / (pH + pA) }, { k: 'dnb2', lab: `${an} (empate anula)`, cat: 'Empate anula', p: pA / (pH + pA) },
      { k: 'h1-1.5', lab: `${hn} -1,5 (gana por 2+)`, cat: 'Hándicap', p: P((i, j) => i - j >= 2) }, { k: 'h2+1.5', lab: `${an} +1,5`, cat: 'Hándicap', p: P((i, j) => i - j < 2) },
      { k: 'h2-1.5', lab: `${an} -1,5 (gana por 2+)`, cat: 'Hándicap', p: P((i, j) => j - i >= 2) }, { k: 'h1+1.5', lab: `${hn} +1,5`, cat: 'Hándicap', p: P((i, j) => j - i < 2) },
      { k: 'h1+2.5', lab: `${hn} +2,5`, cat: 'Hándicap', p: P((i, j) => j - i < 3) }, { k: 'h2+2.5', lab: `${an} +2,5`, cat: 'Hándicap', p: P((i, j) => i - j < 3) },
      ...[0.5, 1.5, 2.5, 3.5, 4.5].flatMap((L) => {
        const po = P((i, j) => i + j > L); const book = odds.total === L;
        return [{ k: `o${L}`, lab: `Más de ${fmtLine(L)} goles`, cat: 'Goles', p: po, o: book ? odds.over : null, g: book ? 'ou' : null }, { k: `u${L}`, lab: `Menos de ${fmtLine(L)} goles`, cat: 'Goles', p: 1 - po, o: book ? odds.under : null, g: book ? 'ou' : null }];
      }),
      { k: 'btts', lab: 'Ambos marcan: sí', cat: 'Ambos marcan', p: P((i, j) => i > 0 && j > 0) }, { k: 'bttsn', lab: 'Ambos marcan: no', cat: 'Ambos marcan', p: 1 - P((i, j) => i > 0 && j > 0) },
      { k: 'btts25', lab: 'Ambos marcan y más de 2,5', cat: 'Ambos marcan', p: P((i, j) => i > 0 && j > 0 && i + j > 2.5) },
      ...[0.5, 1.5, 2.5].flatMap((L) => [
        { k: `ho${L}`, lab: `${hn} más de ${fmtLine(L)} goles`, cat: 'Goles por equipo', p: P((i) => i > L) }, { k: `hu${L}`, lab: `${hn} menos de ${fmtLine(L)} goles`, cat: 'Goles por equipo', p: P((i) => i < L) },
        { k: `ao${L}`, lab: `${an} más de ${fmtLine(L)} goles`, cat: 'Goles por equipo', p: P((i, j) => j > L) }, { k: `au${L}`, lab: `${an} menos de ${fmtLine(L)} goles`, cat: 'Goles por equipo', p: P((i, j) => j < L) },
      ]),
      { k: 'cs1', lab: `${hn} portería a cero`, cat: 'Portería a cero', p: P((i, j) => j === 0) }, { k: 'cs2', lab: `${an} portería a cero`, cat: 'Portería a cero', p: P((i) => i === 0) },
      { k: 'wtn1', lab: `${hn} gana sin encajar`, cat: 'Portería a cero', p: P((i, j) => i > 0 && j === 0) }, { k: 'wtn2', lab: `${an} gana sin encajar`, cat: 'Portería a cero', p: P((i, j) => j > 0 && i === 0) },
      { k: 'ht1', lab: `Descanso: gana ${hn}`, cat: '1ª parte', p: PH((i, j) => i > j) }, { k: 'htX', lab: 'Descanso: empate', cat: '1ª parte', p: PH((i, j) => i === j) }, { k: 'ht2', lab: `Descanso: gana ${an}`, cat: '1ª parte', p: PH((i, j) => i < j) },
      { k: 'hto0.5', lab: 'Más de 0,5 goles en la 1ª parte', cat: '1ª parte', p: PH((i, j) => i + j > 0.5) }, { k: 'htu1.5', lab: 'Menos de 1,5 goles en la 1ª parte', cat: '1ª parte', p: PH((i, j) => i + j < 1.5) },
      { k: 'sh2o0.5', lab: 'Más de 0,5 goles en la 2ª parte', cat: '2ª parte', p: 1 - Math.exp(-(lh + la) * (1 - htRatio)) },
    ];
    const top = G.slice().sort((a, b) => b[2] - a[2]).slice(0, 5).map(([i, j, p]) => ({ k: `cs${i}${j}`, lab: `Resultado exacto ${i}-${j}`, cat: 'Resultado exacto', p }));
    mk.push(...top);
    // Estadísticas de equipo: córners, tarjetas, remates, faltas, fueras de juego
    const stat = (k, kA, factor = 1) => [expStat(H, A, k, kA) * factor, expStat(A, H, k, kA) / factor];
    const disp = (X, k) => Math.max(1.15, X.var[k] / Math.max(X.avg[k], 0.1));
    const totals = [['cor', 'corA', 'córners', 'Córners', 1.03], ['yc', 'ycA', 'tarjetas', 'Tarjetas', 1], ['sh', 'shA', 'remates', 'Remates (equipo)', homeShotF], ['sot', 'sotA', 'remates a puerta', 'Remates a puerta (equipo)', homeShotF], ['fc', 'fcA', 'faltas', 'Faltas (equipo)', 1], ['off', 'offA', 'fueras de juego', 'Fueras de juego (equipo)', 1]];
    const proj = {};
    for (const [k, kA, name, cat, f] of totals) {
      const [mh, ma] = stat(k, kA, f); proj[k] = [r1(mh), r1(ma)];
      const dh = disp(H, k), da = disp(A, k);
      mk.push(...overUnder(name, cat, mh + ma, mh * dh + ma * da, 't' + k));
      mk.push(...overUnder(`${name} de ${hn}`, cat, mh, mh * dh, 'h' + k, [-1, 1]), ...overUnder(`${name} de ${an}`, cat, ma, ma * da, 'a' + k, [-1, 1]));
      if (k === 'cor') {
        let more = 0; for (let i = 0; i < 25; i++) for (let j = 0; j < i; j++) more += poisPmf(i, mh) * poisPmf(j, ma);
        let eq = 0; for (let i = 0; i < 25; i++) eq += poisPmf(i, mh) * poisPmf(i, ma);
        mk.push({ k: 'corH', lab: `Más córners: ${hn}`, cat, p: more }, { k: 'corA', lab: `Más córners: ${an}`, cat, p: 1 - more - eq });
      }
    }
    const markets = finalize(mk.map((m) => ({ ...m, model: m.p })));
    // ---- Contexto ----
    const c = u.ctx || {};
    const restOf = (team) => { const ds = [...(c.last5?.[team.id] || []).map((g) => g.d), team.games[team.games.length - 1]?.d?.slice(0, 10)].filter(Boolean).sort(); const last = ds[ds.length - 1]; return last ? Math.floor(daysBetween(last + 'T12:00:00Z', u.date)) : null; };
    const in7 = (team) => (c.last5?.[team.id] || []).filter((g) => daysBetween(g.d, u.date) <= 8).length;
    const injured = [];
    for (const k in c.last5 || {}) c.last5[k].sort((a, b) => a.d.localeCompare(b.d));
    const ctx = {
      venue: c.venue || null, h2h: c.h2h || null, news: (c.news || []).slice(0, 4),
      standings: c.standings || null,
      home: { rest: restOf(H), games7: in7(H), last5: c.last5?.[H.id] || [], homeRec: H.homeRec, gf: r2(H.avg.gf), ga: r2(H.avg.ga), cs: H.cleanSheets, btts: H.btts, over25: H.over25, n: H.n, cor: r1(H.avg.cor), yc: r1(H.avg.yc), pos: r1(H.avg.pos) },
      away: { rest: restOf(A), games7: in7(A), last5: c.last5?.[A.id] || [], awayRec: A.awayRec, gf: r2(A.avg.gf), ga: r2(A.avg.ga), cs: A.cleanSheets, btts: A.btts, over25: A.over25, n: A.n, cor: r1(A.avg.cor), yc: r1(A.avg.yc), pos: r1(A.avg.pos) },
      injured,
    };
    const label = `${hn} vs ${an}`;
    const ev = { id: u.id, date: u.date, league: L.name, home: { id: H.id, name: hn, abbr: H.abbr, logo: H.logo, form: H.form }, away: { id: A.id, name: an, abbr: A.abbr, logo: A.logo, form: A.form },
      xg: [r2(lh), r2(la)], proj, corners: r1(proj.cor[0] + proj.cor[1]), cards: r1(proj.yc[0] + proj.yc[1]), markets, odds: u.odds?.home ? u.odds : null, ctx };
    events.push(ev);
    pushTeamPicks('football', L.name, ev, label, markets, `xG ${r2(lh)}–${r2(la)}`);

    // ---- Jugadores ----
    for (const [team, oppT, home] of [[H, A, 1], [A, H, 0]]) {
      const recentIds = team.games.slice(-5).map((g) => g.id);
      const last2 = team.games.slice(-2).map((g) => g.id);
      for (const Pl of Object.values(players)) {
        if (Pl.t !== team.id) continue;
        const starts = Pl.log.filter((x) => x.st);
        if (starts.length < 3) continue;
        if (!Pl.log.some((x) => x.st && last2.includes(x.mid))) continue;
        const flag = newsFlag(Pl, team.name);
        if (flag) { injured.push({ n: Pl.n, t: team.abbr, why: flag.slice(0, 160) }); continue; }
        const startedRecent = Pl.log.filter((x) => x.st && recentIds.includes(x.mid)).length;
        let pStart = clamp((startedRecent + 0.5) / (Math.min(5, team.games.length) + 1), 0.3, 0.95);
        // Alineación confirmada: si no es titular, fuera; si lo es, casi seguro que juega el partido entero
        const XI = u.ctx?.lineup?.[team.id]; let confirmed = false;
        if (XI) { if (!XI.includes(Pl.id)) continue; pStart = 0.97; confirmed = true; }
        const isGK = Pl.pos === 'G';
        const list = isGK ? GK_MARKETS.map(([a, b, c2]) => [a, b, c2, 'Paradas']) : FB_MARKETS;
        const cands = [];
        for (const [key, k, lab, cat] of list) {
          const allVals = (key === 'tk' ? starts.filter((x) => x.tk != null) : starts).map((x) => (key === 'ga' ? x.g + x.a : x[key]));
          if (key === 'tk' && allVals.length < 5) continue; // entradas: solo con datos suficientes
          const vals = allVals.slice(-10);
          const f = oppFactor(oppT.id, FB_OPP_KEY[key]) * (['sh', 'sot', 'g', 'a', 'ga'].includes(key) ? (home ? homeShotF : 1 / homeShotF) : 1);
          const m = wmean(allVals, 0.93) * f; const v = variance(allVals) * f * f;
          const pS = blend(countGE(k, m, v), hitRate(allVals, k), allVals.length);
          const pSub = isGK ? 0 : countGE(k, m * 0.3, v * 0.09);
          const p = pStart * pS + (1 - pStart) * pSub;
          if (p < 0.5) continue;
          cands.push({ grp: key, sport: 'football', league: L.name, eid: u.id, date: u.date, match: label, who: Pl.n, pid: Pl.id, team: team.name, lab, cat, p: r3(cap(p)), fair: fair(cap(p)), odds: null, kind: 'player',
            hist: pct(vals, k), last: vals, line: k, mean: r2(m), note: `Rival ${oppT.abbr} ×${r2(f)} · ${confirmed ? 'titular confirmado ✅' : 'titular ' + Math.round(pStart * 100) + '%'}` });
        }
        picks.push(...prune(cands));
      }
    }
  }

  const playerList = Object.values(players).filter((P) => P.log.length >= 2).map((P) => {
    const g = P.log, n = g.length, st = g.filter((x) => x.st).length;
    const tot = {}; for (const k of ['g', 'a', 'sh', 'sot', 'fc', 'fs', 'off', 'yc', 'rc', 'sv']) tot[k] = sum(g.map((x) => x[k]));
    return { id: P.id, n: P.n, pos: P.pos, t: P.t, team: teams[P.t]?.name || '', gp: n, gs: st, tot,
      log: g.slice(-12).map((x) => [x.d.slice(0, 10), x.opp, x.home, x.st, x.g, x.a, x.sh, x.sot, x.fc, x.fs, x.yc, x.sv]) };
  });
  const teamList = tl.map((t) => ({ id: t.id, name: t.name, abbr: t.abbr, logo: t.logo, n: t.n, pts: t.pts, form: t.form, att: r2(t.att), def: r2(t.def), homeRec: t.homeRec, awayRec: t.awayRec,
    avg: Object.fromEntries(Object.entries(t.avg).map(([k, v]) => [k, r2(v)])) })).sort((a, b) => b.pts - a.pts);
  return { name: L.name, code, matches: L.matches.length, lg: Object.fromEntries(Object.entries(lg).map(([k, v]) => [k, r2(v)])), teams: teamList, players: playerList, events };
}

// =====================================================================
// NBA
// =====================================================================
const NBA_MARKETS = [
  ['pts', [5, 10, 15, 20, 25, 30, 35, 40, 45], 'puntos', 'Puntos'], ['reb', [2, 3, 4, 5, 6, 8, 10, 12, 14], 'rebotes', 'Rebotes'], ['ast', [1, 2, 3, 4, 5, 6, 8, 10, 12], 'asistencias', 'Asistencias'],
  ['tpm', [1, 2, 3, 4, 5, 6], 'triples', 'Triples'], ['pra', [10, 15, 20, 25, 30, 35, 40, 45, 50, 55], 'pts+reb+ast', 'Combinadas'],
  ['pr', [10, 15, 20, 25, 30, 35, 40], 'pts+reb', 'Combinadas'], ['pa', [10, 15, 20, 25, 30, 35, 40], 'pts+ast', 'Combinadas'], ['ra', [4, 6, 8, 10, 12, 15, 18], 'reb+ast', 'Combinadas'],
  ['stl', [1, 2, 3], 'robos', 'Defensa'], ['blk', [1, 2, 3], 'tapones', 'Defensa'], ['sb', [1, 2, 3, 4], 'robos+tapones', 'Defensa'], ['tov', [1, 2, 3, 4, 5], 'pérdidas', 'Pérdidas'],
  ['ftm', [2, 4, 6, 8], 'tiros libres anotados', 'Tiros'], ['fgm', [3, 5, 7, 9, 11], 'tiros de campo anotados', 'Tiros'],
];
const COUNT_KEYS = new Set(['tpm', 'stl', 'blk', 'sb', 'tov', 'ftm']);
function nbaModel(N) {
  const teams = {}; const players = {};
  const T = (t) => (teams[t.id] ||= { id: t.id, abbr: t.abbr, name: t.name, logo: t.logo, games: [] });
  for (const g of N.games) {
    const sums = {};
    for (const p of g.players) { const s = (sums[p.t] ||= { pts: 0, reb: 0, ast: 0, tpm: 0, stl: 0, blk: 0, tov: 0, ftm: 0, fgm: 0 }); for (const k in s) s[k] += p[k] || 0; }
    for (const [me, op, home] of [[g.home, g.away, 1], [g.away, g.home, 0]]) {
      const so = sums[op.id] || {};
      T(me).games.push({ id: g.id, d: g.date, home, opp: op.abbr, oppId: op.id, pf: me.score, pa: op.score, rebA: so.reb || 0, astA: so.ast || 0, tpmA: so.tpm || 0, stlA: so.stl || 0, blkA: so.blk || 0, tovA: so.tov || 0, ftmA: so.ftm || 0, fgmA: so.fgm || 0 });
    }
    for (const p of g.players) {
      const isHome = p.t === g.home.id; const opp = isHome ? g.away : g.home;
      const P = (players[p.id] ||= { id: p.id, n: p.n, pos: p.pos, t: p.t, log: [] }); P.t = p.t;
      P.log.push({ gid: g.id, d: g.date, opp: opp.abbr, oppId: opp.id, home: isHome ? 1 : 0, st: p.st, min: p.min, pts: p.pts, reb: p.reb, ast: p.ast, tpm: p.tpm, stl: p.stl, blk: p.blk, tov: p.tov, fgm: p.fgm, fga: p.fga, tpa: p.tpa, ftm: p.ftm, fta: p.fta,
        pra: p.pts + p.reb + p.ast, pr: p.pts + p.reb, pa: p.pts + p.ast, ra: p.reb + p.ast, sb: p.stl + p.blk, pm: p.pm });
    }
  }
  const tl = Object.values(teams);
  for (const t of tl) {
    t.games.sort((a, b) => a.d.localeCompare(b.d)); t.n = t.games.length;
    const avg = (k) => mean(t.games.map((x) => x[k]));
    t.avg = { pf: avg('pf'), pa: avg('pa'), rebA: avg('rebA'), astA: avg('astA'), tpmA: avg('tpmA'), stlA: avg('stlA'), blkA: avg('blkA'), tovA: avg('tovA'), ftmA: avg('ftmA'), fgmA: avg('fgmA') };
    t.w = t.games.filter((x) => x.pf > x.pa).length; t.l = t.n - t.w;
    t.form = t.games.slice(-5).map((x) => (x.pf > x.pa ? 'G' : 'P')).join('');
    t.net = t.avg.pf - t.avg.pa;
    const hg = t.games.filter((x) => x.home), ag = t.games.filter((x) => !x.home);
    t.homeRec = `${hg.filter((x) => x.pf > x.pa).length}-${hg.filter((x) => x.pf < x.pa).length}`; t.awayRec = `${ag.filter((x) => x.pf > x.pa).length}-${ag.filter((x) => x.pf < x.pa).length}`;
  }
  const lg = { pts: mean(tl.map((t) => t.avg.pf)) };
  for (const k of ['reb', 'ast', 'tpm', 'stl', 'blk', 'tov', 'ftm', 'fgm']) lg[k] = mean(tl.map((t) => t.avg[k + 'A']));
  const oppF = (oppId, key) => {
    const o = teams[oppId]; if (!o) return 1;
    const one = (k) => { const ok = k === 'pts' ? 'pa' : k + 'A'; return clamp(shrink(o.avg[ok] / (lg[k] || 1), o.n, 8), 0.85, 1.15); };
    const mix = { pra: [['pts', 0.65], ['reb', 0.2], ['ast', 0.15]], pr: [['pts', 0.75], ['reb', 0.25]], pa: [['pts', 0.8], ['ast', 0.2]], ra: [['reb', 0.6], ['ast', 0.4]], sb: [['stl', 0.6], ['blk', 0.4]] }[key];
    return mix ? sum(mix.map(([k, w]) => one(k) * w)) : one(key);
  };

  const events = [];
  for (const u of N.upcoming) {
    const H = teams[u.home.id], A = teams[u.away.id]; if (!H || !A) continue;
    const label = `${A.name} @ ${H.name}`;
    const c = u.ctx || {};
    const lastH = H.games[H.games.length - 1], lastA = A.games[A.games.length - 1];
    const restH = lastH ? daysBetween(lastH.d, u.date) : 3, restA = lastA ? daysBetween(lastA.d, u.date) : 3;
    const b2bH = restH < 1.3, b2bA = restA < 1.3;
    let margin = (H.net - A.net) / 2 + 2.5 + (b2bA ? 1.5 : 0) - (b2bH ? 1.5 : 0);
    let pH = normCdf(margin / 13);
    if (c.predictor?.home) pH = 0.5 * pH + 0.5 * (c.predictor.home / 100); // ESPN BPI como segunda opinión
    margin = 13 * invNorm(pH);
    const total = (H.avg.pf + A.avg.pa) / 2 + (A.avg.pf + H.avg.pa) / 2;
    const muH = total / 2 + margin / 2, muA = total / 2 - margin / 2;
    const odds = u.odds || {};
    const mk = [{ k: '1', lab: `Gana ${H.name}`, cat: 'Ganador', p: pH, o: odds.home, g: 'ml' }, { k: '2', lab: `Gana ${A.name}`, cat: 'Ganador', p: 1 - pH, o: odds.away, g: 'ml' }];
    for (const d of [-12, -9, -6, -3, 0, 3, 6, 9]) {
      const x = Math.round(margin) + d + 0.5; const pOver = 1 - normCdf((x - margin) / 13); // P(margen local > x)
      if (x > 0) mk.push({ k: `hs${x}`, lab: `${H.name} -${fmtLine(x)}`, cat: 'Hándicap', p: pOver }, { k: `as${x}`, lab: `${A.name} +${fmtLine(x)}`, cat: 'Hándicap', p: 1 - pOver });
      else mk.push({ k: `hs${x}`, lab: `${H.name} +${fmtLine(-x)}`, cat: 'Hándicap', p: pOver }, { k: `as${x}`, lab: `${A.name} -${fmtLine(-x)}`, cat: 'Hándicap', p: 1 - pOver });
    }
    for (const d of [-15, -10, -5, 0, 5, 10, 15]) {
      const x = Math.round(total) + d + 0.5; const pO = 1 - normCdf((x - total) / 18); const book = odds.total && Math.abs(odds.total - x) < 0.01;
      mk.push({ k: `o${x}`, lab: `Más de ${fmtLine(x)} puntos`, cat: 'Total puntos', p: pO, o: book ? odds.over : null, g: book ? 'ou' : null }, { k: `u${x}`, lab: `Menos de ${fmtLine(x)} puntos`, cat: 'Total puntos', p: 1 - pO, o: book ? odds.under : null, g: book ? 'ou' : null });
    }
    if (odds.total && !mk.some((m) => m.g === 'ou')) { const pO = 1 - normCdf((odds.total - total) / 18); mk.push({ k: 'obook', lab: `Más de ${fmtLine(odds.total)} puntos`, cat: 'Total puntos', p: pO, o: odds.over, g: 'ou' }, { k: 'ubook', lab: `Menos de ${fmtLine(odds.total)} puntos`, cat: 'Total puntos', p: 1 - pO, o: odds.under, g: 'ou' }); }
    for (const [T2, mu, pre] of [[H, muH, 'h'], [A, muA, 'a']]) for (const d of [-10, -5, 0, 5]) {
      const x = Math.round(mu) + d + 0.5; const pO = 1 - normCdf((x - mu) / 11.5);
      mk.push({ k: `${pre}o${x}`, lab: `${T2.name} más de ${fmtLine(x)} puntos`, cat: 'Puntos por equipo', p: pO }, { k: `${pre}u${x}`, lab: `${T2.name} menos de ${fmtLine(x)} puntos`, cat: 'Puntos por equipo', p: 1 - pO });
    }
    mk.push({ k: 'h1', lab: `Gana la 1ª parte ${H.name}`, cat: '1ª parte', p: normCdf((margin / 2) / 9) }, { k: 'h2', lab: `Gana la 1ª parte ${A.name}`, cat: '1ª parte', p: 1 - normCdf((margin / 2) / 9) });
    const markets = finalize(mk.map((m) => ({ ...m, model: m.p })));
    const inj = c.injuries || u.injuries || [];
    const out = new Set(inj.filter((i) => /out|suspens/i.test(i.status || '')).map((i) => i.id));
    const dtd = new Set(inj.filter((i) => !/out|suspens/i.test(i.status || '')).map((i) => i.id));
    const ev = { id: u.id, date: u.date, league: 'NBA', home: { id: H.id, name: H.name, abbr: H.abbr, logo: H.logo, rec: `${H.w}-${H.l}`, form: H.form }, away: { id: A.id, name: A.name, abbr: A.abbr, logo: A.logo, rec: `${A.w}-${A.l}`, form: A.form },
      proj: [r1(muH), r1(muA)], markets, injuries: inj, odds: u.odds?.home ? u.odds : null,
      ctx: { venue: c.venue || null, h2h: c.h2h || null, news: (c.news || []).slice(0, 4), standings: c.standings || null, predictor: c.predictor || null,
        home: { rest: r1(restH), b2b: b2bH, homeRec: H.homeRec, pf: r1(H.avg.pf), pa: r1(H.avg.pa), last5: c.last5?.[H.id] || [] },
        away: { rest: r1(restA), b2b: b2bA, awayRec: A.awayRec, pf: r1(A.avg.pf), pa: r1(A.avg.pa), last5: c.last5?.[A.id] || [] } } };
    events.push(ev);
    pushTeamPicks('nba', 'NBA', ev, label, markets, `Proyección ${r1(muH)}–${r1(muA)}`);

    for (const [team, oppT, b2b] of [[H, A, b2bH], [A, H, b2bA]]) {
      for (const P of Object.values(players)) {
        if (P.t !== team.id || out.has(P.id)) continue;
        const L = P.log.slice().sort((a, b) => a.d.localeCompare(b.d));
        if (L.length < 5) continue;
        const recent = team.games.slice(-3).map((g) => g.id);
        if (L.filter((x) => recent.includes(x.gid)).length < 2) continue;
        const cands = []; const projMin = wmean(L.map((x) => x.min).slice(-10), 0.85) * (b2b ? 0.96 : 1);
        if (projMin < 16) continue;
        const muOf = {};
        for (const [key, lines, name, cat] of NBA_MARKETS) {
          const vals = L.map((x) => x[key]);
          const rate = wmean(L.map((x) => x[key] / Math.max(x.min, 1)), 0.9);
          const f = oppF(oppT.id, key);
          const mu = rate * projMin * f; muOf[key] = mu;
          const scaled = L.map((x) => (x[key] / Math.max(x.min, 1)) * projMin);
          const sd = Math.max(Math.sqrt(variance(scaled)), Math.sqrt(Math.max(mu, 0.5)) * 1.05);
          for (const k of lines) {
            const pModel = COUNT_KEYS.has(key) ? countGE(k, mu, Math.max(sd * sd, mu)) : normGE(k, mu, sd);
            const p = blend(pModel, hitRate(vals.slice(-15), k), Math.min(vals.length, 15), 0.4, 10) * (dtd.has(P.id) ? 0.85 : 1);
            if (p < 0.5) continue;
            cands.push({ grp: key, sport: 'nba', league: 'NBA', eid: u.id, date: u.date, match: label, who: P.n, pid: P.id, team: team.name, lab: `${k}+ ${name}`, cat, p: r3(cap(p)), fair: fair(cap(p)), odds: null, kind: 'player',
              hist: pct(vals.slice(-10), k), last: vals.slice(-10), line: k, mean: r1(mu),
              note: `Proy. ${r1(mu)} en ${r1(projMin)} min · rival ${oppT.abbr} ×${r2(f)}${b2b ? ' · back-to-back' : ''}${dtd.has(P.id) ? ' · duda' : ''}` });
          }
        }
        // Doble-doble: dos de puntos/rebotes/asistencias ≥ 10
        const ddVals = L.map((x) => [x.pts, x.reb, x.ast].filter((v) => v >= 10).length >= 2 ? 1 : 0);
        const q = ['pts', 'reb', 'ast'].map((k) => normGE(10, muOf[k], Math.max(Math.sqrt(muOf[k]) * 1.3, 1.5)));
        const pdd = q[0] * q[1] + q[0] * q[2] + q[1] * q[2] - 2 * q[0] * q[1] * q[2];
        const ddp = blend(pdd, mean(ddVals.slice(-15)), Math.min(ddVals.length, 15), 0.5, 10);
        if (ddp >= 0.5) cands.push({ grp: 'dd', sport: 'nba', league: 'NBA', eid: u.id, date: u.date, match: label, who: P.n, pid: P.id, team: team.name, lab: 'Doble-doble', cat: 'Combinadas', p: r3(cap(ddp)), fair: fair(cap(ddp)), odds: null, kind: 'player', hist: `${sum(ddVals.slice(-10))}/${Math.min(10, ddVals.length)}`, last: ddVals.slice(-10), line: 1, note: `Proy. ${r1(muOf.pts)} pts · ${r1(muOf.reb)} reb · ${r1(muOf.ast)} ast` });
        picks.push(...prune(cands));
      }
    }
  }
  const playerList = Object.values(players).filter((P) => P.log.length >= 3).map((P) => {
    const L = P.log.slice().sort((a, b) => a.d.localeCompare(b.d)); const n = L.length;
    const av = (k) => r1(mean(L.map((x) => x[k])));
    const fga = sum(L.map((x) => x.fga)), fta = sum(L.map((x) => x.fta)), pts = sum(L.map((x) => x.pts));
    return { id: P.id, n: P.n, pos: P.pos, t: P.t, team: teams[P.t]?.name || '', gp: n, avg: { min: av('min'), pts: av('pts'), reb: av('reb'), ast: av('ast'), tpm: av('tpm'), stl: av('stl'), blk: av('blk'), tov: av('tov') },
      ts: r3(pts / Math.max(2 * (fga + 0.44 * fta), 1)), log: L.slice(-15).map((x) => [x.d.slice(0, 10), x.opp, x.home, x.min, x.pts, x.reb, x.ast, x.tpm, x.stl, x.blk, x.tov]) };
  });
  const teamList = tl.map((t) => ({ id: t.id, name: t.name, abbr: t.abbr, logo: t.logo, n: t.n, w: t.w, l: t.l, form: t.form, pf: r1(t.avg.pf), pa: r1(t.avg.pa), net: r1(t.net),
    rebA: r1(t.avg.rebA), astA: r1(t.avg.astA), tpmA: r1(t.avg.tpmA), homeRec: t.homeRec, awayRec: t.awayRec })).sort((a, b) => b.w / Math.max(b.n, 1) - a.w / Math.max(a.n, 1));
  return { games: N.games.length, lg: Object.fromEntries(Object.entries(lg).map(([k, v]) => [k, r1(v)])), teams: teamList, players: playerList, events };
}
function invNorm(p) { p = clamp(p, 1e-6, 1 - 1e-6); let lo = -8, hi = 8; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (normCdf(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; }

// =====================================================================
// NFL — fútbol americano
// =====================================================================
// [clave, etiqueta, categoría, tipo de línea, clave de defensa rival]
const NFL_PROPS = [
  ['pyd', 'yardas de pase', 'Pase', 'yd', 'pydA'], ['ptd', 'pases de touchdown', 'Pase', 'cnt', 'ptsA'], ['cmp', 'pases completados', 'Pase', 'num', 'pydA'], ['patt', 'intentos de pase', 'Pase', 'num', null], ['int', 'intercepciones lanzadas', 'Pase', 'cnt', null],
  ['ryd', 'yardas de carrera', 'Carrera', 'yd', 'rydA'], ['ratt', 'acarreos', 'Carrera', 'num', 'rydA'], ['rlong', 'yardas en su carrera más larga', 'Carrera', 'yd', null],
  ['reyd', 'yardas de recepción', 'Recepción', 'yd', 'pydA'], ['rec', 'recepciones', 'Recepción', 'num', 'pydA'], ['relong', 'yardas en su recepción más larga', 'Recepción', 'yd', null],
  ['rry', 'yardas de carrera + recepción', 'Carrera + recepción', 'yd', 'ydsA'], ['td', 'touchdowns (anota en cualquier momento)', 'Touchdown', 'cnt', 'ptsA'],
  ['tkl', 'placajes totales (con asistidos)', 'Defensa', 'num', null], ['solo', 'placajes en solitario', 'Defensa', 'num', null], ['dsk', 'sacks', 'Defensa', 'cnt', 'skdA'],
  ['kpts', 'puntos del pateador', 'Pateador', 'num', 'ptsA'], ['fgm', 'field goals anotados', 'Pateador', 'cnt', null],
];
// Líneas que bet365 suele ofrecer en cada mercado de jugador NFL (hitos y líneas alternativas).
// Así no salen apuestas como "5+ yardas de recepción" que la casa no deja hacer.
const YD_RUSHREC = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 125, 150];
const NFL_B365_LINES = {
  pyd: [150, 175, 200, 225, 250, 275, 300, 325, 350], ptd: [1, 2, 3, 4], cmp: [15, 18, 20, 22, 25, 28, 30], patt: [25, 28, 30, 32, 35, 38, 40], int: [1, 2],
  ryd: YD_RUSHREC, ratt: [8, 10, 12, 15, 18, 20, 22, 25], rlong: [10, 15, 20, 25, 30],
  reyd: YD_RUSHREC, rec: [2, 3, 4, 5, 6, 7, 8, 9, 10], relong: [10, 15, 20, 25, 30, 40],
  rry: [40, 50, 60, 70, 80, 90, 100, 125, 150], td: [1, 2],
  tkl: [3, 4, 5, 6, 7, 8, 9, 10], solo: [2, 3, 4, 5, 6, 7], dsk: [1, 2], kpts: [4, 5, 6, 7, 8, 9, 10], fgm: [1, 2, 3],
};
function nflModel(N) {
  const teams = {}; const players = {};
  const T = (t) => (teams[t.id] ||= { id: t.id, abbr: t.abbr, name: t.name, logo: t.logo, games: [] });
  for (const g of N.games) {
    for (const [me, op, home] of [[g.home, g.away, 1], [g.away, g.home, 0]]) {
      const q = me.q || [], oq = op.q || [];
      T(me).games.push({ id: g.id, d: g.date, home, opp: op.abbr, oppId: op.id, pf: me.score, pa: op.score, h1: (q[0] || 0) + (q[1] || 0), h1A: (oq[0] || 0) + (oq[1] || 0), q1: q[0] || 0, q1A: oq[0] || 0,
        yds: me.s.yds || 0, ydsA: op.s.yds || 0, pyd: me.s.pyds || 0, pydA: op.s.pyds || 0, ryd: me.s.ryds || 0, rydA: op.s.ryds || 0, to: me.s.to || 0, toA: op.s.to || 0, skd: me.s.skd || 0, skdA: op.s.skd || 0, pen: me.s.pen || 0, fd: me.s.fd || 0 });
    }
    for (const p of g.players) {
      const isHome = p.t === g.home.id; const opp = isHome ? g.away : g.home;
      const P = (players[p.id] ||= { id: p.id, n: p.n, t: p.t, log: [], roles: {} }); P.t = p.t;
      for (const r of p.roles) P.roles[r] = (P.roles[r] || 0) + 1;
      const x = { gid: g.id, d: g.date, opp: opp.abbr, oppId: opp.id, home: isHome ? 1 : 0 };
      for (const k of ['cmp', 'patt', 'pyd', 'ptd', 'int', 'ratt', 'ryd', 'rtd', 'rlong', 'rec', 'reyd', 'retd', 'relong', 'tgt', 'tkl', 'solo', 'dsk', 'pd', 'fgm', 'fga', 'kpts']) x[k] = p[k] || 0;
      x.rry = x.ryd + x.reyd; x.td = x.rtd + x.retd;
      P.log.push(x);
    }
  }
  const tl = Object.values(teams);
  for (const t of tl) {
    t.games.sort((a, b) => a.d.localeCompare(b.d)); t.n = t.games.length;
    t.avg = {}; for (const k of ['pf', 'pa', 'h1', 'h1A', 'q1', 'q1A', 'yds', 'ydsA', 'pyd', 'pydA', 'ryd', 'rydA', 'to', 'toA', 'skd', 'skdA', 'pen', 'fd']) t.avg[k] = mean(t.games.map((x) => x[k]));
    t.avg.ptsA = t.avg.pa;
    t.w = t.games.filter((x) => x.pf > x.pa).length; t.l = t.games.filter((x) => x.pf < x.pa).length;
    t.form = t.games.slice(-5).map((x) => (x.pf > x.pa ? 'G' : x.pf === x.pa ? 'E' : 'P')).join('');
    t.net = t.avg.pf - t.avg.pa;
    const hg = t.games.filter((x) => x.home), ag = t.games.filter((x) => !x.home);
    t.homeRec = `${hg.filter((x) => x.pf > x.pa).length}-${hg.filter((x) => x.pf < x.pa).length}`; t.awayRec = `${ag.filter((x) => x.pf > x.pa).length}-${ag.filter((x) => x.pf < x.pa).length}`;
  }
  const lg = {}; for (const k of ['pf', 'h1', 'q1', 'yds', 'pyd', 'ryd', 'to', 'skd']) lg[k] = mean(tl.map((t) => t.avg[k]));
  Object.assign(lg, { ptsA: lg.pf, pydA: lg.pyd, rydA: lg.ryd, ydsA: lg.yds, skdA: lg.skd });
  const h1Ratio = lg.pf ? lg.h1 / lg.pf : 0.48;
  const oppF = (oppId, key) => { if (!key) return 1; const o = teams[oppId]; if (!o) return 1; return clamp(shrink(o.avg[key] / (lg[key] || 1), o.n, 4), 0.75, 1.3); };

  const events = [];
  for (const u of N.upcoming) {
    const H = teams[u.home.id], A = teams[u.away.id]; if (!H || !A || H.n < 3 || A.n < 3) continue;
    const label = `${A.name} @ ${H.name}`;
    const c = u.ctx || {};
    const sh = (x, n) => x * n / (n + 3); // regresión a la media con pocos partidos
    let margin = (sh(H.net, H.n) - sh(A.net, A.n)) / 2 + 1.5;
    let pH = normCdf(margin / 13.5);
    if (c.predictor?.home) pH = 0.5 * pH + 0.5 * (c.predictor.home / 100);
    margin = 13.5 * invNorm(pH);
    const total = (H.avg.pf + A.avg.pa) / 2 + (A.avg.pf + H.avg.pa) / 2;
    const muH = total / 2 + margin / 2, muA = total / 2 - margin / 2;
    const odds = u.odds || {};
    const mk = [{ k: '1', lab: `Gana ${H.name}`, cat: 'Ganador', p: pH, o: odds.home, g: 'ml' }, { k: '2', lab: `Gana ${A.name}`, cat: 'Ganador', p: 1 - pH, o: odds.away, g: 'ml' }];
    for (const d of [-10, -7, -4, -1, 2, 5, 8]) {
      const x = Math.round(margin) + d + 0.5; const pOver = 1 - normCdf((x - margin) / 13.5);
      if (x > 0) mk.push({ k: `hs${x}`, lab: `${H.name} -${fmtLine(x)}`, cat: 'Hándicap', p: pOver }, { k: `as${x}`, lab: `${A.name} +${fmtLine(x)}`, cat: 'Hándicap', p: 1 - pOver });
      else mk.push({ k: `hs${x}`, lab: `${H.name} +${fmtLine(-x)}`, cat: 'Hándicap', p: pOver }, { k: `as${x}`, lab: `${A.name} -${fmtLine(-x)}`, cat: 'Hándicap', p: 1 - pOver });
    }
    for (const d of [-10, -7, -3, 0, 3, 7, 10]) {
      const x = Math.round(total) + d + 0.5; const pO = 1 - normCdf((x - total) / 13); const book = odds.total && Math.abs(odds.total - x) < 0.01;
      mk.push({ k: `o${x}`, lab: `Más de ${fmtLine(x)} puntos`, cat: 'Total puntos', p: pO, o: book ? odds.over : null, g: book ? 'ou' : null }, { k: `u${x}`, lab: `Menos de ${fmtLine(x)} puntos`, cat: 'Total puntos', p: 1 - pO, o: book ? odds.under : null, g: book ? 'ou' : null });
    }
    if (odds.total && !mk.some((m) => m.g === 'ou')) { const pO = 1 - normCdf((odds.total - total) / 13); mk.push({ k: 'obook', lab: `Más de ${fmtLine(odds.total)} puntos`, cat: 'Total puntos', p: pO, o: odds.over, g: 'ou' }, { k: 'ubook', lab: `Menos de ${fmtLine(odds.total)} puntos`, cat: 'Total puntos', p: 1 - pO, o: odds.under, g: 'ou' }); }
    for (const [TT, mu, pre] of [[H, muH, 'h'], [A, muA, 'a']]) for (const d of [-7, -3, 0, 3, 7]) {
      const x = Math.round(mu) + d + 0.5; const pO = 1 - normCdf((x - mu) / 9.5);
      mk.push({ k: `${pre}o${x}`, lab: `${TT.name} más de ${fmtLine(x)} puntos`, cat: 'Puntos por equipo', p: pO }, { k: `${pre}u${x}`, lab: `${TT.name} menos de ${fmtLine(x)} puntos`, cat: 'Puntos por equipo', p: 1 - pO });
    }
    const t1 = total * h1Ratio, m1 = margin * h1Ratio;
    mk.push({ k: 'h1w', lab: `Gana la 1ª parte ${H.name}`, cat: '1ª parte', p: 1 - normCdf((0.5 - m1) / 9.5) }, { k: 'h1wa', lab: `Gana la 1ª parte ${A.name}`, cat: '1ª parte', p: normCdf((-0.5 - m1) / 9.5) });
    for (const d of [-4, 0, 4]) { const x = Math.round(t1) + d + 0.5; const pO = 1 - normCdf((x - t1) / 9); mk.push({ k: `h1o${x}`, lab: `1ª parte: más de ${fmtLine(x)} puntos`, cat: '1ª parte', p: pO }, { k: `h1u${x}`, lab: `1ª parte: menos de ${fmtLine(x)} puntos`, cat: '1ª parte', p: 1 - pO }); }
    const q1 = (H.avg.q1 + A.avg.q1A + A.avg.q1 + H.avg.q1A) / 2;
    mk.push({ k: 'q1o', lab: 'Hay puntos en el 1er cuarto', cat: '1er cuarto', p: 1 - Math.exp(-q1 / 4.2) }, { k: 'q1u', lab: `1er cuarto: menos de ${fmtLine(Math.round(q1) + 0.5)} puntos`, cat: '1er cuarto', p: normCdf((Math.round(q1) + 0.5 - q1) / 5.5) });
    const toL = (H.avg.to + A.avg.toA + A.avg.to + H.avg.toA) / 2, skL = (H.avg.skd + A.avg.skdA + A.avg.skd + H.avg.skdA) / 2;
    mk.push(...overUnder('pérdidas de balón', 'Pérdidas de balón', toL, toL * 1.1, 'to', [-1, 1]), ...overUnder('sacks', 'Sacks', skL, skL * 1.3, 'sk', [-2, 2]));
    mk.push({ k: 'both17', lab: 'Ambos equipos anotan 17+ puntos', cat: 'Puntos por equipo', p: (1 - normCdf((16.5 - muH) / 9.5)) * (1 - normCdf((16.5 - muA) / 9.5)) });
    const markets = finalize(mk.map((m) => ({ ...m, model: m.p })));
    const inj = u.injuries || [];
    const out = new Set(inj.filter((i) => /out|doubtful|injured reserve|suspen/i.test(i.status || '')).map((i) => i.id));
    const q = new Set(inj.filter((i) => /questionable/i.test(i.status || '')).map((i) => i.id));
    const ev = { id: u.id, date: u.date, league: 'NFL', home: { id: H.id, name: H.name, abbr: H.abbr, logo: H.logo, rec: `${H.w}-${H.l}`, form: H.form }, away: { id: A.id, name: A.name, abbr: A.abbr, logo: A.logo, rec: `${A.w}-${A.l}`, form: A.form },
      proj: [r1(muH), r1(muA)], markets, injuries: inj.filter((i) => /out|doubtful|questionable|reserve/i.test(i.status || '')), odds: u.odds?.home ? u.odds : null,
      ctx: { venue: c.venue || null, h2h: c.h2h || null, news: (c.news || []).slice(0, 4), standings: c.standings || null, predictor: c.predictor || null, weather: c.weather || null,
        home: { rest: r1(H.games.length ? daysBetween(H.games[H.n - 1].d, u.date) : 7), homeRec: H.homeRec, pf: r1(H.avg.pf), pa: r1(H.avg.pa), yds: r1(H.avg.yds), ydsA: r1(H.avg.ydsA), last5: (c.last5?.[H.id] || []).sort((a, b) => a.d.localeCompare(b.d)) },
        away: { rest: r1(A.games.length ? daysBetween(A.games[A.n - 1].d, u.date) : 7), awayRec: A.awayRec, pf: r1(A.avg.pf), pa: r1(A.avg.pa), yds: r1(A.avg.yds), ydsA: r1(A.avg.ydsA), last5: (c.last5?.[A.id] || []).sort((a, b) => a.d.localeCompare(b.d)) } } };
    events.push(ev);
    pushTeamPicks('nfl', 'NFL', ev, label, markets, `Proyección ${r1(muH)}–${r1(muA)}`);

    for (const [team, oppT] of [[H, A], [A, H]]) {
      const lastId = team.games[team.n - 1]?.id; const recent = team.games.slice(-3).map((g) => g.id);
      for (const P of Object.values(players)) {
        if (P.t !== team.id || out.has(P.id)) continue;
        const L = P.log.slice().sort((a, b) => a.d.localeCompare(b.d));
        if (L.length < 3 || !L.some((x) => recent.includes(x.gid)) || !(L.some((x) => x.gid === lastId) || L.filter((x) => recent.includes(x.gid)).length >= 2)) continue;
        const cands = [];
        for (const [key, name, cat, type, oppKey] of NFL_PROPS) {
          const vals = L.map((x) => x[key]);
          const active = vals.filter((v) => v > 0).length;
          if (key !== 'td' && key !== 'int' && key !== 'dsk' && active < Math.max(2, vals.length * 0.5)) continue; // solo estadísticas propias de su rol
          if (key === 'td' && !(P.roles.rushing || P.roles.receiving)) continue;
          if (key === 'int' && !P.roles.passing) continue; if (key === 'dsk' && !P.roles.defensive) continue;
          const f = oppF(oppT.id, oppKey) * (q.has(P.id) ? 0.9 : 1);
          const mu = wmean(vals, 0.88) * f; const v = variance(vals) * f * f;
          if (mu <= 0.05) continue;
          const lines = (NFL_B365_LINES[key] || [1, 2, 3]).filter((x) => x <= mu * 1.6 + 1);
          for (const k of lines) {
            const pModel = type === 'cnt' ? countGE(k, mu, Math.max(v, mu)) : normGE(k, mu, Math.max(Math.sqrt(v), Math.sqrt(mu) * 1.2, type === 'yd' ? 8 : 1));
            const p = blend(pModel, hitRate(vals, k), vals.length, 0.4, 8);
            if (p < 0.5) continue;
            const lab = key === 'td' ? (k === 1 ? 'Anota un touchdown' : `Anota ${k}+ touchdowns`) : key === 'int' ? `Lanza ${k}+ intercepción${k > 1 ? 'es' : ''}` : `${k}+ ${name}`;
            cands.push({ grp: key, sport: 'nfl', league: 'NFL', eid: u.id, date: u.date, match: label, who: P.n, pid: 'nfl' + P.id, team: team.name, lab, cat, p: r3(cap(p)), fair: fair(cap(p)), odds: null, kind: 'player',
              hist: pct(vals.slice(-10), k), last: vals.slice(-10), line: k, mean: r1(mu), note: `Media ponderada ${r1(mu)} · rival ${oppT.abbr} ×${r2(f)}${q.has(P.id) ? ' · duda (questionable)' : ''}` });
          }
        }
        picks.push(...prune(cands));
      }
    }
  }
  const roleOf = (P) => (P.roles.passing >= 2 ? 'QB' : P.roles.kicking >= 2 ? 'K' : (P.roles.rushing || 0) > (P.roles.receiving || 0) && (P.roles.rushing || 0) >= 2 ? 'RB' : (P.roles.receiving || 0) >= 2 ? 'WR/TE' : P.roles.defensive ? 'DEF' : '');
  const playerList = Object.values(players).filter((P) => P.log.length >= 3).map((P) => {
    const L = P.log.slice().sort((a, b) => a.d.localeCompare(b.d)); const tot = (k) => sum(L.map((x) => x[k]));
    return { id: 'nfl' + P.id, n: P.n, t: P.t, team: teams[P.t]?.name || '', pos: roleOf(P), gp: L.length,
      tot: { pyd: tot('pyd'), ptd: tot('ptd'), int: tot('int'), ryd: tot('ryd'), rtd: tot('rtd'), rec: tot('rec'), reyd: tot('reyd'), retd: tot('retd'), tkl: tot('tkl'), dsk: tot('dsk'), kpts: tot('kpts'), td: tot('td') },
      log: L.slice(-12).map((x) => [x.d.slice(0, 10), x.opp, x.home, x.pyd, x.ptd, x.ryd, x.rec, x.reyd, x.td, x.tkl, x.kpts]) };
  }).filter((p) => p.pos);
  const teamList = tl.map((t) => ({ id: t.id, name: t.name, abbr: t.abbr, logo: t.logo, n: t.n, w: t.w, l: t.l, form: t.form, pf: r1(t.avg.pf), pa: r1(t.avg.pa), net: r1(t.net),
    yds: r1(t.avg.yds), ydsA: r1(t.avg.ydsA), pyd: r1(t.avg.pyd), pydA: r1(t.avg.pydA), ryd: r1(t.avg.ryd), rydA: r1(t.avg.rydA), to: r1(t.avg.to), toA: r1(t.avg.toA), homeRec: t.homeRec, awayRec: t.awayRec })).sort((a, b) => b.w - a.w || b.net - a.net);
  return { games: N.games.length, lg: Object.fromEntries(Object.entries(lg).map(([k, v]) => [k, r1(v)])), teams: teamList, players: playerList, events };
}

// =====================================================================
// MLB
// =====================================================================
function mlbModel(M) {
  const hitterProps = (G, pf = 1) => {
    const avg = sum(G.map((x) => x.h)) / Math.max(sum(G.map((x) => x.ab)), 1) * pf;
    const abPG = mean(G.map((x) => x.ab));
    const pHit = blend(1 - Math.pow(1 - avg, abPG), hitRate(G.map((x) => x.h), 1), G.length, 0.5, 30);
    const adj = (p) => clamp(p * (0.5 + 0.5 * pf), 0, 1);
    return [
      ['Al menos 1 hit', pHit, G.map((x) => x.h), 1, 'Hits'], ['2+ hits', adj(hitRate(G.map((x) => x.h), 2)), G.map((x) => x.h), 2, 'Hits'],
      ['2+ bases totales', adj(hitRate(G.map((x) => x.tb), 2)), G.map((x) => x.tb), 2, 'Bases totales'], ['Home run', adj(hitRate(G.map((x) => x.hr), 1)), G.map((x) => x.hr), 1, 'Home runs'],
      ['Anota carrera', adj(hitRate(G.map((x) => x.r), 1)), G.map((x) => x.r), 1, 'Carreras'], ['Impulsa carrera', adj(hitRate(G.map((x) => x.rbi), 1)), G.map((x) => x.rbi), 1, 'Carreras'],
      ['H+C+CI 2 o más', adj(hitRate(G.map((x) => x.h + x.r + x.rbi), 2)), G.map((x) => x.h + x.r + x.rbi), 2, 'Combinadas'], ['Base por bolas', hitRate(G.map((x) => x.bb), 1), G.map((x) => x.bb), 1, 'Otros'],
      ['Le ponchan 1+', hitRate(G.map((x) => x.k), 1), G.map((x) => x.k), 1, 'Ponches'], ['Doble o más', adj(hitRate(G.map((x) => x.d2), 1)), G.map((x) => x.d2), 1, 'Extra bases'],
    ].map(([lab, p, vals, k, cat]) => ({ lab, cat, p: r3(cap(p)), fair: fair(cap(p)), hist: pct(vals.slice(-20), k), last: vals.slice(-10), line: k }));
  };
  const pitcherProps = (S) => {
    const ks = S.map((x) => x.k), m = wmean(ks, 0.95), v = variance(ks);
    const out = [3, 4, 5, 6, 7, 8].map((k) => ({ lab: `${k}+ ponches`, cat: 'Ponches', p: r3(cap(blend(countGE(k, m, v), hitRate(ks, k), ks.length, 0.5, 15))), hist: pct(ks.slice(-20), k), last: ks.slice(-10), line: k }));
    const outs = S.map((x) => x.outs || Math.round(x.ip * 3));
    for (const o of [12, 15, 18]) out.push({ lab: `${o}+ outs (${o / 3} entradas)`, cat: 'Entradas', p: r3(cap(hitRate(outs, o))), hist: pct(outs.slice(-20), o), last: outs.slice(-10), line: o });
    for (const e of [1, 2, 3]) out.push({ lab: `${e} carreras limpias o menos`, cat: 'Carreras', p: r3(cap(S.filter((x) => x.er <= e).length / S.length)), hist: `${S.slice(-20).filter((x) => x.er <= e).length}/${Math.min(20, S.length)}` });
    const hs = S.map((x) => x.h); for (const h of [4, 5, 6]) out.push({ lab: `Menos de ${h + 0.5} hits permitidos`.replace('.', ','), cat: 'Hits', p: r3(cap(S.filter((x) => x.h <= h).length / S.length)), hist: `${S.slice(-20).filter((x) => x.h <= h).length}/${Math.min(20, S.length)}` });
    out.forEach((x) => (x.fair = fair(x.p)));
    return out;
  };
  const hitters = M.hitters.filter((h) => h.log.length >= 30).map((h) => {
    const G = h.log.filter((x) => x.pa >= 3); const s = h.season;
    return { id: h.id, n: h.n, team: h.team, teamId: h.teamId, pos: h.pos, gp: h.log.length, s: { avg: s.avg, obp: s.obp, slg: s.slg, ops: s.ops, hr: s.homeRuns, rbi: s.rbi, r: s.runs, sb: s.stolenBases, h: s.hits, bb: s.baseOnBalls, k: s.strikeOuts },
      props: hitterProps(G), G, log: h.log.slice(-15).map((x) => [x.d, x.opp, x.home, x.ab, x.h, x.hr, x.tb, x.r, x.rbi, x.bb, x.k]) };
  });
  const pitchers = M.pitchers.map((p) => {
    const S = p.log.filter((x) => x.gs); if (S.length < 8) return null; const s = p.season;
    return { id: p.id, n: p.n, team: p.team, teamId: p.teamId, gs: S.length, s: { era: s.era, whip: s.whip, ip: s.inningsPitched, k: s.strikeOuts, bb: s.baseOnBalls, w: s.wins, l: s.losses, k9: s.strikeoutsPer9Inn },
      props: pitcherProps(S), log: S.slice(-15).map((x) => [x.d, x.opp, x.home, x.ip, x.k, x.h, x.er, x.bb, x.np]) };
  }).filter(Boolean);
  const pById = Object.fromEntries(pitchers.map((p) => [p.id, p]));
  const lgERA = mean(pitchers.map((p) => +p.s.era).filter(Number.isFinite)) || 4.2;
  const lgWHIP = mean(pitchers.map((p) => +p.s.whip).filter(Number.isFinite)) || 1.3;
  const TM = M.teams || {}; const tms = Object.values(TM);
  const lgR = tms.length ? sum(tms.map((t) => t.rs)) / sum(tms.map((t) => t.gp)) : 4.4;
  const events = [];
  for (const u of M.upcoming || []) {
    const TH = TM[u.home.id], TA = TM[u.away.id]; if (!TH || !TA) continue;
    const ph = pById[u.home.pp], pa = pById[u.away.pp];
    const pitchF = (p) => (p ? clamp(0.6 * (+p.s.era / lgERA) + 0.4, 0.7, 1.35) : 1);
    const lh = lgR * (TH.rs / TH.gp / lgR) * ((TA.ra / TA.gp / lgR) * pitchF(pa)) * 1.02;
    const la = lgR * (TA.rs / TA.gp / lgR) * ((TH.ra / TH.gp / lgR) * pitchF(ph)) * 0.98;
    let pH = 0, tie = 0; for (let i = 0; i < 25; i++) for (let j = 0; j < 25; j++) { const p = poisPmf(i, lh) * poisPmf(j, la); if (i > j) pH += p; else if (i === j) tie += p; }
    pH += tie * (lh / (lh + la));
    const label = `${TA.name} @ ${TH.name}`;
    const mk = [{ k: '1', lab: `Gana ${TH.name}`, cat: 'Ganador', p: pH }, { k: '2', lab: `Gana ${TA.name}`, cat: 'Ganador', p: 1 - pH }];
    let rl = 0; for (let i = 0; i < 25; i++) for (let j = 0; j < i - 1; j++) rl += poisPmf(i, lh) * poisPmf(j, la);
    let rlA = 0; for (let j = 0; j < 25; j++) for (let i = 0; i < j - 1; i++) rlA += poisPmf(i, lh) * poisPmf(j, la);
    mk.push({ k: 'rl1', lab: `${TH.name} -1,5`, cat: 'Run line', p: rl }, { k: 'rl2', lab: `${TA.name} +1,5`, cat: 'Run line', p: 1 - rl }, { k: 'rl2-', lab: `${TA.name} -1,5`, cat: 'Run line', p: rlA }, { k: 'rl1+', lab: `${TH.name} +1,5`, cat: 'Run line', p: 1 - rlA });
    mk.push(...overUnder('carreras', 'Total carreras', lh + la, (lh + la) * 1.6, 't', [-2, 2]), ...overUnder(`carreras de ${TH.name}`, 'Carreras por equipo', lh, lh * 1.6, 'h', [-1, 1]), ...overUnder(`carreras de ${TA.name}`, 'Carreras por equipo', la, la * 1.6, 'a', [-1, 1]));
    const markets = finalize(mk.map((m) => ({ ...m, model: m.p })));
    const ev = { id: u.id, date: u.date, league: 'MLB', home: { id: TH.id, name: TH.name, rec: `${TH.w}-${TH.l}` }, away: { id: TA.id, name: TA.name, rec: `${TA.w}-${TA.l}` }, proj: [r1(lh), r1(la)], markets,
      ctx: { venue: u.venue, pitchers: { home: u.home.ppn ? `${u.home.ppn}${ph ? ` (ERA ${ph.s.era})` : ''}` : 'Por confirmar', away: u.away.ppn ? `${u.away.ppn}${pa ? ` (ERA ${pa.s.era})` : ''}` : 'Por confirmar' } } };
    events.push(ev);
    pushTeamPicks('mlb', 'MLB', ev, label, markets, `Proyección ${r1(lh)}–${r1(la)} carreras`);
    for (const [teamId, oppP] of [[u.home.id, pa], [u.away.id, ph]]) {
      const pf = oppP ? clamp(+oppP.s.whip / lgWHIP, 0.8, 1.2) : 1;
      for (const h of hitters.filter((x) => x.teamId === teamId)) for (const pr of hitterProps(h.G, pf)) if (pr.p >= 0.5)
        picks.push({ sport: 'mlb', league: 'MLB', eid: u.id, date: u.date, match: label, who: h.n, pid: 'mlb' + h.id, team: h.team, lab: pr.lab, cat: pr.cat, p: pr.p, fair: pr.fair, odds: null, kind: 'player', hist: pr.hist, last: pr.last, line: pr.line, note: oppP ? `Abridor rival ${oppP.n} · WHIP ${oppP.s.whip}` : 'Abridor rival por confirmar' });
    }
    for (const [pp, teamName] of [[ph, TH.name], [pa, TA.name]]) if (pp) for (const pr of pp.props) if (pr.p >= 0.5)
      picks.push({ sport: 'mlb', league: 'MLB', eid: u.id, date: u.date, match: label, who: pp.n, pid: 'mlb' + pp.id, team: teamName, lab: pr.lab, cat: pr.cat, p: pr.p, fair: pr.fair, odds: null, kind: 'player', hist: pr.hist, last: pr.last, line: pr.line, note: `Abridor · ERA ${pp.s.era}` });
  }
  hitters.forEach((h) => delete h.G);
  return { season: M.season, nextDate: M.nextDate, upcoming: M.upcoming, hitters, pitchers, events };
}

// =====================================================================
// TENIS — Elo propio calculado partido a partido
// =====================================================================
function tennisModel(tour, D) {
  const P = {};
  const get = (p) => (P[p.id] ||= { id: p.id, n: p.n, cc: p.cc, elo: 1500, m: 0, w: 0, games: 0, gamesWon: 0, tb: 0, sets: 0, deciders: 0, decidersW: 0, last: [], peak: 1500 });
  for (const m of D.matches) {
    if (m.ret) continue;
    const [a, b] = m.p; const A = get(a), B = get(b);
    const exp = 1 / (1 + Math.pow(10, (B.elo - A.elo) / 400));
    const kA = 250 / Math.pow(A.m + 5, 0.4) * (m.major ? 1.1 : 1), kB = 250 / Math.pow(B.m + 5, 0.4) * (m.major ? 1.1 : 1);
    const sa = a.w ? 1 : 0;
    A.elo += kA * (sa - exp); B.elo += kB * ((1 - sa) - (1 - exp));
    A.peak = Math.max(A.peak, A.elo); B.peak = Math.max(B.peak, B.elo);
    for (const [X, me, op] of [[A, a, b], [B, b, a]]) {
      X.m++; X.w += me.w; X.sets += me.sets.length;
      for (let i = 0; i < me.sets.length; i++) { X.games += me.sets[i] + (op.sets[i] || 0); X.gamesWon += me.sets[i]; if ((me.sets[i] === 7 && op.sets[i] === 6) || (me.sets[i] === 6 && op.sets[i] === 7)) X.tb++; }
      const sw = me.sets.filter((s, i) => s > (op.sets[i] || 0)).length, sl = op.sets.filter((s, i) => s > (me.sets[i] || 0)).length;
      if (sw > 0 && sl > 0 && Math.abs(sw - sl) === 1) { X.deciders++; X.decidersW += me.w; }
      X.last.push({ d: m.date.slice(0, 10), t: m.tour, r: m.round, op: op.n, w: me.w, sc: me.sets.map((s, i) => `${s}-${op.sets[i] ?? ''}`).join(' ') });
      if (X.last.length > 12) X.last.shift();
    }
  }
  const list = Object.values(P).filter((x) => x.m >= 8).sort((a, b) => b.elo - a.elo).slice(0, 250).map((x, i) => ({
    id: x.id, n: x.n, cc: x.cc, rank: i + 1, elo: Math.round(x.elo), peak: Math.round(x.peak), m: x.m, w: x.w, wp: r3(x.w / x.m),
    gpm: r1(x.games / x.m), gw: r3(x.gamesWon / Math.max(x.games, 1)), tb: r2(x.tb / Math.max(x.sets, 1)), dec: x.deciders ? r3(x.decidersW / x.deciders) : null, last: x.last.slice().reverse(),
  }));
  const events = [];
  for (const u of D.upcoming) {
    const [a, b] = u.p; const A = P[a.id], B = P[b.id]; if (!A || !B || A.m < 5 || B.m < 5) continue;
    const p3 = 1 / (1 + Math.pow(10, (B.elo - A.elo) / 400));
    let s = 0.5; for (let i = 0; i < 40; i++) { const f = s * s * (3 - 2 * s) - p3; s -= f / (6 * s * (1 - s) + 1e-9); s = clamp(s, 0.01, 0.99); }
    const bo5 = u.major && tour === 'atp';
    const pA = bo5 ? s ** 3 * (10 - 15 * s + 6 * s * s) : p3;
    const label = `${A.n} vs ${B.n}`;
    const egames = ((A.games / A.m) + (B.games / B.m)) / 2 * (1 - Math.abs(pA - 0.5) * 0.25);
    const mk = [{ k: '1', lab: `Gana ${A.n}`, cat: 'Ganador', p: pA }, { k: '2', lab: `Gana ${B.n}`, cat: 'Ganador', p: 1 - pA }];
    if (!bo5) mk.push({ k: 'a20', lab: `${A.n} gana 2-0`, cat: 'Resultado en sets', p: s * s }, { k: 'b20', lab: `${B.n} gana 2-0`, cat: 'Resultado en sets', p: (1 - s) ** 2 },
      { k: 'aset', lab: `${A.n} gana al menos un set`, cat: 'Sets', p: 1 - (1 - s) ** 2 }, { k: 'bset', lab: `${B.n} gana al menos un set`, cat: 'Sets', p: 1 - s * s }, { k: 'three', lab: 'Se juegan 3 sets', cat: 'Sets', p: 2 * s * (1 - s) });
    for (const d of [-3, -1.5, 0, 1.5, 3]) { const L = Math.round(egames + d) + 0.5; const pO = 1 - normCdf((L - egames) / 5.5); mk.push({ k: `o${L}`, lab: `Más de ${fmtLine(L)} juegos`, cat: 'Total juegos', p: pO }, { k: `u${L}`, lab: `Menos de ${fmtLine(L)} juegos`, cat: 'Total juegos', p: 1 - pO }); }
    const markets = finalize(mk.map((m) => ({ ...m, model: m.p })));
    const ev = { id: u.id, date: u.date, league: tour.toUpperCase() + ' · ' + u.tour, title: label, round: u.round, a: { id: A.id, n: A.n, elo: Math.round(A.elo) }, b: { id: B.id, n: B.n, elo: Math.round(B.elo) }, pA: r3(pA), markets,
      ctx: { a: { rec: `${A.w}-${A.m - A.w}`, gw: r3(A.gamesWon / Math.max(A.games, 1)), last: A.last.slice(-5).reverse() }, b: { rec: `${B.w}-${B.m - B.w}`, gw: r3(B.gamesWon / Math.max(B.games, 1)), last: B.last.slice(-5).reverse() } } };
    events.push(ev);
    pushTeamPicks('tennis', ev.league, ev, label, markets, `Elo ${Math.round(A.elo)} vs ${Math.round(B.elo)}`);
  }
  return { players: list, events, matches: D.matches.length, tournaments: D.tournaments.length };
}

// =====================================================================
export function main() {
const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'raw.json'), 'utf8'));
const out = { generatedAt: NOW, collectedAt: raw.collectedAt, football: {}, nba: null, nfl: null, mlb: null, tennis: {} };
// Copas (Champions, Europa League, Conference, Copa del Rey): pocos partidos por equipo, así que
// se completan con los partidos de liga de esos mismos equipos (de todas las ligas recogidas).

if (raw.football) {
  const allLeague = Object.entries(raw.football).filter(([c]) => !CUPS.has(c)).flatMap(([, L]) => L.matches);
  for (const [code, L] of Object.entries(raw.football)) {
    if (!CUPS.has(code)) { out.football[code] = footballLeague(code, L); continue; }
    const ids = new Set([...L.matches, ...L.upcoming].flatMap((m) => [m.home.id, m.away.id]));
    const seen = new Set(L.matches.map((m) => m.id));
    const extra = allLeague.filter((m) => !seen.has(m.id) && (ids.has(m.home.id) || ids.has(m.away.id)));
    const res = footballLeague(code, { ...L, matches: [...L.matches, ...extra] });
    res.matches = L.matches.length; res.cup = true;
    res.players = []; // ya están en sus ligas; se evita duplicar datos
    res.teams = res.teams.filter((t) => ids.has(t.id));
    out.football[code] = res;
  }
}
if (raw.nba) out.nba = nbaModel(raw.nba);
if (raw.nfl) out.nfl = nflModel(raw.nfl);
if (raw.mlb) out.mlb = mlbModel(raw.mlb);
if (raw.tennis) for (const tour of ['atp', 'wta']) if (raw.tennis[tour]) out.tennis[tour] = tennisModel(tour, raw.tennis[tour]);
// Corrección con la prueba de partidos ya jugados (scripts/backtest.mjs): donde el modelo se pasaba de optimista, baja un poco
const CAL = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'calibration.json'), 'utf8')); } catch { return {}; } })();
const applyCal = (pts, p) => {
  if (!pts?.length) return p; let d = pts[pts.length - 1][1];
  if (p <= pts[0][0]) d = pts[0][1]; else for (let i = 1; i < pts.length; i++) if (p <= pts[i][0]) { const t = (p - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); d = pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1]); break; }
  return cap(p + d);
};
for (const p of picks) {
  const pts = CAL[p.sport]?.[p.kind + ' · ' + p.cat]; if (!pts || p.odds) continue; // con cuota real manda la mezcla con el mercado
  p.p = r3(applyCal(pts, p.p)); p.fair = fair(p.p);
}
for (const L of Object.values(out.football)) for (const ev of L.events || []) for (const m of ev.markets || []) {
  const pts = CAL.football?.['team · ' + m.cat]; if (!pts || m.odds) continue; m.p = r3(applyCal(pts, m.p)); m.fair = fair(m.p);
}
// ---- Seguimiento real de las apuestas de valor (cuota real de la casa mayor de lo que dicen los datos) ----
// Se apunta cada una con su última cuota antes de empezar y, cuando el partido termina, se corrige con el resultado.
{
  const file = path.join(ROOT, 'data', 'cache', 'valor.json');
  let T = {}; try { T = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const nowISO = new Date().toISOString();
  for (const p of picks) {
    if (p.sport !== 'football' || p.kind !== 'team' || !p.odds || p.edge == null || p.edge < 0.03 || !p.mk || p.date <= nowISO) continue;
    const k = p.eid + '|' + p.mk;
    T[k] = { ...(T[k] || { first: nowISO }), eid: p.eid, mk: p.mk, kind: 'team', lab: p.lab, match: p.match, date: p.date, p: p.p, odds: p.odds, edge: p.edge };
  }
  // Corregir las que ya se jugaron
  const done = new Map(); for (const L of Object.values(raw.football || {})) for (const m of L.matches) done.set(m.id, m);
  for (const t of Object.values(T)) if (t.y == null && done.has(t.eid)) { const y = grade(t, done.get(t.eid)); t.y = y == null ? 'void' : y; }
  // Guardar (se olvidan las de hace más de 120 días)
  const old = new Date(Date.now() - 120 * 864e5).toISOString();
  for (const [k, t] of Object.entries(T)) if (t.date < old) delete T[k];
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(T));
  const g = Object.values(T).filter((t) => t.y === 0 || t.y === 1);
  const profit = g.reduce((s, t) => s + (t.y ? t.odds - 1 : -1), 0);
  out.valueTrack = { n: g.length, wins: g.filter((t) => t.y).length, roi: g.length ? r3(profit / g.length) : null, pending: Object.values(T).filter((t) => t.y == null).length,
    since: Object.values(T).map((t) => t.first).sort()[0] || null, avgOdds: g.length ? r2(g.reduce((s, t) => s + t.odds, 0) / g.length) : null, avgP: g.length ? r3(g.reduce((s, t) => s + t.p, 0) / g.length) : null,
    last: g.sort((x, y) => y.date.localeCompare(x.date)).slice(0, 8).map((t) => ({ lab: t.lab, match: t.match, odds: t.odds, y: t.y, d: t.date.slice(0, 10) })) };
}
try { const bt = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'backtest.json'), 'utf8')); out.backtest = { days: bt.days, n: bt.n, overall: bt.overall, byCat: bt.byCat }; } catch {}
picks.sort((a, b) => b.p - a.p);
out.picks = picks.filter((p) => p.date >= new Date(Date.now() - 2 * 3600e3).toISOString())
  // Compactar: partido, liga, fecha y cuota justa se reconstruyen en la web a partir del evento.
  .map(({ match, league, date, fair: _f, ...rest }) => { delete rest.mk; if (rest.kind === 'team') delete rest.who; if (rest.odds == null) delete rest.odds; if (rest.edge == null) delete rest.edge; return rest; });

fs.mkdirSync(path.join(ROOT, 'public'), { recursive: true });
const js = 'window.PRIME_DATA = ' + JSON.stringify(out) + ';\n';
const tmp = path.join(ROOT, 'public', 'data.js.tmp');
fs.writeFileSync(tmp, js); fs.renameSync(tmp, path.join(ROOT, 'public', 'data.js'));
fs.writeFileSync(path.join(ROOT, 'public', 'version.json'), JSON.stringify({ generatedAt: NOW, collectedAt: raw.collectedAt, picks: out.picks.length }));
console.log(`Generado public/data.js (${(js.length / 1e6).toFixed(2)} MB) — ${out.picks.length} selecciones`);
for (const l of Object.values(out.football)) console.log(`  ${l.name}: ${l.matches} partidos, ${l.players.length} jugadores, ${l.events.length} próximos`);
if (out.nba) console.log(`  NBA: ${out.nba.games} partidos, ${out.nba.players.length} jugadores, ${out.nba.events.length} próximos`);
if (out.nfl) console.log(`  NFL: ${out.nfl.games} partidos, ${out.nfl.players.length} jugadores, ${out.nfl.events.length} próximos`);
if (out.mlb) console.log(`  MLB: ${out.mlb.hitters.length} bateadores, ${out.mlb.pitchers.length} abridores, ${out.mlb.events.length} próximos`);
for (const [t, d] of Object.entries(out.tennis)) console.log(`  ${t.toUpperCase()}: ${d.matches} partidos, ${d.players.length} jugadores, ${d.events.length} próximos`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
