// PrimeBet — recolector de datos.
// Fuentes públicas sin clave: ESPN (APIs internas de su web/app) y MLB Stats API oficial.
// Uso: node scripts/collect.mjs   (los partidos terminados quedan en caché; repetir es rápido)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, getJSON, pool, days, today, addDays, num, americanToDecimal, stats } from './lib.mjs';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports';
const TODAY = today();
const log = (...a) => console.log('[' + new Date().toLocaleTimeString() + ']', ...a);

// [nombre, inicio de la recogida]. Las ligas de calendario anual se recogen desde julio (forma reciente).
const FOOTBALL_LEAGUES = {
  'esp.1': ['LaLiga', '2026-08-08'], 'eng.1': ['Premier League', '2026-08-08'], 'ita.1': ['Serie A', '2026-08-08'], 'ger.1': ['Bundesliga', '2026-08-08'], 'fra.1': ['Ligue 1', '2026-08-08'],
  'uefa.champions': ['Champions League', '2026-09-01'], 'uefa.europa': ['Europa League', '2026-09-01'], 'uefa.europa.conf': ['Conference League', '2026-09-01'], 'esp.copa_del_rey': ['Copa del Rey', '2026-10-01'],
  'esp.2': ['LaLiga Hypermotion', '2026-08-08'], 'eng.2': ['Championship', '2026-08-01'], 'ita.2': ['Serie B', '2026-08-15'], 'ger.2': ['2. Bundesliga', '2026-08-01'],
  'por.1': ['Liga Portugal', '2026-08-01'], 'ned.1': ['Eredivisie', '2026-08-01'], 'bel.1': ['Pro League (Bélgica)', '2026-07-20'], 'tur.1': ['Süper Lig (Turquía)', '2026-08-01'],
  'sco.1': ['Premiership (Escocia)', '2026-08-01'], 'gre.1': ['Super League (Grecia)', '2026-08-15'], 'aut.1': ['Bundesliga (Austria)', '2026-07-25'], 'den.1': ['Superliga (Dinamarca)', '2026-07-15'],
  'mex.1': ['Liga MX', '2026-07-01'], 'bra.1': ['Brasileirão', '2026-07-01'], 'arg.1': ['Liga Profesional (Argentina)', '2026-07-01'],
};
const NBA_SEASON_START = '2026-10-18';
const UPCOMING_DAYS = 8;

function parseOdds(pc) {
  const o = Array.isArray(pc) ? pc[0] : pc;
  if (!o) return null;
  return {
    provider: o.provider?.name || 'Casa',
    home: americanToDecimal(o.homeTeamOdds?.moneyLine),
    away: americanToDecimal(o.awayTeamOdds?.moneyLine),
    draw: americanToDecimal(o.drawOdds?.moneyLine),
    total: num(o.overUnder) || null,
    over: americanToDecimal(o.overOdds),
    under: americanToDecimal(o.underOdds),
    spread: num(o.spread) || null,
  };
}

function teamOf(c) {
  return { id: c.team.id, abbr: c.team.abbreviation, name: c.team.displayName || c.team.name, logo: c.team.logo || null };
}

// Recorre los marcadores día a día y separa partidos terminados y próximos.
async function scanScoreboards(sportPath, from, to, extra = '') {
  const finished = new Map(); const upcoming = new Map();
  await pool(days(from, to), 8, async (d) => {
    const past = d < TODAY.replace(/-/g, '');
    const sb = await getJSON(`${ESPN}/${sportPath}/scoreboard?dates=${d}${extra}`, { permanent: past && d < addDays(TODAY, -2).replace(/-/g, ''), ttlMin: past ? 120 : 10 });
    for (const e of sb?.events || []) {
      const c = e.competitions?.[0]; if (!c) continue;
      const st = c.status?.type || e.status?.type;
      const home = c.competitors.find((x) => x.homeAway === 'home'); const away = c.competitors.find((x) => x.homeAway === 'away');
      if (!home || !away) continue;
      const base = { id: e.id, date: e.date, home: teamOf(home), away: teamOf(away) };
      if (st?.completed) finished.set(e.id, base);
      else if (st?.state === 'pre' && e.date >= new Date(Date.now() - 3 * 3600e3).toISOString()) upcoming.set(e.id, { ...base, odds: parseOdds(c.odds) });
    }
  });
  const byDate = (a, b) => a.date.localeCompare(b.date);
  return { finished: [...finished.values()].sort(byDate), upcoming: [...upcoming.values()].sort(byDate) };
}

// Contexto de un partido a partir de la ficha de ESPN (sirve para fútbol y NBA).
function contextOf(s, homeId, awayId) {
  if (!s) return null;
  const ctx = {};
  const v = s.gameInfo?.venue; if (v) ctx.venue = [v.fullName, v.address?.city].filter(Boolean).join(', ');
  const entries = s.standings?.groups?.flatMap((g) => g.standings?.entries || []) || [];
  const stand = {};
  for (const e of entries) {
    const st = Object.fromEntries((e.stats || []).map((x) => [x.name, x.displayValue]));
    stand[e.id] = { rank: +st.rank || null, pts: st.points, gp: st.gamesPlayed, rec: st.overall, gd: st.pointDifferential, w: st.wins, l: st.losses, wp: st.winPercent, gb: st.gamesBehind, streak: st.streak };
  }
  ctx.standings = { home: stand[homeId] || null, away: stand[awayId] || null, size: entries.length || null };
  const ser = s.seasonseries?.[0];
  if (ser) ctx.h2h = { summary: ser.summary || ser.description || '', games: (ser.events || []).slice(0, 6).map((e) => ({ d: (e.date || '').slice(0, 10), r: (e.competitors || []).map((c) => `${c.team?.abbreviation} ${c.score ?? ''}`).join(' – ') })) };
  ctx.last5 = {};
  for (const t of s.lastFiveGames || []) {
    ctx.last5[t.team?.id] = (t.events || []).map((e) => ({ d: (e.gameDate || '').slice(0, 10), opp: e.opponent?.abbreviation || e.opponent || '', at: e.atVs, sc: e.score, r: e.gameResult, comp: e.leagueAbbreviation || e.competitionName || '' }));
  }
  ctx.news = (s.news?.articles || []).slice(0, 6).map((a) => ({ h: a.headline, d: a.description?.slice(0, 220) || '', t: (a.published || '').slice(0, 10) }));
  const inj = (s.injuries || []).flatMap((t) => (t.injuries || []).map((i) => ({ id: i.athlete?.id, n: i.athlete?.displayName, status: i.status, t: t.team?.id, type: i.details?.type || '', ret: i.details?.returnDate || '' })));
  if (inj.length) ctx.injuries = inj;
  // Alineaciones confirmadas (ESPN las publica ~1 h antes del partido): ids de los titulares por equipo
  const lu = {}; for (const r of s.rosters || []) { const st = (r.roster || []).filter((p) => p.starter).map((p) => p.athlete?.id).filter(Boolean); if (st.length >= 11 && r.team?.id) lu[r.team.id] = st; }
  if (Object.keys(lu).length) ctx.lineup = lu;
  if (s.predictor) ctx.predictor = { home: num(s.predictor.homeTeam?.gameProjection), away: num(s.predictor.awayTeam?.gameProjection) };
  return ctx;
}

// ---------------- FÚTBOL ----------------
const SOCCER_PLAYER_KEYS = { totalGoals: 'g', goalAssists: 'a', totalShots: 'sh', shotsOnTarget: 'sot', foulsCommitted: 'fc', foulsSuffered: 'fs', offsides: 'off', yellowCards: 'yc', redCards: 'rc', saves: 'sv', shotsFaced: 'sf', goalsConceded: 'gc' };
const SOCCER_TEAM_KEYS = { foulsCommitted: 'fc', yellowCards: 'yc', redCards: 'rc', offsides: 'off', wonCorners: 'cor', saves: 'sv', possessionPct: 'pos', totalShots: 'sh', shotsOnTarget: 'sot', accuratePasses: 'pa', totalPasses: 'pt', totalCrosses: 'cr', accurateCrosses: 'cra', totalLongBalls: 'lb', blockedShots: 'blk', effectiveTackles: 'tkw', totalTackles: 'tk', interceptions: 'int', totalClearance: 'clr' };

// Entradas de cada jugador: ESPN solo las da en su API de estadísticas detalladas, una petición por jugador y partido.
// Para no saturarla, solo se piden para los titulares de los partidos de los próximos días (sus últimos partidos).
const TACKLE_LEAGUES = new Set(['esp.1', 'eng.1', 'ita.1', 'ger.1', 'fra.1', 'uefa.champions', 'uefa.europa', 'esp.2', 'por.1', 'ned.1']);
const TACKLE_DAYS = 3, TACKLE_GAMES = 8;
async function fetchTackles(code, matches, upcoming) {
  const until = addDays(TODAY, TACKLE_DAYS) + 'T23:59Z';
  const teamIds = new Set(upcoming.filter((u) => u.date <= until).flatMap((u) => [u.home.id, u.away.id]));
  const jobs = [];
  for (const tid of teamIds) {
    const tm = matches.filter((m) => m.home.id === tid || m.away.id === tid).sort((a, b) => a.date.localeCompare(b.date));
    const ids = new Set(tm.slice(-2).flatMap((m) => m.players.filter((p) => p.t === tid && p.st && p.pos !== 'G').map((p) => p.id)));
    for (const pid of ids) for (const m of tm.filter((m) => m.players.some((p) => p.id === pid && p.st)).slice(-TACKLE_GAMES)) jobs.push([m, tid, pid]);
  }
  if (!jobs.length) return;
  log(`  entradas de jugador: ${jobs.length} fichas`);
  await pool(jobs, 4, async ([m, tid, pid]) => {
    const j = await getJSON(`https://sports.core.api.espn.com/v2/sports/soccer/leagues/${code}/events/${m.id}/competitions/${m.id}/competitors/${tid}/roster/${pid}/statistics/0`, { permanent: true });
    const tk = j?.splits?.categories?.find((x) => x.name === 'defensive')?.stats?.find((s) => s.name === 'totalTackles')?.value;
    if (tk != null) { const p = m.players.find((x) => x.id === pid); if (p) p.tk = num(tk); }
  });
}

async function football() {
  const out = {};
  for (const [code, [name, start]] of Object.entries(FOOTBALL_LEAGUES)) {
    log('Fútbol', name, '— marcadores');
    const { finished, upcoming } = await scanScoreboards(`soccer/${code}`, start, addDays(TODAY, UPCOMING_DAYS));
    log(`  ${finished.length} jugados, ${upcoming.length} próximos — descargando fichas de partido`);
    const matches = (await pool(finished, 10, async (m) => {
      const s = await getJSON(`${ESPN}/soccer/${code}/summary?event=${m.id}`, { permanent: true });
      if (!s) return null;
      const comp = s.header?.competitions?.[0];
      const side = {};
      for (const c of comp?.competitors || []) side[c.team.id] = { score: num(c.score), homeAway: c.homeAway };
      const teamStats = {};
      for (const t of s.boxscore?.teams || []) {
        const o = {}; for (const st of t.statistics || []) if (SOCCER_TEAM_KEYS[st.name]) o[SOCCER_TEAM_KEYS[st.name]] = num(st.displayValue);
        teamStats[t.team.id] = o;
      }
      const players = [];
      for (const r of s.rosters || []) {
        for (const p of r.roster || []) {
          if (!p.starter && !p.subbedIn) continue;
          const o = { id: p.athlete.id, n: p.athlete.displayName, t: r.team.id, pos: p.position?.abbreviation || '', st: p.starter ? 1 : 0 };
          for (const st of p.stats || []) if (SOCCER_PLAYER_KEYS[st.name]) o[SOCCER_PLAYER_KEYS[st.name]] = num(st.value);
          players.push(o);
        }
      }
      const h = m.home.id, a = m.away.id;
      const ht = {}; for (const c of comp?.competitors || []) ht[c.team.id] = num(c.linescores?.[0]?.displayValue ?? c.linescores?.[0]?.value);
      return {
        id: m.id, date: m.date, ht: [ht[h] ?? null, ht[a] ?? null],
        home: { ...m.home, score: side[h]?.score ?? 0, s: teamStats[h] || {} },
        away: { ...m.away, score: side[a]?.score ?? 0, s: teamStats[a] || {} },
        players,
      };
    })).filter(Boolean);
    // Cuotas reales para los próximos partidos (si el marcador no las trae)
    await pool(upcoming, 6, async (u) => {
      const s = await getJSON(`${ESPN}/soccer/${code}/summary?event=${u.id}`, { ttlMin: 30 });
      if (!u.odds?.home) u.odds = parseOdds(s?.pickcenter) || u.odds;
      u.ctx = contextOf(s, u.home.id, u.away.id);
    });
    if (TACKLE_LEAGUES.has(code)) await fetchTackles(code, matches, upcoming);
    out[code] = { name, matches, upcoming };
  }
  return out;
}

// ---------------- BALONCESTO (NBA) ----------------
async function nba() {
  log('NBA — marcadores');
  const { finished, upcoming } = await scanScoreboards('basketball/nba', NBA_SEASON_START, addDays(TODAY, 3));
  log(`  ${finished.length} jugados, ${upcoming.length} próximos — descargando box scores`);
  const games = (await pool(finished, 10, async (m) => {
    const s = await getJSON(`${ESPN}/basketball/nba/summary?event=${m.id}`, { permanent: true });
    if (!s) return null;
    const comp = s.header?.competitions?.[0];
    const score = {}; for (const c of comp?.competitors || []) score[c.team.id] = num(c.score);
    const players = [];
    for (const t of s.boxscore?.players || []) {
      const st = t.statistics?.[0]; if (!st) continue;
      const k = st.keys;
      for (const a of st.athletes || []) {
        if (a.didNotPlay || !a.stats?.length) continue;
        const v = Object.fromEntries(k.map((key, i) => [key, a.stats[i]]));
        const [fgm, fga] = (v['fieldGoalsMade-fieldGoalsAttempted'] || '0-0').split('-').map(num);
        const [tpm, tpa] = (v['threePointFieldGoalsMade-threePointFieldGoalsAttempted'] || '0-0').split('-').map(num);
        const [ftm, fta] = (v['freeThrowsMade-freeThrowsAttempted'] || '0-0').split('-').map(num);
        const min = num(v.minutes); if (!min) continue;
        players.push({ id: a.athlete.id, n: a.athlete.displayName, t: t.team.id, pos: a.athlete.position?.abbreviation || '', st: a.starter ? 1 : 0,
          min, pts: num(v.points), reb: num(v.rebounds), ast: num(v.assists), stl: num(v.steals), blk: num(v.blocks), tov: num(v.turnovers), pf: num(v.fouls),
          fgm, fga, tpm, tpa, ftm, fta, oreb: num(v.offensiveRebounds), pm: num(v.plusMinus) });
      }
    }
    const h = m.home.id, a = m.away.id;
    return { id: m.id, date: m.date, home: { ...m.home, score: score[h] ?? 0 }, away: { ...m.away, score: score[a] ?? 0 }, players };
  })).filter(Boolean);
  await pool(upcoming, 6, async (u) => {
    const s = await getJSON(`${ESPN}/basketball/nba/summary?event=${u.id}`, { ttlMin: 30 });
    u.odds = parseOdds(s?.pickcenter) || u.odds;
    u.ctx = contextOf(s, u.home.id, u.away.id);
    // Bajas confirmadas
    u.injuries = (s?.injuries || []).flatMap((t) => (t.injuries || []).map((i) => ({ id: i.athlete?.id, n: i.athlete?.displayName, status: i.status, t: t.team?.id })));
  });
  return { games, upcoming };
}

// ---------------- FÚTBOL AMERICANO (NFL) ----------------
const NFL_SEASON_START = '2026-09-01';
const NFL_CATS = {
  passing: { 'completions/passingAttempts': ['cmp', 'patt'], passingYards: 'pyd', passingTouchdowns: 'ptd', interceptions: 'int', 'sacks-sackYardsLost': ['sk', null] },
  rushing: { rushingAttempts: 'ratt', rushingYards: 'ryd', rushingTouchdowns: 'rtd', longRushing: 'rlong' },
  receiving: { receptions: 'rec', receivingYards: 'reyd', receivingTouchdowns: 'retd', longReception: 'relong', receivingTargets: 'tgt' },
  defensive: { totalTackles: 'tkl', soloTackles: 'solo', sacks: 'dsk', tacklesForLoss: 'tfl', passesDefended: 'pd', QBHits: 'qbh', defensiveTouchdowns: 'dtd' },
  interceptions: { interceptions: 'dint' },
  kicking: { 'fieldGoalsMade/fieldGoalAttempts': ['fgm', 'fga'], longFieldGoalMade: 'fglong', 'extraPointsMade/extraPointAttempts': ['xpm', 'xpa'], totalKickingPoints: 'kpts' },
};
const NFL_TEAM_KEYS = { firstDowns: 'fd', totalYards: 'yds', netPassingYards: 'pyds', rushingYards: 'ryds', turnovers: 'to', totalOffensivePlays: 'plays', yardsPerPlay: 'ypp' };
async function nfl() {
  log('NFL — marcadores');
  const { finished, upcoming } = await scanScoreboards('football/nfl', NFL_SEASON_START, addDays(TODAY, 9));
  log(`  ${finished.length} jugados, ${upcoming.length} próximos — descargando box scores`);
  const games = (await pool(finished, 10, async (m) => {
    const s = await getJSON(`${ESPN}/football/nfl/summary?event=${m.id}`, { permanent: true });
    if (!s) return null;
    const comp = s.header?.competitions?.[0];
    const side = {}; for (const c of comp?.competitors || []) side[c.team.id] = { score: num(c.score), q: (c.linescores || []).map((l) => num(l.displayValue ?? l.value)) };
    const teamStats = {};
    for (const t of s.boxscore?.teams || []) {
      const o = {}; for (const st of t.statistics || []) {
        if (NFL_TEAM_KEYS[st.name]) o[NFL_TEAM_KEYS[st.name]] = num(st.displayValue);
        if (st.name === 'sacksYardsLost') o.skd = num(String(st.displayValue).split('-')[0]);
        if (st.name === 'totalPenaltiesYards') o.pen = num(String(st.displayValue).split('-')[0]);
        if (st.name === 'thirdDownEff') { const [a, b] = String(st.displayValue).split('-').map(num); o.td3 = a; o.ta3 = b; }
      }
      teamStats[t.team.id] = o;
    }
    const P = {};
    for (const t of s.boxscore?.players || []) for (const c of t.statistics || []) {
      const map = NFL_CATS[c.name]; if (!map) continue;
      for (const a of c.athletes || []) {
        const o = (P[a.athlete.id] ||= { id: a.athlete.id, n: a.athlete.displayName, t: t.team.id, roles: [] }); o.roles.push(c.name);
        c.keys.forEach((k, i) => {
          const dst = map[k]; if (!dst) return; const raw = a.stats?.[i] ?? '0';
          if (Array.isArray(dst)) { const parts = String(raw).split(/[/-]/).map(num); dst.forEach((d, j) => { if (d) o[d] = parts[j] || 0; }); } else o[dst] = num(raw);
        });
      }
    }
    const h = m.home.id, a = m.away.id;
    return { id: m.id, date: m.date, home: { ...m.home, score: side[h]?.score ?? 0, q: side[h]?.q || [], s: teamStats[h] || {} }, away: { ...m.away, score: side[a]?.score ?? 0, q: side[a]?.q || [], s: teamStats[a] || {} }, players: Object.values(P) };
  })).filter(Boolean);
  await pool(upcoming, 6, async (u) => {
    const s = await getJSON(`${ESPN}/football/nfl/summary?event=${u.id}`, { ttlMin: 30 });
    u.odds = parseOdds(s?.pickcenter) || u.odds;
    u.ctx = contextOf(s, u.home.id, u.away.id);
    const w = s?.gameInfo?.weather; if (w) u.ctx.weather = { temp: w.temperature, cond: w.displayValue || w.conditionId || '', wind: w.windSpeed ?? null };
    u.injuries = (s?.injuries || []).flatMap((t) => (t.injuries || []).map((i) => ({ id: i.athlete?.id, n: i.athlete?.displayName, status: i.status, t: t.team?.id, type: i.details?.type || '', pos: i.athlete?.position?.abbreviation || '' })));
  });
  return { games, upcoming };
}

// ---------------- BÉISBOL (MLB) ----------------
const MLB = 'https://statsapi.mlb.com/api/v1';
async function mlb() {
  const season = 2026;
  log('MLB — líderes de la temporada', season);
  const hit = await getJSON(`${MLB}/stats?stats=season&group=hitting&season=${season}&sportId=1&limit=260&sortStat=plateAppearances&order=desc&playerPool=ALL`, { ttlMin: 1440 });
  const pit = await getJSON(`${MLB}/stats?stats=season&group=pitching&season=${season}&sportId=1&limit=200&sortStat=gamesStarted&order=desc&playerPool=ALL`, { ttlMin: 1440 });
  const hitters = hit?.stats?.[0]?.splits || []; const pitchers = (pit?.stats?.[0]?.splits || []).filter((p) => p.stat.gamesStarted >= 8);
  log(`  ${hitters.length} bateadores, ${pitchers.length} abridores — descargando game logs`);
  const pull = async (sp, group) => {
    const g = await getJSON(`${MLB}/people/${sp.player.id}/stats?stats=gameLog&season=${season}&group=${group}`, { ttlMin: 1440 * 7 });
    return {
      id: String(sp.player.id), n: sp.player.fullName, team: sp.team?.name || '', teamId: sp.team?.id, pos: sp.position?.abbreviation || '',
      season: sp.stat,
      log: (g?.stats?.[0]?.splits || []).map((s) => ({ d: s.date, opp: s.opponent?.name, home: s.isHome ? 1 : 0, ...pickMLB(s.stat, group) })),
    };
  };
  const H = await pool(hitters, 10, (s) => pull(s, 'hitting'));
  const P = await pool(pitchers, 10, (s) => pull(s, 'pitching'));
  const sched = await getJSON(`${MLB}/schedule?sportId=1&gameType=R&startDate=${TODAY}&endDate=${addDays(TODAY, 150)}&hydrate=probablePitcher,venue`, { ttlMin: 30 });
  const standings = await getJSON(`${MLB}/standings?leagueId=103,104&season=${season}`, { ttlMin: 1440 });
  const teams = {};
  for (const r of standings?.records || []) for (const t of r.teamRecords || []) teams[t.team.id] = { id: t.team.id, name: t.team.name, w: t.wins, l: t.losses, rs: t.runsScored, ra: t.runsAllowed, gp: t.gamesPlayed, div: r.division?.id, rank: t.divisionRank, streak: t.streak?.streakCode };
  const nextDate = sched?.dates?.[0]?.date || null;
  const upcoming = (sched?.dates || []).filter((d) => d.date <= addDays(TODAY, 3)).flatMap((d) => d.games.map((g) => ({
    id: String(g.gamePk), date: g.gameDate, venue: g.venue?.name || '', home: { id: g.teams.home.team.id, name: g.teams.home.team.name, pp: g.teams.home.probablePitcher?.id ? String(g.teams.home.probablePitcher.id) : null, ppn: g.teams.home.probablePitcher?.fullName || null }, away: { id: g.teams.away.team.id, name: g.teams.away.team.name, pp: g.teams.away.probablePitcher?.id ? String(g.teams.away.probablePitcher.id) : null, ppn: g.teams.away.probablePitcher?.fullName || null },
  })));
  return { season, hitters: H, pitchers: P, nextDate, upcoming, teams };
}
function pickMLB(s, group) {
  if (group === 'hitting') return { pa: s.plateAppearances, ab: s.atBats, h: s.hits, hr: s.homeRuns, tb: s.totalBases, r: s.runs, rbi: s.rbi, bb: s.baseOnBalls, k: s.strikeOuts, sb: s.stolenBases, d2: s.doubles };
  return { gs: s.gamesStarted, ip: num(s.inningsPitched), k: s.strikeOuts, h: s.hits, er: s.earnedRuns, bb: s.baseOnBalls, hr: s.homeRuns, outs: s.outs, bf: s.battersFaced, np: s.numberOfPitches, w: s.wins };
}

// ---------------- TENIS (ATP + WTA) ----------------
async function tennis() {
  const out = {};
  for (const tour of ['atp', 'wta']) {
    log('Tenis', tour.toUpperCase());
    const weeks = []; for (let d = '2025-12-29'; d <= addDays(TODAY, 14); d = addDays(d, 3)) weeks.push(d.replace(/-/g, ''));
    const matches = new Map(); const upcoming = new Map(); const tournaments = new Map();
    await pool(weeks, 8, async (d) => {
      const sb = await getJSON(`${ESPN}/tennis/${tour}/scoreboard?dates=${d}`, { permanent: d < addDays(TODAY, -10).replace(/-/g, ''), ttlMin: 30 });
      for (const ev of sb?.events || []) {
        tournaments.set(ev.id, { id: ev.id, name: ev.name, start: ev.date, end: ev.endDate, major: !!ev.major });
        for (const g of ev.groupings || []) {
          const singles = (g.grouping?.slug || '') === (tour === 'atp' ? 'mens-singles' : 'womens-singles');
          if (!singles) continue;
          for (const c of g.competitions || []) {
            const [p1, p2] = c.competitors || []; if (!p1?.athlete || !p2?.athlete) continue;
            const pl = (p) => ({ id: p.id, n: p.athlete.displayName, cc: p.athlete.flag?.alt || '', sets: (p.linescores || []).map((l) => num(l.value)), w: p.winner ? 1 : 0 });
            const base = { id: c.id, date: c.date, tid: ev.id, tour: ev.name, round: c.round?.displayName || '', major: !!ev.major };
            const st = c.status?.type;
            if (st?.completed) {
              const a = pl(p1), b = pl(p2);
              if (!a.w && !b.w) continue;
              const walk = /walkover|w\/o|retired/i.test(st.detail || '') || a.sets.length === 0;
              matches.set(c.id, { ...base, p: [a, b], ret: walk ? 1 : 0 });
            } else if (st?.state === 'pre') upcoming.set(c.id, { ...base, p: [pl(p1), pl(p2)] });
          }
        }
      }
    });
    out[tour] = {
      matches: [...matches.values()].sort((a, b) => a.date.localeCompare(b.date)),
      upcoming: [...upcoming.values()].sort((a, b) => a.date.localeCompare(b.date)),
      tournaments: [...tournaments.values()],
    };
    log(`  ${out[tour].matches.length} partidos individuales`);
  }
  return out;
}

const only = process.argv[2];
const RAW = path.join(ROOT, 'data', 'raw.json');
const raw = fs.existsSync(RAW) ? JSON.parse(fs.readFileSync(RAW, 'utf8')) : {};
const t0 = Date.now();
if (!only || only === 'football') raw.football = await football();
if (!only || only === 'nba') raw.nba = await nba();
if (!only || only === 'nfl') raw.nfl = await nfl();
if (!only || only === 'mlb') raw.mlb = await mlb();
if (!only || only === 'tennis') raw.tennis = await tennis();
raw.collectedAt = new Date().toISOString();
fs.writeFileSync(RAW, JSON.stringify(raw));
log(`Listo: ${stats()} peticiones de red en ${((Date.now() - t0) / 1000).toFixed(0)}s → data/raw.json`);
