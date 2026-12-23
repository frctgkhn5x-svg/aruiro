import type { TrackPoint } from './types';

const R = 6371008.8;
const rad = Math.PI / 180;

/** 2点間の距離(m)。ハバーサイン式 */
export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** 経路を「つながった線」に分ける。gap は直線で補った区間 */
export function toSegments(pts: TrackPoint[]): { gap: boolean; line: [number, number][] }[] {
  const out: { gap: boolean; line: [number, number][] }[] = [];
  let cur: [number, number][] = [];
  const flush = () => { if (cur.length) out.push({ gap: false, line: cur }); cur = []; };
  pts.forEach((p, i) => {
    if (i > 0 && p[4] === 2) {
      flush();
      const q = pts[i - 1];
      out.push({ gap: true, line: [[q[0], q[1]], [p[0], p[1]]] });
    } else if (p[4] === 1) flush();
    cur.push([p[0], p[1]]);
  });
  flush();
  return out;
}

export function boundsOf(pts: TrackPoint[]): [[number, number], [number, number]] | null {
  if (!pts.length) return null;
  let a = 90, b = 180, c = -90, d = -180;
  for (const p of pts) {
    a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]);
  }
  return [[a, b], [c, d]];
}
