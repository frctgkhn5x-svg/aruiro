import type { BaseMap, PaintTheme, TrackPoint, Walk } from '../core/types';
import { makePainter } from '../core/color';
import { dayNumber } from '../core/dates';
import { PaintIndex } from '../core/paint';
import { walkerSvg } from '../ui/Walker';
import { BASEMAPS, isVector } from '../map/layers';

export const W = 720, H = 1280;
const PAD = { t: 230, b: 330, x: 60 };
export interface Clip { walk: Walk; pts: TrackPoint[] }
export interface View { x: number; y: number; z: number }
export interface Scene {
  view: View; bg: HTMLCanvasElement; credit: string;
  /** 線分 x0,y0,x1,y1 と、その線を描き終える時刻(0〜1)、色 */
  seg: Float32Array; at: Float32Array; color: string[]; n: number;
  /** 各散歩の終わりの番号・累計距離・累計面積 */
  walks: { end: number; from: number; to: number; km0: number; km1: number; area: number; day: number }[];
  width: number; opacity: number; badge: HTMLImageElement; ink: string;
}
const wx = (lng: number) => (lng + 180) / 360;
const wy = (lat: number) => { const s = Math.sin((lat * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };

/** 歩いた場所が離れているとき、いちばん多く歩いた地域(出発点が約15km以内)だけを選ぶ */
export function mainArea(cs: Clip[]): Clip[] {
  const st = cs.map(c => c.pts[0]);
  let best: Clip[] = [];
  const step = Math.max(1, Math.floor(cs.length / 200));
  for (let i = 0; i < cs.length; i += step) {
    const near = cs.filter((_, j) => Math.abs(st[j][0] - st[i][0]) < 0.135 && Math.abs(st[j][1] - st[i][1]) < 0.16);
    if (near.length > best.length) best = near;
  }
  return best;
}
function fit(cs: Clip[]): View {
  let a = 1, b = 1, c = 0, d = 0;
  for (const { pts } of cs) for (const p of pts) { const x = wx(p[1]), y = wy(p[0]); a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  const z = Math.max(5, Math.min(17, Math.log2(Math.min((W - PAD.x * 2) / Math.max(c - a, 1e-9), (H - PAD.t - PAD.b) / Math.max(d - b, 1e-9)) / 256)));
  const s = 256 * 2 ** z;
  return { z, x: ((a + c) / 2) * s - W / 2, y: ((b + d) / 2) * s - (PAD.t + (H - PAD.t - PAD.b) / 2) };
}
async function rasterBg(k: keyof typeof BASEMAPS, v: View): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, b = BASEMAPS[k];
  c.width = W; c.height = H; g.fillStyle = '#eef0ee'; g.fillRect(0, 0, W, H);
  const z = Math.max(b.min, Math.min(b.native, Math.floor(v.z))), size = 256 * 2 ** (v.z - z), jobs: Promise<void>[] = [];
  for (let y = Math.floor(v.y / size); y * size < v.y + H; y++) for (let x = Math.floor(v.x / size); x * size < v.x + W; x++) {
    if (y < 0 || y >= 2 ** z) continue;
    jobs.push(new Promise(ok => {
      const i = new Image(); i.crossOrigin = 'anonymous';
      const t = setTimeout(ok, 10_000);
      i.onload = () => { clearTimeout(t); g.drawImage(i, x * size - v.x, y * size - v.y, size + 0.6, size + 0.6); ok(); };
      i.onerror = () => { clearTimeout(t); ok(); };
      i.src = b.url.replace('{z}', String(z)).replace('{x}', String(((x % 2 ** z) + 2 ** z) % 2 ** z)).replace('{y}', String(y));
    }));
  }
  await Promise.all(jobs);
  return c;
}
async function vectorBg(kind: 'pastel' | 'chic', v: View): Promise<HTMLCanvasElement> {
  const [{ Map: Gl }, { vectorStyle, PALETTES }] = await Promise.all([import('maplibre-gl'), import('../map/vectorStyle')]);
  const el = document.createElement('div');
  el.style.cssText = `position:fixed;left:-9999px;top:0;width:${W / 2}px;height:${H / 2}px`;
  document.body.append(el);
  const s = 256 * 2 ** v.z, lng = ((v.x + W / 2) / s) * 360 - 180, lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (v.y + H / 2)) / s))) * 180) / Math.PI;
  const m = new Gl({ container: el, style: vectorStyle(kind, false), center: [lng, lat], zoom: v.z - 2, pixelRatio: 2, interactive: false, attributionControl: false, fadeDuration: 0, localIdeographFontFamily: PALETTES[kind].light.font, canvasContextAttributes: { preserveDrawingBuffer: true } });
  try {
    await new Promise<void>((ok, ng) => { let got = false; m.on('sourcedata', e => { if (e.tile) got = true; }); m.once('idle', () => got ? ok() : ng(new Error())); setTimeout(() => got ? ok() : ng(new Error()), 15_000); });
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    c.getContext('2d')!.drawImage(m.getCanvas(), 0, 0, W, H);
    return c;
  } finally { m.remove(); el.remove(); }
}

export async function buildScene(cs: Clip[], base: BaseMap, theme: PaintTheme, brush: number): Promise<Scene> {
  const view = fit(cs), s = 256 * 2 ** view.z, painter = makePainter(theme, false), ix = new PaintIndex(brush);
  const seg: number[] = [], color: string[] = [], raw: number[] = [], walks: Scene['walks'] = [];
  let total = 0, km = 0, area = 0;
  const mean = cs.reduce((a, c) => a + c.walk.distance, 0) / cs.length;
  for (const { walk, pts } of cs) {
    const t0 = total, day = dayNumber(walk.start), km0 = km;
    ix.beginWalk(day);
    let px = 0, py = 0, len = 0;
    const part: [number, number][] = [];
    pts.forEach((p, i) => {
      ix.addPoint(p);
      const x = wx(p[1]) * s - view.x, y = wy(p[0]) * s - view.y;
      if (i && p[4] === 0) {
        const d = Math.hypot(x - px, y - py);
        // 画面上で動きが分からないほど短い線は、次の点とまとめる
        if (d < 1.2 && i < pts.length - 1) return;
        seg.push(px, py, x, y); len += d; part.push([raw.length, len]); raw.push(0);
        color.push(painter(Math.max(1, ix.countAt(p[0], p[1])), day, day));
      }
      px = x; py = y;
    });
    area += ix.endWalk().newArea;
    // 短い散歩も一瞬で終わらないように、時間の下限を設ける
    const dur = Math.max(walk.distance, mean * 0.35);
    for (const [i, l] of part) raw[i] = t0 + dur * (len ? l / len : 1);
    total += dur; km += walk.distance;
    walks.push({ end: raw.length, from: t0, to: total, km0, km1: km, area, day: walk.start });
  }
  for (const w of walks) { w.from /= total; w.to /= total; }
  let credit: string, bg: HTMLCanvasElement;
  const pale = async () => { credit = '地図: 国土地理院'; return rasterBg('pale', view); };
  if (isVector(base)) { credit = 'OpenFreeMap © OpenMapTiles © OpenStreetMap'; bg = await vectorBg(base, view).catch(pale); }
  else { credit = base === 'osm' ? '© OpenStreetMap contributors' : '地図: 国土地理院'; bg = await rasterBg(base, view); }
  const badge = new Image(); badge.src = 'data:image/svg+xml,' + encodeURIComponent(walkerSvg(theme.color, 'happy', 120)); await badge.decode().catch(() => {});
  await Promise.all([document.fonts?.load('900 40px Maru', 'あ1'), document.fonts?.load('500 40px Maru', 'あ1')]).catch(() => {});
  const mpp = (40075016.686 * Math.cos((cs[0].pts[0][0] * Math.PI) / 180)) / s;
  return { view, bg, credit: credit!, seg: Float32Array.from(seg), at: Float32Array.from(raw, v => v / total), color, n: raw.length, walks, width: Math.max(7, (brush * 2) / mpp), opacity: theme.opacity / 100, badge, ink: '#4a2c3d' };
}

/** 時刻 t(0〜1)の絵を描く。前の続きなら足りない線だけを描き足す */
export class Player {
  private layer = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private i = 0;
  constructor(readonly c: HTMLCanvasElement, readonly s: Scene) {
    c.width = this.layer.width = W; c.height = this.layer.height = H;
    this.g = this.layer.getContext('2d')!;
  }
  draw(t: number, end = false) {
    const { s, g } = this, o = this.c.getContext('2d')!;
    if (this.i && (t <= 0 || s.at[this.i - 1] > t)) { this.i = 0; g.clearRect(0, 0, W, H); }
    g.lineCap = g.lineJoin = 'round'; g.lineWidth = s.width;
    while (this.i < s.n && s.at[this.i] <= t) {
      const k = this.i * 4;
      g.strokeStyle = s.color[this.i]; g.beginPath(); g.moveTo(s.seg[k], s.seg[k + 1]); g.lineTo(s.seg[k + 2], s.seg[k + 3]); g.stroke(); this.i++;
    }
    o.globalAlpha = 1; o.drawImage(s.bg, 0, 0); o.globalAlpha = s.opacity; o.drawImage(this.layer, 0, 0); o.globalAlpha = 1;
    const w = s.walks.find(x => t <= x.to) ?? s.walks[s.walks.length - 1], f = Math.max(0, Math.min(1, (t - w.from) / Math.max(1e-9, w.to - w.from)));
    if (this.i > 0 && !end) { const k = (this.i - 1) * 4; o.drawImage(s.badge, s.seg[k + 2] - 30, s.seg[k + 3] - 30, 60, 60); }
    const prev = s.walks[s.walks.indexOf(w) - 1]?.area ?? 0, d = new Date(w.day), font = (z: number, b = 900) => `${b} ${z}px Maru, "Hiragino Maru Gothic ProN", sans-serif`;
    const card = (y: number, h: number) => { o.fillStyle = 'rgba(255,255,255,.93)'; o.beginPath(); o.roundRect(44, y, W - 88, h, 40); o.fill(); };
    o.textBaseline = 'alphabetic';
    card(56, 108); o.fillStyle = s.ink; o.textAlign = 'left'; o.font = font(40);
    o.fillText(end ? 'これまでに歩いた道' : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`, 84, 125);
    card(H - 250, 176); o.fillStyle = '#d63d6e'; o.font = font(84);
    const km = ((w.km0 + (w.km1 - w.km0) * f) / 1000).toFixed(1); o.fillText(km, 84, H - 142);
    const kw = o.measureText(km).width; o.fillStyle = s.ink; o.font = font(34); o.fillText('km', 96 + kw, H - 142);
    o.textAlign = 'right'; o.font = font(27, 500); o.fillStyle = '#80606f';
    o.fillText(`ぬった広さ ${((prev + (w.area - prev) * f) / 1e6).toFixed(2)}km²`, W - 84, H - 176);
    o.fillText(`おさんぽ ${s.walks.indexOf(w) + 1}回`, W - 84, H - 132);
    o.textAlign = 'left'; o.font = font(22, 500); o.fillText('あるいろ', 84, H - 98);
    o.font = '16px sans-serif'; const cw = o.measureText(s.credit).width; o.fillStyle = 'rgba(255,255,255,.85)'; o.beginPath(); o.roundRect((W - cw) / 2 - 12, H - 50, cw + 24, 28, 14); o.fill(); o.fillStyle = '#5a4a52'; o.fillText(s.credit, (W - cw) / 2, H - 30);
  }
}
const TYPES = ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
export const recordType = () => typeof MediaRecorder === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype) ? null : TYPES.find(t => MediaRecorder.isTypeSupported(t)) ?? null;
