import type { Media, Walk } from './types';
import { dayNumber } from './dates';

export type BadgeGroup = 'total' | 'single' | 'streak' | 'days' | 'area' | 'goal' | 'time' | 'media' | 'town';
export interface BadgeDef { id: string; group: BadgeGroup; name: string; need: number; mark: string; unit: string; hint: string }
export interface Badge extends BadgeDef { value: number; earned: boolean; at: number | null }

const list = (group: BadgeGroup, unit: string, hint: (n: string) => string, items: [need: number, mark: string, name: string][]): BadgeDef[] =>
  items.map(([need, mark, name]) => ({ id: `${group}-${need}`, group, name, need, mark, unit, hint: hint(mark + unit) }));

export const BADGES: BadgeDef[] = [
  ...list('total', 'km', n => `累計で${n}歩く`, [[1e3, '1', 'はじめの一歩'], [1e4, '10', 'おさんぽ見習い'], [5e4, '50', '歩くの大好き'], [1e5, '100', '百キロ達成'], [3e5, '300', '長旅の人'], [5e5, '500', '五百キロの旅'], [1e6, '1000', '千キロマスター']]),
  ...list('single', 'km', n => `1回で${n}歩く`, [[3e3, '3', 'ちょっと遠くへ'], [5e3, '5', 'はじめての5km'], [1e4, '10', '10kmウォーカー'], [2e4, '20', 'とことん歩く']]),
  ...list('streak', '日', n => `${n}続けて歩く`, [[3, '3', '三日坊主じゃない'], [7, '7', '一週間つづいた'], [14, '14', '二週間つづいた'], [30, '30', '一か月つづいた'], [100, '100', '百日つづいた']]),
  ...list('days', '日', n => `合計${n}歩く`, [[10, '10', '十日の足あと'], [50, '50', '五十日の足あと'], [100, '100', '百日の足あと'], [365, '365', '一年分の足あと']]),
  ...list('goal', '回', n => `1日の目標を${n}達成する`, [[1, '1', '目標クリア'], [10, '10', '目標の達人'], [50, '50', '目標の名人'], [100, '100', '目標の王さま']]),
  ...list('area', 'km²', n => `地図を${n}ぬる`, [[1e5, '0.1', 'ぬりはじめ'], [5e5, '0.5', 'まちを彩る人'], [1e6, '1', '一平方キロ'], [5e6, '5', '地図のえかき']]),
  { id: 'time-morning', group: 'time', name: '早起きさん', need: 1, mark: '朝', unit: '', hint: '朝4時から6時台に歩き始める' },
  { id: 'time-night', group: 'time', name: '夜のおさんぽ', need: 1, mark: '夜', unit: '', hint: '夜8時以降に歩き始める' },
  ...list('media', '枚', n => `写真や動画を${n}残す`, [[1, '1', 'はじめての一枚'], [10, '10', '思い出あつめ'], [50, '50', '散歩カメラマン']]),
  ...list('town', '%', n => `1つの市区町村の道を${n}歩く`, [[1, '1', 'まちの探検家'], [5, '5', 'まちの案内人'], [10, '10', 'まちのヌシ'], [30, '30', 'まちの伝説']]),
];

/** 記録からバッジの達成状況を計算する。保存はしないので、散歩を消すと正しく戻る */
export function computeBadges(walks: Walk[], newArea: Map<string, number>, media: Media[], goal: number, townBest: number): Badge[] {
  const at = new Map<string, number>(), value: Record<BadgeGroup, number> = { total: 0, single: 0, streak: 0, days: 0, area: 0, goal: 0, time: 0, media: 0, town: townBest };
  let day = -9, daySum = 0, run = 0, goalHit = false;
  const time = { 'time-morning': 0, 'time-night': 0 } as Record<string, number>;
  const mark = (g: BadgeGroup, v: number, t: number) => {
    if (v <= value[g]) return;
    for (const b of BADGES) if (b.group === g && b.need > value[g] && b.need <= v) at.set(b.id, t);
    value[g] = v;
  };
  for (const w of [...walks].sort((a, b) => a.start - b.start)) {
    const d = dayNumber(w.start), h = new Date(w.start).getHours();
    if (d !== day) { run = d === day + 1 ? run + 1 : 1; day = d; daySum = 0; goalHit = false; mark('days', value.days + 1, w.end); mark('streak', run, w.end); }
    daySum += w.distance;
    if (goal > 0 && !goalHit && daySum >= goal) { goalHit = true; mark('goal', value.goal + 1, w.end); }
    mark('total', value.total + w.distance, w.end);
    mark('single', w.distance, w.end);
    mark('area', value.area + (newArea.get(w.id) ?? 0), w.end);
    for (const [id, ok] of [['time-morning', h >= 4 && h < 7], ['time-night', h >= 20]] as const) if (ok) { if (!time[id]) at.set(id, w.end); time[id]++; }
  }
  [...media].sort((a, b) => a.t - b.t).forEach((m, i) => mark('media', i + 1, m.t));
  return BADGES.map(b => {
    const v = b.group === 'time' ? time[b.id] : value[b.group];
    return { ...b, value: v, earned: v >= b.need, at: at.get(b.id) ?? null };
  });
}
