const p2 = (n: number) => String(n).padStart(2, '0');
/** 端末の時間帯での日付キー YYYY-MM-DD */
export const dayKey = (t: number | Date) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
};
export const fromKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
/** 1970-01-01からの日数(暦の日付で数える) */
export const dayNumberOfKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return Math.floor(Date.UTC(y, m - 1, d) / 86400000); };
export const dayNumber = (t: number) => dayNumberOfKey(dayKey(t));

export type Unit = 'day' | 'week' | 'month' | 'year';
export function startOf(t: number | Date, u: Unit, weekStart: 0 | 1 = 1): Date {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  if (u === 'week') d.setDate(d.getDate() - ((d.getDay() - weekStart + 7) % 7));
  if (u === 'month') d.setDate(1);
  if (u === 'year') d.setMonth(0, 1);
  return d;
}
export function addUnit(d: Date, u: Unit, n: number): Date {
  const r = new Date(d);
  if (u === 'day') r.setDate(r.getDate() + n);
  if (u === 'week') r.setDate(r.getDate() + 7 * n);
  if (u === 'month') r.setMonth(r.getMonth() + n);
  if (u === 'year') r.setFullYear(r.getFullYear() + n);
  return r;
}
