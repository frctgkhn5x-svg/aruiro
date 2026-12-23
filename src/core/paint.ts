import type { TrackPoint } from './types';

/**
 * 塗りつぶしの索引。
 * 地図(Webメルカトル)をズーム23相当のマス(日本付近で約4m四方)に分け、
 * 歩いた線から一定幅に入るマスを「歩いた」とする。
 * マスは1つしか存在しないため、同じ場所を何度歩いても面積は増えず、回数だけが増える。
 */
export const CELL_Z = 23;
const N = 2 ** CELL_Z;
export const CH = 32; // 1チャンク = 32×32マス
const CHUNKS = N / CH;
const EARTH = 40075016.686;

export interface Chunk {
  cx: number; cy: number;
  count: Uint16Array;
  first: Uint16Array;
  last: Uint16Array;
  stamp: Uint16Array;
  /** 1マスの面積(㎡) */
  area: number;
}
export interface AddResult { area: number; newArea: number }

export const cellX = (lng: number) => ((lng + 180) / 360) * N;
export const cellY = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N;
};
const latOfY = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N))) * 180) / Math.PI;

export class PaintIndex {
  readonly chunks = new Map<number, Chunk>();
  area = 0;
  private serial = 0;
  private open: { serial: number; day: number; res: AddResult; prev: TrackPoint | null } | null = null;

  constructor(readonly brush: number) {}

  /** 1回の散歩を追加する */
  addWalk(pts: TrackPoint[], day: number): AddResult {
    this.beginWalk(day);
    for (const p of pts) this.addPoint(p);
    return this.endWalk();
  }

  beginWalk(day: number) {
    if (++this.serial > 65535) {
      this.serial = 1;
      for (const c of this.chunks.values()) c.stamp.fill(0);
    }
    this.open = { serial: this.serial, day, res: { area: 0, newArea: 0 }, prev: null };
  }

  /** 点を1つ足し、塗り替えた範囲(マス座標)を返す */
  addPoint(p: TrackPoint): [number, number, number, number] {
    const o = this.open!;
    // 新しい区間・補った区間は線でつながず、その点の周りだけを塗る
    const a = p[4] === 0 && o.prev ? o.prev : p;
    o.prev = p;
    return this.capsule(cellX(a[1]), cellY(a[0]), cellX(p[1]), cellY(p[0]), p[0]);
  }

  get current(): AddResult { return this.open?.res ?? { area: 0, newArea: 0 }; }
  endWalk(): AddResult { const r = this.current; this.open = null; return r; }

  private capsule(x0: number, y0: number, x1: number, y1: number, lat: number): [number, number, number, number] {
    const o = this.open!;
    const cellM = (EARTH * Math.cos((lat * Math.PI) / 180)) / N;
    const r = Math.max(0.75, this.brush / cellM);
    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - r)), maxX = Math.min(N - 1, Math.floor(Math.max(x0, x1) + r));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - r)), maxY = Math.min(N - 1, Math.floor(Math.max(y0, y1) + r));
    const dx = x1 - x0, dy = y1 - y0, len2 = dx * dx + dy * dy, r2 = r * r;
    for (let y = minY; y <= maxY; y++) {
      const cy = (y / CH) | 0;
      let c: Chunk | null = null, ccx = -1;
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5 - x0, py = y + 0.5 - y0;
        const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
        const ex = px - t * dx, ey = py - t * dy;
        if (ex * ex + ey * ey > r2) continue;
        const cx = (x / CH) | 0;
        if (cx !== ccx) { c = this.chunk(cx, cy); ccx = cx; }
        const i = (y % CH) * CH + (x % CH);
        const k = c!;
        if (k.stamp[i] === o.serial) continue;
        k.stamp[i] = o.serial;
        o.res.area += k.area;
        if (k.count[i] === 0) {
          this.area += k.area; o.res.newArea += k.area;
          k.first[i] = k.last[i] = o.day;
        } else {
          if (o.day < k.first[i]) k.first[i] = o.day;
          if (o.day > k.last[i]) k.last[i] = o.day;
        }
        if (k.count[i] < 65535) k.count[i]++;
      }
    }
    return [minX, minY, maxX, maxY];
  }

  private chunk(cx: number, cy: number): Chunk {
    const key = cy * CHUNKS + cx;
    let c = this.chunks.get(key);
    if (!c) {
      const m = (EARTH * Math.cos((latOfY((cy + 0.5) * CH) * Math.PI) / 180)) / N;
      const n = CH * CH;
      c = { cx, cy, area: m * m, count: new Uint16Array(n), first: new Uint16Array(n), last: new Uint16Array(n), stamp: new Uint16Array(n) };
      this.chunks.set(key, c);
    }
    return c;
  }

  /** 範囲(チャンク座標)に入るチャンクを列挙する */
  *within(x0: number, y0: number, x1: number, y1: number): Generator<Chunk> {
    if ((x1 - x0 + 1) * (y1 - y0 + 1) < this.chunks.size) {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const c = this.chunks.get(y * CHUNKS + x);
        if (c) yield c;
      }
    } else {
      for (const c of this.chunks.values()) if (c.cx >= x0 && c.cx <= x1 && c.cy >= y0 && c.cy <= y1) yield c;
    }
  }

  /** そのマスを歩いたか(マス座標) */
  has(x: number, y: number): boolean {
    return !!this.chunks.get(((y / CH) | 0) * CHUNKS + ((x / CH) | 0))?.count[(y % CH) * CH + (x % CH)];
  }

  /** そのマスを歩いた回数 */
  countAt(lat: number, lng: number): number {
    const x = Math.floor(cellX(lng)), y = Math.floor(cellY(lat));
    return this.chunks.get(((y / CH) | 0) * CHUNKS + ((x / CH) | 0))?.count[(y % CH) * CH + (x % CH)] ?? 0;
  }
}
