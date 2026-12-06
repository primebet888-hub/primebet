/* PrimeBet — interfaz. Lee window.PRIME_DATA (generado por scripts/model.mjs) y se refresca sola cuando hay datos nuevos. */
(() => {
let D = window.PRIME_DATA;
const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pc = (p, d = 0) => (p * 100).toFixed(d) + '%';
const f2 = (x) => (x == null ? '—' : Number(x).toFixed(2));
const SPORT = { football: { ic: '⚽', n: 'Fútbol' }, nba: { ic: '🏀', n: 'Baloncesto' }, nfl: { ic: '🏈', n: 'F. americano' }, mlb: { ic: '⚾', n: 'Béisbol' }, tennis: { ic: '🎾', n: 'Tenis' } };
const SPORTS = ['football', 'nba', 'nfl', 'mlb', 'tennis'];
const store = { get(k, d) { try { const v = localStorage.getItem('pb_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('pb_' + k, JSON.stringify(v)); } catch {} } };
const when = (iso) => {
  const d = new Date(iso); const now = new Date(); const t = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const dd = Math.round((new Date(d.toDateString()) - new Date(now.toDateString())) / 864e5);
  return (dd === 0 ? 'Hoy' : dd === 1 ? 'Mañana' : d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })) + ' · ' + t;
};
const until = (iso) => { const m = Math.round((new Date(iso) - Date.now()) / 60e3); if (m < 0) return 'en juego'; if (m < 60) return `en ${m} min`; if (m < 48 * 60) return `en ${Math.floor(m / 60)} h ${m % 60} min`; return `en ${Math.round(m / 1440)} días`; };
const ago = (iso) => { const m = Math.round((Date.now() - new Date(iso)) / 60e3); return m < 1 ? 'ahora mismo' : m < 60 ? `hace ${m} min` : `hace ${Math.floor(m / 60)} h`; };
const pColor = (p) => (p >= 0.9 ? 'var(--acc)' : p >= 0.8 ? '#5ee0a5' : p >= 0.7 ? '#a3e6c3' : p >= 0.6 ? 'var(--gold)' : 'var(--red)');
const ring = (p) => `<div class="ring" style="background:conic-gradient(${pColor(p)} ${p * 360}deg,var(--line) 0)"><span>${Math.round(p * 100)}</span></div>`;
const heat = (v, lo, hi, inv) => { let t = (v - lo) / ((hi - lo) || 1); t = Math.max(0, Math.min(1, inv ? 1 - t : t)); return `background:rgba(0,227,140,${(t * 0.35).toFixed(2)})`; };
const form = (s) => `<span class="form">${[...(s || '')].map((c) => `<i class="${c}">${c}</i>`).join('')}</span>`;
const img = (src, cls = 'tlogo') => (src ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" onerror="this.style.display='none'">` : '');
const spark = (vals, line) => { if (!vals?.length) return ''; const mx = Math.max(...vals, line || 1, 1); return `<div class="spark" title="Últimos partidos (verde = cumple)">${vals.map((v) => `<i class="${v >= line ? 'hit' : ''}" style="height:${Math.max(10, (v / mx) * 100)}%"></i>`).join('')}</div>`; };
const tabs = (items, cur, attr) => `<div class="tabs">${items.map(([k, n]) => `<button class="chip ${k === cur ? 'on' : ''}" data-${attr}="${k}">${n}</button>`).join('')}</div>`;
const bindTabs = (attr, fn) => app.querySelectorAll(`[data-${attr}]`).forEach((b) => b.onclick = () => fn(b.dataset[attr]));
const NOW = () => Date.now();
const upcomingPicks = () => D.picks.filter((p) => new Date(p.date) > NOW() - 5 * 60e3);
const MARGIN = () => store.get('margin', 7);
const MAIN_CATS = /^(Resultado|Ganador|Hándicap|Total puntos|Goles|Doble oportunidad|Empate anula|Run line|Total carreras|Total juegos)$/;
const YES_ONLY = /Goleador|Touchdown|Home run|Marca gol|Gol o asistencia|Doble-doble/;
const b365Margin = (p) => (p.kind === 'player' ? (YES_ONLY.test((p.cat || '') + ' ' + p.lab) ? 0.2 : 0.12) : MAIN_CATS.test(p.cat || '') ? 0.06 : 0.09);
const estB365 = (p) => Math.max(1.01, +(1 / Math.min(0.99, p.p * (1 + b365Margin(p)))).toFixed(2));
// Cuota que mostramos: la real (DraftKings vía ESPN, muy parecida a bet365 en mercados principales) o la estimada de bet365
const legOdds = (p) => p.odds || estB365(p);
const MIN_ODDS = 1.1; // por debajo de 1,10 no merece la pena: no se muestran
const pickKey = (p) => p.eid + '|' + p.who + '|' + p.lab;

// ---------- Índices (se reconstruyen al llegar datos nuevos) ----------
// ---------- bet365: qué mercados se pueden apostar y dónde están ----------
// Reglas en orden: [deporte ('*' = todos), tipo ('player' | 'team' | '*'), regex sobre "categoría | etiqueta", ruta en bet365 o null si no existe].
// Basado en el catálogo habitual de bet365.es; en partidos menores puede faltar algún mercado de jugador.
const B365_RULES = [
  // ---- Fútbol ----
  ['football', 'player', /Fueras de juego/, null],
  ['football', 'player', /Goleador \| Marca gol/, 'Goleadores › En cualquier momento'],
  ['football', 'player', /Gol o asistencia/, 'Crear apuesta › Jugador › Marcará o asistirá'],
  ['football', 'player', /^Asistencias/, 'Crear apuesta › Jugador › Asistencias'],
  ['football', 'player', /^Remates a puerta/, 'Crear apuesta › Jugador › Tiros a puerta'],
  ['football', 'player', /^Remates/, 'Crear apuesta › Jugador › Tiros'],
  ['football', 'player', /^Faltas recibidas/, 'Crear apuesta › Jugador › Faltas recibidas'],
  ['football', 'player', /^Faltas/, 'Crear apuesta › Jugador › Faltas cometidas'],
  ['football', 'player', /^Paradas/, 'Crear apuesta › Jugador › Paradas del portero'],
  ['football', 'player', /^Tarjetas/, 'Tarjetas › Jugador recibe tarjeta'],
  ['football', 'player', /^Entradas/, 'Crear apuesta › Jugador › Entradas'],
  ['football', 'player', /Doblete|2\+ goles/, 'Goleadores › Marcará 2 o más'],
  ['football', 'team', /^Resultado exacto/, 'Partido › Resultado correcto'],
  ['football', 'team', /^Resultado/, 'Partido › Resultado final'],
  ['football', 'team', /^Doble oportunidad/, 'Partido › Doble oportunidad'],
  ['football', 'team', /^Empate anula/, 'Partido › Apuesta sin empate'],
  ['football', 'team', /^Hándicap/, 'Asiáticos › Hándicap asiático'],
  ['football', 'team', /^Goles por equipo/, 'Goles › Goles del equipo Más/Menos'],
  ['football', 'team', /^Goles/, 'Goles › Goles Más/Menos'],
  ['football', 'team', /Ambos marcan y/, 'Goles › Ambos marcan y Más/Menos 2,5'],
  ['football', 'team', /^Ambos marcan/, 'Goles › Ambos equipos marcarán'],
  ['football', 'team', /^Portería a cero|sin encajar/, 'Goles › Portería a cero / Ganar sin encajar'],
  ['football', 'team', /Descanso: gana/, 'Mitades › Resultado al descanso'],
  ['football', 'team', /^1ª parte/, 'Mitades › 1ª parte Goles Más/Menos'],
  ['football', 'team', /^2ª parte/, 'Mitades › 2ª parte Goles Más/Menos'],
  ['football', 'team', /Más córners:/, 'Córners › Equipo con más córners'],
  ['football', 'team', /^Córners/, 'Córners › Córners del partido Más/Menos'],
  ['football', 'team', /^Tarjetas/, 'Tarjetas › Número de tarjetas Más/Menos'],
  ['football', 'team', /^Remates a puerta \(equipo\)/, 'Crear apuesta › Partido › Tiros a puerta'],
  ['football', 'team', /^Remates \(equipo\)/, 'Crear apuesta › Partido › Tiros'],
  ['football', 'team', /^(Faltas|Fueras de juego) \(equipo\)/, null],
  // ---- NBA ----
  ['nba', 'player', /Doble-doble/, 'Jugador › Doble-doble'],
  ['nba', 'player', /^Puntos/, 'Jugador › Puntos'],
  ['nba', 'player', /^Rebotes/, 'Jugador › Rebotes'],
  ['nba', 'player', /^Asistencias/, 'Jugador › Asistencias'],
  ['nba', 'player', /^Triples/, 'Jugador › Triples anotados'],
  ['nba', 'player', /pts\+reb\+ast/, 'Jugador › Puntos, rebotes y asistencias'],
  ['nba', 'player', /pts\+reb/, 'Jugador › Puntos y rebotes'],
  ['nba', 'player', /pts\+ast/, 'Jugador › Puntos y asistencias'],
  ['nba', 'player', /reb\+ast/, 'Jugador › Rebotes y asistencias'],
  ['nba', 'player', /robos\+tapones/, 'Jugador › Robos y tapones'],
  ['nba', 'player', /tapones/, 'Jugador › Tapones'],
  ['nba', 'player', /robos/, 'Jugador › Robos'],
  ['nba', 'player', /^(Pérdidas|Tiros)/, null],
  ['nba', 'team', /^Ganador/, 'Partido › Línea de dinero'],
  ['nba', 'team', /^Hándicap/, 'Partido › Hándicap alternativo'],
  ['nba', 'team', /^Total puntos/, 'Partido › Total de puntos alternativo'],
  ['nba', 'team', /^Puntos por equipo/, 'Equipos › Total de puntos del equipo'],
  ['nba', 'team', /^1ª parte/, 'Mitades › 1ª parte'],
  // ---- NFL ----
  ['nfl', 'player', /intercepci/i, 'Jugador › Pase › Intercepciones lanzadas'],
  ['nfl', 'player', /touchdowns? de pase|TD de pase|pases? de touchdown/i, 'Jugador › Pase › Touchdowns de pase'],
  ['nfl', 'player', /yardas de pase/, 'Jugador › Pase › Yardas de pase'],
  ['nfl', 'player', /pases completados/, 'Jugador › Pase › Pases completados'],
  ['nfl', 'player', /intentos de pase/, 'Jugador › Pase › Intentos de pase'],
  ['nfl', 'player', /carrera \+ recepción/, 'Jugador › Yardas de carrera + recepción'],
  ['nfl', 'player', /carrera más larga/, 'Jugador › Carrera › Carrera más larga'],
  ['nfl', 'player', /acarreos/, 'Jugador › Carrera › Intentos de carrera'],
  ['nfl', 'player', /yardas de carrera/, 'Jugador › Carrera › Yardas de carrera'],
  ['nfl', 'player', /recepción más larga/, 'Jugador › Recepción › Recepción más larga'],
  ['nfl', 'player', /yardas de recepción/, 'Jugador › Recepción › Yardas de recepción'],
  ['nfl', 'player', /recepciones/, 'Jugador › Recepción › Recepciones'],
  ['nfl', 'player', /2\+ touchdowns/, 'Touchdowns › Anotará 2 o más'],
  ['nfl', 'player', /^Touchdown/, 'Touchdowns › Anotará en cualquier momento'],
  ['nfl', 'player', /placajes en solitario/, 'Jugador › Defensa › Placajes (en solitario)'],
  ['nfl', 'player', /placajes totales/, 'Jugador › Defensa › Placajes + asistencias (totales)'],
  ['nfl', 'player', /sacks?/, 'Jugador › Defensa › Sacks'],
  ['nfl', 'player', /field goals/, 'Jugador › Pateador › Field goals anotados'],
  ['nfl', 'player', /^Pateador/, 'Jugador › Pateador › Puntos del pateador'],
  ['nfl', 'team', /Hay puntos/, null],
  ['nfl', 'team', /^(Pérdidas de balón|Sacks)/, null],
  ['nfl', 'team', /^Ganador/, 'Partido › Línea de dinero'],
  ['nfl', 'team', /^Hándicap/, 'Partido › Hándicap alternativo'],
  ['nfl', 'team', /^Total puntos/, 'Partido › Total de puntos alternativo'],
  ['nfl', 'team', /^Puntos por equipo/, 'Equipos › Total de puntos del equipo'],
  ['nfl', 'team', /^1ª parte/, 'Mitades › 1ª parte'],
  ['nfl', 'team', /^1er cuarto/, 'Cuartos › 1er cuarto'],
  // ---- MLB ----
  ['mlb', 'player', /Le ponchan|Base por bolas|Extra bases|Doble/, null],
  ['mlb', 'player', /^Hits/, 'Bateador › Hits'],
  ['mlb', 'player', /^Bases totales/, 'Bateador › Bases totales'],
  ['mlb', 'player', /^Home runs/, 'Bateador › Home run'],
  ['mlb', 'player', /Impulsa/, 'Bateador › Carreras impulsadas'],
  ['mlb', 'player', /Anota carrera/, 'Bateador › Carreras anotadas'],
  ['mlb', 'player', /H\+C\+CI/, 'Bateador › Hits + carreras + impulsadas'],
  ['mlb', 'player', /^Ponches/, 'Lanzador › Ponches'],
  ['mlb', 'player', /^Entradas|outs/i, 'Lanzador › Outs registrados'],
  ['mlb', 'player', /carreras limpias/i, 'Lanzador › Carreras limpias permitidas'],
  ['mlb', 'player', /hits permitidos/i, 'Lanzador › Hits permitidos'],
  ['mlb', 'team', /^Ganador/, 'Partido › Línea de dinero'],
  ['mlb', 'team', /^Run line/, 'Partido › Run line alternativo'],
  ['mlb', 'team', /^Total carreras/, 'Partido › Total de carreras alternativo'],
  ['mlb', 'team', /^Carreras por equipo/, 'Equipos › Total de carreras del equipo'],
  // ---- Tenis ----
  ['tennis', 'team', /^Ganador/, 'Partido › Ganador del partido'],
  ['tennis', 'team', /gana al menos un set/, 'Winamax › Sets › Gana al menos un set (no está en bet365)'],
  ['tennis', 'team', /Se juegan 3 sets/, 'Sets › Total de sets Más de 2,5'],
  ['tennis', 'team', /^(Sets|Resultado en sets)/, 'Sets › Resultado exacto en sets'],
  ['tennis', 'team', /^Total juegos/, 'Juegos › Total de juegos'],
];
const B365_CACHE = new Map();
// Paradas, entradas y faltas de jugador: bet365 solo las ofrece en las 5 grandes ligas y en las competiciones europeas
const PROP_LEAGUES = new Set(['esp.1', 'eng.1', 'ita.1', 'ger.1', 'fra.1', 'uefa.champions', 'uefa.europa', 'uefa.europa.conf']);
const PROP_LIMITED = /^(Paradas|Entradas|Faltas)/;
function b365(p) {
  if (p.sport === 'football' && p.kind === 'player' && PROP_LIMITED.test(p.cat || '') && !PROP_LEAGUES.has(EVENT_BY_ID[p.eid]?.lc)) return null;
  const id = p.sport + '|' + p.kind + '|' + p.cat + '|' + p.lab;
  if (B365_CACHE.has(id)) return B365_CACHE.get(id);
  const s = `${p.cat || ''} | ${p.lab}`;
  const r = B365_RULES.find(([sp, k, re]) => (sp === '*' || sp === p.sport) && (k === '*' || k === p.kind) && re.test(s));
  const out = r ? r[3] : null;
  B365_CACHE.set(id, out); return out;
}
// Cómo aparece la selección en bet365: "12+ pases" = "Más de 11,5" en las líneas Más/Menos
function b365Sel(p) {
  const m = /^(\d+)\+/.exec(p.lab); if (m) return `${m[1]} o más (Más de ${String(+m[1] - 0.5).replace('.', ',')})`;
  const a = /^Al menos 1|^Recibe al menos 1|^Comete al menos 1/.exec(p.lab); if (a) return '1 o más (Más de 0,5)';
  return '';
}
const B365_ON = () => store.get('b365', true);
const b365Line = (p) => { const r = b365(p); if (!r) return ''; const s = b365Sel(p); return `<div class="b365">${r.startsWith('Winamax') ? '' : 'bet365 › '}${esc(r)}${s ? ` · <b>${esc(s)}</b>` : ''}</div>`; };

let fbPlayers, fbTeams, nbaPlayers, nflPlayers, nflTeams, PICK_BY_KEY, mlbPlayers, picksBy, picksByEvent, EVENTS, EVENT_BY_ID, totalPlayers, totalMatches;
function buildIndex() {
  fbPlayers = {}; fbTeams = {};
  for (const L of Object.values(D.football || {})) { for (const p of L.players) fbPlayers[p.id] = { ...p, league: L.name }; for (const t of L.teams) fbTeams[t.id] = t; }
  nbaPlayers = Object.fromEntries((D.nba?.players || []).map((p) => [p.id, p]));
  nflPlayers = Object.fromEntries((D.nfl?.players || []).map((p) => [p.id, p])); nflTeams = Object.fromEntries((D.nfl?.teams || []).map((t) => [t.id, t]));
  mlbPlayers = {}; for (const h of D.mlb?.hitters || []) mlbPlayers['mlb' + h.id] = { ...h, kind: 'h' }; for (const p of D.mlb?.pitchers || []) mlbPlayers['mlb' + p.id] = { ...p, kind: 'p' };
  // Todos los eventos en un formato común
  EVENTS = [];
  for (const [lc, L] of Object.entries(D.football || {})) for (const e of L.events) EVENTS.push({ ...e, lc, sport: 'football', title: `${e.home.name} vs ${e.away.name}` });
  for (const e of D.nba?.events || []) EVENTS.push({ ...e, sport: 'nba', title: `${e.away.name} @ ${e.home.name}` });
  for (const e of D.nfl?.events || []) EVENTS.push({ ...e, sport: 'nfl', title: `${e.away.name} @ ${e.home.name}` });
  for (const e of D.mlb?.events || []) EVENTS.push({ ...e, sport: 'mlb', title: `${e.away.name} @ ${e.home.name}` });
  for (const t of Object.values(D.tennis || {})) for (const e of t.events) EVENTS.push({ ...e, sport: 'tennis', title: `${e.a.n} vs ${e.b.n}`, home: { name: e.a.n, rec: `Elo ${e.a.elo}` }, away: { name: e.b.n, rec: `Elo ${e.b.elo}` } });
  EVENTS.sort((a, b) => a.date.localeCompare(b.date));
  for (const e of EVENTS) { e.allMarkets ||= e.markets || []; e.markets = e.allMarkets.filter((m) => ['1', 'X', '2'].includes(m.k) || ((m.odds || estB365({ ...m, kind: 'team' })) >= MIN_ODDS && (!B365_ON() || b365({ ...m, sport: e.sport, kind: 'team' })))); }
  EVENT_BY_ID = Object.fromEntries(EVENTS.map((e) => [e.id, e]));
  // Rehidratar las selecciones compactadas
  D.allPicks ||= D.picks.filter((p) => EVENT_BY_ID[p.eid] && legOdds(p) >= MIN_ODDS);
  D.picks = B365_ON() ? D.allPicks.filter((p) => b365(p)) : D.allPicks;
  for (const p of D.allPicks) { const e = EVENT_BY_ID[p.eid]; p.match ??= e.title; p.league ??= e.league; p.date ??= e.date; p.fair ??= +(1 / Math.max(p.p, 0.01)).toFixed(2); p.who ??= 'Partido'; p.odds ??= null; }
  picksBy = {}; picksByEvent = {};
  PICK_BY_KEY = {};
  for (const p of D.picks) { if (p.pid) (picksBy[p.pid] ||= []).push(p); (picksByEvent[p.eid] ||= []).push(p); PICK_BY_KEY[pickKey(p)] = p; }
  totalPlayers = Object.keys(fbPlayers).length + (D.nba?.players.length || 0) + (D.nfl?.players.length || 0) + Object.keys(mlbPlayers).length + Object.values(D.tennis || {}).reduce((s, t) => s + t.players.length, 0);
  totalMatches = Object.values(D.football || {}).reduce((s, l) => s + l.matches, 0) + (D.nba?.games || 0) + (D.nfl?.games || 0) + Object.values(D.tennis || {}).reduce((s, t) => s + t.matches, 0);
  $('#footData').textContent = `Datos recopilados el ${new Date(D.collectedAt).toLocaleString('es-ES')} · modelo generado el ${new Date(D.generatedAt).toLocaleString('es-ES')}. Fuentes: ESPN (fichas de partido, box scores, lesiones, noticias y cuotas) y MLB Stats API.`;
}
buildIndex();

// ---------- Motor de combinadas ----------
// Busca combinadas de `k` selecciones (partidos distintos) con probabilidad conjunta ≥ minP y la mayor cuota posible.
function bestCombos({ pool, k, minP, n = 3, maxCand = 40 }) {
  const ok = pool.filter((p) => p.p >= minP); const half = Math.floor((k >= 4 ? 26 : maxCand) / 2);
  const seen = new Set(); const cand = [];
  // Mitad: las más probables (una por partido); mitad: las de mejor relación probabilidad × cuota
  const byP = ok.slice().sort((a, b) => b.p - a.p || b.o - a.o), byV = ok.slice().sort((a, b) => b.p * b.o - a.p * a.o);
  for (const list of [byP, byV]) { let added = 0; const perEv = {}; for (const p of list) { const key = pickKey(p); if (seen.has(key) || (perEv[p.eid] = (perEv[p.eid] || 0) + 1) > 2) continue; seen.add(key); cand.push(p); if (++added >= half) break; } }

  const res = []; const N = cand.length;
  const rec = (start, chosen, p, o) => {
    if (chosen.length === k) { if (p >= minP) res.push({ legs: chosen.slice(), p, o }); return; }
    for (let i = start; i < N; i++) {
      const c = cand[i]; const np = p * c.p; if (np < minP) continue;
      if (chosen.some((x) => x.eid === c.eid)) continue;
      chosen.push(c); rec(i + 1, chosen, np, o * c.o); chosen.pop();
    }
  };
  rec(0, [], 1, 1);
  res.sort((a, b) => b.o - a.o);
  // n combinadas sin selecciones repetidas entre ellas
  const out = []; const used = new Set();
  for (const r of res) { if (r.legs.some((l) => used.has(pickKey(l)))) continue; out.push(r); r.legs.forEach((l) => used.add(pickKey(l))); if (out.length >= n) break; }
  return out;
}
const poolFrom = (list) => list.map((p) => ({ ...p, o: legOdds(p) })).filter((p) => p.o > 1.01);
function comboCard(c, title) {
  return `<div class="combo">
    <div class="combo-h"><div><b>${esc(title || `Combinada de ${c.legs.length}`)}</b><div class="muted small">${c.legs.length} selecciones · partidos distintos</div></div>
      <div style="text-align:right"><div class="combo-p" style="color:${pColor(c.p)}">${pc(c.p, 1)}</div><div class="odds">cuota <b>${f2(c.o)}</b></div></div></div>
    <div class="legs">${c.legs.map((l) => `<div class="leg"><div style="min-width:0"><b>${SPORT[l.sport].ic} ${esc(l.who === 'Partido' ? l.match : l.who)}</b> — ${esc(l.lab)}<div class="muted small">${esc(l.who === 'Partido' ? l.league : l.match)} · ${when(l.date)}</div></div><div class="leg-r"><span style="color:${pColor(l.p)}">${pc(l.p)}</span><span class="odds">${l.odds ? '' : '≈'}${f2(l.o)}</span></div></div>`).join('')}</div>
    <div class="muted small" style="margin-top:8px">10 € → <b style="color:var(--tx)">${(10 * c.o).toFixed(2)} €</b> si aciertas todas.</div>
  </div>`;
}

// ---------- Tabla ordenable ----------
function table(el, cols, rows, { sort, desc = true, onRow, search, limit = 400 } = {}) {
  let sk = sort, sd = desc, q = '';
  const draw = () => {
    let r = rows; if (q && search) r = r.filter((x) => search(x).toLowerCase().includes(q));
    const c = cols.find((c) => c.k === sk);
    if (c) r = r.slice().sort((a, b) => { const va = c.v ? c.v(a) : a[c.k], vb = c.v ? c.v(b) : b[c.k]; return (typeof va === 'string' ? va.localeCompare(vb) : (va ?? -1e9) - (vb ?? -1e9)) * (sd ? -1 : 1); });
    el.querySelector('.tbl-wrap').innerHTML = `<table><thead><tr>${cols.map((c) => `<th class="${c.l ? 'l' : ''} ${c.k === sk ? 'sorted' : ''}" data-k="${c.k}" title="${esc(c.t || '')}">${c.h}${c.k === sk ? (sd ? ' ↓' : ' ↑') : ''}</th>`).join('')}</tr></thead>
      <tbody>${r.slice(0, limit).map((x) => `<tr class="${onRow ? 'click' : ''}" data-i="${rows.indexOf(x)}">${cols.map((c) => `<td class="${c.l ? 'l' : 'num'}" ${c.s ? `style="${c.s(x)}"` : ''}>${c.f ? c.f(x) : esc(c.v ? c.v(x) : x[c.k])}</td>`).join('')}</tr>`).join('')}</tbody></table>
      ${r.length > limit ? `<div class="muted small" style="padding:10px">Mostrando ${limit} de ${r.length}. Usa el buscador.</div>` : ''}`;
  };
  el.innerHTML = `${search ? '<div class="filters"><input type="text" class="search" placeholder="Buscar jugador o equipo…"></div>' : ''}<div class="tbl-wrap"></div>`;
  el.addEventListener('click', (e) => {
    const th = e.target.closest('th'); if (th) { const k = th.dataset.k; if (k === sk) sd = !sd; else { sk = k; sd = true; } draw(); return; }
    const tr = e.target.closest('tr[data-i]'); if (tr && onRow) onRow(rows[+tr.dataset.i]);
  });
  const s = el.querySelector('.search'); if (s) s.addEventListener('input', () => { q = s.value.trim().toLowerCase(); draw(); });
  draw();
}

// ---------- Tarjeta de selección ----------
function pickCard(p) {
  const odds = `Cuota bet365 <b>${p.odds ? '' : '≈'}${f2(legOdds(p))}</b>`;
  const edge = p.edge != null && p.edge > 0.02 ? ` <span class="edge">· valor +${pc(p.edge, 1)}</span>` : '';
  return `<div class="pick" data-pid="${esc(p.pid || '')}" data-eid="${esc(p.eid)}" data-sport="${p.sport}">
    ${ring(p.p)}
    <div style="min-width:0">
      <div class="who">${SPORT[p.sport].ic} ${esc(p.who === 'Partido' ? p.match : p.who)}</div>
      <div class="lab">${esc(p.lab)}</div>
      <div class="meta">${p.cat ? `<span class="tag">${esc(p.cat)}</span> ` : ''}${esc(p.who === 'Partido' ? p.league : p.match)} · ${when(p.date)}</div>
      ${b365Line(p)}
    </div>
    <div class="pick-foot">
      <div><div class="odds">${odds}${edge}</div><div class="muted small">${p.hist ? `Cumplió ${p.hist} últimos` : esc(p.note || '')}</div></div>
      <div class="pf-r">${spark(p.last, p.line)}<button class="add ${inSlip(pickKey(p)) ? 'on' : ''}" data-add="${esc(pickKey(p))}" title="Añadir a mi apuesta">${inSlip(pickKey(p)) ? '✓' : '+'}</button></div>
    </div></div>`;
}
function openPlayer(pid, sport) {
  if (sport === 'nba') return nbaModal(pid);
  if (sport === 'nfl') return nflModal(pid);
  if (sport === 'mlb') return mlbPlayers[pid] && mlbModal(mlbPlayers[pid], mlbPlayers[pid].kind);
  return fbModal(pid);
}
function bindPickClicks(root) {
  if (!root) return;
  root.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]'); if (add) { e.stopPropagation(); toggleSlip(add.dataset.add); add.classList.toggle('on', inSlip(add.dataset.add)); add.textContent = inSlip(add.dataset.add) ? '✓' : '+'; return; }
    const c = e.target.closest('.pick'); if (!c) return;
    const { pid, sport, eid } = c.dataset;
    if (!pid) return eventModal(eid);
    openPlayer(pid, sport);
  });
}

// ================= Contexto de partido =================
function last5HTML(l5) {
  if (!l5?.length) return '<span class="muted">—</span>';
  return `<div class="l5">${l5.map((g) => `<span class="l5i ${g.r === 'W' ? 'G' : g.r === 'L' ? 'P' : 'E'}" title="${esc(g.d)} ${esc(g.at || '')} ${esc(g.opp)} ${esc(g.sc)} · ${esc(g.comp)}">${g.r === 'W' ? 'G' : g.r === 'L' ? 'P' : 'E'}<small>${esc(g.opp)}</small></span>`).join('')}</div>`;
}
function ctxHTML(ev) {
  const c = ev.ctx || {}; const rows = [];
  if (ev.sport === 'tennis') {
    return `<div class="ctx"><div class="ctx-g">${[['a', ev.a], ['b', ev.b]].map(([k, pl]) => `<div><b>${esc(pl.n)}</b><div class="muted small">Elo ${pl.elo} · balance ${c[k]?.rec} · ${pc(c[k]?.gw || 0, 1)} juegos ganados</div>
      <div class="small" style="margin-top:6px">${(c[k]?.last || []).map((x) => `<div>${x.w ? '✅' : '❌'} ${esc(x.op)} <span class="muted">${esc(x.sc)} · ${esc(x.t)}</span></div>`).join('')}</div></div>`).join('')}</div></div>`;
  }
  if (ev.sport === 'mlb') return `<div class="ctx"><div class="small">🏟️ ${esc(c.venue || '')}</div><div class="small">Abridores: <b>${esc(c.pitchers?.away)}</b> (visitante) vs <b>${esc(c.pitchers?.home)}</b> (local)</div></div>`;
  const st = c.standings || {}; const H = c.home || {}, A = c.away || {};
  const side = (s, x, team, isHome) => `<div>
    <div class="ctx-t">${img(team.logo)}<b>${esc(team.name)}</b></div>
    <div class="ctx-l">${s?.rank ? `<span>Clasificación <b>${s.rank}º</b>${s.pts != null && ev.sport === 'football' ? ` · ${s.pts} pts` : ''}${s.rec ? ` · ${esc(s.rec)}` : ''}</span>` : ''}
      ${ev.sport === 'football' ? `<span>${isHome ? 'En casa' : 'Fuera'}: <b>${esc(isHome ? x.homeRec : x.awayRec)}</b> (G-E-P)</span><span>Goles a favor/contra: <b>${x.gf}</b> / <b>${x.ga}</b> por partido</span>
        <span>Porterías a cero <b>${x.cs}/${x.n}</b> · ambos marcan <b>${x.btts}/${x.n}</b> · +2,5 goles <b>${x.over25}/${x.n}</b></span><span>Córners <b>${x.cor}</b> · amarillas <b>${x.yc}</b> · posesión <b>${x.pos}%</b></span>`
      : `<span>${isHome ? 'En casa' : 'Fuera'}: <b>${esc(isHome ? x.homeRec : x.awayRec)}</b></span><span>Puntos a favor/contra: <b>${x.pf}</b> / <b>${x.pa}</b></span>${x.yds ? `<span>Yardas a favor/contra: <b>${x.yds}</b> / <b>${x.ydsA}</b></span>` : ''}${x.b2b ? '<span class="badge red">Back-to-back</span>' : ''}`}
      <span>Descanso: <b>${x.rest != null ? x.rest + ' días' : '—'}</b>${x.games7 >= 2 ? ` · <span style="color:var(--gold)">${x.games7} partidos en 8 días</span>` : ''}</span></div>
    <div class="muted small" style="margin:6px 0 2px">Últimos 5 (todas las competiciones)</div>${last5HTML(x.last5)}
  </div>`;
  rows.push(`<div class="ctx-g">${side(st.home, H, ev.home, true)}${side(st.away, A, ev.away, false)}</div>`);
  const extra = [];
  if (c.venue) extra.push(`🏟️ ${esc(c.venue)}`);
  if (c.weather?.temp != null) extra.push(`🌡️ ${Math.round((c.weather.temp - 32) * 5 / 9)} °C previstos${c.weather.wind ? ` · viento ${esc(c.weather.wind)} mph` : ''}`);
  if (c.predictor?.home) extra.push(`Predictor ESPN: ${esc(ev.home.abbr)} ${c.predictor.home.toFixed(1)}% · ${esc(ev.away.abbr)} ${c.predictor.away.toFixed(1)}%`);
  if (c.h2h?.summary) extra.push(`Cara a cara: <b>${esc(c.h2h.summary)}</b> <span class="muted">${(c.h2h.games || []).slice(0, 4).map((g) => `${esc(g.d.slice(0, 4))}: ${esc(g.r)}`).join(' · ')}</span>`);
  if (extra.length) rows.push(`<div class="ctx-x">${extra.map((x) => `<div>${x}</div>`).join('')}</div>`);
  const usInj = ev.sport === 'nba' || ev.sport === 'nfl';
  const inj = usInj ? (ev.injuries || []).filter((i) => i.n) : (c.injured || []);
  if (inj.length) rows.push(`<div class="ctx-x"><b>🚑 Bajas y dudas</b>${inj.map((i) => `<div class="small">${esc(i.n)} ${usInj ? `<span class="muted">(${esc(i.status)}${i.type ? ', ' + esc(i.type) : ''}${i.ret ? ', vuelta ' + esc(i.ret) : ''})</span>` : `<span class="muted">(${esc(i.t)}) — ${esc(i.why)}</span>`}</div>`).join('')}
    <div class="muted small">${ev.sport === 'football' ? 'Detectadas en noticias recientes: estos jugadores no se incluyen en las probabilidades.' : ev.sport === 'nfl' ? 'Out, Doubtful y lesionados de larga duración no se incluyen; los Questionable se penalizan un 10 %.' : 'Los jugadores "Out" no se incluyen; las dudas se penalizan un 15 %.'}</div></div>`);
  if (c.news?.length) rows.push(`<div class="ctx-x"><b>📰 Noticias</b>${c.news.slice(0, 3).map((n) => `<div class="small">${esc(n.h)} <span class="muted">· ${esc(n.t)}</span></div>`).join('')}</div>`);
  return `<div class="ctx">${rows.join('')}</div>`;
}

// ================= Tarjeta de evento y modal con todos los mercados =================
// Una selección por jugador: la línea más alta con ≥75 % (o la más probable), para no repetir obviedades.
function topPlayerPicks(eid, n) {
  const by = {}; for (const p of picksByEvent[eid] || []) if (p.kind === 'player') (by[p.who] ||= []).push(p);
  const best = Object.values(by).map((arr) => { const ok = arr.filter((p) => p.p >= 0.75).sort((a, b) => (b.line || 0) / Math.max(b.mean || 1, 1) - (a.line || 0) / Math.max(a.mean || 1, 1) || a.p - b.p); return ok[0] || arr.sort((a, b) => b.p - a.p)[0]; });
  return best.sort((a, b) => b.p - a.p).slice(0, n);
}
function eventCard(ev, { withCtx = false, withProps = 0 } = {}) {
  const ml = ev.markets.filter((m) => ['1', 'X', '2'].includes(m.k));
  const key = ev.markets.filter((m) => !['1', 'X', '2'].includes(m.k) && m.p >= 0.6).sort((a, b) => b.p - a.p).slice(0, 8);
  const sub = ev.sport === 'football' ? `xG ${ev.xg[0]}–${ev.xg[1]} · córners ${ev.corners} · amarillas ${ev.cards}` : ev.sport === 'nba' || ev.sport === 'nfl' ? `Proyección ${ev.proj[0]}–${ev.proj[1]} puntos` : ev.sport === 'mlb' ? `Proyección ${ev.proj[0]}–${ev.proj[1]} carreras` : `${esc(ev.round || '')}`;
  const props = withProps ? topPlayerPicks(ev.id, withProps) : [];
  return `<div class="ev" data-eid="${esc(ev.id)}">
    <div class="ev-top"><span>${SPORT[ev.sport].ic} ${esc(ev.league || '')} · ${when(ev.date)} <span class="badge gray" style="margin-left:4px">${until(ev.date)}</span></span><span>${ev.odds ? 'Cuotas ' + esc(ev.odds.provider) : ''}</span></div>
    <div class="teams">
      <div class="team">${img(ev.home.logo, '')}<div style="min-width:0"><div class="nm">${esc(ev.home.name)}</div>${form(ev.home.form)}${ev.home.rec ? `<div class="muted small">${esc(ev.home.rec)}</div>` : ''}</div></div>
      <div class="vs">VS</div>
      <div class="team r"><div style="min-width:0"><div class="nm">${esc(ev.away.name)}</div>${form(ev.away.form)}${ev.away.rec ? `<div class="muted small">${esc(ev.away.rec)}</div>` : ''}</div>${img(ev.away.logo, '')}</div>
    </div>
    <div class="bar3">${ml.map((m) => `<div style="flex:${m.p}"></div>`).join('')}</div>
    <div class="bar3-l">${ml.map((m) => `<span title="${esc(m.lab)}">${m.k} ${pc(m.p)}${m.odds ? ` <span class="muted">@${f2(m.odds)}</span>` : ''}</span>`).join('')}</div>
    <div class="muted small" style="margin-top:8px">${sub}</div>
    <div class="mk">${key.map((m) => `<div><span>${esc(m.lab)}</span><b style="color:${pColor(m.p)}">${pc(m.p)}</b></div>`).join('')}</div>
    ${withCtx ? `<details class="ctx-d"><summary>Contexto del partido</summary>${ctxHTML(ev)}</details>` : ''}
    ${props.length ? `<div class="muted small" style="margin:12px 0 6px">Jugadores más probables</div><div class="mini">${props.map((p) => `<div class="pick-mini" data-pid="${esc(p.pid)}" data-sport="${p.sport}"><span class="pm-l"><b>${esc(p.who)}</b> · ${esc(p.lab)}</span><b style="color:${pColor(p.p)};font-family:var(--mono)">${pc(p.p)}</b></div>`).join('')}</div>` : ''}
    <button class="btn-ghost" data-open="${esc(ev.id)}">Ver los ${ev.markets.length + (picksByEvent[ev.id] || []).filter((p) => p.kind === 'player').length} mercados →</button>
  </div>`;
}
function bindEventCards(root) {
  if (!root) return;
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-open]'); if (b) return eventModal(b.dataset.open);
    const m = e.target.closest('.pick-mini'); if (m) return openPlayer(m.dataset.pid, m.dataset.sport);
  });
}
function eventModal(eid) {
  const ev = EVENT_BY_ID[eid]; if (!ev) return;
  const cats = {}; for (const m of ev.markets) (cats[m.cat || 'Otros'] ||= []).push(m);
  const props = (picksByEvent[eid] || []).filter((p) => p.kind === 'player');
  const pcats = {}; for (const p of props) (pcats[p.cat || 'Jugadores'] ||= []).push(p);
  let tab = 'equipo';
  const render = () => {
    openModal(`<div class="ev-top" style="margin-bottom:6px"><span>${SPORT[ev.sport].ic} ${esc(ev.league || '')} · ${when(ev.date)} · ${until(ev.date)}</span></div><h2>${esc(ev.title)}</h2>
      ${ctxHTML(ev)}
      ${tabs([['equipo', `Mercados de partido (${ev.markets.length})`], ['jugadores', `Jugadores (${props.length})`]], tab, 'mt')}
      ${tab === 'equipo' ? Object.entries(cats).map(([c, ms]) => `<h3 class="cat-h">${esc(c)}</h3><div class="mk mk3">${ms.map((m) => `<div title="Modelo ${pc(m.model || m.p)}${m.mkt ? ' · mercado ' + pc(m.mkt) : ''}"><span>${esc(m.lab)}</span><span><b style="color:${pColor(m.p)}">${pc(m.p)}</b> <span class="odds">${m.odds ? '@' + f2(m.odds) : '≈' + f2(estB365({ ...m, kind: 'team' }))}</span></span></div>`).join('')}</div>`).join('')
        : (props.length ? Object.entries(pcats).map(([c, ps]) => `<h3 class="cat-h">${esc(c)}</h3><div class="mk mk3">${ps.sort((a, b) => b.p - a.p).map((p) => `<div class="pick-mini" data-pid="${esc(p.pid)}" data-sport="${p.sport}"><span><b>${esc(p.who)}</b> ${esc(p.lab)}</span><span><b style="color:${pColor(p.p)}">${pc(p.p)}</b> <span class="odds">${p.hist || ''}</span></span></div>`).join('')}</div>`).join('') : '<p class="muted">Sin mercados de jugadores para este partido.</p>')}
      <p class="muted small" style="margin-top:14px">"≈" = cuota de bet365 estimada. "@" = cuota real publicada. Al pasar el ratón ves la estimación del modelo y del mercado.</p>`);
    $('#modalBody').querySelectorAll('[data-mt]').forEach((b) => b.onclick = () => { tab = b.dataset.mt; render(); });
    $('#modalBody').querySelectorAll('.pick-mini').forEach((m) => m.onclick = () => openPlayer(m.dataset.pid, m.dataset.sport));
  };
  render();
}

// ================= INICIO =================
function viewHome() {
  const st = store.get('homeF', { sport: 'all', min: 0.75, kind: 'all', q: '' });
  const upcoming = upcomingPicks();
  const value = upcoming.filter((p) => p.edge != null && p.edge > 0.03 && p.p >= 0.4).sort((a, b) => b.edge - a.edge).slice(0, 6);
  const next = EVENTS.filter((e) => new Date(e.date) > NOW() - 5 * 60e3).slice(0, 4);
  app.innerHTML = `
  <section class="hero"><div>
    <span class="badge"><span class="dot"></span>Actualizado ${ago(D.generatedAt)}</span>
    <h1 style="margin-top:14px">Lo más probable,<br><span class="grad">respaldado por datos.</span></h1>
    <p>Cada probabilidad sale de estadísticas partido a partido, ajustadas al rival, la localía, los minutos, el cansancio y las bajas. Los datos se actualizan solos a medida que se juegan los partidos.</p>
  </div></section>
  <div class="tiles">
    <a class="tile t-top" href="#top"><span class="ti">🔥</span><b>Apuestas top</b><span>Las fijas del día: alta probabilidad e historial casi perfecto.</span><i>Ver las top →</i></a>
    <a class="tile t-odd" href="#cuotas"><span class="ti">💎</span><b>Mejores cuotas</b><span>Elige la cuota (1,10, 1,20… 2,00) y mira las de más ventaja.</span><i>Elegir cuota →</i></a>
    <a class="tile t-lad" href="#escalera"><span class="ti">🪜</span><b>La escalera de Yirenkyi</b><span>De poco dinero a tu objetivo, paso a paso.</span><i>Montar escalera →</i></a>
    <a class="tile t-bld" href="#crear"><span class="ti">🧾</span><b>Crea tu apuesta</b><span>Busca, filtra y arma tu combinada con su probabilidad.</span><i>Crear apuesta →</i></a>
  </div>
  <div class="kpis">
    <div class="kpi"><div class="v">${totalMatches.toLocaleString('es-ES')}</div><div class="l">partidos analizados</div></div>
    <div class="kpi"><div class="v">${totalPlayers.toLocaleString('es-ES')}</div><div class="l">jugadores con ficha</div></div>
    <div class="kpi"><div class="v">${upcoming.length.toLocaleString('es-ES')}</div><div class="l">selecciones próximas</div></div>
    <div class="kpi"><div class="v">${upcoming.filter((p) => p.p >= 0.8 && legOdds(p) >= MIN_ODDS).length.toLocaleString('es-ES')}</div><div class="l">con probabilidad ≥ 80 % y cuota ≥ 1,10</div></div>
  </div>
  <section class="sec">${trackBlock(false)}</section>
  <section class="sec"><div class="sec-h"><h2>Empiezan pronto</h2><a href="#proximos">Ver todos los próximos →</a></div><div class="grid g2" id="nextEv">${next.map((e) => eventCard(e)).join('')}</div></section>
  ${value.length ? `<section class="sec"><div class="sec-h"><div><h2>Valor frente a la casa</h2><div class="muted small">Nuestra probabilidad × cuota real > 1 (cuotas DraftKings publicadas en ESPN).</div></div><span class="badge gold">Diferencia estimada</span></div>
    <div class="picks" id="valuePicks">${value.map(pickCard).join('')}</div></section>` : ''}
  <section class="sec"><div class="sec-h"><h2>Todas las selecciones</h2><span class="muted small" id="cnt"></span></div>
    <div class="filters">
      ${['all', ...SPORTS].map((s) => `<button class="chip ${st.sport === s ? 'on' : ''}" data-hs="${s}">${s === 'all' ? 'Todo' : SPORT[s].ic + ' ' + SPORT[s].n}</button>`).join('')}
      <span style="width:8px"></span>
      ${[['all', 'Todo'], ['player', 'Jugadores'], ['team', 'Partido']].map(([k, n]) => `<button class="chip ${st.kind === k ? 'on' : ''}" data-hk="${k}">${n}</button>`).join('')}
      <div class="range">Mín. <input type="range" min="50" max="97" value="${st.min * 100}" id="minP"><b id="minPv">${Math.round(st.min * 100)}%</b></div>
      <input type="text" class="search" id="q" placeholder="Buscar: Mbappé, Doncic, córners, Real Madrid…" value="${esc(st.q)}">
    </div>
    <div class="picks" id="picks"></div>
    <button class="more" id="more">Ver más</button>
  </section>`;
  let shown = 30;
  const draw = () => {
    const q = st.q.toLowerCase();
    const list = upcoming.filter((p) => (st.sport === 'all' || p.sport === st.sport) && (st.kind === 'all' || p.kind === st.kind) && p.p >= st.min &&
      (!q || (p.who + ' ' + p.match + ' ' + (p.team || '') + ' ' + p.lab + ' ' + (p.cat || '')).toLowerCase().includes(q)));
    $('#cnt').textContent = `${list.length.toLocaleString('es-ES')} resultados`;
    $('#picks').innerHTML = list.slice(0, shown).map(pickCard).join('') || '<div class="empty">Ninguna selección con esos filtros.</div>';
    $('#more').style.display = list.length > shown ? '' : 'none';
    store.set('homeF', st);
  };
  bindTabs('hs', (v) => { st.sport = v; app.querySelectorAll('[data-hs]').forEach((x) => x.classList.toggle('on', x.dataset.hs === v)); shown = 30; draw(); });
  bindTabs('hk', (v) => { st.kind = v; app.querySelectorAll('[data-hk]').forEach((x) => x.classList.toggle('on', x.dataset.hk === v)); shown = 30; draw(); });
  $('#minP').oninput = (e) => { st.min = e.target.value / 100; $('#minPv').textContent = e.target.value + '%'; shown = 30; draw(); };
  $('#q').oninput = (e) => { st.q = e.target.value; shown = 30; draw(); };
  $('#more').onclick = () => { shown += 30; draw(); };
  bindPickClicks($('#picks')); bindPickClicks($('#valuePicks')); bindEventCards($('#nextEv'));
  draw();
}

// ================= PRÓXIMOS PARTIDOS =================
function viewNext() {
  const st = store.get('nextF', { sport: 'all', hours: 24 });
  const render = () => {
    const evs = EVENTS.filter((e) => new Date(e.date) > NOW() - 5 * 60e3 && new Date(e.date) < NOW() + st.hours * 3600e3 && (st.sport === 'all' || e.sport === st.sport));
    const ids = new Set(evs.map((e) => e.id));
    const pool = poolFrom(upcomingPicks().filter((p) => ids.has(p.eid) && new Date(p.date) > NOW() + 5 * 60e3));
    const combos = [
      ['🛡️ Segura', bestCombos({ pool, k: 2, minP: 0.8, n: 1 })[0]],
      ['⚖️ Equilibrada', bestCombos({ pool, k: 3, minP: 0.7, n: 1 })[0]],
      ['🎯 Cuota ×2', bestCombos({ pool, k: 3, minP: 0.45, n: 1 })[0]],
      ['🚀 Valiente', bestCombos({ pool, k: 4, minP: 0.3, n: 1 })[0]],
    ].filter((x) => x[1]);
    app.innerHTML = `<section class="hero"><div><span class="badge"><span class="dot"></span>Ordenados por hora de inicio</span><h1 style="margin-top:12px">⏱️ Próximos partidos</h1>
      <p>Los partidos que antes empiezan, con su contexto (clasificación, racha en todas las competiciones, descanso, cara a cara, bajas y noticias) y las mejores combinadas para meter ahora.</p></div></section>
      <div class="filters">${['all', ...SPORTS].map((s) => `<button class="chip ${st.sport === s ? 'on' : ''}" data-ns="${s}">${s === 'all' ? 'Todo' : SPORT[s].ic + ' ' + SPORT[s].n}</button>`).join('')}
        <span style="width:8px"></span>${[[6, 'Próximas 6 h'], [12, '12 h'], [24, '24 h'], [48, '48 h'], [168, '7 días']].map(([h, n]) => `<button class="chip ${st.hours === h ? 'on' : ''}" data-nh="${h}">${n}</button>`).join('')}</div>
      <section class="sec"><div class="sec-h"><div><h2>Mejores combis para meter</h2><div class="muted small">Con los partidos de esta ventana · cuotas de bet365 estimadas con su margen habitual</div></div></div>
        ${combos.length ? `<div class="grid g2">${combos.map(([t, c]) => comboCard(c, t)).join('')}</div>` : '<div class="empty">No hay suficientes selecciones en esta ventana. Amplía las horas.</div>'}</section>
      <section class="sec"><div class="sec-h"><h2>${evs.length} partidos</h2></div>
        ${evs.length ? `<div class="grid g2" id="evs">${evs.map((e) => eventCard(e, { withCtx: true, withProps: 6 })).join('')}</div>` : '<div class="empty">No hay partidos en esta ventana.' + (st.sport === 'mlb' ? ` La MLB vuelve el ${D.mlb?.nextDate ? new Date(D.mlb.nextDate).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }) : 'próximamente'}.` : '') + '</div>'}</section>`;
    bindTabs('ns', (v) => { st.sport = v; store.set('nextF', st); render(); });
    bindTabs('nh', (v) => { st.hours = +v; store.set('nextF', st); render(); });
    bindEventCards($('#evs'));
  };
  render();
}

// ================= POR PROBABILIDAD =================
function viewTiers() {
  const st = store.get('tierF', { t: 80, sport: 'all', hours: 48, view: 'simples' });
  const TIERS = [[60, '60 %'], [70, '70 %'], [80, '80 %'], [90, '90 %'], [95, '95 %']];
  const render = () => {
    const lo = st.t / 100, hi = st.t === 95 ? 1.01 : (st.t + 10) / 100;
    const base = upcomingPicks().filter((p) => (st.sport === 'all' || p.sport === st.sport) && new Date(p.date) < NOW() + st.hours * 3600e3 && new Date(p.date) > NOW() + 5 * 60e3);
    const singles = base.filter((p) => p.p >= lo && p.p < hi).sort((a, b) => a.date.localeCompare(b.date) || b.p - a.p);
    app.innerHTML = `<section class="hero"><div><span class="badge gray">Elige tu nivel de riesgo</span><h1 style="margin-top:12px">🎚️ Por probabilidad</h1>
      <p>Selecciones simples dentro de cada franja y combinadas cuya probabilidad <b>conjunta</b> supera esa franja con la mayor cuota posible.</p></div></section>
      ${tabs(TIERS.map(([k, n]) => [String(k), n]), String(st.t), 'tt')}
      <div class="filters">${['all', ...SPORTS].map((s) => `<button class="chip ${st.sport === s ? 'on' : ''}" data-ts="${s}">${s === 'all' ? 'Todo' : SPORT[s].ic + ' ' + SPORT[s].n}</button>`).join('')}
        <span style="width:8px"></span>${[[12, '12 h'], [24, '24 h'], [48, '48 h'], [168, '7 días']].map(([h, n]) => `<button class="chip ${st.hours === h ? 'on' : ''}" data-th="${h}">${n}</button>`).join('')}
        <span style="width:8px"></span>${[['simples', `Simples (${singles.length})`], ['combis', 'Combis']].map(([k, n]) => `<button class="chip ${st.view === k ? 'on' : ''}" data-tv="${k}">${n}</button>`).join('')}</div>
      <div id="tbody"></div>`;
    bindTabs('tt', (v) => { st.t = +v; store.set('tierF', st); render(); });
    bindTabs('ts', (v) => { st.sport = v; store.set('tierF', st); render(); });
    bindTabs('th', (v) => { st.hours = +v; store.set('tierF', st); render(); });
    bindTabs('tv', (v) => { st.view = v; store.set('tierF', st); render(); });
    const body = $('#tbody');
    if (st.view === 'simples') {
      let shown = 45;
      const draw = () => { body.innerHTML = `<div class="picks">${singles.slice(0, shown).map(pickCard).join('') || '<div class="empty">Nada en esta franja.</div>'}</div>${singles.length > shown ? '<button class="more" id="tmore">Ver más</button>' : ''}`; const m = $('#tmore'); if (m) m.onclick = () => { shown += 45; draw(); }; bindPickClicks(body.firstElementChild); };
      draw();
    } else {
      body.innerHTML = '<div class="empty">Calculando combinadas…</div>';
      setTimeout(() => {
        const pool = poolFrom(base.filter((p) => p.p >= lo));
        const sets = [2, 3, 4].map((k) => [k, bestCombos({ pool, k, minP: lo, n: 3 })]);
        body.innerHTML = sets.map(([k, cs]) => `<h3 class="cat-h">Combis de ${k} · probabilidad conjunta ≥ ${st.t}%</h3>${cs.length ? `<div class="grid g3">${cs.map((c, i) => comboCard(c, `Opción ${i + 1}`)).join('')}</div>` : `<div class="empty">No hay combinaciones posibles: para que ${k} selecciones juntas superen el ${st.t}%, cada una debería rondar el ${pc(Math.pow(lo, 1 / k))}, y a esas probabilidades la cuota (con el margen de la casa) baja de 1,01. Prueba una franja menor o desactiva el margen en la Escalera.</div>`}`).join('') +
          `<p class="muted small" style="margin-top:14px">Las cuotas con "≈" son estimaciones de lo que paga bet365 (con su margen: más alto en mercados de jugador). Comprueba la cuota real: si es más baja, la combi pierde valor.</p>`;
      }, 10);
    }
  };
  render();
}

// ================= FÚTBOL =================
const FB_GROUPS = [
  ['Grandes ligas', ['esp.1', 'eng.1', 'ita.1', 'ger.1', 'fra.1']],
  ['Copas y competiciones europeas', ['uefa.champions', 'uefa.europa', 'uefa.europa.conf', 'esp.copa_del_rey']],
  ['Segundas divisiones', ['esp.2', 'eng.2', 'ita.2', 'ger.2']],
  ['Otras ligas de Europa', ['por.1', 'ned.1', 'bel.1', 'tur.1', 'sco.1', 'gre.1', 'aut.1', 'den.1']],
  ['América', ['mex.1', 'bra.1', 'arg.1']],
];
function leagueSelect(code) {
  const known = new Set(FB_GROUPS.flatMap(([, c]) => c));
  const groups = [...FB_GROUPS, ['Otras', Object.keys(D.football).filter((c) => !known.has(c))]];
  return `<div class="lg-sel"><label for="fbLeague">Competición</label><select id="fbLeague">${groups.map(([g, cs]) => { const ok = cs.filter((c) => D.football[c]); return ok.length ? `<optgroup label="${esc(g)}">${ok.map((c) => { const n = D.football[c].events.length; return `<option value="${c}" ${c === code ? 'selected' : ''}>${esc(D.football[c].name)}${n ? ` · ${n} partido${n > 1 ? 's' : ''}` : ''}</option>`; }).join('')}</optgroup>` : ''; }).join('')}</select></div>`;
}
function viewFootball() {
  const codes = Object.keys(D.football); let code = store.get('fbL', codes[0]); if (!D.football[code]) code = codes[0];
  let tab = store.get('fbT', 'partidos');
  const render = () => {
    const L = D.football[code];
    app.innerHTML = `<section class="hero"><div><span class="badge gray">${L.matches} partidos jugados · ${L.players.length} jugadores</span><h1 style="margin-top:12px">⚽ Fútbol</h1>
      <p>Remates, remates a puerta, faltas cometidas y recibidas, fueras de juego, tarjetas, paradas, córners, pases, entradas, intercepciones y despejes de cada partido.</p></div></section>
      ${leagueSelect(code)}
      ${tabs([['partidos', 'Próximos partidos'], ['jugadores', 'Jugadores'], ['equipos', 'Equipos']], tab, 't')}
      <div id="body"></div>`;
    $('#fbLeague').onchange = (e) => { code = e.target.value; store.set('fbL', code); render(); };
    bindTabs('t', (v) => { tab = v; store.set('fbT', tab); render(); });
    const body = $('#body'); const lg = L.lg;
    if (tab === 'partidos') {
      const evs = L.events.map((e) => EVENT_BY_ID[e.id]).filter(Boolean);
      body.innerHTML = evs.length ? `<div class="grid g2" id="fbev">${evs.map((e) => eventCard(e, { withCtx: true, withProps: 4 })).join('')}</div>` : '<div class="empty">No hay partidos programados en los próximos días.</div>';
      bindEventCards($('#fbev'));
    } else if (tab === 'jugadores' && L.cup) {
      body.innerHTML = '<div class="empty">En las copas, las estadísticas de cada jugador están en la pestaña de su liga. Las probabilidades de esta competición ya usan sus partidos de copa y de liga juntos.</div>';
    } else if (tab === 'jugadores') {
      const pg = (p, k) => p.tot[k] / Math.max(p.gp, 1);
      table(body, [
        { k: 'n', h: 'Jugador', l: 1, f: (p) => `<span class="pname">${esc(p.n)}</span> <span class="muted small">${esc(p.pos)}</span>` },
        { k: 'team', h: 'Equipo', l: 1, f: (p) => `${img(fbTeams[p.t]?.logo)}${esc(p.team)}` },
        { k: 'gp', h: 'PJ', t: 'Partidos jugados' }, { k: 'gs', h: 'Tit', t: 'Titularidades' },
        { k: 'g', h: 'Goles', v: (p) => p.tot.g }, { k: 'a', h: 'Asist', v: (p) => p.tot.a },
        { k: 'sh', h: 'Remates', v: (p) => p.tot.sh }, { k: 'shpg', h: 'Rem/PJ', v: (p) => +pg(p, 'sh').toFixed(2), s: (p) => heat(pg(p, 'sh'), 0, 4) },
        { k: 'sot', h: 'A puerta', v: (p) => p.tot.sot }, { k: 'sotpg', h: 'AP/PJ', v: (p) => +pg(p, 'sot').toFixed(2), s: (p) => heat(pg(p, 'sot'), 0, 1.8) },
        { k: 'fc', h: 'F. com.', v: (p) => p.tot.fc, t: 'Faltas cometidas' }, { k: 'fs', h: 'F. rec.', v: (p) => p.tot.fs, t: 'Faltas recibidas' },
        { k: 'off', h: 'Fueras', v: (p) => p.tot.off }, { k: 'yc', h: 'TA', v: (p) => p.tot.yc }, { k: 'rc', h: 'TR', v: (p) => p.tot.rc }, { k: 'sv', h: 'Paradas', v: (p) => p.tot.sv },
      ], L.players, { sort: 'sh', onRow: (p) => fbModal(p.id), search: (p) => p.n + ' ' + p.team });
    } else {
      table(body, [
        { k: 'name', h: 'Equipo', l: 1, f: (t) => `${img(t.logo)}<span class="pname">${esc(t.name)}</span>` },
        { k: 'n', h: 'PJ' }, { k: 'pts', h: 'Pts' }, { k: 'form', h: 'Forma', l: 1, f: (t) => form(t.form) }, { k: 'homeRec', h: 'Casa', l: 1 }, { k: 'awayRec', h: 'Fuera', l: 1 },
        { k: 'gf', h: 'GF/p', v: (t) => t.avg.gf, s: (t) => heat(t.avg.gf, 0.5, 2.5) }, { k: 'ga', h: 'GC/p', v: (t) => t.avg.ga, s: (t) => heat(t.avg.ga, 0.5, 2.2, 1) },
        { k: 'sh', h: 'Rem/p', v: (t) => t.avg.sh, s: (t) => heat(t.avg.sh, 8, 18) }, { k: 'shA', h: 'Rem. contra', v: (t) => t.avg.shA, s: (t) => heat(t.avg.shA, 8, 18, 1) },
        { k: 'sot', h: 'AP/p', v: (t) => t.avg.sot }, { k: 'cor', h: 'Córners', v: (t) => t.avg.cor }, { k: 'corA', h: 'Córn. contra', v: (t) => t.avg.corA },
        { k: 'pos', h: 'Posesión', v: (t) => t.avg.pos }, { k: 'pa', h: 'Pases ok', v: (t) => t.avg.pa }, { k: 'pp', h: '% pase', v: (t) => +(100 * t.avg.pa / Math.max(t.avg.pt, 1)).toFixed(1) },
        { k: 'tk', h: 'Entradas', v: (t) => t.avg.tk }, { k: 'int', h: 'Intercep.', v: (t) => t.avg.int }, { k: 'clr', h: 'Despejes', v: (t) => t.avg.clr },
        { k: 'fc', h: 'Faltas', v: (t) => t.avg.fc }, { k: 'yc', h: 'Amarillas', v: (t) => t.avg.yc }, { k: 'off', h: 'Fueras', v: (t) => t.avg.off },
        { k: 'att', h: 'Ataque', t: 'Fuerza ofensiva (1 = media de la liga)', s: (t) => heat(t.att, 0.6, 1.6) }, { k: 'def', h: 'Defensa', t: 'Goles esperados en contra (1 = media; menos es mejor)', s: (t) => heat(t.def, 0.6, 1.5, 1) },
      ], L.teams, { sort: 'pts' });
      body.insertAdjacentHTML('beforeend', `<p class="muted small">Media de la liga por equipo y partido: ${lg.gf} goles, ${lg.sh} remates, ${lg.cor} córners, ${lg.fc} faltas, ${lg.yc} amarillas. Goles local ${lg.homeGoals} · visitante ${lg.awayGoals}. El ${pc(lg.htRatio || 0.44)} de los goles llega en la 1ª parte.</p>`);
    }
  };
  render();
}
function barsChart(vals, labels, line) {
  const mx = Math.max(...vals, line || 0, 1);
  return `<div class="bars">${line != null ? `<div class="bl" style="bottom:${10 + (line / mx) * 110}px" title="Línea ${line}"></div>` : ''}${vals.map((v) => `<div class="b"><span>${v}</span><i class="${line != null && v >= line ? 'hit' : ''}" style="height:${Math.max(3, (v / mx) * 100)}px"></i></div>`).join('')}</div>
    <div class="bars-x">${labels.map((l) => `<span>${esc(l)}</span>`).join('')}</div>`;
}
function playerPicksHTML(pid) {
  const ps = (picksBy[pid] || []).slice().sort((a, b) => b.p - a.p);
  if (!ps.length) return '<p class="muted">No tiene partido próximo con datos suficientes (o figura como baja).</p>';
  return `<p class="muted small">${esc(ps[0].match)} · ${when(ps[0].date)} · ${esc(ps[0].note)}</p><div class="picks">${ps.map(pickCard).join('')}</div>`;
}
function fbModal(pid) {
  const p = fbPlayers[pid]; if (!p) return;
  const log = p.log; const stats = p.pos === 'G' ? [['Paradas', 11], ['Goles', 4]] : [['Remates', 6], ['A puerta', 7], ['Goles', 4], ['Faltas com.', 8], ['Faltas rec.', 9]];
  let sel = 0;
  const render = () => {
    const [, idx] = stats[sel];
    openModal(`<div style="display:flex;gap:16px;align-items:center;margin-bottom:16px">${img(fbTeams[p.t]?.logo, 'tlogo')}<div><h2>${esc(p.n)}</h2><div class="muted">${esc(p.team)} · ${esc(p.league)} · ${esc(p.pos)}</div></div></div>
      <div class="kpis">${[['Partidos', `${p.gp} (${p.gs} tit.)`], ['Goles / asist.', `${p.tot.g} / ${p.tot.a}`], ['Remates (a puerta)', `${p.tot.sh} (${p.tot.sot})`], p.pos === 'G' ? ['Paradas', p.tot.sv] : ['Faltas com. / rec.', `${p.tot.fc} / ${p.tot.fs}`]].map(([l, v]) => `<div class="kpi"><div class="v" style="font-size:20px">${v}</div><div class="l">${l}</div></div>`).join('')}</div>
      <div class="tabs">${stats.map(([n], i) => `<button class="chip ${i === sel ? 'on' : ''}" data-s="${i}">${n}</button>`).join('')}</div>
      ${barsChart(log.map((r) => r[idx] ?? 0), log.map((r) => (r[2] ? '' : '@') + r[1]), null)}
      <h3 style="margin:22px 0 10px">Próximo partido</h3>${playerPicksHTML(pid)}
      <h3 style="margin:22px 0 10px">Últimos partidos</h3>
      <div class="tbl-wrap"><table><thead><tr><th>Fecha</th><th class="l">Rival</th><th>Tit</th><th>G</th><th>A</th><th>Rem</th><th>AP</th><th>FC</th><th>FR</th><th>TA</th><th>Par</th></tr></thead>
      <tbody>${log.slice().reverse().map((r) => `<tr><td>${r[0]}</td><td class="l">${r[2] ? 'vs' : '@'} ${esc(r[1])}</td><td>${r[3] ? '✓' : ''}</td>${r.slice(4).map((v) => `<td class="num">${v ?? 0}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    $('#modalBody').querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { sel = +b.dataset.s; render(); });
  };
  render();
}

// ================= NBA =================
function viewNBA() {
  const N = D.nba; let tab = store.get('nbaT', 'partidos');
  const render = () => {
    app.innerHTML = `<section class="hero"><div><span class="badge gray">${N.games} partidos · ${N.players.length} jugadores</span><h1 style="margin-top:12px">🏀 Baloncesto · NBA</h1>
      <p>Ritmo por minuto de cada jugador × minutos esperados × defensa del rival contra esa estadística. Bajas excluidas, dudas penalizadas, back-to-back ajustados y el predictor de ESPN como segunda opinión.</p></div></section>
      ${tabs([['partidos', 'Próximos partidos'], ['jugadores', 'Jugadores'], ['equipos', 'Equipos']], tab, 't')}<div id="body"></div>`;
    bindTabs('t', (v) => { tab = v; store.set('nbaT', tab); render(); });
    const body = $('#body');
    if (tab === 'partidos') {
      const evs = N.events.map((e) => EVENT_BY_ID[e.id]).filter(Boolean);
      body.innerHTML = `<div class="grid g2" id="nbev">${evs.map((e) => eventCard(e, { withCtx: true, withProps: 6 })).join('') || '<div class="empty">Sin partidos próximos.</div>'}</div>`;
      bindEventCards($('#nbev'));
    } else if (tab === 'jugadores') {
      table(body, [
        { k: 'n', h: 'Jugador', l: 1, f: (p) => `<span class="pname">${esc(p.n)}</span> <span class="muted small">${esc(p.pos)}</span>` },
        { k: 'team', h: 'Equipo', l: 1 }, { k: 'gp', h: 'PJ' },
        ...[['min', 'Min'], ['pts', 'Pts'], ['reb', 'Reb'], ['ast', 'Ast'], ['tpm', '3PM'], ['stl', 'Rob'], ['blk', 'Tap'], ['tov', 'Pérd']].map(([k, h]) => ({ k, h, v: (p) => p.avg[k], s: k === 'pts' ? (p) => heat(p.avg.pts, 5, 32) : undefined })),
        { k: 'ts', h: 'TS%', t: 'True shooting', v: (p) => p.ts, f: (p) => pc(p.ts, 1) },
      ], N.players, { sort: 'pts', onRow: (p) => nbaModal(p.id), search: (p) => p.n + ' ' + p.team });
    } else {
      table(body, [
        { k: 'name', h: 'Equipo', l: 1, f: (t) => `${img(t.logo)}<span class="pname">${esc(t.name)}</span>` }, { k: 'w', h: 'V' }, { k: 'l', h: 'D' }, { k: 'form', h: 'Forma', l: 1, f: (t) => form(t.form) },
        { k: 'homeRec', h: 'Casa', l: 1 }, { k: 'awayRec', h: 'Fuera', l: 1 },
        { k: 'pf', h: 'Pts a favor', s: (t) => heat(t.pf, 105, 125) }, { k: 'pa', h: 'Pts en contra', s: (t) => heat(t.pa, 105, 125, 1) }, { k: 'net', h: 'Neto', s: (t) => heat(t.net, -10, 10) },
        { k: 'rebA', h: 'Reb. permitidos', t: 'Rebotes que logran sus rivales' }, { k: 'astA', h: 'Ast. permitidas' }, { k: 'tpmA', h: '3PM permitidos' },
      ], N.teams, { sort: 'net' });
    }
  };
  render();
}
function nbaModal(pid) {
  const p = nbaPlayers[pid]; if (!p) return;
  const stats = [['Puntos', 4, 'puntos'], ['Rebotes', 5, 'rebotes'], ['Asistencias', 6, 'asistencias'], ['Triples', 7, 'triples'], ['Robos', 8, 'robos'], ['Tapones', 9, 'tapones'], ['Minutos', 3, null]]; let sel = 0;
  const render = () => {
    const [, idx, key] = stats[sel];
    const pick = (picksBy[pid] || []).filter((x) => key && x.lab.endsWith(' ' + key)).sort((a, b) => b.line - a.line)[0];
    openModal(`<div style="display:flex;gap:16px;align-items:center;margin-bottom:16px"><img src="https://a.espncdn.com/i/headshots/nba/players/full/${esc(p.id)}.png" style="width:72px;height:54px;object-fit:cover" onerror="this.remove()" alt=""><div><h2>${esc(p.n)}</h2><div class="muted">${esc(p.team)} · ${esc(p.pos)} · ${p.gp} partidos</div></div></div>
      <div class="kpis k6">${[['Puntos', p.avg.pts], ['Rebotes', p.avg.reb], ['Asistencias', p.avg.ast], ['Robos', p.avg.stl], ['Tapones', p.avg.blk], ['Minutos', p.avg.min]].map(([l, v]) => `<div class="kpi"><div class="v">${v}</div><div class="l">${l} por partido</div></div>`).join('')}</div>
      <div class="tabs">${stats.map(([n], i) => `<button class="chip ${i === sel ? 'on' : ''}" data-s="${i}">${n}</button>`).join('')}</div>
      ${barsChart(p.log.map((r) => r[idx]), p.log.map((r) => (r[2] ? '' : '@') + r[1]), pick?.line ?? null)}
      ${pick ? `<p class="muted small">Línea discontinua: ${esc(pick.lab)} (${pc(pick.p)}).</p>` : ''}
      <h3 style="margin:22px 0 10px">Próximo partido</h3>${playerPicksHTML(pid)}
      <h3 style="margin:22px 0 10px">Últimos partidos</h3>
      <div class="tbl-wrap"><table><thead><tr><th>Fecha</th><th class="l">Rival</th><th>Min</th><th>Pts</th><th>Reb</th><th>Ast</th><th>3PM</th><th>Rob</th><th>Tap</th><th>Pérd</th></tr></thead>
      <tbody>${p.log.slice().reverse().map((r) => `<tr><td>${r[0]}</td><td class="l">${r[2] ? 'vs' : '@'} ${esc(r[1])}</td>${r.slice(3).map((v) => `<td class="num">${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    $('#modalBody').querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { sel = +b.dataset.s; render(); });
  };
  render();
}

// ================= MLB =================
function viewMLB() {
  const M = D.mlb; let tab = store.get('mlbT', 'bateadores');
  const propCols = (lab) => ({ k: lab, h: lab, v: (x) => x.props.find((p) => p.lab === lab)?.p ?? 0, f: (x) => { const p = x.props.find((q) => q.lab === lab); return p ? `<span class="hm" style="color:${pColor(p.p)}">${pc(p.p)}</span>` : '—'; } });
  const live = (M.events || []).length > 0;
  const render = () => {
    app.innerHTML = `<section class="hero"><div><span class="badge ${live ? '' : 'gold'}">${live ? `${M.events.length} partidos próximos` : `Temporada ${M.season} terminada${M.nextDate ? ' · vuelve el ' + new Date(M.nextDate).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : ''}`}</span><h1 style="margin-top:12px">⚾ Béisbol · MLB</h1>
      <p>Probabilidades por partido con los game logs oficiales de cada jugador. Cuando hay partidos, se ajustan al abridor rival (WHIP y ERA) y entran solas en Próximos, Por probabilidad y la escalera de Yirenkyi.</p></div></section>
      ${tabs([...(live ? [['partidos', 'Próximos partidos']] : []), ['bateadores', 'Bateadores'], ['lanzadores', 'Lanzadores abridores']], tab, 't')}<div id="body"></div>`;
    bindTabs('t', (v) => { tab = v; store.set('mlbT', tab); render(); });
    const body = $('#body');
    if (tab === 'partidos' && live) { body.innerHTML = `<div class="grid g2" id="mlev">${M.events.map((e) => eventCard(EVENT_BY_ID[e.id], { withCtx: true, withProps: 6 })).join('')}</div>`; bindEventCards($('#mlev')); }
    else if (tab === 'lanzadores') table(body, [
      { k: 'n', h: 'Lanzador', l: 1, f: (p) => `<span class="pname">${esc(p.n)}</span>` }, { k: 'team', h: 'Equipo', l: 1 }, { k: 'gs', h: 'Aperturas' },
      { k: 'era', h: 'ERA', v: (p) => +p.s.era, s: (p) => heat(+p.s.era, 2, 5.5, 1) }, { k: 'whip', h: 'WHIP', v: (p) => +p.s.whip }, { k: 'k9', h: 'K/9', v: (p) => +p.s.k9 },
      ...['4+ ponches', '5+ ponches', '6+ ponches', '7+ ponches', '15+ outs (5 entradas)', '2 carreras limpias o menos'].map(propCols),
    ], M.pitchers, { sort: '5+ ponches', search: (p) => p.n + ' ' + p.team, onRow: (p) => mlbModal(p, 'p') });
    else table(body, [
      { k: 'n', h: 'Bateador', l: 1, f: (p) => `<span class="pname">${esc(p.n)}</span> <span class="muted small">${esc(p.pos)}</span>` }, { k: 'team', h: 'Equipo', l: 1 }, { k: 'gp', h: 'PJ' },
      { k: 'avg', h: 'AVG', v: (p) => +p.s.avg }, { k: 'ops', h: 'OPS', v: (p) => +p.s.ops, s: (p) => heat(+p.s.ops, 0.6, 1.0) }, { k: 'hr', h: 'HR', v: (p) => p.s.hr }, { k: 'rbi', h: 'CI', v: (p) => p.s.rbi },
      ...['Al menos 1 hit', '2+ bases totales', 'Home run', 'Anota carrera', 'Impulsa carrera', 'H+C+CI 2 o más'].map(propCols),
    ], M.hitters, { sort: 'Al menos 1 hit', search: (p) => p.n + ' ' + p.team, onRow: (p) => mlbModal(p, 'h') });
  };
  if (!live && tab === 'partidos') tab = 'bateadores';
  render();
}
function mlbModal(p, t) {
  if (!p) return;
  const hdr = t === 'h' ? ['AB', 'H', 'HR', 'BT', 'C', 'CI', 'BB', 'K'] : ['IP', 'K', 'H', 'CL', 'BB', 'Lanz.'];
  openModal(`<div style="display:flex;gap:16px;align-items:center;margin-bottom:16px"><img src="https://img.mlbstatic.com/mlb-photos/image/upload/w_120,q_auto:best/v1/people/${esc(p.id)}/headshot/67/current" style="width:60px;border-radius:10px" onerror="this.remove()" alt=""><div><h2>${esc(p.n)}</h2><div class="muted">${esc(p.team)}</div></div></div>
    <h3 style="margin-bottom:10px">Probabilidad por partido (temporada ${D.mlb.season})</h3>
    <div class="grid g3">${p.props.map((x) => `<div class="card" style="display:flex;gap:12px;align-items:center;padding:12px">${ring(x.p)}<div><b>${esc(x.lab)}</b><div class="muted small">Últimos 20: ${x.hist} · cuota justa ${f2(x.fair)}</div></div></div>`).join('')}</div>
    ${barsChart(p.log.map((r) => r[4]), p.log.map((r) => r[0].slice(5)), t === 'h' ? 1 : 5)}
    <p class="muted small">${t === 'h' ? 'Hits' : 'Ponches'} en sus últimos 15 partidos.</p>
    <div class="tbl-wrap"><table><thead><tr><th>Fecha</th><th class="l">Rival</th>${hdr.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${p.log.slice().reverse().map((r) => `<tr><td>${r[0]}</td><td class="l">${r[2] ? 'vs' : '@'} ${esc(r[1])}</td>${r.slice(3).map((v) => `<td class="num">${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
}

// ================= TENIS =================
function viewTennis() {
  let tour = store.get('tnT', 'atp');
  const render = () => {
    const d = D.tennis[tour]; const pl = d.players;
    app.innerHTML = `<section class="hero"><div><span class="badge gray">${d.matches.toLocaleString('es-ES')} partidos individuales de 2026 · ${d.tournaments} torneos</span><h1 style="margin-top:12px">🎾 Tenis</h1>
      <p>Ranking <b>Elo propio</b> recalculado partido a partido. Mercados: ganador, resultado en sets, ganar al menos un set y total de juegos.</p></div></section>
      ${tabs([['atp', 'ATP'], ['wta', 'WTA']], tour, 't')}
      <div class="card" style="margin-bottom:18px"><h3>Calculadora de enfrentamiento</h3>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px;align-items:center">
          <select id="pa">${pl.map((p, i) => `<option value="${i}" ${i === 0 ? 'selected' : ''}>${esc(p.n)}</option>`).join('')}</select>
          <span class="muted">vs</span>
          <select id="pb">${pl.map((p, i) => `<option value="${i}" ${i === 1 ? 'selected' : ''}>${esc(p.n)}</option>`).join('')}</select>
          <select id="bo"><option value="3">Al mejor de 3 sets</option><option value="5">Al mejor de 5 sets</option></select>
        </div><div id="mu" style="margin-top:14px"></div></div>
      ${d.events.length ? `<h2 style="margin-bottom:12px">Próximos partidos</h2><div class="grid g2" id="tev">${d.events.map((e) => eventCard(EVENT_BY_ID[e.id], { withCtx: true })).join('')}</div><div style="height:24px"></div>` : '<p class="muted">Temporada en pausa: no hay partidos individuales programados en los próximos días.</p>'}
      <div id="body"></div>`;
    bindTabs('t', (v) => { tour = v; store.set('tnT', tour); render(); });
    bindEventCards($('#tev'));
    const mu = () => {
      const a = pl[$('#pa').value], b = pl[$('#pb').value]; const bo = +$('#bo').value;
      let p = 1 / (1 + Math.pow(10, (b.elo - a.elo) / 400));
      if (bo === 5) { let s = 0.5; for (let i = 0; i < 40; i++) { const f = s * s * (3 - 2 * s) - p; s -= f / (6 * s * (1 - s) + 1e-9); s = Math.min(0.99, Math.max(0.01, s)); } p = s ** 3 * (10 - 15 * s + 6 * s * s); }
      $('#mu').innerHTML = `<div class="bar3"><div style="flex:${p}"></div><div style="flex:0"></div><div style="flex:${1 - p}"></div></div>
        <div class="bar3-l"><span>${esc(a.n)} ${pc(p, 1)} <span class="muted">(bet365 ≈ ${f2(estB365({ p, kind: 'team', cat: 'Ganador' }))})</span></span><span>${esc(b.n)} ${pc(1 - p, 1)} <span class="muted">(≈ ${f2(estB365({ p: 1 - p, kind: 'team', cat: 'Ganador' }))})</span></span></div>
        <div class="grid g2" style="margin-top:12px">${[a, b].map((x) => `<div class="muted small">Elo ${x.elo} · ${x.w}-${x.m - x.w} (${pc(x.wp)}) · juegos ganados ${pc(x.gw, 1)} · tie-break/set ${pc(x.tb)} · set decisivo ${x.dec != null ? pc(x.dec) : '—'}</div>`).join('')}</div>`;
    };
    ['#pa', '#pb', '#bo'].forEach((s) => $(s).onchange = mu); mu();
    table($('#body'), [
      { k: 'rank', h: '#' }, { k: 'n', h: 'Jugador', l: 1, f: (p) => `<span class="pname">${esc(p.n)}</span> <span class="muted small">${esc(p.cc)}</span>` },
      { k: 'elo', h: 'Elo', s: (p) => heat(p.elo, 1600, 2200) }, { k: 'peak', h: 'Pico' }, { k: 'm', h: 'PJ' }, { k: 'wp', h: '% vict.', f: (p) => pc(p.wp, 1) },
      { k: 'gw', h: '% juegos', t: '% de juegos ganados', f: (p) => pc(p.gw, 1), s: (p) => heat(p.gw, 0.45, 0.62) }, { k: 'gpm', h: 'Juegos/partido' },
      { k: 'tb', h: 'TB/set', t: 'Sets que acaban en tie-break', f: (p) => pc(p.tb, 0) }, { k: 'dec', h: 'Set decisivo', f: (p) => (p.dec != null ? pc(p.dec, 0) : '—') },
      { k: 'last', h: 'Últimos 5', l: 1, v: (p) => p.last.slice(0, 5).filter((x) => x.w).length, f: (p) => form(p.last.slice(0, 5).map((x) => (x.w ? 'G' : 'P')).join('')) },
    ], pl, { sort: 'elo', search: (p) => p.n + ' ' + p.cc, onRow: (p) => openModal(`<h2>${esc(p.n)}</h2><p class="muted">${esc(p.cc)} · Elo ${p.elo} (#${p.rank})</p>
      <div class="tbl-wrap"><table><thead><tr><th>Fecha</th><th class="l">Torneo</th><th class="l">Ronda</th><th class="l">Rival</th><th class="l">Resultado</th></tr></thead><tbody>
      ${p.last.map((x) => `<tr><td>${x.d}</td><td class="l">${esc(x.t)}</td><td class="l">${esc(x.r)}</td><td class="l">${esc(x.op)}</td><td class="l"><b style="color:${x.w ? 'var(--acc)' : 'var(--red)'}">${x.w ? 'V' : 'D'}</b> ${esc(x.sc)}</td></tr>`).join('')}</tbody></table></div>`) });
  };
  render();
}

// ================= ESCALERA =================
const MULTS = [1.2, 1.25, 1.35, 1.5, 2, 2.5, 3];
function planLadder(cfg, overrides, exclude = new Set()) {
  const now = NOW(), H = 3600e3, GAP = 2.5 * H;
  // Horizonte: hasta el final del último día elegido (1 = solo hoy). Dentro de ese periodo los pasos pueden caer en cualquier día.
  const endD = new Date(); endD.setHours(23, 59, 59, 999); endD.setDate(endD.getDate() + (cfg.days || 30) - 1);
  const pool = D.picks.filter((p) => cfg.sports.includes(p.sport) && p.p >= cfg.minP && new Date(p.date) > now + 5 * 60e3 && new Date(p.date) <= endD && !exclude.has(pickKey(p)))
    .map((p) => { const key = pickKey(p); const real = overrides[key] || p.odds; const o = real || estB365(p); return { ...p, o, real: !!real, key, ts: new Date(p.date).getTime() }; })
    .filter((p) => p.o > 1.01).sort((a, b) => b.p * b.o - a.p * a.o || b.p - a.p);
  const W = cfg.beam || 10;
  const needOf = (bank) => Math.max(1.05, Math.min(cfg.mult, cfg.target / bank));

  // Posibles siguientes pasos desde un estado: las mejores combinadas y, para variar, la mejor que termina en cada franja de tiempo
  const expand = (st) => {
    const need = needOf(st.bank), minO = Math.max(1.04, 1 + (need - 1) * 0.8);
    const avail = pool.filter((p) => p.ts >= st.t && !st.used.has(p.key));
    const cand = avail.slice(0, 22);
    cand.push(...avail.filter((p) => p.ts <= st.t + 18 * H && !cand.includes(p)).slice(0, 10));
    const n = cand.length, top = [], bucket = [];
    const better = (cost, po, x) => !x || cost < x.cost - 1e-9 || (Math.abs(cost - x.cost) < 1e-9 && po > x.o);
    const consider = (combo, po, pp) => {
      if (po < minO) return;
      const cost = -Math.log(pp) / Math.log(Math.min(po, need)); // probabilidad perdida por unidad de subida
      let endT = 0; for (const c of combo) if (c.ts > endT) endT = c.ts;
      const b = endT <= st.t + 6 * H ? 0 : endT <= st.t + 12 * H ? 1 : endT <= st.t + 24 * H ? 2 : endT <= st.t + 48 * H ? 3 : 4;
      if (better(cost, po, bucket[b])) bucket[b] = { legs: combo, p: pp, o: po, cost, endT };
      if (top.length < 3 || better(cost, po, top[top.length - 1])) {
        top.push({ legs: combo, p: pp, o: po, cost, endT }); top.sort((x, y) => x.cost - y.cost || y.o - x.o); if (top.length > 3) top.pop();
      }
    };
    for (let i = 0; i < n; i++) {
      const a = cand[i]; consider([a], a.o, a.p); if (cfg.legs < 2) continue;
      for (let j = i + 1; j < n; j++) {
        const b = cand[j]; if (b.eid === a.eid) continue;
        const o2 = a.o * b.o, p2 = a.p * b.p; consider([a, b], o2, p2); if (cfg.legs < 3) continue;
        for (let k = j + 1; k < n; k++) {
          const c = cand[k]; if (c.eid === a.eid || c.eid === b.eid) continue;
          const o3 = o2 * c.o, p3 = p2 * c.p; consider([a, b, c], o3, p3); if (cfg.legs < 4) continue;
          for (let l = k + 1; l < Math.min(n, 18); l++) { const d = cand[l]; if (d.eid === a.eid || d.eid === b.eid || d.eid === c.eid) continue; consider([a, b, c, d], o3 * d.o, p3 * d.p); }
        }
      }
    }
    let opts = [...top, ...bucket.filter(Boolean)];
    if (!opts.length && cfg.greedy) {
      // Plan automático: va sumando la selección que más cuota aporta por cada punto de probabilidad que se pierde
      const eff = (x) => Math.log(x.o) / -Math.log(Math.min(x.p, 0.999));
      const legs = []; let po = 1, pp = 1;
      for (const p of [...avail].sort((x, y) => eff(y) - eff(x))) {
        if (legs.some((l) => l.eid === p.eid)) continue;
        legs.push(p); po *= p.o; pp *= p.p;
        if (po >= need) { opts = [{ legs, p: pp, o: po, cost: 0, endT: Math.max(...legs.map((l) => l.ts)) }]; break; }
        if (legs.length >= 15) break;
      }
    }
    const seen = new Set();
    return opts.filter((o) => { const k = o.legs.map((l) => l.key).join('|'); if (seen.has(k)) return false; seen.add(k); return true; }).map((best) => {
      const goal = Math.min(cfg.target, st.bank * need); // escalón al que se quiere llegar
      let stake = best.o >= goal / st.bank ? Math.min(st.bank, (goal - st.bank) / (best.o - 1)) : st.bank; // si aciertas: bank − stake + stake·cuota = goal
      if (st.bank - stake < 0.05) stake = st.bank; // no guardar céntimos sueltos
      const keep = st.bank - stake, ret = keep + stake * best.o, cum = st.cum * best.p;
      const used = new Set(st.used); best.legs.forEach((l) => used.add(l.key));
      const { endT, ...step } = best;
      return { bank: ret, t: endT + GAP, cum, used, steps: [...st.steps, { ...step, stake, keep, ret, cum }] };
    });
  };

  // Búsqueda en haz: explora muchas escaleras a la vez por todo el periodo y se queda con la mejor
  const finals = []; let beam = [{ bank: cfg.start, t: now, cum: 1, used: new Set(), steps: [] }]; let rate = null;
  for (let depth = 0; depth < 30 && beam.length; depth++) {
    const next = [];
    for (const st of beam) {
      const kids = expand(st);
      if (!kids.length) { finals.push({ ...st, stuck: true }); continue; }
      for (const k of kids) {
        if (k.bank >= cfg.target * 0.8) finals.push(k); // ya vale como aproximado
        if (k.bank < cfg.target * 0.95) next.push(k);
      }
    }
    if (!next.length) { beam = []; break; }
    // Ritmo de referencia: la mejor probabilidad perdida por unidad de subida del primer nivel
    if (rate === null) rate = Math.min(...next.map((s) => -Math.log(s.cum) / Math.log(s.bank / cfg.start)));
    const span = Math.max(H, endD.getTime() - now);
    // probabilidad final estimada (log): lo que queda por subir cuesta más si ya se ha gastado mucho tiempo
    const proj = (s) => Math.log(s.cum) - rate * Math.log(Math.max(1, cfg.target / s.bank)) * (1 + 1.5 * Math.min(1, (s.t - now) / span));
    const uniq = new Map(); next.forEach((s) => { const k = [...s.used].sort().join('|'); if (!uniq.has(k) || proj(s) > proj(uniq.get(k))) uniq.set(k, s); });
    const all = [...uniq.values()].sort((x, y) => proj(y) - proj(x) || x.t - y.t);
    const keepN = Math.ceil(W * 0.6);
    beam = [...all.slice(0, keepN), ...all.slice(keepN).sort((x, y) => x.t - y.t || proj(y) - proj(x)).slice(0, W - keepN)]; // y alguna que termina antes, para dejar sitio a más pasos
  }
  finals.push(...beam.filter((s) => s.steps.length));
  if (!finals.length) finals.push({ bank: cfg.start, cum: 1, steps: [], stuck: true });
  const failedOf = (s) => !!s.stuck && s.bank < cfg.target * 0.8;
  const score = (s) => (s.steps.length ? s.cum : 0) * Math.min(1, s.bank / cfg.target);
  // Si ninguna llega cerca, la que más sube; si alguna llega, la más probable
  const f = finals.sort((x, y) => failedOf(x) - failedOf(y) || (failedOf(x) ? y.bank - x.bank || y.cum - x.cum : score(y) - score(x) || x.steps.length - y.steps.length))[0];
  const ok = f.steps;
  const steps = f.stuck ? [...ok, { fail: true, bank: f.bank, need: needOf(f.bank) }] : [...ok];
  const used = new Set(); ok.forEach((s) => s.legs.forEach((l) => used.add(l.key)));
  const finalBank = ok.length ? ok[ok.length - 1].ret : cfg.start;
  const pAll = ok.length ? ok[ok.length - 1].cum : 0;
  // Aproximado: vale quedarse cerca del objetivo (≥ 80 %). "failed" solo si se queda lejos.
  return { steps, ok, used, finalBank, pAll, failed: steps.some((s) => s.fail) && finalBank < cfg.target * 0.8, approx: finalBank < cfg.target - 0.01, avgP: ok.length ? Math.pow(pAll, 1 / ok.length) : 0 };
}
// ================= MI APUESTA (estado compartido) =================
let SLIP = store.get('slip', []); // [{ k: clave de selección, o: cuota escrita por el usuario }]
const inSlip = (k) => SLIP.some((x) => x.k === k);
function toggleSlip(k) { SLIP = inSlip(k) ? SLIP.filter((x) => x.k !== k) : [...SLIP, { k }]; store.set('slip', SLIP); paintSlipFab(); }
function paintSlipFab() {
  let fab = $('#slipFab');
  if (!fab) { fab = document.createElement('a'); fab.id = 'slipFab'; fab.className = 'slip-fab'; fab.href = '#crear'; document.body.appendChild(fab); }
  const n = SLIP.length; fab.hidden = !n || location.hash.startsWith('#crear');
  fab.innerHTML = `🧾 Mi apuesta <b>${n}</b>`;
}

// ================= NFL =================
function viewNFL() {
  const N = D.nfl; if (!N) { app.innerHTML = '<div class="empty">Sin datos de la NFL.</div>'; return; }
  let tab = store.get('nflT', 'partidos');
  const render = () => {
    app.innerHTML = `<section class="hero"><div><span class="badge gray">${N.games} partidos · ${N.players.length} jugadores</span><h1 style="margin-top:12px">🏈 Fútbol americano · NFL</h1>
      <p>Box score de cada partido: pase, carrera, recepción, defensa y pateadores, más el marcador por cuartos. Ajustamos cada jugador a lo que concede la defensa rival (yardas de pase, de carrera, puntos, sacks) y descartamos a los que están Out o Doubtful en el parte de lesiones.</p></div></section>
      ${tabs([['partidos', 'Próximos partidos'], ['jugadores', 'Jugadores'], ['equipos', 'Equipos']], tab, 't')}<div id="body"></div>`;
    bindTabs('t', (v) => { tab = v; store.set('nflT', tab); render(); });
    const body = $('#body');
    if (tab === 'partidos') {
      const evs = N.events.map((e) => EVENT_BY_ID[e.id]).filter(Boolean);
      body.innerHTML = `<div class="grid g2" id="nflev">${evs.map((e) => eventCard(e, { withCtx: true, withProps: 6 })).join('') || '<div class="empty">Sin partidos próximos.</div>'}</div>`;
      bindEventCards($('#nflev'));
    } else if (tab === 'jugadores') {
      let pos = 'QB';
      const draw = () => {
        const cols = {
          QB: [['pyd', 'Yd pase'], ['ptd', 'TD pase'], ['int', 'Int.'], ['ryd', 'Yd carrera']],
          RB: [['ryd', 'Yd carrera'], ['rtd', 'TD carrera'], ['rec', 'Recep.'], ['reyd', 'Yd recep.']],
          'WR/TE': [['rec', 'Recep.'], ['reyd', 'Yd recep.'], ['retd', 'TD recep.']],
          DEF: [['tkl', 'Placajes'], ['dsk', 'Sacks']], K: [['kpts', 'Puntos']],
        }[pos];
        body.innerHTML = `${tabs([['QB', 'Quarterbacks'], ['RB', 'Running backs'], ['WR/TE', 'Receptores'], ['DEF', 'Defensa'], ['K', 'Pateadores']], pos, 'pp')}<div id="nflt"></div>`;
        body.querySelectorAll('[data-pp]').forEach((b) => b.onclick = () => { pos = b.dataset.pp; draw(); });
        table($('#nflt'), [
          { k: 'n', h: 'Jugador', l: 1, f: (p) => `<span class="pname">${esc(p.n)}</span>` }, { k: 'team', h: 'Equipo', l: 1, f: (p) => `${img(nflTeams[p.t]?.logo)}${esc(p.team)}` }, { k: 'gp', h: 'PJ' },
          ...cols.flatMap(([k, h]) => [{ k, h, v: (p) => p.tot[k] }, ...(k.endsWith('yd') ? [{ k: k + 'pg', h: h + '/PJ', v: (p) => +(p.tot[k] / p.gp).toFixed(1) }] : [])]),
          ...(pos !== 'K' && pos !== 'DEF' ? [{ k: 'td', h: 'TD totales', v: (p) => p.tot.td }] : []),
        ], N.players.filter((p) => p.pos === pos), { sort: cols[0][0], onRow: (p) => nflModal(p.id), search: (p) => p.n + ' ' + p.team });
      };
      draw();
    } else {
      table(body, [
        { k: 'name', h: 'Equipo', l: 1, f: (t) => `${img(t.logo)}<span class="pname">${esc(t.name)}</span>` }, { k: 'w', h: 'V' }, { k: 'l', h: 'D' }, { k: 'form', h: 'Forma', l: 1, f: (t) => form(t.form) },
        { k: 'homeRec', h: 'Casa', l: 1 }, { k: 'awayRec', h: 'Fuera', l: 1 },
        { k: 'pf', h: 'Pts a favor', s: (t) => heat(t.pf, 15, 32) }, { k: 'pa', h: 'Pts en contra', s: (t) => heat(t.pa, 15, 32, 1) }, { k: 'net', h: 'Neto', s: (t) => heat(t.net, -10, 10) },
        { k: 'yds', h: 'Yardas' }, { k: 'ydsA', h: 'Yardas permitidas' }, { k: 'pyd', h: 'Yd pase' }, { k: 'pydA', h: 'Yd pase perm.' }, { k: 'ryd', h: 'Yd carrera' }, { k: 'rydA', h: 'Yd carrera perm.' },
        { k: 'to', h: 'Pérdidas' }, { k: 'toA', h: 'Recuperaciones' },
      ], N.teams, { sort: 'net' });
    }
  };
  render();
}
function nflModal(pid) {
  const p = nflPlayers[pid]; if (!p) return;
  const stats = { QB: [['Yardas de pase', 3], ['Yardas de carrera', 5], ['TD', 8]], RB: [['Yardas de carrera', 5], ['Recepciones', 6], ['TD', 8]], 'WR/TE': [['Yardas de recepción', 7], ['Recepciones', 6], ['TD', 8]], DEF: [['Placajes', 9]], K: [['Puntos', 10]] }[p.pos] || [['TD', 8]];
  let sel = 0;
  const render = () => {
    openModal(`<div style="display:flex;gap:16px;align-items:center;margin-bottom:16px">${img(nflTeams[p.t]?.logo)}<div><h2>${esc(p.n)}</h2><div class="muted">${esc(p.team)} · ${esc(p.pos)} · ${p.gp} partidos</div></div></div>
      <div class="tabs">${stats.map(([n], i) => `<button class="chip ${i === sel ? 'on' : ''}" data-s="${i}">${n}</button>`).join('')}</div>
      ${barsChart(p.log.map((r) => r[stats[sel][1]]), p.log.map((r) => (r[2] ? '' : '@') + r[1]), null)}
      <h3 style="margin:22px 0 10px">Próximo partido</h3>${playerPicksHTML(pid)}
      <h3 style="margin:22px 0 10px">Últimos partidos</h3>
      <div class="tbl-wrap"><table><thead><tr><th>Fecha</th><th class="l">Rival</th><th>Yd pase</th><th>TD pase</th><th>Yd carrera</th><th>Recep.</th><th>Yd recep.</th><th>TD</th><th>Placajes</th><th>Pts K</th></tr></thead>
      <tbody>${p.log.slice().reverse().map((r) => `<tr><td>${r[0]}</td><td class="l">${r[2] ? 'vs' : '@'} ${esc(r[1])}</td>${r.slice(3).map((v) => `<td class="num">${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    $('#modalBody').querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { sel = +b.dataset.s; render(); });
  };
  render();
}

// ================= APUESTAS TOP =================
const histRate = (h) => { const m = /^(\d+)\/(\d+)$/.exec(h || ''); return m && +m[2] ? { r: +m[1] / +m[2], n: +m[2] } : null; };
function viewTop() {
  const up = upcomingPicks().filter((p) => new Date(p.date) > NOW() + 5 * 60e3 && new Date(p.date) < NOW() + 72 * 3600e3);
  // 1) Fijas: modelo alto + historial casi perfecto + cuota que aún paga algo (≥ 1,12 justa)
  const seen = new Set();
  const fijas = up.filter((p) => { const h = histRate(p.hist); return p.kind === 'player' && h && h.n >= 8 && h.r >= 0.9 && p.p >= 0.78 && legOdds(p) >= 1.1; })
    .map((p) => ({ ...p, score: p.p * 0.6 + histRate(p.hist).r * 0.4 + Math.min(0.1, (legOdds(p) - 1.1) * 0.3) }))
    .sort((a, b) => b.score - a.score).filter((p) => (seen.has(p.who) ? false : seen.add(p.who))).slice(0, 12);
  // 2) Valor: la casa paga más de lo que debería según nuestro modelo + el mercado
  const valor = up.filter((p) => p.edge != null && p.edge >= 0.04 && p.p >= 0.45).sort((a, b) => b.edge - a.edge).slice(0, 6);
  // 3) Partido: mercados de equipo con ≥ 85 % y cuota justa ≥ 1,10
  const seenE = new Set();
  const partido = up.filter((p) => p.kind === 'team' && p.p >= 0.85 && legOdds(p) >= 1.1 && !/exacto/i.test(p.lab)).sort((a, b) => b.p - a.p).filter((p) => (seenE.has(p.eid) ? false : seenE.add(p.eid))).slice(0, 6);
  const combi = bestCombos({ pool: poolFrom(fijas), k: 3, minP: 0.5, n: 1 })[0];
  const why = (p) => { const h = histRate(p.hist); return [h ? `Cumplió <b>${p.hist}</b> en sus últimos partidos` : '', p.mean != null ? `media prevista <b>${p.mean}</b> frente a la línea ${p.line}` : '', esc(p.note || '')].filter(Boolean).join(' · '); };
  const topCard = (p, i) => `<div class="top-card"><div class="top-n">${i + 1}</div>${pickCard(p)}<div class="why">💡 ${why(p)}</div></div>`;
  app.innerHTML = `<section class="hero"><div><span class="badge gold">Próximas 72 horas</span><h1 style="margin-top:12px">🔥 Apuestas top</h1>
    <p>Las que no deberías dejar pasar según los datos: alta probabilidad, historial casi perfecto y una cuota que todavía paga algo. Se recalculan solas con cada actualización.</p></div></section>
    ${combi ? `<section class="sec"><div class="sec-h"><h2>⭐ La combi top del día</h2></div><div style="max-width:620px">${comboCard(combi, 'Tres fijas juntas')}</div></section>` : ''}
    <section class="sec"><div class="sec-h"><div><h2>🎯 Las fijas</h2><div class="muted small">Probabilidad ≥ 78 %, cumplida en 9 o 10 de sus últimos partidos y cuota de bet365 de 1,10 o más. Una por jugador.</div></div></div>
      <div class="picks" id="tf">${fijas.map(topCard).join('') || '<div class="empty">Ahora mismo ninguna cumple los tres requisitos.</div>'}</div></section>
    <section class="sec"><div class="sec-h"><div><h2>💰 Valor frente a la casa</h2><div class="muted small">Cuotas reales de DraftKings que pagan más de lo que dicen nuestros datos (diferencia ≥ 4 %).</div></div></div>
      <div class="picks" id="tv">${valor.map(pickCard).join('') || '<div class="empty">Sin diferencias claras con la casa ahora mismo.</div>'}</div></section>
    <section class="sec"><div class="sec-h"><div><h2>🛡️ Mercados de partido muy probables</h2><div class="muted small">Probabilidad ≥ 85 % con cuota de bet365 de 1,10 o más. Uno por partido.</div></div></div>
      <div class="picks" id="tp2">${partido.map(pickCard).join('') || '<div class="empty">Nada ahora mismo.</div>'}</div></section>`;
  ['#tf', '#tv', '#tp2'].forEach((s) => bindPickClicks($(s)));
}

// ================= MEJORES CUOTAS =================
// Franjas de cuota de bet365: 1,10–1,19 · 1,20–1,29 · … · 1,90–1,99 · 2,00–2,09.
// Solo entran las que tienen alguna ventaja y salen mezcladas (de todo un poco), no ordenadas por probabilidad.
const ODD_BANDS = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const bandName = (b) => `${(b / 10).toFixed(2).replace('.', ',')}–${(b / 10 + 0.09).toFixed(2).replace('.', ',')}`;
// ¿Renta? La cuota pide acertar 1/cuota de las veces. Renta si la casa paga más de lo que dicen los datos,
// o si en sus últimos partidos la ha cumplido claramente más a menudo de lo que pide la cuota.
const rinde = (p) => {
  const o = legOdds(p), be = 1 / o;
  if (p.odds && p.p * p.odds >= 1.01) return { t: 'valor', why: `La casa paga <b>${f2(p.odds)}</b> y nuestros datos le dan un <b>${pc(p.p)}</b>: paga más de lo que debería (+${pc(p.p * p.odds - 1, 1)}).` };
  if (p.edge != null && p.edge >= 0.03) return { t: 'valor', why: `Probabilidad ${pc(p.p)} frente a lo que pide la cuota (${pc(be)}).` };
  const h = histRate(p.hist);
  if (h && h.n >= 8 && h.r >= Math.min(1, be + 0.05) && p.p >= be - 0.12) return { t: 'hist', why: `Cumplió <b>${p.hist}</b> en sus últimos partidos y la cuota solo pide acertar el <b>${pc(be)}</b>.` };
  return null;
};
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// Mezcla con variedad: baraja y reparte por turnos entre deportes y tipos de mercado, sin repetir partido
const mixPicks = (list, seed) => {
  const r = rng(seed); const sh = list.map((p) => [r(), p]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const groups = new Map(); for (const p of sh) { const k = p.sport + '|' + (p.cat || p.kind); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  const gs = [...groups.values()].sort(() => r() - 0.5); const out = [], ev = new Set();
  while (gs.some((g) => g.length)) for (const g of gs) { while (g.length) { const p = g.shift(); if (ev.has(p.eid)) continue; ev.add(p.eid); out.push(p); break; } }
  return out;
};
function viewOdds() {
  const st = { b: 'all', sport: 'all', hours: 72, seed: Date.now() % 1e6, ...store.get('oddF', {}) };
  const render = () => {
    const now = NOW();
    const byBand = Object.fromEntries(ODD_BANDS.map((b) => [b, []]));
    for (const p of upcomingPicks()) {
      if ((st.sport !== 'all' && p.sport !== st.sport) || new Date(p.date) <= now + 5 * 60e3 || new Date(p.date) >= now + st.hours * 3600e3) continue;
      const b = Math.floor(Math.round(legOdds(p) * 100) / 10); if (!byBand[b]) continue;
      const w = rinde(p); if (w) byBand[b].push({ ...p, why: w.why, wt: w.t });
    }
    for (const b of ODD_BANDS) byBand[b] = mixPicks(byBand[b], st.seed + b);
    app.innerHTML = `<section class="hero"><div><span class="badge gold">Cuotas de bet365</span><h1 style="margin-top:12px">💎 Mejores cuotas</h1>
      <p>Elige la cuota y te enseñamos <b>selecciones con ventaja</b> (💰 cuota real que paga de más o 📈 historial por encima de lo que pide la cuota), mezcladas de todo un poco: distintos deportes, mercados y partidos. En <b>1,10</b> salen las que pagan entre 1,10 y 1,19, y así con cada franja.</p></div>
      <button class="btn" id="oshuf">🔀 Mezclar otra vez</button></section>
      ${tabs([['all', 'Resumen'], ...ODD_BANDS.map((b) => [String(b), (b / 10).toFixed(2).replace('.', ',')])], st.b, 'ob')}
      <div class="filters">${['all', ...SPORTS].map((s) => `<button class="chip ${st.sport === s ? 'on' : ''}" data-os="${s}">${s === 'all' ? 'Todo' : SPORT[s].ic + ' ' + SPORT[s].n}</button>`).join('')}
        <span style="width:8px"></span>${[[24, '24 h'], [72, '3 días'], [168, '7 días']].map(([h, n]) => `<button class="chip ${st.hours === h ? 'on' : ''}" data-oh="${h}">${n}</button>`).join('')}</div>
      <div id="obody"></div>
      <p class="muted small" style="margin-top:14px"><b>Ojo, con datos en la mano:</b> una cuota de 1,50 pide acertar 2 de cada 3 veces (67 %). Las 📈 se cumplieron más a menudo de lo que pide su cuota, pero en nuestra prueba con miles de partidos ya jugados el historial <b>por sí solo no ha ganado al margen de la casa</b>. Las 💰 (cuota real que paga más de lo que dicen los datos) son las únicas con posible ventaja: las estamos midiendo con resultados reales en <a href="#metodo">Método</a>. Las cuotas con "≈" son estimaciones: comprueba la de bet365.</p>`;
    const save = () => store.set('oddF', st);
    bindTabs('ob', (v) => { st.b = v; save(); render(); });
    bindTabs('os', (v) => { st.sport = v; save(); render(); });
    bindTabs('oh', (v) => { st.hours = +v; save(); render(); });
    $('#oshuf').onclick = () => { st.seed = (st.seed * 7 + 13) % 1e6 + 1; save(); render(); };
    const card = (p) => `<div class="top-card">${pickCard(p)}<div class="why">${p.wt === 'valor' ? '💰' : '📈'} ${p.why}</div></div>`;
    const body = $('#obody');
    if (st.b === 'all') {
      body.innerHTML = ODD_BANDS.map((b) => `<section class="sec"><div class="sec-h"><div><h2>Cuota ${bandName(b)}</h2><div class="muted small">${byBand[b].length.toLocaleString('es-ES')} selecciones con ventaja</div></div>${byBand[b].length > 3 ? `<button class="btn-ghost" style="width:auto;margin:0" data-go="${b}">Ver todas →</button>` : ''}</div>
        <div class="picks">${byBand[b].slice(0, 3).map(card).join('') || '<div class="empty">Ninguna con ventaja en esta franja ahora mismo.</div>'}</div></section>`).join('');
      body.querySelectorAll('[data-go]').forEach((x) => x.onclick = () => { st.b = x.dataset.go; save(); render(); scrollTo(0, 0); });
      body.querySelectorAll('.picks').forEach(bindPickClicks);
    } else {
      const list = byBand[+st.b] || []; let shown = 30;
      const draw = () => {
        body.innerHTML = `<h3 class="cat-h">Cuota ${bandName(+st.b)} · ${list.length.toLocaleString('es-ES')} con ventaja, mezcladas</h3><div class="picks">${list.slice(0, shown).map(card).join('') || '<div class="empty">Ninguna con ventaja en esta franja con estos filtros.</div>'}</div>${list.length > shown ? '<button class="more" id="omore">Ver más</button>' : ''}`;
        const m = $('#omore'); if (m) m.onclick = () => { shown += 30; draw(); };
        bindPickClicks(body.querySelector('.picks'));
      };
      draw();
    }
  };
  render();
}

// ================= CREA TU APUESTA =================
function viewBuilder() {
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  if (qs.get('b')) { const keys = qs.get('b').split('~').filter((k) => PICK_BY_KEY[k]); if (keys.length) { SLIP = keys.map((k) => ({ k })); store.set('slip', SLIP); } history.replaceState(null, '', '#crear'); }
  const DEF_F = { omin: '', omax: '', pmin: 0, when: 'all', kind: 'all', cat: 'all', league: 'all', hist: 0, value: false, sort: 'date' };
  const st = { q: '', sport: 'all', stake: 10, ...DEF_F, ...store.get('bF', {}) };
  let shown = 40;
  app.innerHTML = `<section class="hero"><div><span class="badge">Tu boleto</span><h1 style="margin-top:12px">🧾 Crea tu apuesta</h1>
    <p>Busca y añade las selecciones que quieras (o pulsa <b>+</b> en cualquier tarjeta de la web). Te calculamos al momento la probabilidad real de acertarla, la cuota y lo que cobrarías.</p></div></section>
    <div class="builder">
      <div class="b-left">
        <div class="filters"><input type="text" class="search" id="bq" placeholder="Busca un jugador, equipo o mercado: Mbappé, córners, Mahomes…" value="${esc(st.q)}">
          ${['all', ...SPORTS].map((s) => `<button class="chip ${st.sport === s ? 'on' : ''}" data-bs="${s}">${s === 'all' ? 'Todo' : SPORT[s].ic}</button>`).join('')}</div>
        <div class="bf card">
          <div class="fld"><label>Cuota mínima</label><input type="number" id="fOmin" step="0.05" min="1" placeholder="1,00" value="${st.omin}"></div>
          <div class="fld"><label>Cuota máxima</label><input type="number" id="fOmax" step="0.05" min="1" placeholder="sin límite" value="${st.omax}"></div>
          <div class="fld"><label>Probabilidad mínima</label><select id="fPmin">${[0, 0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95].map((x) => `<option value="${x}" ${+st.pmin === x ? 'selected' : ''}>${x ? pc(x) : 'Cualquiera'}</option>`).join('')}</select></div>
          <div class="fld"><label>Cuándo</label><select id="fWhen">${[['all', 'Cualquier día'], ['today', 'Hoy'], ['24', 'Próximas 24 h'], ['72', 'Próximos 3 días'], ['168', 'Esta semana']].map(([k, n]) => `<option value="${k}" ${st.when === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <div class="fld"><label>Tipo</label><select id="fKind">${[['all', 'Todo'], ['player', 'Jugadores'], ['team', 'Partido / equipos']].map(([k, n]) => `<option value="${k}" ${st.kind === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <div class="fld"><label>Mercado</label><select id="fCat"></select></div>
          <div class="fld"><label>Competición</label><select id="fLeague"></select></div>
          <div class="fld"><label>Historial (últimos 10)</label><select id="fHist">${[[0, 'Cualquiera'], [0.7, '7 de 10 o más'], [0.8, '8 de 10 o más'], [0.9, '9 de 10 o más'], [1, '10 de 10']].map(([k, n]) => `<option value="${k}" ${+st.hist === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <div class="fld"><label>Ordenar por</label><select id="fSort">${[['date', 'Fecha'], ['p', 'Probabilidad'], ['odds', 'Cuota (mayor)'], ['oddsAsc', 'Cuota (menor)'], ['ev', 'Valor esperado']].map(([k, n]) => `<option value="${k}" ${st.sort === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <label class="bf-chk"><input type="checkbox" id="fValue" ${st.value ? 'checked' : ''}> Solo con valor frente a la casa</label>
          <div class="bf-foot"><span class="muted small" id="fCount"></span><button class="btn-ghost" id="fReset" type="button">Quitar filtros</button></div>
        </div>
        <div id="bres" class="b-res"></div>
      </div>
      <aside class="b-slip card" id="slip"></aside>
    </div>`;
  // Opciones de Mercado y Competición según el deporte elegido
  const fillSelects = () => {
    const base = upcomingPicks().filter((p) => st.sport === 'all' || p.sport === st.sport);
    const cats = [...new Set(base.filter((p) => st.kind === 'all' || p.kind === st.kind).map((p) => p.cat).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'es'));
    const lgs = [...new Set(base.map((p) => p.league).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'es'));
    if (!cats.includes(st.cat)) st.cat = 'all'; if (!lgs.includes(st.league)) st.league = 'all';
    $('#fCat').innerHTML = `<option value="all">Todos</option>` + cats.map((c) => `<option ${c === st.cat ? 'selected' : ''}>${esc(c)}</option>`).join('');
    $('#fLeague').innerHTML = `<option value="all">Todas</option>` + lgs.map((c) => `<option ${c === st.league ? 'selected' : ''}>${esc(c)}</option>`).join('');
  };
  const results = () => {
    const q = st.q.toLowerCase().trim();
    const now = NOW(), omin = +st.omin || 0, omax = +st.omax || Infinity;
    const endToday = new Date(); endToday.setHours(23, 59, 59, 999);
    const until = st.when === 'all' ? Infinity : st.when === 'today' ? endToday.getTime() : now + +st.when * 3600e3;
    const list = upcomingPicks().filter((p) => {
      const t = new Date(p.date).getTime(); if (t <= now + 5 * 60e3 || t > until) return false;
      if (st.sport !== 'all' && p.sport !== st.sport) return false;
      if (st.kind !== 'all' && p.kind !== st.kind) return false;
      if (st.cat !== 'all' && p.cat !== st.cat) return false;
      if (st.league !== 'all' && p.league !== st.league) return false;
      if (p.p < +st.pmin) return false;
      const o = legOdds(p); if (o < omin || o > omax) return false;
      if (+st.hist) { const h = histRate(p.hist); if (!h || h.r < +st.hist - 1e-9) return false; }
      if (st.value && !(p.p * o > 1)) return false;
      return !q || q.split(/\s+/).every((w) => (p.who + ' ' + p.match + ' ' + (p.team || '') + ' ' + p.lab + ' ' + (p.cat || '')).toLowerCase().includes(w));
    });
    const S = { date: (a, b) => a.date.localeCompare(b.date) || b.p - a.p, p: (a, b) => b.p - a.p, odds: (a, b) => legOdds(b) - legOdds(a), oddsAsc: (a, b) => legOdds(a) - legOdds(b), ev: (a, b) => b.p * legOdds(b) - a.p * legOdds(a) };
    list.sort(S[st.sort] || S.date);
    $('#fCount').textContent = `${list.length.toLocaleString('es-ES')} selecciones`;
    $('#bres').innerHTML = list.slice(0, shown).map((p) => `<div class="b-row"><div style="min-width:0"><b>${SPORT[p.sport].ic} ${esc(p.who === 'Partido' ? p.match : p.who)}</b> — ${esc(p.lab)}<div class="muted small">${esc(p.who === 'Partido' ? p.league : p.match)} · ${when(p.date)}${p.hist ? ' · ' + p.hist : ''}</div>${b365Line(p)}</div>
      <span class="b-o" title="${p.odds ? 'Cuota real de la casa' : 'Cuota estimada'}">${p.odds ? '' : '≈'}${f2(legOdds(p))}</span><span class="b-p" style="color:${pColor(p.p)}">${pc(p.p)}</span><button class="add ${inSlip(pickKey(p)) ? 'on' : ''}" data-add="${esc(pickKey(p))}">${inSlip(pickKey(p)) ? '✓' : '+'}</button></div>`).join('') +
      (list.length > shown ? `<button class="more" id="bmore">Ver más (${list.length - shown})</button>` : '') + (!list.length ? '<div class="empty">Sin resultados.</div>' : '');
    const m = $('#bmore'); if (m) m.onclick = () => { shown += 40; results(); };
    store.set('bF', st);
  };
  const slip = () => {
    const legs = SLIP.map((s) => ({ ...s, p: PICK_BY_KEY[s.k] })).filter((x) => x.p);
    const gone = SLIP.length - legs.length;
    const o = (x) => x.o || legOdds(x.p);
    const P = legs.reduce((s, x) => s * x.p.p, 1), O = legs.reduce((s, x) => s * o(x), 1);
    const sameMatch = legs.length !== new Set(legs.map((x) => x.p.eid)).size;
    const ev = P * O - 1;
    $('#slip').innerHTML = `<h3>Mi apuesta ${legs.length ? `<span class="muted small">(${legs.length} selección${legs.length > 1 ? 'es' : ''})</span>` : ''}</h3>
      ${legs.length ? `<div class="legs">${legs.map((x) => `<div class="leg"><div style="min-width:0"><b>${SPORT[x.p.sport].ic} ${esc(x.p.who === 'Partido' ? x.p.match : x.p.who)}</b> — ${esc(x.p.lab)}<div class="muted small">${when(x.p.date)} · <span style="color:${pColor(x.p.p)}">${pc(x.p.p)}</span></div>${b365Line(x.p)}</div>
        <div class="leg-r"><input type="number" step="0.01" min="1.01" value="${f2(o(x))}" data-ok="${esc(x.k)}" title="Cuota (escribe la de tu casa)"><button class="x" data-rm="${esc(x.k)}" title="Quitar">×</button></div></div>`).join('')}</div>
        <div class="fld" style="margin-top:12px"><label>Apuesto (€)</label><input type="number" id="bstake" min="0.1" step="0.5" value="${st.stake}"></div>
        <div class="slip-sum">
          <div><span class="muted small">Probabilidad de acertar</span><b style="color:${pColor(P)}">${pc(P, 1)}</b></div>
          <div><span class="muted small">Cuota total</span><b>${f2(O)}</b></div>
          <div><span class="muted small">Cobrarías</span><b style="color:var(--acc)">${(st.stake * O).toFixed(2)} €</b></div>
        </div>
        <div class="muted small" style="margin-top:8px">${ev >= 0 ? `✅ Con estas cuotas la apuesta tiene <b>valor positivo</b> (+${pc(ev, 1)}).` : `De cada 10 veces que la hicieras, acertarías unas <b>${(P * 10).toFixed(1)}</b>. Con estas cuotas pierdes de media un ${pc(-ev, 1)} de lo apostado.`}</div>
        ${sameMatch ? '<div class="warn" style="margin-top:10px">⚠️ Hay varias selecciones del <b>mismo partido</b>. En bet365 no se pueden meter en una combinada normal: entra en el partido y usa <b>Crear apuesta</b>, que sí lo permite y te da su propia cuota (suele ser más baja porque las selecciones están relacionadas).</div>' : ''}
        <div class="log-save"><select id="bcasa">${CASAS.map((c) => `<option>${c}</option>`).join('')}</select><button class="btn" id="blog" type="button">📒 Guardar en mi registro</button></div>
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn-ghost" style="width:auto;margin:0" id="bshare">Copiar enlace para compartir</button><button class="btn-ghost" style="width:auto;margin:0" id="bclear">Vaciar</button></div>
        <div class="muted small" id="bmsg" style="margin-top:6px"></div>`
      : '<p class="muted">Aún no has añadido nada. Pulsa <b>+</b> en cualquier selección.</p>'}
      ${gone ? `<p class="muted small">${gone} selección(es) ya no están disponibles (el partido empezó) y se han quitado.</p>` : ''}
      <p class="muted small" style="margin-top:10px">Las cuotas con "≈" son estimaciones de bet365. Escribe la cuota real de bet365 en cada selección y se recalcula todo.</p>`;
    if (gone) { SLIP = SLIP.filter((s) => PICK_BY_KEY[s.k]); store.set('slip', SLIP); }
    $('#slip').querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { toggleSlip(b.dataset.rm); slip(); results(); });
    $('#slip').querySelectorAll('[data-ok]').forEach((i) => i.onchange = () => { const s = SLIP.find((x) => x.k === i.dataset.ok); if (s) { s.o = +i.value > 1 ? +i.value : undefined; store.set('slip', SLIP); slip(); } });
    const sk = $('#bstake'); if (sk) sk.onchange = () => { st.stake = Math.max(0.1, +sk.value || 10); store.set('bF', st); slip(); };
    const cl = $('#bclear'); if (cl) cl.onclick = () => { SLIP = []; store.set('slip', SLIP); slip(); results(); paintSlipFab(); };
    const lg = $('#blog'); if (lg) lg.onclick = () => {
      if (!LOG.user()) { $('#bmsg').innerHTML = 'Primero elige quién eres en <a href="#registro">📒 Registro</a>.'; return; }
      LOG.add({ legs: legs.map((x) => ({ lab: x.p.lab, who: x.p.who, match: x.p.match, p: x.p.p, o: +o(x).toFixed(2), key: x.k })), odds: +O.toFixed(2), stake: st.stake, p: P, value: P * O > 1, casa: $('#bcasa').value });
      $('#bmsg').innerHTML = `✅ Guardada en el registro de <b>${esc(LOG.user())}</b>. Cuando termine, márcala como ganada o perdida en <a href="#registro">📒 Registro</a>.`;
    };
    const sh = $('#bshare'); if (sh) sh.onclick = async () => {
      const url = location.href.split('#')[0] + '#crear?b=' + encodeURIComponent(SLIP.map((x) => x.k).join('~'));
      try { await navigator.clipboard.writeText(url); $('#bmsg').textContent = 'Enlace copiado: envíaselo a tus amigos.'; } catch { $('#bmsg').innerHTML = `Copia este enlace: <input type="text" value="${esc(url)}" style="width:100%" readonly>`; }
    };
  };
  $('#bq').oninput = (e) => { st.q = e.target.value; shown = 40; results(); };
  app.querySelectorAll('[data-bs]').forEach((b) => b.onclick = () => { st.sport = b.dataset.bs; app.querySelectorAll('[data-bs]').forEach((x) => x.classList.toggle('on', x === b)); shown = 40; fillSelects(); results(); });
  const bindF = (id, key, fn = (v) => v) => { $(id).onchange = (e) => { st[key] = fn(e.target.type === 'checkbox' ? e.target.checked : e.target.value); shown = 40; if (key === 'kind') fillSelects(); results(); }; };
  bindF('#fOmin', 'omin'); bindF('#fOmax', 'omax'); bindF('#fPmin', 'pmin', Number); bindF('#fWhen', 'when'); bindF('#fKind', 'kind'); bindF('#fCat', 'cat'); bindF('#fLeague', 'league'); bindF('#fHist', 'hist', Number); bindF('#fSort', 'sort'); bindF('#fValue', 'value');
  $('#fReset').onclick = () => { Object.assign(st, DEF_F); store.set('bF', st); viewBuilder(); };
  fillSelects();
  $('#bres').addEventListener('click', (e) => { const a = e.target.closest('[data-add]'); if (!a) return; toggleSlip(a.dataset.add); results(); slip(); });
  results(); slip();
}

// ================= ESCALERA (modo fácil) =================
const RISK = {
  prudente: { mult: 1.25, legs: 2, minP: 0.8, ic: '🐢', n: 'Prudente', d: 'Pasos pequeños y muy probables (cada paso sube un 25 %).' },
  normal: { mult: 1.5, legs: 2, minP: 0.75, ic: '🚶', n: 'Normal', d: 'Equilibrio entre seguridad y rapidez (cada paso sube un 50 %).' },
  atrevido: { mult: 2, legs: 3, minP: 0.7, ic: '🚀', n: 'Atrevido', d: 'Doblas en cada paso: menos pasos, pero cada uno es más difícil.' },
};
function viewLadder() {
  const cfg = { days: 3, k: 'auto', ...store.get('lad3', { start: 5, target: 20, risk: 'prudente', margin: 7, sports: [...SPORTS], adv: null }) };
  cfg.budget ??= cfg.start;
  let K = 1; // escaleras en las que se reparte el presupuesto
  const overrides = store.get('ladOdds', {});
  const done = store.get('ladDone', {}); // pasos marcados como ganados
  let opt = 0;
  let fix = null; // ajustes manuales corregidos para que el multiplicador elegido sea posible
  const C = () => ({ start: cfg.budget / K, target: cfg.target, margin: cfg.margin, sports: cfg.sports, days: cfg.days, ...(fix || cfg.adv || RISK[cfg.risk]) });
  const DAYS = [[1, 'Solo hoy'], [2, 'Hoy y mañana'], [3, '3 días'], [5, '5 días'], [7, '1 semana'], [14, '2 semanas']];
  app.innerHTML = `<img class="yk-bg" src="img/yirenkyi.png" alt="" aria-hidden="true"><section class="hero"><div><span class="badge">Paso a paso</span><h1 style="margin-top:12px">🪜 La escalera de <span class="grad">Yirenkyi</span></h1>
    <p>La idea es simple: en cada paso apuestas la cantidad justa para subir al siguiente escalón y guardas el resto. Así vas subiendo, paso a paso, hasta llegar <b>exactamente a tu objetivo</b>. Si fallas un paso, la escalera se acaba, pero conservas lo que tenías guardado.</p></div></section>
    <div class="card lad-easy">
      <div class="q"><span class="qn">1</span><div><b>¿Cuál es tu presupuesto?</b><div class="muted small">Lo máximo que estás dispuesto a gastar en total. Si se pierde, se para aquí.</div><div class="money"><input type="number" id="lStart" min="1" step="1" value="${cfg.budget}"> €</div></div></div>
      <div class="q"><span class="qn">2</span><div><b>¿A cuánto quieres llegar?</b><div class="money"><input type="number" id="lTarget" min="2" step="1" value="${cfg.target}"> €</div></div></div>
      <div class="q"><span class="qn">3</span><div style="flex:1"><b>¿Cuánto riesgo quieres en cada paso?</b>
        <div class="risk">${Object.entries(RISK).map(([k, r]) => `<button class="risk-b ${!cfg.adv && cfg.risk === k ? 'on' : ''}" data-risk="${k}"><span>${r.ic}</span><b>${r.n}</b><small>${r.d}</small><em class="risk-p" data-rp="${k}"></em></button>`).join('')}</div></div></div>
      <div class="q"><span class="qn">4</span><div style="flex:1"><b>¿En cuántos días quieres completar la escalera?</b>
        <div class="days">${DAYS.map(([d, n]) => `<button class="chip ${cfg.days === d ? 'on' : ''}" data-days="${d}">${n}</button>`).join('')}</div>
        <div class="muted small" style="margin-top:6px">Con más días hay más partidos para elegir y los pasos pueden ser más seguros, pero tardas más en terminar.</div></div></div>
      <div class="q"><span class="qn">5</span><div style="flex:1"><b>¿En cuántas escaleras repartes el presupuesto?</b>
        <div class="muted small">Varias escaleras pequeñas a la vez, con partidos distintos: si una falla, las otras siguen. Te marcamos la que más probabilidad da de llegar al objetivo.</div>
        <div class="split" id="lsplit"></div></div></div>
      <details class="adv" ${cfg.adv ? 'open' : ''}><summary>Opciones avanzadas</summary>
        <div class="lad-form" style="margin-top:12px">
          <div class="fld"><label>Multiplicar por paso</label><select id="lMult">${MULTS.map((m) => `<option ${m === C().mult ? 'selected' : ''} value="${m}">×${String(m).replace('.', ',')}</option>`).join('')}</select></div>
          <div class="fld"><label>Selecciones máx. por paso</label><select id="lLegs">${[1, 2, 3, 4].map((m) => `<option ${m === C().legs ? 'selected' : ''} value="${m}">${m}</option>`).join('')}</select></div>
          <div class="fld"><label>Probabilidad mínima por selección</label><select id="lMin">${[0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95].map((m) => `<option ${m === C().minP ? 'selected' : ''} value="${m}">${pc(m)}</option>`).join('')}</select></div>
          <div class="fld" style="grid-column:1/-1"><label>Deportes</label><div style="display:flex;gap:6px;flex-wrap:wrap">${SPORTS.map((s) => `<button class="chip ${cfg.sports.includes(s) ? 'on' : ''}" data-sp="${s}">${SPORT[s].ic} ${SPORT[s].n}</button>`).join('')}</div></div>
        </div><div id="lcmp"></div></details>
    </div>
    <div id="lout"></div>`;
  const save = () => { store.set('lad3', cfg); compute(); };
  $('#lStart').onchange = () => { cfg.budget = Math.max(1, +$('#lStart').value || 5); cfg.start = cfg.budget; save(); };
  $('#lTarget').onchange = () => { cfg.target = Math.max(cfg.budget * 1.1, +$('#lTarget').value || 10); save(); };
  app.querySelectorAll('[data-days]').forEach((b) => b.onclick = () => { cfg.days = +b.dataset.days; app.querySelectorAll('[data-days]').forEach((x) => x.classList.toggle('on', x === b)); save(); });
  app.querySelectorAll('[data-risk]').forEach((b) => b.onclick = () => { cfg.risk = b.dataset.risk; cfg.adv = null; app.querySelectorAll('[data-risk]').forEach((x) => x.classList.toggle('on', x === b)); const r = RISK[cfg.risk]; $('#lMult').value = r.mult; $('#lLegs').value = r.legs; $('#lMin').value = r.minP; save(); });
  const advChange = () => { cfg.adv = { mult: +$('#lMult').value, legs: +$('#lLegs').value, minP: +$('#lMin').value }; app.querySelectorAll('[data-risk]').forEach((x) => x.classList.remove('on')); save(); };
  ['#lMult', '#lLegs', '#lMin'].forEach((s) => $(s).onchange = advChange);
  app.querySelectorAll('[data-sp]').forEach((b) => b.onclick = () => { const s = b.dataset.sp; cfg.sports = cfg.sports.includes(s) ? cfg.sports.filter((x) => x !== s) : [...cfg.sports, s]; b.classList.toggle('on'); save(); });

  function compute() {
    // Reparto del presupuesto: 1, 2, 3 o 4 escaleras a la vez con selecciones distintas.
    // Probabilidad de que al menos una llegue = 1 − (probabilidad de que fallen todas).
    // Multiplicador elegido a mano: si con esas selecciones/probabilidad no hay pasos posibles, se añaden selecciones o se baja la probabilidad mínima (se mantiene el multiplicador)
    fix = null; K = 1; let fixNote = '';
    if (cfg.adv && !planLadder({ ...C(), beam: 3 }, overrides).ok.length) {
      outer: for (const legs of [...new Set([cfg.adv.legs, 3, 4])].filter((x) => x >= cfg.adv.legs))
        for (const minP of [...new Set([cfg.adv.minP, 0.75, 0.7, 0.65, 0.6])].filter((x) => x <= cfg.adv.minP)) {
          fix = { ...cfg.adv, legs, minP };
          if (planLadder({ ...C(), beam: 3 }, overrides).ok.length) break outer;
          fix = null;
        }
      if (fix) fixNote = `<div class="warn" style="margin:14px 0">Para multiplicar ×${String(fix.mult).replace('.', ',')} por paso hacen falta combinadas más largas: hemos puesto <b>${fix.legs} selecciones máx. por paso</b> y <b>probabilidad mínima ${pc(fix.minP)}</b>.</div>`;
      $('#lLegs').value = (fix || cfg.adv).legs; $('#lMin').value = (fix || cfg.adv).minP;
    }
    const base = C(); const split = {};
    for (const k of [1, 2, 3, 4]) {
      const st = cfg.budget / k; if (st < 1 || st * 1.2 > cfg.target) continue;
      const ex = new Set(); let allFail = 1; const each = [];
      const tryPlan = () => { // con el riesgo elegido; si no llega, el plan automático más arriesgado que sí llega
          let best = planLadder({ ...base, start: st, beam: 4 }, overrides, ex); best.cc = base;
          if (!cfg.adv && (best.failed || !best.ok.length || best.pAll < 0.3)) for (const m of [2, 3, 5, 10]) { const cc = { ...base, mult: m, legs: Math.max(base.legs, 3), minP: Math.min(base.minP, 0.6), greedy: true }; const pl = planLadder({ ...cc, start: st, beam: 3 }, overrides, ex); if (pl.ok.length && !pl.failed && (best.failed || !best.ok.length || pl.pAll > best.pAll)) { best = pl; best.cc = cc; } }
          return best; };
      let cc0 = null;
      for (let i = 0; i < k; i++) { const pl = tryPlan(); if (!i) cc0 = pl.cc; const p = pl.ok.length && !pl.failed ? pl.pAll : 0; each.push(p); allFail *= 1 - p; pl.used.forEach((x) => ex.add(x)); }
      split[k] = { p: 1 - allFail, st, each, cc: cc0 };
    }
    const ks = Object.keys(split).map(Number);
    const bestSplit = ks.sort((x, y) => split[y].p - split[x].p || x - y)[0] || 1;
    K = cfg.k === 'auto' || !split[cfg.k] ? bestSplit : cfg.k;
    $('#lsplit').innerHTML = [1, 2, 3, 4].map((k) => { const s = split[k]; if (!s) return '';
      return `<button class="chip ${K === k ? 'on' : ''}" data-split="${k}">${k === 1 ? '1 escalera' : k + ' escaleras'} de ${f2(s.st)} € · <b>${pc(s.p, 0)}</b>${k === bestSplit ? ' ⭐' : ''}</button>`; }).join('') || '<span class="muted small">Con este presupuesto no se puede repartir.</span>';
    $('#lsplit').querySelectorAll('[data-split]').forEach((b) => b.onclick = () => { cfg.k = +b.dataset.split === bestSplit ? 'auto' : +b.dataset.split; save(); });
    let c = C(); let autoNote = fixNote;
    const AUTO_NOTE = `<div class="warn" style="margin:14px 0">Con el riesgo elegido la probabilidad de llegar a <b>${cfg.target} €</b> en esos días es muy baja. Abajo tienes <b>el plan más probable que sí llega</b>, con pasos más grandes (combinadas más largas). Si quieres más seguridad, elige más días o un objetivo más bajo.</div>`;
    if (split[K]?.cc?.greedy) { c = { ...split[K].cc, start: cfg.budget / K }; autoNote = AUTO_NOTE; }
    else if (cfg.adv) { const pm = planLadder(c, overrides); if (pm.failed || !pm.ok.length || pm.pAll < 0.3) autoNote += `<div class="warn" style="margin:14px 0">Has elegido tú los ajustes (×${String(c.mult).replace(".", ",")} por paso): respetamos tu elección, pero con ellos la probabilidad de llegar a <b>${cfg.target} €</b> es baja${pm.failed ? " o no hay partidos suficientes" : ""}. Mira la tabla «Comparar multiplicadores» para ver cuál da más probabilidad.</div>`; }
    else if (planLadder(c, overrides).failed) {
      let auto = null;
      for (const m of [1.5, 2, 3, 5, 10, 20, 50]) {
        const cc = { ...c, mult: m, legs: Math.max(c.legs, 3), minP: Math.min(c.minP, 0.6), greedy: true };
        const pl = planLadder({ ...cc, beam: 4 }, overrides); if (!pl.ok.length || pl.failed) continue;
        const sc = pl.pAll * Math.min(1, pl.finalBank / cfg.target);
        if (!auto || sc > auto.sc) auto = { cc, sc, m };
      }
      if (auto) {
        c = auto.cc;
        autoNote = `<div class="warn" style="margin:14px 0">Con el riesgo elegido no llegas a <b>${cfg.target} €</b> en esos días: no hay partidos suficientes para encadenar tantos pasos. Abajo tienes <b>el plan más probable que sí llega</b>, con pasos más grandes (combinadas más largas). Si quieres más seguridad, elige más días.</div>`;
      }
    }
    const rp = Object.fromEntries(Object.keys(RISK).map((k) => [k, planLadder({ ...c, ...RISK[k] }, overrides)]));
    const okK = Object.keys(rp).filter((k) => rp[k].ok.length && !rp[k].failed);
    const score = (k) => rp[k].pAll * Math.min(1, rp[k].finalBank / cfg.target); // probabilidad × lo cerca que deja del objetivo
    const bestK = okK.sort((x, y) => score(y) - score(x))[0];
    app.querySelectorAll('[data-rp]').forEach((el) => { const pl = rp[el.dataset.rp]; el.innerHTML = !pl.ok.length ? 'No hay apuestas suficientes en esos días' : pl.failed ? `Solo llega a ${pl.finalBank.toFixed(0)} € · ${pc(pl.pAll, 0)}` : `<b style="color:${pColor(pl.pAll)}">${pc(pl.pAll, 0)}</b> de llegar a ${pl.approx ? '≈' : ''}${pl.finalBank.toFixed(0)} € · ${pl.ok.length} paso${pl.ok.length > 1 ? 's' : ''}${el.dataset.rp === bestK ? ' · <span class="tag">Recomendado</span>' : ''}`; });
    const plans = []; const excl = new Set();
    for (let i = 0; i < (K > 1 ? K : 3); i++) { const pl = planLadder(c, overrides, excl); if (!pl.ok.length) break; plans.push(pl); pl.used.forEach((k) => excl.add(k)); }
    const pAny = 1 - plans.reduce((q, p) => q * (1 - (p.failed ? 0 : p.pAll)), 1);
    $('#lcmp').innerHTML = `<h3 class="cat-h">Comparar multiplicadores</h3><div class="tbl-wrap"><table><thead><tr><th class="l">Por paso</th><th>Pasos</th><th>Acierto por paso</th><th>Probabilidad de llegar</th></tr></thead><tbody>
      ${MULTS.map((m) => { const pl = planLadder({ ...c, mult: m, beam: 4 }, overrides); return `<tr class="click ${m === c.mult ? 'row-on' : ''}" data-m="${m}"><td class="l">×${String(m).replace('.', ',')}</td><td class="num">${pl.ok.length || '—'}</td><td class="num">${pl.ok.length ? pc(pl.avgP, 1) : '—'}</td><td class="num"><b>${pl.ok.length ? pc(pl.pAll, 1) : 'no alcanzable'}</b>${pl.failed && pl.ok.length ? ' <span class="muted small">(faltan partidos)</span>' : ''}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="muted small">Multiplicar poco por paso hace cada paso más seguro, pero necesitas más pasos. La última columna es la que cuenta.</p>`;
    $('#lcmp').querySelectorAll('tr[data-m]').forEach((tr) => tr.onclick = () => { $('#lMult').value = tr.dataset.m; advChange(); });
    if (!plans.length) {
      $('#lout').innerHTML = `<div class="empty" style="margin-top:18px">Con este nivel de riesgo no encontramos selecciones suficientes en los próximos días. Prueba otro nivel o abre las opciones avanzadas.</div>`; return;
    }
    if (opt >= plans.length) opt = 0;
    const pl = plans[opt]; const pl0 = plans[0];
    const steps = pl.ok; const first = steps[0];
    const doneKey = (s) => s.legs.map(pickKey).join('+');
    const budgetCard = `<div class="card budget"><div class="b-top"><div><div class="muted small">Con tu presupuesto de <b>${f2(cfg.budget)} €</b>${K > 1 ? ` repartido en <b>${K} escaleras de ${f2(c.start)} €</b>` : ''}, probabilidad de llegar a <b>${cfg.target} €</b></div>
        <div class="b-p" style="color:${pColor(K > 1 ? pAny : pl0.pAll)}">${pc(K > 1 ? pAny : (pl0.failed ? 0 : pl0.pAll), 0)}</div></div>
        <div class="b-worst">Lo peor que puede pasar: <b>pierdes ${f2(cfg.budget)} €</b>.<br>Si pasa, para: no metas más dinero para recuperarlo.</div></div>
      <div class="muted small">${(K > 1 ? pAny : pl0.pAll) >= 0.6 ? 'Buena probabilidad, pero no es seguro: ninguna apuesta lo es.' : 'Ningún plan garantiza llegar. Para subir la probabilidad: elige más días, un objetivo más bajo o reparte en más escaleras.'}</div></div>`;
    $('#lout').innerHTML = `${budgetCard}
      <div class="lad-hero card">
        <div class="lad-big"><div class="muted small">${pl.failed ? `Ojo: en esos días solo se llega hasta ${pl.finalBank.toFixed(2)} € (tu objetivo: ${cfg.target} €). Probabilidad de llegar ahí` : pl.approx ? `Probabilidad de llegar de ${f2(c.start)} € a ${pl.finalBank.toFixed(2)} € (≈ tu objetivo de ${cfg.target} €)` : `Probabilidad de llegar de ${f2(c.start)} € a ${pl.finalBank.toFixed(2)} €`}</div><div class="big-p" style="color:${pColor(pl.pAll)}">${pc(pl.pAll, 0)}</div>
          <div class="muted">De cada 10 personas que la intentan, <b style="color:var(--tx)">${pl.pAll >= 0.05 ? Math.round(pl.pAll * 10) : 'menos de 1'}</b> llegarían al final.</div></div>
        <div class="stairs">${steps.map((s, i) => `<div class="stair" style="height:${18 + ((i + 1) / steps.length) * 82}%" title="Paso ${i + 1}"><span>${s.ret.toFixed(0)}€</span></div>`).join('')}</div>
      </div>
      <div class="tabs" style="margin-top:14px">${plans.map((p, i) => `<button class="chip ${i === opt ? 'on' : ''}" data-opt="${i}">${K > 1 ? 'Escalera ' + (i + 1) : 'Plan ' + String.fromCharCode(65 + i)} · ${pc(p.pAll, 0)}</button>`).join('')}<span class="muted small" style="align-self:center">${K > 1 ? `Haz las ${K} escaleras a la vez, con ${f2(c.start)} € cada una: no comparten partidos` : '3 planes distintos, sin repetir selecciones'}</span></div>
      ${autoNote}<div class="howto"><b>Qué tienes que hacer:</b> son <b>${steps.length} paso${steps.length > 1 ? 's' : ''}</b>. Empieza <b>${when(first.legs[0].date).toLowerCase()}</b> apostando <b>${first.stake.toFixed(2)} €</b> al paso 1. En cada paso apuesta solo lo que te indica y guarda el resto. Marca cada paso como ganado para no perderte.</div>
      ${pl.failed ? '<div class="warn" style="margin:12px 0">En los días elegidos no hay partidos suficientes para llegar a tu objetivo. Elige más días o un riesgo más alto.</div>' : ''}
      <div class="steps">${steps.map((s, i) => { const isDone = !!done[doneKey(s)]; return `
        <div class="step ${isDone ? 'done' : ''}"><div class="step-n">${isDone ? '✓' : i + 1}</div>
          <div style="min-width:0"><div class="step-t">Paso ${i + 1}: apuesta <b>${s.stake.toFixed(2)} €</b>${s.keep > 0.009 ? ` <span class="muted small">(guarda ${s.keep.toFixed(2)} €)</span>` : ''} → si aciertas tendrás <b style="color:var(--acc)">${s.ret.toFixed(2)} €</b></div>
            <div class="muted small">${s.legs.length > 1 ? `Combinada de ${s.legs.length}: tienen que salir <b>todas</b>.` : 'Apuesta simple.'} Cuota ${f2(s.o)} · ${pc(s.p, 0)} de acertar este paso</div>
            <div class="legs">${s.legs.map((l) => `<div class="leg"><div style="min-width:0"><b>${SPORT[l.sport].ic} ${esc(l.who === 'Partido' ? l.match : l.who)}</b> — ${esc(l.lab)}<div class="muted small">${esc(l.who === 'Partido' ? l.league : l.match)} · ${when(l.date)} · ${pc(l.p)}</div>${b365Line(l)}</div>
              <label class="muted small" style="display:flex;align-items:center;gap:6px;white-space:nowrap" title="Escribe la cuota de tu casa">${l.real ? 'cuota' : 'cuota aprox.'}<input type="number" step="0.01" min="1.01" value="${f2(l.o)}" data-key="${esc(pickKey(l))}"></label></div>`).join('')}</div>
            <label class="done-l"><input type="checkbox" data-done="${esc(doneKey(s))}" ${isDone ? 'checked' : ''}> Ya lo he ganado</label></div>
        </div>`; }).join('')}
        <div class="step goal"><div class="step-n">🏁</div><div><div class="step-t">${pl.failed ? 'Hasta aquí:' : '¡Objetivo!'} terminas con <b style="color:var(--acc)">${pl.finalBank.toFixed(2)} €</b>${pl.approx ? ` <span class="muted small">(tu objetivo: ${cfg.target} €)</span>` : ''}</div><div class="muted small">Si fallas cualquier paso, pierdes lo que apostaste en ese paso.</div></div></div>
      </div>
      <p class="muted small" style="margin-top:12px">Las cuotas "aprox." son estimaciones de lo que paga bet365. Si bet365 te paga otra, escríbela y el plan se recalcula.</p>`;
    $('#lout').querySelectorAll('[data-opt]').forEach((b) => b.onclick = () => { opt = +b.dataset.opt; compute(); });
    $('#lout').querySelectorAll('input[data-key]').forEach((inp) => inp.onchange = () => { const v = +inp.value; if (v > 1) overrides[inp.dataset.key] = v; else delete overrides[inp.dataset.key]; store.set('ladOdds', overrides); compute(); });
    $('#lout').querySelectorAll('input[data-done]').forEach((cb) => cb.onchange = () => { if (cb.checked) done[cb.dataset.done] = 1; else delete done[cb.dataset.done]; store.set('ladDone', done); compute(); });
  }
  compute();
}

// ================= REGISTRO DE APUESTAS (por usuario, guardado en este navegador) =================
const LOG_USERS = ['Xavi', 'Andrés', 'Luisi'];
const LOG = {
  data: () => { const d = store.get('betlog', { cur: null, users: {} }); for (const u of LOG_USERS) d.users[u] ||= []; if (d.cur && !LOG_USERS.includes(d.cur)) d.cur = null; return d; },
  save: (d) => store.set('betlog', d),
  user: () => LOG.data().cur,
  bets: () => { const d = LOG.data(); return d.cur ? d.users[d.cur] || [] : []; },
  add: (bet) => { const d = LOG.data(); if (!d.cur) return false; (d.users[d.cur] ||= []).unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: new Date().toISOString(), status: 'pend', ...bet }); LOG.save(d); return true; },
};
const CASAS = ['bet365', 'Winamax', 'Otra'];
// 'cash' = cerrada antes de terminar: b.cash es lo que pagó la casa al cerrarla
const betProfit = (b) => (b.status === 'cash' ? b.cash - b.stake : b.status === 'won' ? b.stake * (b.odds - 1) : b.status === 'lost' ? -b.stake : 0);
const eur = (x) => `${x < 0 ? '−' : x > 0 ? '+' : ''}${Math.abs(x).toFixed(2).replace('.', ',')} €`;

function viewLog() {
  let filter = 'all', closing = null; // closing = apuesta que se está cerrando
  const render = () => {
    const d = LOG.data(); const names = LOG_USERS;
    if (d.cur && !d.users[d.cur]) d.cur = null;
    const bets = d.cur ? d.users[d.cur] : [];
    const done = bets.filter((b) => ['won', 'lost', 'cash'].includes(b.status));
    const decided = done.filter((b) => b.status !== 'cash'); // las cerradas cuentan en el dinero, pero no como acierto ni fallo
    const staked = done.reduce((s, b) => s + b.stake, 0), profit = done.reduce((s, b) => s + betProfit(b), 0);
    const won = done.filter((b) => b.status === 'won').length;
    const withP = decided.filter((b) => b.p);
    const expWins = withP.reduce((s, b) => s + b.p, 0), realWins = withP.filter((b) => b.status === 'won').length;
    const group = (name, f) => { const g = done.filter(f); const st = g.reduce((s, b) => s + b.stake, 0), pr = g.reduce((s, b) => s + betProfit(b), 0); return { name, n: g.length, d: g.filter((b) => b.status !== 'cash').length, w: g.filter((b) => b.status === 'won').length, st, pr }; };
    const groups = [group('Simples', (b) => (b.nl || b.legs?.length || 1) === 1), group('Combinadas', (b) => (b.nl || b.legs?.length || 1) > 1), group('Con valor 💰', (b) => b.value), group('Sin valor', (b) => !b.value),
      ...CASAS.map((c) => group(c, (b) => b.casa === c))].filter((g) => g.n);
    // Beneficio acumulado
    const seq = [...done].sort((a, b) => a.t.localeCompare(b.t)); let acc = 0; const pts = [0, ...seq.map((b) => (acc += betProfit(b)))];
    const W = 640, Hh = 160, mn = Math.min(0, ...pts), mx = Math.max(0, ...pts), sy = (v) => Hh - 10 - ((v - mn) / (mx - mn || 1)) * (Hh - 20), sx = (i) => 10 + (i / Math.max(1, pts.length - 1)) * (W - 20);
    const path = pts.map((v, i) => `${i ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join('');
    const list = bets.filter((b) => filter === 'all' || (filter === 'pend' ? b.status === 'pend' : b.status !== 'pend'));
    app.innerHTML = `<section class="hero"><div><span class="badge">Tu historial</span><h1 style="margin-top:12px">📒 Registro de apuestas</h1>
      <p>Apunta cada apuesta y marca si ganó, perdió o la cerraste antes (💶). Así sabes <b>de verdad</b> cuánto llevas ganado o perdido y qué tipo de apuesta te funciona. Cada usuario ve solo las suyas.</p></div></section>
      <div class="card log-users">
        <b>¿Quién eres?</b>
        ${names.map((n) => `<button class="chip ${n === d.cur ? 'on' : ''}" data-user="${esc(n)}">👤 ${esc(n)}</button>`).join('')}
        ${d.cur ? `<span class="log-tools"><button class="btn-ghost" id="uExp" type="button">⬇️ Exportar</button><label class="btn-ghost">⬆️ Importar<input type="file" id="uImp" accept="application/json" hidden></label></span>` : ''}
        <div class="muted small" style="flex-basis:100%">Se guarda en este navegador. Para usarlo en otro móvil u ordenador: <b>Exportar</b> aquí e <b>Importar</b> allí.</div>
      </div>
      ${!d.cur ? '<div class="empty" style="margin-top:16px">Elige tu nombre arriba para entrar en tu registro.</div>' : `
      <div class="kpis" style="margin-top:16px">
        <div class="kpi"><div class="v" style="-webkit-text-fill-color:${profit >= 0 ? 'var(--acc)' : 'var(--red)'}">${eur(profit)}</div><div class="l">beneficio (${done.length} terminadas)</div></div>
        <div class="kpi"><div class="v">${staked ? pc(profit / staked, 1) : '—'}</div><div class="l">rentabilidad sobre lo apostado</div></div>
        <div class="kpi"><div class="v">${decided.length ? pc(won / decided.length, 0) : '—'}</div><div class="l">acertadas (${won} de ${decided.length})${done.length > decided.length ? ` · ${done.length - decided.length} cerrada${done.length - decided.length > 1 ? 's' : ''} aparte` : ''}</div></div>
        <div class="kpi"><div class="v">${withP.length ? `${realWins} / ${expWins.toFixed(1)}` : '—'}</div><div class="l">acertadas / las que esperaba el modelo</div></div>
      </div>
      ${done.length >= 2 ? `<div class="card"><div class="muted small" style="margin-bottom:6px">Beneficio acumulado</div><svg viewBox="0 0 ${W} ${Hh}" class="log-chart" preserveAspectRatio="none"><line x1="10" x2="${W - 10}" y1="${sy(0)}" y2="${sy(0)}" stroke="var(--line2)" stroke-dasharray="4 4"/><path d="${path}" fill="none" stroke="${profit >= 0 ? 'var(--acc)' : 'var(--red)'}" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg></div>` : ''}
      ${groups.length ? `<div class="tbl-wrap" style="margin-top:12px"><table><thead><tr><th class="l">Tipo</th><th>Apuestas</th><th>Acertadas</th><th>Apostado</th><th>Beneficio</th><th>Rentabilidad</th></tr></thead><tbody>
        ${groups.map((g) => `<tr><td class="l">${g.name}</td><td class="num">${g.n}</td><td class="num">${g.d ? pc(g.w / g.d, 0) : '—'}</td><td class="num">${g.st.toFixed(2)} €</td><td class="num" style="color:${g.pr >= 0 ? 'var(--acc)' : 'var(--red)'}">${eur(g.pr)}</td><td class="num">${pc(g.pr / g.st, 1)}</td></tr>`).join('')}</tbody></table></div>
        <p class="muted small">${done.length < 100 ? `Llevas ${done.length} apuestas terminadas: con menos de 100 el resultado es sobre todo suerte. Sigue apuntando.` : 'Con más de 100 apuestas los números ya dicen algo: fíjate en qué tipo te da rentabilidad positiva.'}</p>` : ''}
      <div class="card" style="margin-top:14px"><h3 style="margin-bottom:10px">Apuntar una apuesta a mano</h3>
        <form id="manual" class="log-form">
          <div class="fld" style="grid-column:span 2"><label>Qué apostaste</label><input type="text" id="mDesc" placeholder="Ej.: Mbappé 2+ remates y Madrid gana" required></div>
          <div class="fld"><label>Cuota</label><input type="number" id="mOdds" step="any" min="1.01" required></div>
          <div class="fld"><label>Importe (€)</label><input type="number" id="mStake" step="any" min="0.1" required></div>
          <div class="fld"><label>Casa</label><select id="mCasa">${CASAS.map((c) => `<option>${c}</option>`).join('')}</select></div>
          <div class="fld"><label>Selecciones</label><input type="number" id="mLegs" min="1" max="20" value="1"></div>
          <button class="btn" type="submit" style="align-self:end">Apuntar</button>
        </form>
        <div class="muted small" style="margin-top:6px">Lo más cómodo: en <a href="#crear">Crea tu apuesta</a> monta tu boleto y pulsa <b>📒 Guardar en mi registro</b>.</div></div>
      <div class="tabs" style="margin-top:16px">${[['all', `Todas (${bets.length})`], ['pend', `Pendientes (${bets.filter((b) => b.status === 'pend').length})`], ['done', 'Terminadas']].map(([k, n]) => `<button class="chip ${filter === k ? 'on' : ''}" data-lf="${k}">${n}</button>`).join('')}</div>
      <div class="log-list">${list.map((b) => `
        <div class="log-bet s-${b.status}">
          <div class="lb-main"><div class="lb-t">${(b.nl || b.legs?.length || 1) > 1 ? `Combinada de ${b.nl || b.legs.length}` : 'Simple'} · <span class="muted">${new Date(b.t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} · ${esc(b.casa || '')}</span>${b.value ? ' · <span class="badge gold">💰 valor</span>' : ''}</div>
            <div class="lb-legs">${(b.legs?.length ? b.legs : [{ lab: b.desc }]).map((l) => `<div>${l.who && l.who !== 'Partido' ? `<b>${esc(l.who)}</b> — ` : ''}${esc(l.lab || '')}${l.match ? ` <span class="muted small">(${esc(l.match)})</span>` : ''}</div>`).join('')}</div>
            <div class="muted small">${b.stake.toFixed(2)} € a cuota ${f2(b.odds)}${b.p ? ` · el modelo daba ${pc(b.p, 0)}` : ''} · ${b.status === 'pend' ? `cobrarías ${(b.stake * b.odds).toFixed(2)} €` : `${b.status === 'cash' ? `cerrada en ${b.cash.toFixed(2)} € · ` : ''}<b style="color:${betProfit(b) >= 0 ? 'var(--acc)' : 'var(--red)'}">${eur(betProfit(b))}</b>`}</div>
            ${closing === b.id ? `<form class="lb-cash" id="cashF"><label for="cashV">¿Cuánto te dieron al cerrarla?</label><input type="text" inputmode="decimal" id="cashV" placeholder="0,80" value="${b.cash != null ? String(b.cash).replace('.', ',') : ''}" autocomplete="off"> € <button class="btn" type="submit">Guardar</button><button class="btn-ghost" type="button" id="cashX">Cancelar</button></form>` : ''}</div>
          <div class="lb-act">${[['won', '✅', 'Ganada'], ['lost', '❌', 'Perdida'], ['void', '↩️', 'Nula / devuelta'], ['pend', '⏳', 'Pendiente']].map(([s, ic, t]) => `<button class="lb-s ${b.status === s ? 'on' : ''}" data-st="${b.id}|${s}" title="${t}">${ic}</button>`).join('')}<button class="lb-s lb-c ${b.status === 'cash' ? 'on' : ''}" data-cash="${b.id}" title="La cerré antes de que terminara">💶 Cerrada</button><button class="lb-s" data-del="${b.id}" title="Borrar">🗑️</button></div>
        </div>`).join('') || '<div class="empty">Aún no has apuntado nada.</div>'}</div>`}`;
    const upd = (fn) => { const dd = LOG.data(); fn(dd); LOG.save(dd); render(); };
    app.querySelectorAll('[data-user]').forEach((b) => b.onclick = () => upd((dd) => { dd.cur = b.dataset.user; }));
    if (!d.cur) return;
    $('#uExp').onclick = () => { const blob = new Blob([JSON.stringify({ user: d.cur, bets }, null, 1)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `primebet-registro-${d.cur}.json`; a.click(); URL.revokeObjectURL(a.href); };
    $('#uImp').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { const j = JSON.parse(await f.text()); if (!j.user || !Array.isArray(j.bets)) throw 0;
      upd((dd) => { const u = LOG_USERS.includes(j.user) ? j.user : dd.cur; const cur = dd.users[u] || []; const ids = new Set(cur.map((b) => b.id)); dd.users[u] = [...cur, ...j.bets.filter((b) => !ids.has(b.id))].sort((a, b) => b.t.localeCompare(a.t)); dd.cur = u; }); } catch { alert('Ese archivo no es un registro de PrimeBet.'); } };
    $('#manual').onsubmit = (e) => { e.preventDefault(); const n = Math.max(1, +$('#mLegs').value || 1);
      LOG.add({ desc: $('#mDesc').value.trim(), odds: +$('#mOdds').value, stake: +$('#mStake').value, casa: $('#mCasa').value, legs: [{ lab: $('#mDesc').value.trim() }], nl: n, value: false }); render(); };
    app.querySelectorAll('[data-lf]').forEach((b) => b.onclick = () => { filter = b.dataset.lf; render(); });
    app.querySelectorAll('[data-st]').forEach((b) => b.onclick = () => { const [id, s] = b.dataset.st.split('|'); upd((dd) => { const x = dd.users[dd.cur].find((y) => y.id === id); if (x) { x.status = s; delete x.cash; } }); });
    app.querySelectorAll('[data-cash]').forEach((b) => b.onclick = () => { closing = closing === b.dataset.cash ? null : b.dataset.cash; render(); $('#cashV')?.focus(); });
    if ($('#cashF')) {
      $('#cashX').onclick = () => { closing = null; render(); };
      $('#cashF').onsubmit = (e) => { e.preventDefault(); const t = $('#cashV').value.replace('€', '').trim().replace(',', '.'), v = +t;
        if (!t || !Number.isFinite(v) || v < 0) { $('#cashV').classList.add('bad'); $('#cashV').focus(); return; }
        const id = closing; closing = null; upd((dd) => { const x = dd.users[dd.cur].find((y) => y.id === id); if (x) { x.status = 'cash'; x.cash = v; } }); };
    }
    app.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => { if (confirm('¿Borrar esta apuesta?')) upd((dd) => { dd.users[dd.cur] = dd.users[dd.cur].filter((y) => y.id !== b.dataset.del); }); });
  };
  render();
}

// ================= MÉTODO =================
// ¿Acierta de verdad? Prueba con partidos ya jugados (el modelo solo veía lo anterior a cada día)
// Apuestas de valor con cuota real: se apuntan solas antes del partido y se corrigen con el resultado
function valueBlock() {
  const V = D.valueTrack; if (!V) return '';
  const since = V.since ? new Date(V.since).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }) : 'hoy';
  return `<div class="card track vt"><div class="sec-h" style="margin-bottom:6px"><div><h2>💰 Apuestas de valor: resultados reales</h2><div class="muted small">Cada apuesta en la que la cuota real de la casa paga más de lo que dicen nuestros datos se apunta sola antes del partido y se corrige con el resultado. Desde el ${since}.</div></div></div>
    ${V.n ? `<div class="kpis" style="margin:8px 0 6px">
      <div class="kpi"><div class="v">${V.n}</div><div class="l">terminadas (${V.pending} pendientes)</div></div>
      <div class="kpi"><div class="v">${pc(V.wins / V.n, 0)}</div><div class="l">acertadas · el modelo esperaba ${pc(V.avgP, 0)}</div></div>
      <div class="kpi"><div class="v">${f2(V.avgOdds)}</div><div class="l">cuota media</div></div>
      <div class="kpi"><div class="v" style="-webkit-text-fill-color:${V.roi >= 0 ? 'var(--acc)' : 'var(--red)'}">${V.roi >= 0 ? '+' : '−'}${Math.abs(V.roi * 10).toFixed(2).replace('.', ',')} €</div><div class="l">por cada 10 € apostados</div></div></div>
      <p class="muted small">${V.n < 100 ? `Con ${V.n} apuestas aún es pronto: hasta pasar de 100 el resultado es sobre todo suerte.` : V.roi > 0 ? 'Van en positivo con más de 100 apuestas: buena señal, pero sigue sin estar garantizado.' : 'Con más de 100 apuestas van en negativo: de momento estas apuestas no ganan a la casa.'}</p>`
      : `<p class="muted small" style="margin:6px 0 0">Aún no ha terminado ninguna (${V.pending} apuntadas esperando resultado). Se irá llenando sola con cada actualización.</p>`}</div>`;
}
function trackBlock(full) {
  const B = D.backtest; if (!B?.overall?.length) return valueBlock();
  const rows = B.overall.filter((b) => b.n);
  const sel = full ? Object.entries(B.byCat || {}).map(([k, t]) => {
    const hi = t.filter((b) => b.n && b.pred >= 0.7); const n = hi.reduce((s, b) => s + b.n, 0); if (n < 80) return null;
    const pred = hi.reduce((s, b) => s + b.pred * b.n, 0) / n, real = hi.reduce((s, b) => s + b.real * b.n, 0) / n;
    return { k: k.replace(/^team · /, 'Partido · ').replace(/^player · /, 'Jugador · '), n, pred, real };
  }).filter(Boolean).sort((x, y) => (y.real - y.pred) - (x.real - x.pred)) : [];
  return valueBlock() + `<div class="card track"><div class="sec-h" style="margin-bottom:8px"><div><h2>✅ ¿Acierta de verdad?</h2><div class="muted small">Prueba con <b>${B.n.toLocaleString('es-ES')}</b> selecciones de fútbol de los últimos ${B.days} días: cada día el modelo solo veía los partidos anteriores, predijo y luego se comparó con lo que pasó.</div></div>${full ? '' : '<a href="#metodo">Ver por mercado →</a>'}</div>
    <div class="tbl-wrap"><table><thead><tr><th class="l">Decíamos</th><th>Selecciones</th><th>Media prevista</th><th>Acertaron de verdad</th></tr></thead><tbody>
    ${rows.map((b) => `<tr><td class="l">${b.band.replace('-101%', '-100%')}</td><td class="num">${b.n.toLocaleString('es-ES')}</td><td class="num">${pc(b.pred, 1)}</td><td class="num"><b style="color:${Math.abs(b.real - b.pred) <= 0.02 ? 'var(--acc)' : 'var(--gold)'}">${pc(b.real, 1)}</b></td></tr>`).join('')}</tbody></table></div>
    ${full && sel.length ? `<h3 class="cat-h">Por mercado (selecciones de 70 % o más)</h3><div class="tbl-wrap"><table><thead><tr><th class="l">Mercado</th><th>Selecciones</th><th>Prevista</th><th>Real</th></tr></thead><tbody>${sel.map((x) => `<tr><td class="l">${esc(x.k)}</td><td class="num">${x.n.toLocaleString('es-ES')}</td><td class="num">${pc(x.pred, 1)}</td><td class="num"><b style="color:${x.real >= x.pred - 0.02 ? 'var(--acc)' : 'var(--red)'}">${pc(x.real, 1)}</b></td></tr>`).join('')}</tbody></table></div>
      <p class="muted small">Los mercados en rojo se pasaban de optimistas: el modelo ya corrige su porcentaje a la baja con estos datos (se recalcula solo en cada actualización).</p>` : ''}
    <p class="muted small" style="margin-top:8px">Que una selección sea de 80 % significa que <b>falla 1 de cada 5 veces</b>. Una combinada de tres selecciones de 80 % solo sale el 51 % de las veces. Pocas apuestas no dicen nada: para juzgar hay que mirar cientos.</p>${full ? '<p class="muted small"><b>Acertar lo que dice no basta para ganar dinero:</b> la casa se queda un margen en cada cuota. En la prueba, ningún filtro con cuotas estimadas (alta probabilidad, buen historial…) ha ganado a ese margen: todos pierden entre un 5 y un 10 % a la larga. Solo las 💰 con cuota real que paga de más pueden tener ventaja, y por eso las medimos aparte.</p>' : ''}</div>`;
}
function viewMethod() {
  app.innerHTML = `<section class="hero"><div><h1>Cómo calculamos</h1><p>Transparencia total: qué datos usamos y cómo se convierten en un porcentaje.</p></div></section>
  ${trackBlock(true)}
  <div class="prose">
    <h3>De dónde salen los datos</h3>
    <ul>
      <li><b>Fútbol</b>, 24 competiciones: LaLiga, Premier, Serie A, Bundesliga y Ligue 1; Champions, Europa League, Conference y Copa del Rey; LaLiga Hypermotion, Championship, Serie B y 2. Bundesliga; Portugal, Países Bajos, Bélgica, Turquía, Escocia, Grecia, Austria y Dinamarca; Liga MX, Brasileirão y Argentina. En las copas, cada equipo se analiza con sus partidos de copa y de liga juntos. Las estadísticas de fútbol de ESPN parecen proceder de Opta, la misma fuente con la que bet365 liquida los mercados de jugador (tiros, faltas, tarjetas, entradas), así que se cuentan con el mismo criterio. Las entradas de cada jugador se piden aparte para los titulares de los partidos de los próximos 3 días. la ficha de cada partido de la temporada en ESPN, con estadísticas individuales (goles, asistencias, remates, a puerta, faltas cometidas y recibidas, fueras de juego, tarjetas y paradas), de equipo (posesión, pases, centros, entradas, intercepciones, despejes, córners) y el marcador al descanso.</li>
      <li><b>Contexto</b>: clasificación, últimos 5 partidos en <i>todas</i> las competiciones (Champions, Europa League, copas…), días de descanso y partidos en 8 días, cara a cara, estadio, noticias, parte de lesiones (NBA) y predictor de ESPN. En fútbol, los jugadores que aparecen lesionados en las noticias se excluyen.</li>
      <li><b>NBA</b>: box score completo de cada partido, parte de lesiones y cuotas de DraftKings publicadas en ESPN.</li>
      <li><b>MLB</b>: game logs oficiales de la MLB Stats API, clasificación (carreras anotadas y permitidas) y abridores probables.</li>
      <li><b>Tenis</b>: todos los partidos individuales ATP y WTA de 2026 con el marcador de cada set.</li>
      <li><b>NFL</b>: box score de cada partido de la temporada (pase, carrera, recepción, defensa, intercepciones y pateadores), estadísticas de equipo (yardas, primeros downs, pérdidas, sacks, penaltis, 3er down), marcador por cuartos, parte de lesiones con posición, meteorología del estadio y cuotas.</li>
    </ul>
    <h3>Mercados</h3>
    <ul>
      <li><b>Fútbol, partido</b>: 1X2, doble oportunidad, empate anula, hándicaps ±1,5 y ±2,5, más/menos goles (0,5 a 4,5), goles por equipo, ambos marcan, portería a cero, gana sin encajar, resultado exacto, 1ª y 2ª parte, córners (total, por equipo y quién saca más), tarjetas, remates, remates a puerta, faltas y fueras de juego.</li>
      <li><b>Fútbol, jugador</b>: remates (1–5), a puerta (1–3), goleador, doblete, asistencia, gol o asistencia, faltas cometidas (1–3), faltas recibidas (1–4), tarjeta, fueras de juego y paradas del portero (1–5).</li>
      <li><b>NBA</b>: ganador, hándicaps alternativos, totales alternativos, puntos por equipo, 1ª parte; jugadores: puntos, rebotes, asistencias, triples, P+R+A, P+R, P+A, R+A, robos, tapones, robos+tapones, pérdidas, tiros libres, tiros de campo y doble-doble.</li>
      <li><b>MLB</b>: ganador, run line, total de carreras y por equipo; bateadores: hits, bases totales, home run, carreras, impulsadas, H+C+CI, bases por bolas, dobles; abridores: ponches, outs, carreras limpias y hits permitidos.</li>
      <li><b>Tenis</b>: ganador, resultado en sets, gana al menos un set, se juegan 3 sets y total de juegos.</li>
      <li><b>NFL</b>: ganador, hándicaps y totales alternativos, puntos por equipo, 1ª parte, 1er cuarto, pérdidas, sacks y ambos 17+; jugadores: yardas, TD, pases completos, intentos e intercepciones del QB, yardas e intentos de carrera, recepciones y yardas de recepción, carrera más larga, yardas carrera+recepción, TD en cualquier momento, placajes, sacks y puntos/field goals del pateador. Los jugadores Out o Doubtful se excluyen; los Questionable bajan un 10 %.</li>
    </ul>
    <h3>Solo apuestas de bet365</h3>
    <p>Las <b>paradas, entradas y faltas</b> de jugador solo salen en LaLiga, Premier, Serie A, Bundesliga, Ligue 1, Champions, Europa League y Conference: en las demás competiciones bet365 no las ofrece.</p>
    <p>Con el botón <b>bet365</b> de la cabecera encendido (viene así por defecto), la web solo enseña mercados que bet365 ofrece, y cada selección dice dónde encontrarla, por ejemplo <i>bet365 › Crear apuesta › Jugador › Tiros a puerta · 1 o más (Más de 0,5)</i>. Se ocultan los que bet365 no tiene: fueras de juego, faltas del equipo, tiros libres y pérdidas en la NBA, sacks y pérdidas del equipo en la NFL, etc. Los mercados de jugador suelen estar en la pestaña <b>Crear apuesta</b> del partido; en ligas y partidos menores puede faltar alguno. La cuota la pone bet365: escribe la real en "Crea tu apuesta" o en la Escalera y se recalcula todo.</p>
    <h3>Apuestas top</h3>
    <p>Una <b>fija</b> exige tres cosas a la vez: probabilidad del modelo ≥ 78 %, haberse cumplido en al menos 9 de cada 10 de sus últimos partidos (con 8 o más partidos de muestra) y una cuota de bet365 de 1,10 o más, para que pague algo. Se elige una por jugador. El apartado de <b>valor</b> muestra cuotas reales que pagan al menos un 4 % más de lo que dicen los datos.</p>
    <h3>Del dato a la probabilidad</h3>
    <ul>
      <li><b>Media reciente ponderada</b>, <b>ajuste por rival</b> (qué concede cada defensa en cada estadística), <b>localía</b>, <b>minutos y titularidad</b>, <b>back-to-back</b> y <b>bajas</b>.</li>
      <li><b>Distribución</b>: Poisson o binomial negativa para conteos; normal con la varianza del propio jugador para puntos, rebotes y asistencias; Poisson bivariante para marcadores.</li>
      <li><b>Mezcla con la frecuencia real</b> ("8 de 10"), con más peso cuanto más muestra hay.</li>
      <li><b>Mercado</b>: cuando hay cuotas reales, mezclamos el modelo (35 %) con la probabilidad del mercado sin margen (65 %).</li>
      <li><b>Tope del 97 %</b>: en el deporte no existe el 99 %.</li>
    </ul>
    <h3>Actualización automática</h3>
    <p>Con <code>npm start</code> el servidor descarga lo nuevo cada 15 minutos (cada 5 si hay partidos en juego o recién terminados) y la web se refresca sola. También puedes forzarlo con el botón ⟳ de la cabecera o con <code>npm run update</code>.</p>
    <h3>Importante</h3>
    <p>Son estimaciones, no certezas. Las casas cobran un margen en cada cuota, así que a la larga solo se gana apostando cuando la cuota pagada es mayor que la cuota justa. Pon un límite y no persigas pérdidas. Si el juego deja de ser un entretenimiento: <a href="https://www.jugarbien.es" target="_blank" rel="noopener">jugarbien.es</a>.</p>
  </div>`;
}

// ---------- Modal y router ----------
function openModal(html) { $('#modalBody').innerHTML = html; $('#modal').hidden = false; document.body.style.overflow = 'hidden'; bindPickClicks($('#modalBody').querySelector('.picks')); }
function closeModal() { $('#modal').hidden = true; document.body.style.overflow = ''; }
$('#modalX').onclick = closeModal; $('#modal').onclick = (e) => { if (e.target.id === 'modal') closeModal(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
$('#menuBtn').onclick = () => $('#nav').classList.toggle('open');
const paintB365 = () => { const b = $('#b365Btn'); b.classList.toggle('on', B365_ON()); b.title = B365_ON() ? 'Mostrando solo apuestas disponibles en bet365 (pulsa para ver todos los mercados)' : 'Mostrando todos los mercados (pulsa para ver solo bet365)'; };
$('#b365Btn').onclick = () => { store.set('b365', !B365_ON()); buildIndex(); paintB365(); route(true); };
paintB365();
document.querySelector('.nav-dd > button').onclick = (e) => { e.stopPropagation(); e.currentTarget.parentNode.classList.toggle('open'); };
document.addEventListener('click', () => document.querySelector('.nav-dd')?.classList.remove('open'));
const routes = { inicio: viewHome, top: viewTop, cuotas: viewOdds, crear: viewBuilder, nfl: viewNFL, proximos: viewNext, probabilidad: viewTiers, futbol: viewFootball, nba: viewNBA, mlb: viewMLB, tenis: viewTennis, escalera: viewLadder, registro: viewLog, metodo: viewMethod };
function route(keepScroll) {
  const r = (location.hash.slice(1).split('?')[0] || 'inicio'); const y = window.scrollY;
  (routes[r] || viewHome)();
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + r));
  const dd = document.querySelector('.nav-dd > button'); if (dd) dd.classList.toggle('on', ['futbol', 'nba', 'nfl', 'mlb', 'tenis'].includes(r));
  paintSlipFab();
  $('#nav').classList.remove('open');
  if (keepScroll) window.scrollTo(0, y); else { closeModal(); window.scrollTo(0, 0); }
}
window.addEventListener('hashchange', () => route(false));
route(false);

// ---------- Actualización automática ----------
const live = $('#live');
function paintLive(extra) { if (live) live.innerHTML = `<span class="dot"></span>${extra || 'Actualizado ' + ago(D.generatedAt)}`; }
paintLive();
async function checkUpdate() {
  try {
    const v = await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json();
    if (v.generatedAt && v.generatedAt !== D.generatedAt) {
      await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'data.js?t=' + Date.now(); s.onload = res; s.onerror = rej; document.body.appendChild(s); setTimeout(() => s.remove(), 1000); });
      D = window.PRIME_DATA; buildIndex();
      if ($('#modal').hidden) route(true);
      paintLive('Datos nuevos · ' + new Date(D.generatedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }));
    } else {
      let st = null; try { st = await (await fetch('api/status', { cache: 'no-store' })).json(); } catch {}
      paintLive(st?.running ? 'Actualizando…' : null);
    }
  } catch { paintLive(); }
}
setInterval(checkUpdate, 60e3);
const refresh = $('#refreshBtn');
if (refresh) refresh.onclick = async () => { try { const r = await fetch('api/update', { method: 'POST' }); if (!r.ok) throw 0; paintLive('Actualizando…'); setTimeout(checkUpdate, 20e3); setTimeout(checkUpdate, 45e3); } catch { paintLive('Versión online: se actualiza sola'); checkUpdate(); } };
})();
