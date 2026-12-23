import type { Profile } from './types';

/** 平地歩行の速度(km/h)とMETs。2011 Compendium of Physical Activities の歩行の値を線形補間する */
const TABLE: [number, number][] = [
  [0, 1.3], [2, 2.0], [3.2, 2.8], [4.0, 3.0], [4.8, 3.5], [5.6, 4.3], [6.4, 5.0], [7.2, 7.0], [8.0, 8.3],
];
const PACE_KMH = { slow: 3.2, normal: 4.4, brisk: 5.6, fast: 6.4 } as const;

export function metsForSpeed(kmh: number): number {
  if (!(kmh > 0)) return TABLE[0][1];
  for (let i = 1; i < TABLE.length; i++) {
    const [x1, y1] = TABLE[i];
    if (kmh <= x1) {
      const [x0, y0] = TABLE[i - 1];
      return y0 + ((y1 - y0) * (kmh - x0)) / (x1 - x0);
    }
  }
  return TABLE[TABLE.length - 1][1];
}

/**
 * 基礎代謝(kcal/日)。国立健康・栄養研究所の式(Ganpuleら 2007)。
 * 性別が未設定のときは男女の平均を使う。
 */
export function bmr(p: Profile): number {
  const c = p.sex === 'male' ? 0.4235 : p.sex === 'female' ? 0.9708 : (0.4235 + 0.9708) / 2;
  return Math.max(500, ((0.0481 * p.weight + 0.0234 * p.height - 0.0138 * p.age - c) * 1000) / 4.186);
}

/**
 * 推定消費カロリー(安静時の消費を含む総量)。
 *  - mets: METs × 体重kg × 時間h × 1.05
 *  - bmr : METs × 安静時代謝(基礎代謝×1.1)kcal/h × 時間h … 年齢・性別・身長を反映
 */
export function calories(distance: number, durationMs: number, p: Profile): number {
  const h = durationMs / 3_600_000;
  if (h <= 0 || distance <= 0) return 0;
  const kmh = p.pace === 'auto' ? distance / 1000 / h : PACE_KMH[p.pace];
  const m = metsForSpeed(kmh);
  return p.method === 'bmr' ? (m * bmr(p) * 1.1 * h) / 24 : m * p.weight * h * 1.05;
}
