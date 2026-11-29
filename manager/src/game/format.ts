export const money = (n: number) => {
  const s = n < 0 ? "-" : "";
  const a = Math.abs(n);
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(2)}jt`;
  if (a >= 1e3) return `${s}$${Math.round(a / 1e3)}rb`;
  return `${s}$${Math.round(a)}`;
};
export const moneyFull = (n: number) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("id-ID");
export const pct = (x: number, d = 0) => `${(x * 100).toFixed(d)}%`;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
