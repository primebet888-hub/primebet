// Corrige una selección de fútbol con el resultado real del partido: 1 acierto, 0 fallo, null nula
const FB_KEY = { remate: 'sh', 'remates a puerta': 'sot', 'puerta': 'sot', gol: 'g', asistencia: 'a', falta: 'fc', tarjeta: 'yc', fuera: 'off', entrada: 'tk', parada: 'sv' };
const playerKey = (p) => {
  const l = p.lab.toLowerCase();
  if (/gol o asistencia/.test(l)) return 'ga';
  if (/a puerta/.test(l)) return 'sot';
  if (/remate/.test(l)) return 'sh';
  if (/marca/.test(l)) return 'g';
  if (/asistencia/.test(l)) return 'a';
  if (/recibe/.test(l)) return 'fs';
  if (/comete/.test(l)) return 'fc';
  if (/tarjeta/.test(l)) return 'yc';
  if (/fuera/.test(l)) return 'off';
  if (/entrada/.test(l)) return 'tk';
  if (/parada/.test(l)) return 'sv';
  return null;
};

// Resultado real de una selección: 1 acierto, 0 fallo, null nula/no evaluable
export function grade(p, m) {
  const H = m.home.score, A = m.away.score; if (H == null || A == null) return null;
  if (p.kind === 'player') {
    const key = playerKey(p); if (!key) return null;
    const pl = (m.players || []).find((x) => x.id === p.pid); if (!pl) return null; // no jugó: en la casa se anula
    const v = key === 'ga' ? (pl.g || 0) + (pl.a || 0) : pl[key]; if (v == null) return null;
    return v >= p.line ? 1 : 0;
  }
  const k = p.mk; if (!k) return null;
  const ht = m.ht || null; const tot = H + A;
  const s = (side, st) => m[side]?.s?.[st];
  let r;
  const simple = { '1': H > A, X: H === A, '2': H < A, '1X': H >= A, X2: H <= A, '12': H !== A, 'h1-1.5': H - A >= 2, 'h2+1.5': H - A < 2, 'h2-1.5': A - H >= 2, 'h1+1.5': A - H < 2,
    'h1+2.5': A - H < 3, 'h2+2.5': H - A < 3, btts: H > 0 && A > 0, bttsn: !(H > 0 && A > 0), btts25: H > 0 && A > 0 && tot > 2.5, cs1: A === 0, cs2: H === 0, wtn1: H > 0 && A === 0, wtn2: A > 0 && H === 0 };
  if (k in simple) return simple[k] ? 1 : 0;
  if (k === 'dnb1' || k === 'dnb2') return H === A ? null : (k === 'dnb1' ? H > A : A > H) ? 1 : 0;
  if (/^ht[12X]$/.test(k)) { if (!ht) return null; const [a, b] = ht; return (k === 'ht1' ? a > b : k === 'ht2' ? a < b : a === b) ? 1 : 0; }
  if (k === 'hto0.5') return ht ? (ht[0] + ht[1] > 0.5 ? 1 : 0) : null;
  if (k === 'htu1.5') return ht ? (ht[0] + ht[1] < 1.5 ? 1 : 0) : null;
  if (k === 'sh2o0.5') return ht ? (tot - ht[0] - ht[1] > 0.5 ? 1 : 0) : null;
  if ((r = /^cs(\d)(\d)$/.exec(k))) return H === +r[1] && A === +r[2] ? 1 : 0;
  if ((r = /^([oub])([\d.]+)$/.exec(k))) return (r[1] === 'o' ? tot > +r[2] : tot < +r[2]) ? 1 : 0;
  if ((r = /^([tha])(cor|yc|sh|sot|fc|off)([ou])([\d.]+)$/.exec(k))) {
    const hv = s('home', r[2]), av = s('away', r[2]); if (hv == null || av == null) return null;
    const v = r[1] === 't' ? hv + av : r[1] === 'h' ? hv : av; return (r[3] === 'o' ? v > +r[4] : v < +r[4]) ? 1 : 0;
  }
  if ((r = /^([ha])([ou])([\d.]+)$/.exec(k))) { const v = r[1] === 'h' ? H : A; return (r[2] === 'o' ? v > +r[3] : v < +r[3]) ? 1 : 0; }
  if (k === 'corH' || k === 'corA') { const hv = s('home', 'cor'), av = s('away', 'cor'); if (hv == null || av == null) return null; return (k === 'corH' ? hv > av : av > hv) ? 1 : 0; }
  return null;
}

