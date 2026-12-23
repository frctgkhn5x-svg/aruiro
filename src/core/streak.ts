import type { Walk } from './types';
import { dayKey, dayNumberOfKey } from './dates';

export interface DayStats { byDay: Map<number, number>; current: number; best: number; goalDays: number }
/** 連続記録。今日まだ歩いていなくても、昨日まで続いていれば途切れたことにしない */
export function dayStats(ws: Walk[], goal: number, now = Date.now()): DayStats {
  const byDay = new Map<number, number>();
  for (const w of ws) { const d = dayNumberOfKey(dayKey(w.start)); byDay.set(d, (byDay.get(d) ?? 0) + w.distance); }
  let best = 0, run = 0, prev = -9, goalDays = 0;
  for (const d of [...byDay.keys()].sort((a, b) => a - b)) {
    run = d === prev + 1 ? run + 1 : 1; prev = d; best = Math.max(best, run);
    if (goal > 0 && byDay.get(d)! >= goal) goalDays++;
  }
  const today = dayNumberOfKey(dayKey(now));
  let current = 0;
  for (let d = byDay.has(today) ? today : today - 1; byDay.has(d); d--) current++;
  return { byDay, current, best, goalDays };
}
