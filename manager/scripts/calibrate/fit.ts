// Small numeric helpers for the calibration: least squares, stats.

export function lstsq(X: number[][], y: number[], ridge = 1e-6): number[] {
  const p = X[0].length;
  const A = Array.from({ length: p }, () => new Array(p).fill(0));
  const b = new Array(p).fill(0);
  for (let i = 0; i < X.length; i++) {
    const x = X[i];
    for (let j = 0; j < p; j++) {
      b[j] += x[j] * y[i];
      for (let k = 0; k < p; k++) A[j][k] += x[j] * x[k];
    }
  }
  for (let j = 0; j < p; j++) A[j][j] += ridge;
  // Gauss-Jordan
  for (let c = 0; c < p; c++) {
    let piv = c;
    for (let r = c + 1; r < p; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]]; [b[c], b[piv]] = [b[piv], b[c]];
    for (let r = 0; r < p; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < p; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  return b.map((v, i) => v / A[i][i]);
}

export const dot = (w: number[], x: number[]) => w.reduce((s, v, i) => s + v * x[i], 0);
export const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
export const sd = (xs: number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };
export function corr(a: number[], b: number[]) {
  const ma = mean(a), mb = mean(b);
  let n = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return n / Math.sqrt(da * db || 1);
}
export function spearman(a: number[], b: number[]) {
  const rank = (v: number[]) => { const o = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]); const r = new Array(v.length); o.forEach(([, i], k) => { r[i] = k; }); return r; };
  return corr(rank(a), rank(b));
}
export const r2 = (w: number[], X: number[][], y: number[]) => {
  const m = mean(y);
  let ss = 0, st = 0;
  X.forEach((x, i) => { ss += (y[i] - dot(w, x)) ** 2; st += (y[i] - m) ** 2; });
  return 1 - ss / st;
};
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
