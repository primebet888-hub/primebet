// Funciones estadísticas del motor de probabilidades.
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const sum = (a) => a.reduce((s, x) => s + x, 0);
export const mean = (a) => (a.length ? sum(a) / a.length : 0);
export function variance(a) { if (a.length < 2) return 0; const m = mean(a); return sum(a.map((x) => (x - m) ** 2)) / (a.length - 1); }

// Media con decaimiento: el partido más reciente pesa 1, el anterior `d`, etc. `a` ordenado de antiguo a reciente.
export function wmean(a, d = 0.9) {
  let s = 0, w = 0; const n = a.length;
  for (let i = 0; i < n; i++) { const k = Math.pow(d, n - 1 - i); s += a[i] * k; w += k; }
  return w ? s / w : 0;
}

function lgamma(z) {
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  z -= 1; let x = c[0]; for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
  const t = z + g + 0.5; return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}
export function poisPmf(k, l) { if (l <= 0) return k === 0 ? 1 : 0; return Math.exp(k * Math.log(l) - l - lgamma(k + 1)); }
export function poisGE(k, l) { if (k <= 0) return 1; let c = 0; for (let i = 0; i < k; i++) c += poisPmf(i, l); return clamp(1 - c, 0, 1); }
function nbPmf(k, m, r) { const p = r / (r + m); return Math.exp(lgamma(k + r) - lgamma(r) - lgamma(k + 1) + r * Math.log(p) + k * Math.log(1 - p)); }
// P(X >= k) con binomial negativa (si hay sobredispersión) o Poisson.
export function countGE(k, m, v) {
  if (k <= 0) return 1;
  if (m <= 0) return 0;
  if (!(v > m * 1.05)) return poisGE(k, m);
  const r = clamp((m * m) / (v - m), 1.2, 200);
  let c = 0; for (let i = 0; i < k; i++) c += nbPmf(i, m, r); return clamp(1 - c, 0, 1);
}
export function erf(x) { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; }
export const normCdf = (x, m = 0, s = 1) => 0.5 * (1 + erf((x - m) / (s * Math.SQRT2)));
// P(X >= k) para variable entera aproximada como normal (corrección de continuidad).
export const normGE = (k, m, s) => 1 - normCdf(k - 0.5, m, Math.max(s, 0.5));

export const hitRate = (vals, k) => (vals.length ? vals.filter((x) => x >= k).length / vals.length : 0);

// Combina modelo y frecuencia histórica; la frecuencia pesa más cuanto más muestra hay (máx. `maxW`).
export function blend(model, emp, n, maxW = 0.45, half = 12) { const w = maxW * (n / (n + half)); return (1 - w) * model + w * emp; }

// Recorte final: nunca mostramos certezas que el deporte no permite.
export const cap = (p) => clamp(p, 0.01, 0.97);
export const r3 = (x) => Math.round(x * 1000) / 1000;
export const r2 = (x) => Math.round(x * 100) / 100;
export const r1 = (x) => Math.round(x * 10) / 10;
