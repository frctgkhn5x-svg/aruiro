import { cellY } from './paint';
import type { PaintIndex } from './paint';
import type { TrackPoint } from './types';

/** 境界は (経度, 緯度)×10000 の整数で持つ */
export interface Town { code: string; name: string; pref: string; rings: Int32Array[]; box: [number, number, number, number] }
export interface PrefFile { p: string; t: [code: string, name: string, rings: number[][]][] }
export const K = 1e4;

export function decodePref(f: PrefFile): Town[] {
  return f.t.map(([code, name, rs]) => {
    const box: Town['box'] = [Infinity, Infinity, -Infinity, -Infinity];
    const rings = rs.map(r => {
      const a = Int32Array.from(r);
      for (let i = 0; i < a.length; i += 2) {
        if (i) { a[i] += a[i - 2]; a[i + 1] += a[i - 1]; }
        box[0] = Math.min(box[0], a[i]); box[1] = Math.min(box[1], a[i + 1]); box[2] = Math.max(box[2], a[i]); box[3] = Math.max(box[3], a[i + 1]);
      }
      return a;
    });
    return { code, name, pref: f.p, rings, box };
  });
}
/** 点が市区町村の中にあるか(飛び地・穴も偶奇で判定できる) */
export function inTown(t: Town, lat: number, lng: number): boolean {
  const x = lng * K, y = lat * K;
  if (x < t.box[0] || x > t.box[2] || y < t.box[1] || y > t.box[3]) return false;
  let c = false;
  for (const r of t.rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  }
  return c;
}

export const TZ = 14;
const T = 2 ** TZ;
export const tileLng = (x: number) => (x / T) * 360 - 180;
export const tileLat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / T))) * 180) / Math.PI;
const tx = (lng: number) => ((lng + 180) / 360) * T;
const ty = (lat: number) => cellY(lat) / 2 ** (23 - TZ);

/** 市区町村にかかるタイル。edge=true は境界をまたぐので、点ごとに内外を調べる */
export function tilesOf(t: Town): { x: number; y: number; edge: boolean }[] {
  const edge = new Set<number>(), key = (x: number, y: number) => y * T + x;
  for (const r of t.rings) for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    const x0 = tx(r[i] / K), y0 = ty(r[i + 1] / K), x1 = tx(r[j] / K), y1 = ty(r[j + 1] / K), n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 8) + 1;
    for (let k = 0; k <= n; k++) edge.add(key(Math.floor(x0 + ((x1 - x0) * k) / n), Math.floor(y0 + ((y1 - y0) * k) / n)));
  }
  const out: { x: number; y: number; edge: boolean }[] = [];
  for (let y = Math.floor(ty(t.box[3] / K)); y <= Math.floor(ty(t.box[1] / K)); y++) for (let x = Math.floor(tx(t.box[0] / K)); x <= Math.floor(tx(t.box[2] / K)); x++) {
    if (edge.has(key(x, y))) out.push({ x, y, edge: true });
    else if (inTown(t, tileLat(y + 0.5), tileLng(x + 0.5))) out.push({ x, y, edge: false });
  }
  return out;
}

/** 道路を約12mごとの点にしたもの。x,y は塗りつぶしと同じマス座標、w はその点が受け持つ長さ(m) */
export interface Roads { x: Uint32Array; y: Uint32Array; w: Float32Array; total: number }
export class RoadBuilder {
  private x: number[] = []; private y: number[] = []; private w: number[] = []; private total = 0;
  /** 1本の線を加える。lines はタイル内座標(0〜extent) */
  add(line: { x: number; y: number }[], tile: { x: number; y: number; edge: boolean }, extent: number, t: Town) {
    const s = 512 / extent, m = (40075016.686 * Math.cos((tileLat(tile.y + 0.5) * Math.PI) / 180)) / 2 ** 23;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], len = Math.hypot(b.x - a.x, b.y - a.y) * s * m;
      if (!len) continue;
      const n = Math.max(1, Math.round(len / 12));
      for (let k = 0; k < n; k++) {
        const px = a.x + ((b.x - a.x) * (k + 0.5)) / n, py = a.y + ((b.y - a.y) * (k + 0.5)) / n;
        // タイルは少しはみ出して作られているため、範囲内だけを数えて二重に数えない
        if (px < 0 || py < 0 || px >= extent || py >= extent) continue;
        if (tile.edge && !inTown(t, tileLat(tile.y + py / extent), tileLng(tile.x + px / extent))) continue;
        this.x.push(Math.floor(tile.x * 512 + px * s)); this.y.push(Math.floor(tile.y * 512 + py * s)); this.w.push(len / n);
        this.total += len / n;
      }
    }
  }
  done(): Roads { return { x: Uint32Array.from(this.x), y: Uint32Array.from(this.y), w: Float32Array.from(this.w), total: this.total }; }
}
/** 歩いた道路の長さ(m)。GPSのずれを見込み、塗った場所から約8m以内なら歩いたとみなす */
export function walkedLength(r: Roads, ix: PaintIndex): number {
  let sum = 0;
  for (let i = 0; i < r.x.length; i++) {
    const x = r.x[i], y = r.y[i];
    if (ix.has(x, y) || ix.has(x + 2, y) || ix.has(x - 2, y) || ix.has(x, y + 2) || ix.has(x, y - 2)) sum += r.w[i];
  }
  return sum;
}
/** 経路がどの市区町村を通ったか。点を間引いて調べ、おおよその距離を返す */
export function townsOnTrack(pts: TrackPoint[], towns: Town[]): Map<string, number> {
  const out = new Map<string, number>();
  let last: Town | undefined;
  for (let i = 0; i < pts.length; i += 5) {
    const [lat, lng] = pts[i];
    if (!last || !inTown(last, lat, lng)) last = towns.find(t => inTown(t, lat, lng));
    if (last) out.set(last.code, (out.get(last.code) ?? 0) + 1);
  }
  return out;
}
