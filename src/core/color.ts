import type { PaintTheme } from './types';
import { dayNumberOfKey } from './dates';

export type RGB = [number, number, number];
export const parseHex = (s: string): RGB | null => {
  let h = s.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(h)) h = [...h].map(c => c + c).join('');
  return /^[0-9a-f]{6}$/i.test(h) ? [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as RGB : null;
};
export const toHex = (c: RGB) => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * t) as RGB;
const WHITE: RGB = [255, 255, 255], BLACK: RGB = [0, 0, 0], NIGHT: RGB = [38, 44, 48];

/** 濃さ 0-100。50で元の色、低いほど淡く、高いほど暗く */
export function withIntensity(hex: string, intensity: number): RGB {
  const c = parseHex(hex) ?? [47, 125, 246];
  return intensity < 50 ? mix(c, WHITE, ((50 - intensity) / 50) * 0.75) : mix(c, BLACK, ((intensity - 50) / 50) * 0.6);
}

/** 回数モードの色の段階。暗い地図では「地図に沈む色→鮮やかな色」にする */
export function countRamp(t: PaintTheme, dark: boolean): (n: number) => RGB {
  const base = withIntensity(t.color, t.intensity);
  const from = t.countCustom ? parseHex(t.countFrom) ?? base : dark ? mix(base, NIGHT, 0.5) : mix(base, WHITE, 0.58);
  const to = t.countCustom ? parseHex(t.countTo) ?? base : dark ? mix(base, WHITE, 0.25) : mix(base, BLACK, 0.26);
  const max = Math.max(2, t.countMax);
  return n => mix(from, to, Math.min(1, (n - 1) / (max - 1)));
}

/** マスの色を決める関数を作る */
export function makePainter(t: PaintTheme, dark: boolean): (count: number, first: number, last: number) => string {
  const base = toHex(withIntensity(t.color, t.intensity));
  if (t.mode === 'count') {
    const ramp = countRamp(t, dark), max = Math.max(2, t.countMax);
    const lut = Array.from({ length: max + 1 }, (_, i) => toHex(ramp(Math.max(1, i))));
    return n => lut[Math.min(max, n)];
  }
  if (t.mode === 'period') {
    const rules = t.periods.map(r => ({
      a: r.from ? dayNumberOfKey(r.from) : 0, b: r.to ? dayNumberOfKey(r.to) : 99999,
      c: toHex(withIntensity(r.color, t.intensity)),
    }));
    return (_n, first, last) => {
      const d = t.periodBasis === 'first' ? first : last;
      // 重なったときは後に追加したルールを優先
      for (let i = rules.length - 1; i >= 0; i--) if (d >= rules[i].a && d <= rules[i].b) return rules[i].c;
      return base;
    };
  }
  return () => base;
}
