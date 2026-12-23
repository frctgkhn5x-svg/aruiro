import type { Walk } from './types';
import { addUnit, dayKey, startOf, type Unit } from './dates';

export interface Total { distance: number; duration: number; kcal: number; walks: number }
export const zero = (): Total => ({ distance: 0, duration: 0, kcal: 0, walks: 0 });
export function sum(ws: Walk[]): Total {
  const r = zero();
  for (const w of ws) { r.distance += w.distance; r.duration += w.duration; r.kcal += w.kcal; r.walks++; }
  return r;
}
/** from以上 to未満 */
export const between = (ws: Walk[], from: Date | null, to: Date | null) =>
  ws.filter(w => (!from || w.start >= +from) && (!to || w.start < +to));

export interface Bucket extends Total { from: Date; to: Date }
/** 終わりの期間から数えて count 個分を集計する。offset=1 で1画面分さかのぼる */
export function buckets(ws: Walk[], unit: Unit, count: number, offset: number, weekStart: 0 | 1, now = new Date()): Bucket[] {
  const last = addUnit(startOf(now, unit, weekStart), unit, -offset * count);
  const out: Bucket[] = Array.from({ length: count }, (_, i) => {
    const from = addUnit(last, unit, i - count + 1);
    return { from, to: addUnit(from, unit, 1), ...zero() };
  });
  for (const w of ws) {
    if (w.start < +out[0].from || w.start >= +out[count - 1].to) continue;
    const b = out.find(o => w.start < +o.to)!;
    b.distance += w.distance; b.duration += w.duration; b.kcal += w.kcal; b.walks++;
  }
  return out;
}

export interface Summary extends Total {
  days: number; avgPerDay: number;
  longestDistance: Walk | null; longestDuration: Walk | null; fastest: Walk | null;
  bestDay: { key: string; distance: number } | null;
}
export function summarize(ws: Walk[]): Summary {
  const byDay = new Map<string, number>();
  let ld: Walk | null = null, lt: Walk | null = null, fa: Walk | null = null;
  for (const w of ws) {
    const k = dayKey(w.start);
    byDay.set(k, (byDay.get(k) ?? 0) + w.distance);
    if (!ld || w.distance > ld.distance) ld = w;
    if (!lt || w.duration > lt.duration) lt = w;
    // 短すぎる記録はペースが不安定なので、500m以上だけを対象にする
    if (w.distance >= 500 && (!fa || w.duration / w.distance < fa.duration / fa.distance)) fa = w;
  }
  let best: Summary['bestDay'] = null;
  for (const [key, distance] of byDay) if (!best || distance > best.distance) best = { key, distance };
  const t = sum(ws);
  return { ...t, days: byDay.size, avgPerDay: byDay.size ? t.distance / byDay.size : 0, longestDistance: ld, longestDuration: lt, fastest: fa, bestDay: best };
}
