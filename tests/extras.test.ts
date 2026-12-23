import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { dayStats } from '../src/core/streak';
import { computeBadges } from '../src/core/badges';
import { decodePref, inTown, RoadBuilder, tilesOf, townsOnTrack, walkedLength } from '../src/core/towns';
import { cellX, cellY, PaintIndex } from '../src/core/paint';
import { makeZip, readZip } from '../src/data/zip';
import type { TrackPoint, Walk } from '../src/core/types';

const w = (y: number, m: number, d: number, distance: number, h = 9): Walk => { const s = +new Date(y, m, d, h); return { id: `${s}`, start: s, end: s + 1e6, distance, duration: 1e6, kcal: 1, deviceId: 'x', updatedAt: 1 }; };
describe('連続記録と目標', () => {
  const now = +new Date(2026, 11, 23, 12);
  it('今日まだ歩いていなくても、昨日までの連続は途切れない', () => {
    const s = dayStats([w(2026, 11, 22, 1000), w(2026, 11, 21, 1000), w(2026, 11, 20, 1000), w(2026, 11, 18, 1000)], 3000, now);
    expect([s.current, s.best]).toEqual([3, 3]);
  });
  it('1日あくと途切れ、年をまたいでも続く', () => {
    expect(dayStats([w(2026, 11, 21, 1000)], 0, now).current).toBe(0);
    expect(dayStats([w(2026, 11, 31, 1), w(2027, 0, 1, 1)], 0, +new Date(2027, 0, 1, 20)).current).toBe(2);
  });
  it('目標は1日の合計で判定する', () => expect(dayStats([w(2026, 11, 22, 2000), w(2026, 11, 22, 1500, 18), w(2026, 11, 21, 2900)], 3000, now).goalDays).toBe(1));
});
describe('バッジ', () => {
  const run = (ws: Walk[], goal = 3000, town = 0) => new Set(computeBadges(ws, new Map(ws.map(x => [x.id, 6e4])), [], goal, town).filter(b => b.earned).map(b => b.id));
  it('条件を満たしたものだけ手に入る', () => {
    const g = run([w(2026, 11, 20, 5200), w(2026, 11, 21, 3000, 5), w(2026, 11, 22, 2500)]);
    for (const id of ['total-1000', 'total-10000', 'single-3000', 'single-5000', 'streak-3', 'goal-1', 'area-100000', 'time-morning']) expect(g.has(id), id).toBe(true);
    for (const id of ['total-50000', 'single-10000', 'streak-7', 'goal-10', 'time-night', 'town-1']) expect(g.has(id), id).toBe(false);
  });
  it('達成した日付が、条件を満たした散歩の日になる', () => {
    const ws = [w(2026, 11, 20, 600), w(2026, 11, 21, 600)], b = computeBadges(ws, new Map(), [], 0, 0).find(x => x.id === 'total-1000')!;
    expect(b.at).toBe(ws[1].end);
  });
});
describe('市区町村', () => {
  const japan = JSON.parse(readFileSync('public/towns/japan.json', 'utf8')), pref = (id: string) => japan.find((p: { id: string }) => p.id === id);
  const towns = decodePref(pref('46')), city = towns.find(t => t.name === '鹿児島市')!;
  it('場所から市区町村が分かる', () => {
    const at = (lat: number, lng: number) => towns.find(t => inTown(t, lat, lng))?.name;
    expect(at(31.5966, 130.5571)).toBe('鹿児島市'); expect(at(31.7413, 130.7633)).toBe('霧島市'); expect(at(31.3783, 130.8522)).toBe('鹿屋市'); expect(at(31.0, 129.0)).toBeUndefined();
    const k = decodePref(pref('43'));
    expect(k.find(t => inTown(t, 32.8031, 130.7079))?.name).toBe('熊本市中央区');
  });
  it('47都道府県すべてを読める', () => { expect(japan.length).toBe(47); for (const p of japan) expect(decodePref(p).length).toBeGreaterThan(10); });
  it('必要なタイルの数が、面積から見て妥当', () => {
    const n = tilesOf(city).length; console.log('鹿児島市のタイル', n);
    expect(n).toBeGreaterThan(120); expect(n).toBeLessThan(260);
  });
  it('道路の長さと、歩いた割合', () => {
    const lat = 31.59, lng = 130.5475, tx = ((lng + 180) / 360) * 16384, ty = cellY(lat) / 512, tile = { x: Math.floor(tx), y: Math.floor(ty), edge: false }, b = new RoadBuilder();
    b.add([{ x: -200, y: 2000 }, { x: 4300, y: 2000 }], tile, 4096, city); b.add([{ x: 1000, y: 0 }, { x: 1000, y: 4096 }], tile, 4096, city);
    const r = b.done(), one = (40075016.686 / 16384) * Math.cos((lat * Math.PI) / 180);
    expect(Math.abs(r.total - one * 2) / one).toBeLessThan(0.01);
    // 横の道だけを、6mずれて歩く
    const y = tile.y * 512 + 250 + 1.5, la = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** 23))) * 180) / Math.PI;
    const pts = Array.from({ length: 200 }, (_, i): TrackPoint => [la, ((tile.x + i / 199) / 16384) * 360 - 180, i, 5, i ? 0 : 1]);
    const ix = new PaintIndex(12); ix.addWalk(pts, 1);
    const p = walkedLength(r, ix) / r.total; expect(p).toBeGreaterThan(0.49); expect(p).toBeLessThan(0.53);
    expect([...townsOnTrack(pts, towns).keys()]).toEqual([city.code]); expect(cellX(lng)).toBeGreaterThan(0);
  });
});
describe('ZIP', () => {
  it('書いたものをそのまま読める', async () => {
    const big = new Uint8Array(5 << 20).map((_, i) => i * 7), z = await makeZip([{ name: 'backup.json', data: new Blob(['{"a":"あ"}']) }, { name: 'media/x.jpg', data: new Blob([big]) }]);
    (await import('fs')).writeFileSync('/tmp/test.zip', new Uint8Array(await z.arrayBuffer()));
    const r = await readZip(z); expect(await (await r.get('backup.json')!()).text()).toBe('{"a":"あ"}');
    expect(Buffer.compare(Buffer.from(await (await r.get('media/x.jpg')!()).arrayBuffer()), Buffer.from(big))).toBe(0);
    await expect(readZip(new Blob(['PKxxxx']))).rejects.toThrow();
  });
});
