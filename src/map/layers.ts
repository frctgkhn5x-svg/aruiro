import L from 'leaflet';
import { CELL_Z, CH, type PaintIndex } from '../core/paint';
import type { BaseMap } from '../core/types';

const GSI = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">国土地理院</a>';
type Raster = Exclude<BaseMap, 'pastel' | 'chic'>;
export const isVector = (b: BaseMap): b is 'pastel' | 'chic' => b === 'pastel' || b === 'chic';
export const BASEMAPS: Record<Raster, { name: string; url: string; attribution: string; min: number; native: number; invert: boolean }> = {
  pale: { name: '淡色', url: 'https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png', attribution: GSI, min: 5, native: 18, invert: true },
  std: { name: '標準', url: 'https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png', attribution: GSI, min: 5, native: 18, invert: true },
  photo: { name: '写真', url: 'https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg', attribution: GSI, min: 5, native: 18, invert: false },
  osm: { name: '世界', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>', min: 2, native: 19, invert: true },
};

export type Painter = (count: number, first: number, last: number) => string;

/**
 * 塗りつぶしを描くレイヤー。
 * マスを不透明で描き、透明度はレイヤー全体にかける。重なりで色が濃くなることはない。
 */
export class PaintLayer extends L.GridLayer {
  private index: PaintIndex | null = null;
  private painter: Painter = () => '#000';
  private cvs = new Map<HTMLCanvasElement, L.Coords>();
  private raf = 0;
  private dirty: [number, number, number, number] | null = null;

  constructor(pane: string) {
    super({ pane, tileSize: 256, updateWhenZooming: false, keepBuffer: 1, maxZoom: 20 });
    this.on('tileunload', e => { this.cvs.delete((e as unknown as { tile: HTMLCanvasElement }).tile); });
  }
  setData(index: PaintIndex | null, painter: Painter) {
    this.index = index; this.painter = painter;
    this.invalidate(null);
  }
  /** 変わった範囲のタイルだけ描き直す。null なら全部 */
  invalidate(box: [number, number, number, number] | null) {
    if (!box || (this.raf && !this.dirty)) this.dirty = null;
    else this.dirty = this.dirty
      ? [Math.min(this.dirty[0], box[0]), Math.min(this.dirty[1], box[1]), Math.max(this.dirty[2], box[2]), Math.max(this.dirty[3], box[3])] : box;
    this.raf ||= requestAnimationFrame(() => {
      this.raf = 0;
      const d = this.dirty; this.dirty = null;
      for (const [c, k] of this.cvs) {
        if (d) {
          const s = 2 ** (CELL_Z - k.z);
          if ((d[2] + 3) < k.x * s || (d[0] - 3) > (k.x + 1) * s || (d[3] + 3) < k.y * s || (d[1] - 3) > (k.y + 1) * s) continue;
        }
        this.draw(c, k);
      }
    });
  }
  createTile(coords: L.Coords): HTMLElement {
    const c = document.createElement('canvas');
    this.cvs.set(c, coords);
    this.draw(c, coords);
    return c;
  }
  private draw(c: HTMLCanvasElement, k: L.Coords) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), size = 256 * dpr;
    if (c.width !== size) { c.width = c.height = size; }
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, size, size);
    const ix = this.index;
    if (!ix || !ix.chunks.size) return;
    const cells = 2 ** (CELL_Z - k.z), px = size / cells;
    const ox = k.x * cells, oy = k.y * cells;
    // 色ごとにまとめて描く。回数の多い色を上に重ねる
    const paths = new Map<string, { p: Path2D; n: number }>();
    const path = (n: number, f: number, l: number) => {
      const col = this.painter(n, f, l);
      let e = paths.get(col);
      if (!e) paths.set(col, e = { p: new Path2D(), n });
      if (n < e.n) e.n = n;
      return e.p;
    };
    // 縮小表示ではマスをまとめて、歩いた場所が消えずに見えるようにする
    const block = px >= 1 ? 1 : px >= 0.25 ? 4 : px >= 0.06 ? 8 : CH;
    const m = 3; // 隣のタイルからはみ出す分
    const chunks = ix.within(Math.floor((ox - m) / CH), Math.floor((oy - m) / CH), Math.floor((ox + cells + m) / CH), Math.floor((oy + cells + m) / CH));
    const r = px * 1.35, bs = Math.max(block * px, 2.2 * dpr);
    const G = 3, gw = cells + G * 2, big = px >= 3;
    const grid = big ? new Uint16Array(gw * gw) : null, gf = big ? new Uint16Array(gw * gw) : null, gl = big ? new Uint16Array(gw * gw) : null;
    for (const ch of chunks) {
      const bx = ch.cx * CH - ox, by = ch.cy * CH - oy;
      if (px >= 3) {
        // 拡大表示: いったん格子に写し、GPSの揺れで縁にだけ出る点々をならして描く
        for (let i = 0; i < CH * CH; i++) {
          if (!ch.count[i]) continue;
          const gx = bx + (i % CH) + G, gy = by + ((i / CH) | 0) + G;
          if (gx < 0 || gy < 0 || gx >= gw || gy >= gw) continue;
          const j = gy * gw + gx;
          grid![j] = ch.count[i]; gf![j] = ch.first[i]; gl![j] = ch.last[i];
        }
      } else if (block === 1) {
        for (let i = 0; i < CH * CH; i++) {
          const n = ch.count[i];
          if (!n) continue;
          const x = (bx + (i % CH)) * px, y = (by + ((i / CH) | 0)) * px;
          if (x < -px || y < -px || x > size || y > size) continue;
          path(n, ch.first[i], ch.last[i]).rect(x, y, px + 0.5, px + 0.5);
        }
      } else {
        for (let yy = 0; yy < CH; yy += block) for (let xx = 0; xx < CH; xx += block) {
          let n = 0, f = 65535, l = 0;
          for (let y = yy; y < yy + block; y++) for (let x = xx; x < xx + block; x++) {
            const i = y * CH + x;
            if (!ch.count[i]) continue;
            n = Math.max(n, ch.count[i]); f = Math.min(f, ch.first[i]); l = Math.max(l, ch.last[i]);
          }
          if (n) path(n, f, l).rect((bx + xx) * px, (by + yy) * px, bs, bs);
        }
      }
    }
    if (grid) for (let y = 1; y < gw - 1; y++) for (let x = 1; x < gw - 1; x++) {
      const i = y * gw + x;
      if (!grid[i]) continue;
      let b = i;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = i + dy * gw + dx; if (grid[j] > grid[b]) b = j; }
      const cx = (x - G + 0.5) * px, cy = (y - G + 0.5) * px, p = path(grid[b], gf![b], gl![b]);
      p.moveTo(cx + r, cy); p.arc(cx, cy, r, 0, 6.2832);
    }
    for (const [col, e] of [...paths].sort((a, b) => a[1].n - b[1].n)) { g.fillStyle = col; g.fill(e.p); }
  }
}
