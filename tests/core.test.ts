import { describe, expect, it } from 'vitest';
import { distanceM } from '../src/core/geo';
import { GpsFilter, type Fix } from '../src/core/gpsFilter';
import { PaintIndex } from '../src/core/paint';
import { bmr, calories, metsForSpeed } from '../src/core/calories';
import { buckets, summarize } from '../src/core/stats';
import { DEFAULTS, theme } from '../src/core/defaults';
import { makePainter, parseHex } from '../src/core/color';
import type { TrackPoint, Walk } from '../src/core/types';

const M = 1 / 111195; // 緯度1mあたりの度
const LAT = 35.68, LNG = 139.76, ML = M / Math.cos((LAT * Math.PI) / 180);
const at = (x: number, y: number) => ({ lat: LAT + y * M, lng: LNG + x * ML });
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
/** 実際のGPSに近い、時間的に相関した揺れ */
function noisy(path: (s: number) => [number, number], secs: number, sd: number, step = 2, speed?: number): Fix[] {
  let nx = 0, ny = 0; const a = 0.93, out: Fix[] = [];
  for (let s = 0; s <= secs; s += step) {
    nx = a * nx + Math.sqrt(1 - a * a) * sd * gauss(); ny = a * ny + Math.sqrt(1 - a * a) * sd * gauss();
    const [x, y] = path(s);
    out.push({ ...at(x + nx, y + ny), acc: sd * 1.5, t: 1e12 + s * 1000, speed });
  }
  return out;
}
const run = (fx: Fix[], cfg = DEFAULTS.gps) => {
  const f = new GpsFilter(cfg); let d = 0; const pts: TrackPoint[] = []; const res: string[] = [];
  for (const x of fx) { const r = f.push(x); res.push(r.type); if (r.type === 'accept') { d += r.added; pts.push(r.point); } }
  return { d, pts, res, f };
};

describe('GPSフィルタ', () => {
  it('理想的な直線1kmの距離が合う', () => {
    const { d } = run(noisy(s => [s * 1.35, 0], 741, 0.01));
    expect(Math.abs(d - 1000)).toBeLessThan(12);
  });
  it('揺れのある2.7kmの歩行で誤差5%以内', () => {
    for (let k = 0; k < 10; k++) {
      const { d } = run(noisy(s => [s * 1.35, 0], 2000, 5));
      expect(Math.abs(d - 2700) / 2700).toBeLessThan(0.05);
    }
  });
  it('角の多い道(100m四方の周回)でも誤差6%以内', () => {
    const sq = (s: number): [number, number] => { const m = (s * 1.35) % 400, q = m % 100; return m < 100 ? [q, 0] : m < 200 ? [100, q] : m < 300 ? [100 - q, 100] : [0, 100 - q]; };
    const { d } = run(noisy(sq, 1600, 4));
    expect(Math.abs(d - 2160) / 2160).toBeLessThan(0.06);
  });
  it('立ち止まっている10分間に距離がほとんど増えない', () => {
    let filtered = 0, naive = 0;
    for (let k = 0; k < 10; k++) {
      const fx = noisy(() => [0, 0], 600, 5);
      filtered += run(fx).d;
      fx.forEach((f, i) => { if (i) naive += distanceM(fx[i - 1].lat, fx[i - 1].lng, f.lat, f.lng); });
    }
    console.log('静止10分の平均: フィルタなし', Math.round(naive / 10), 'm / あり', Math.round(filtered / 10), 'm');
    expect(filtered).toBeLessThan(naive * 0.12);
  });
  it('1点だけの位置飛びを無視する', () => {
    const fx = noisy(s => [s * 1.35, 0], 300, 0.01);
    fx[60] = { ...fx[60], ...at(80, 500) };
    const { d } = run(fx);
    expect(Math.abs(d - 405)).toBeLessThan(12);
  });
  it('電車の区間を距離に含めず、降りた後は別区間で再開する', () => {
    // 5分歩く → 5分電車(15m/s) → 3分停車 → 5分歩く
    const x = (s: number) => s < 300 ? s * 1.35 : s < 600 ? 405 + (s - 300) * 15 : s < 780 ? 4905 : 4905 + (s - 780) * 1.35;
    const { d, pts } = run(noisy(s => [x(s), 0], 1080, 2));
    expect(d).toBeGreaterThan(740); expect(d).toBeLessThan(900);
    expect(pts.filter(p => p[4] === 1).length).toBeGreaterThanOrEqual(2);
  });
  it('電車で停車と発車を繰り返しても大きく数えない', () => {
    const x = (s: number) => { const q = s % 150; return Math.floor(s / 150) * 1200 + Math.min(q, 120) * 10; };
    expect(run(noisy(s => [x(s), 0], 1500, 3)).d).toBeLessThan(350);
  });
  it('途切れた区間は補完ONなら直線、OFFなら0', () => {
    const fx = noisy(s => [s * 1.35, 0], 900, 0.01).filter(f => { const s = (f.t - 1e12) / 1000; return s < 300 || s > 600; });
    const on = run(fx), off = run(fx, { ...DEFAULTS.gps, bridgeGaps: false });
    expect(Math.abs(on.d - 1215)).toBeLessThan(20); expect(on.pts.some(p => p[4] === 2)).toBe(true);
    expect(Math.abs(off.d - 805)).toBeLessThan(25);
  });
  it('精度の悪い測位と古い時刻を捨てる', () => {
    const f = new GpsFilter(DEFAULTS.gps);
    expect(f.push({ ...at(0, 0), acc: 200, t: 1e12 })).toEqual({ type: 'reject', reason: 'accuracy' });
    expect(f.push({ ...at(0, 0), acc: 5, t: 1e12 - 5 })).toEqual({ type: 'reject', reason: 'invalid' });
  });
});

describe('終了時', () => {
  it('まだ加えていない最後の数mを足す', () => {
    const r = run(noisy(s => [s * 1.35, 0], 100, 0.01)); const rest = r.f.flush();
    expect(Math.abs(r.d + (rest?.added ?? 0) - 135)).toBeLessThan(3);
    expect(run(noisy(() => [0, 0], 100, 3)).f.flush()).toBeNull();
  });
});

describe('塗りつぶし', () => {
  const line = (n: number): TrackPoint[] => Array.from({ length: n + 1 }, (_, i) => { const p = at(i * 10, 0); return [p.lat, p.lng, i, 5, i ? 0 : 1]; });
  it('面積が理論値(長方形+両端の半円)に近い', () => {
    const { area } = new PaintIndex(12).addWalk(line(100), 1);
    const ideal = 1000 * 24 + Math.PI * 144;
    expect(Math.abs(area - ideal) / ideal).toBeLessThan(0.03);
  });
  it('同じ道を何度歩いても面積は増えず回数だけ増える', () => {
    const ix = new PaintIndex(12); ix.addWalk(line(100), 1); const a = ix.area;
    for (let i = 2; i <= 5; i++) expect(ix.addWalk(line(100), i).newArea).toBe(0);
    expect(ix.area).toBe(a);
    const p = at(500, 0); expect(ix.countAt(p.lat, p.lng)).toBe(5);
  });
  it('1回の散歩で往復しても1回と数える', () => {
    const ix = new PaintIndex(12); ix.addWalk([...line(20), ...line(20).reverse().map(p => [p[0], p[1], p[2], p[3], 0] as TrackPoint)], 1);
    const p = at(100, 0); expect(ix.countAt(p.lat, p.lng)).toBe(1);
  });
  it('途切れた区間は塗らない', () => {
    const a = at(0, 0), b = at(500, 0), m = at(250, 0), ix = new PaintIndex(12);
    ix.addWalk([[a.lat, a.lng, 0, 5, 1], [b.lat, b.lng, 1, 5, 2]], 1);
    expect(ix.countAt(m.lat, m.lng)).toBe(0); expect(ix.countAt(b.lat, b.lng)).toBe(1);
  });
  it('1000回分(約4000km)の索引づくりの速さ', () => {
    const ix = new PaintIndex(12), t = performance.now();
    for (let w = 0; w < 1000; w++) {
      let x = 0, y = 0; const pts: TrackPoint[] = [];
      for (let i = 0; i < 570; i++) { const dir = Math.floor(i / 15 + w * 7) * 7919 % 4; if (dir % 2) x += dir > 1 ? 7 : -7; else y += dir ? 7 : -7; const p = at(x, y); pts.push([p.lat, p.lng, i, 5, i ? 0 : 1]); }
      ix.addWalk(pts, w);
    }
    const ms = performance.now() - t; console.log('索引づくり', Math.round(ms), 'ms'); expect(ms).toBeLessThan(6000);
  });
});

describe('カロリー', () => {
  const p = DEFAULTS.profile;
  it('60kg・4km・1時間は METs3.0×60×1×1.05=189kcal', () => expect(calories(4000, 3.6e6, p)).toBeCloseTo(189, 5));
  it('速いほどMETsが上がる', () => { let a = 0; for (let v = 0; v < 9; v += 0.5) { const m = metsForSpeed(v); expect(m).toBeGreaterThanOrEqual(a); a = m; } });
  it('基礎代謝が妥当な値になり、年齢・性別が反映される', () => {
    const m = bmr({ ...p, weight: 65, height: 170, age: 20, sex: 'male' });
    expect(m).toBeGreaterThan(1450); expect(m).toBeLessThan(1650);
    expect(bmr({ ...p, sex: 'female' })).toBeLessThan(bmr({ ...p, sex: 'none' }));
    expect(bmr({ ...p, age: 70 })).toBeLessThan(bmr({ ...p, age: 20 }));
  });
  it('距離や時間が0なら0', () => { expect(calories(0, 1e6, p)).toBe(0); expect(calories(100, 0, p)).toBe(0); });
});

describe('集計', () => {
  const w = (d: Date, distance: number): Walk => ({ id: String(+d), updatedAt: 0, start: +d, end: +d, distance, duration: distance * 800, kcal: distance / 20, deviceId: 'x' });
  const now = new Date(2026, 11, 23, 12);
  const ws = [w(new Date(2026, 11, 23, 0, 0), 1000), w(new Date(2026, 11, 22, 23, 59), 2000), w(new Date(2026, 11, 20, 9), 3000), w(new Date(2025, 11, 23), 4000)];
  it('日・週・月・年の境目', () => {
    expect(buckets(ws, 'day', 7, 0, 1, now).slice(-2).map(b => b.distance)).toEqual([2000, 1000]);
    expect(buckets(ws, 'week', 4, 0, 1, now).slice(-2).map(b => b.distance)).toEqual([3000, 3000]);
    expect(buckets(ws, 'week', 4, 0, 0, now).at(-1)!.distance).toBe(6000);
    expect(buckets(ws, 'month', 12, 0, 1, now).at(-1)!.distance).toBe(6000);
    expect(buckets(ws, 'year', 5, 0, 1, now).slice(-2).map(b => b.distance)).toEqual([4000, 6000]);
  });
  it('まとめ', () => { const s = summarize(ws); expect(s.days).toBe(4); expect(s.avgPerDay).toBe(2500); expect(s.bestDay!.distance).toBe(4000); });
});

describe('色', () => {
  it('HEXの解釈', () => { expect(parseHex('#0af')).toEqual([0, 170, 255]); expect(parseHex('12345')).toBeNull(); });
  it('回数が増えるほど濃くなる', () => {
    const f = makePainter(theme('a', 'a'), false); const lum = (h: string) => parseHex(h)!.reduce((a, b) => a + b);
    expect(lum(f(1, 0, 0))).toBeGreaterThan(lum(f(3, 0, 0))); expect(lum(f(3, 0, 0))).toBeGreaterThan(lum(f(6, 0, 0))); expect(f(99, 0, 0)).toBe(f(6, 0, 0));
  });
  it('期間ごとの色', () => {
    const f = makePainter(theme('a', 'a', { mode: 'period', periods: [{ from: '1970-01-02', to: '1970-01-05', color: '#ff0000' }] }), false);
    expect(f(1, 0, 3)).toBe('#ff0000'); expect(f(1, 0, 9)).toBe('#2f7df6');
  });
});
describe('GPSフィルタ(歩き方のちがい)', () => {
  it('ゆっくり(0.6m/s)でも誤差10%以内', () => {
    for (let k = 0; k < 8; k++) expect(Math.abs(run(noisy(s => [s * 0.6, 0], 2000, 4)).d - 1200) / 1200).toBeLessThan(0.1);
  });
  it('信号待ちを挟んでも合計が合う', () => {
    const x = (s: number) => Math.floor(s / 180) * 162 + Math.min(s % 180, 120) * 1.35;
    for (let k = 0; k < 8; k++) expect(Math.abs(run(noisy(s => [x(s), 0], 1800, 4)).d - 1620) / 1620).toBeLessThan(0.07);
  });
});

describe('囲んだ中を塗る', () => {
  const path = (...c: [number, number][]) => { const o: TrackPoint[] = []; c.slice(1).forEach(([x, y], i) => { const [a, b] = c[i], n = Math.ceil(Math.hypot(x - a, y - b) / 5); for (let k = i ? 1 : 0; k <= n; k++) { const q = at(a + ((x - a) * k) / n, b + ((y - b) * k) / n); o.push([q.lat, q.lng, 0, 5, o.length ? 0 : 1]); } }); return o; };
  const area = (p: TrackPoint[]) => new PaintIndex(12, 'loop').addWalk(p, 1).area;
  const sq = path([0, 0], [200, 0], [200, 200], [0, 200], [0, 0]);
  it('正方形に歩くと、その内側の面積になる', () => { expect(Math.abs(area(sq) - 40000) / 40000).toBeLessThan(0.05); });
  it('まっすぐ・行って戻るだけでは塗らない', () => {
    expect(area(path([0, 0], [500, 0]))).toBe(0); expect(area(path([0, 0], [500, 0], [500, 12], [0, 12]))).toBe(0); expect(area(path([0, 0], [500, 0], [500, 20], [0, 20]))).toBe(0);
  });
  it('出発点の近くまで戻れば閉じ、遠ければ閉じない', () => {
    expect(area(path([0, 0], [200, 0], [200, 200], [0, 200], [0, 35]))).toBeGreaterThan(36000); expect(area(path([0, 0], [200, 0], [200, 200], [0, 200], [0, 80]))).toBe(0);
  });
  it('一周したあとに歩き続けても、囲んだ所は残る', () => { const a = area(sq), b = area([...sq, ...path([0, 0], [-400, 0]).map(p => [p[0], p[1], p[2], p[3], 0] as TrackPoint)]); expect(Math.abs(a - b) / a).toBeLessThan(0.02); });
  it('途中から輪になっても塗る。長い途切れは閉じない', () => {
    expect(Math.abs(area(path([-300, 0], [0, 0], [200, 0], [200, 200], [0, 200], [0, 0])) - 40000) / 40000).toBeLessThan(0.05);
    const gap = path([0, 0], [400, 0], [400, 400], [0, 400], [0, 0]).filter((_, i) => i < 100 || i > 150).map((p, i) => [p[0], p[1], p[2], p[3], i === 100 ? 2 : p[4]] as TrackPoint); expect(area(gap)).toBe(0);
  });
  it('重ねて囲むと回数だけ増える', () => { const ix = new PaintIndex(12, 'loop'); ix.addWalk(sq, 1); const a = ix.area; expect(ix.addWalk(sq, 2).newArea).toBe(0); expect(ix.area).toBe(a); const c = at(100, 100); expect(ix.countAt(c.lat, c.lng)).toBe(2); });
  it('広く歩いても速い', () => { const t = performance.now(), v = area(path([0, 0], [15000, 0], [15000, 12000], [0, 12000], [0, 0])); expect(Math.abs(v - 1.8e8) / 1.8e8).toBeLessThan(0.02); console.log('15×12kmの輪', Math.round(performance.now() - t), 'ms'); });
});
