import type { TrackPoint } from './types';
import { cellX, cellY, cellMeters } from './grid';
import { distanceM } from './geo';

/** 歩いた線とみなす太さ(片側m)。これより近い往復の線は1本にまとまり、すき間を「囲んだ」としない */
const WALL = 8;
/** GPSの途切れ・一時停止をはさんでも、この距離までなら線がつながっているとみなす(m) */
const BRIDGE = 150;
/** 出発点の近くまで戻れば、一周したとみなす距離(m) */
const HOME = 40;
/** これより小さいすき間は、GPSの揺れとみなして塗らない(㎡) */
const MIN_AREA = 300;
/** 作業用の格子の上限。広い範囲を歩いた散歩では、目を粗くして計算する */
const MAX_CELLS = 6_000_000;

export interface Enclosed { x: number; y: number; w: number; h: number; step: number; mask: Uint8Array }

/**
 * 1回の散歩で「ぐるっと囲んだ内側」を求める。
 * 歩いた線を壁として格子に描き、外側から塗りつぶして、届かなかった所を内側とする。
 * mask が 3 のマスが囲んだ場所。1マスは step×step の塗りマスにあたる。
 */
export function enclose(pts: TrackPoint[]): Enclosed | null {
  if (pts.length < 4) return null;
  const xs = pts.map(p => cellX(p[1])), ys = pts.map(p => cellY(p[0])), m = cellMeters(pts[0][0]);
  // 出発点の近くを再び通った所(いちばん近い1点)は、線で結ぶ
  let run = 0, best = HOME, home = -1;
  for (let i = 1; i < pts.length; i++) {
    run += distanceM(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    if (run < 150) continue;
    const d = distanceM(pts[0][0], pts[0][1], pts[i][0], pts[i][1]);
    if (d < best) { best = d; home = i; }
  }
  let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
  for (let i = 0; i < xs.length; i++) { ax = Math.min(ax, xs[i]); bx = Math.max(bx, xs[i]); ay = Math.min(ay, ys[i]); by = Math.max(by, ys[i]); }
  if ((bx - ax) * m < 20 || (by - ay) * m < 20) return null;
  let step = 1;
  while (((bx - ax) / step + 12) * ((by - ay) / step + 12) > MAX_CELLS) step *= 2;
  const r = Math.max(1, WALL / m / step), pad = Math.ceil(r) + 2;
  const x0 = Math.floor(ax / step) - pad, y0 = Math.floor(ay / step) - pad, w = Math.floor(bx / step) + pad + 1 - x0, h = Math.floor(by / step) + pad + 1 - y0;
  const g = new Uint8Array(w * h); // 0=未到達 1=壁 2=外 3=囲んだ 4=小さすぎるすき間
  const wall = (i: number, j: number) => {
    const x1 = xs[i] / step - x0, y1 = ys[i] / step - y0, dx = xs[j] / step - x0 - x1, dy = ys[j] / step - y0 - y1, l2 = dx * dx + dy * dy;
    const minX = Math.floor(Math.min(x1, x1 + dx) - r), maxX = Math.floor(Math.max(x1, x1 + dx) + r), minY = Math.floor(Math.min(y1, y1 + dy) - r), maxY = Math.floor(Math.max(y1, y1 + dy) + r);
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5 - x1, py = y + 0.5 - y1, t = l2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0, ex = px - t * dx, ey = py - t * dy;
      if (ex * ex + ey * ey <= r * r) g[y * w + x] = 1;
    }
  };
  for (let i = 1; i < pts.length; i++) if (pts[i][4] === 0 || distanceM(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= BRIDGE) wall(i - 1, i);
  if (home > 0) wall(home, 0);

  const q = new Int32Array(w * h);
  const flood = (from: number, to: number) => {
    let a = 0, n = 1; q[0] = from; g[from] = to;
    while (a < n) {
      const i = q[a++], x = i % w;
      if (x > 0 && !g[i - 1]) { g[i - 1] = to; q[n++] = i - 1; }
      if (x < w - 1 && !g[i + 1]) { g[i + 1] = to; q[n++] = i + 1; }
      if (i >= w && !g[i - w]) { g[i - w] = to; q[n++] = i - w; }
      if (i < w * (h - 1) && !g[i + w]) { g[i + w] = to; q[n++] = i + w; }
    }
    return n;
  };
  flood(0, 2);
  const cell = (m * step) ** 2;
  let any = false;
  // 内側に、これだけの余裕(片側のマス数)がある所を1つでも含めば「囲んだ」とする。GPSの誤差が大きい散歩ほど厳しくする
  const accs = pts.map(p => p[3]).sort((a, b) => a - b), acc = accs[accs.length >> 1], need = Math.max(1, Math.round((acc <= 8 ? 1 : acc <= 12 ? 2 : 4) / step));
  const room = (i: number) => {
    const x = i % w, y = (i / w) | 0;
    if (x < need || y < need || x >= w - need || y >= h - need) return false;
    for (let b = -need; b <= need; b++) for (let a = -need; a <= need; a++) if (g[i + b * w + a] !== 3) return false;
    return true;
  };
  for (let s = 0; s < g.length; s++) {
    if (g[s]) continue;
    const n = flood(s, 3);
    // 細長いすき間(道の両側を往復したときなど)は、囲んだことにしない
    let thick = false;
    for (let k = 0; k < n && !thick; k++) thick = room(q[k]);
    if (thick && n * cell >= MIN_AREA) any = true; else for (let k = 0; k < n; k++) g[q[k]] = 4;
  }
  if (!any) return null;
  // 壁の厚みの分だけ内側から広げ、歩いた線のところまで塗る
  const c = Math.ceil(r), edge: number[] = [];
  for (let i = 0; i < g.length; i++) if (g[i] === 3 && (g[i - 1] === 1 || g[i + 1] === 1 || g[i - w] === 1 || g[i + w] === 1)) edge.push(i);
  for (const i of edge) for (let dy = -c; dy <= c; dy++) for (let dx = -c; dx <= c; dx++) if (dx * dx + dy * dy <= r * r && g[i + dy * w + dx] === 1) g[i + dy * w + dx] = 3;
  return { x: x0 * step, y: y0 * step, w, h, step, mask: g };
}
