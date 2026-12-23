import type { Media, TrackPoint } from '../core/types';
import { distanceM } from '../core/geo';
import { tx } from './db';
import { uid } from './repository';

export const MAX_VIDEO = 300 * 1024 * 1024;
export const mediaRepo = {
  all: async () => (await tx<Media[]>(['media'], 'readonly', s => s('media').getAll())).filter(m => !m.deleted),
  put: (m: Media, body?: Blob) => tx<void>(['media', 'blobs'], 'readwrite', s => { s('media').put(m); if (body) s('blobs').put(body, m.id); }),
  body: (id: string) => tx<Blob | undefined>(['blobs'], 'readonly', s => s('blobs').get(id)),
  remove: (ms: Media[]) => tx<void>(['media', 'blobs'], 'readwrite', s => {
    for (const m of ms) { s('media').put({ ...m, deleted: true, thumb: null, updatedAt: Date.now() }); s('blobs').delete(m.id); }
  }),
  wipe: () => tx<void>(['media', 'blobs'], 'readwrite', s => { s('media').clear(); s('blobs').clear(); }),
};

type Pic = { src: CanvasImageSource; w: number; h: number; close: () => void };
async function decode(f: Blob): Promise<Pic> {
  try { const b = await createImageBitmap(f, { imageOrientation: 'from-image' }); return { src: b, w: b.width, h: b.height, close: () => b.close() }; }
  catch {
    const url = URL.createObjectURL(f), i = new Image();
    i.src = url;
    try { await i.decode(); } catch { URL.revokeObjectURL(url); throw new Error('この写真は読み込めませんでした。'); }
    return { src: i, w: i.naturalWidth, h: i.naturalHeight, close: () => URL.revokeObjectURL(url) };
  }
}
function draw(p: Pic, max: number, square: boolean, q: number): Promise<Blob> {
  const c = document.createElement('canvas'), k = Math.min(1, max / (square ? Math.min(p.w, p.h) : Math.max(p.w, p.h)));
  const w = Math.max(1, Math.round(p.w * k)), h = Math.max(1, Math.round(p.h * k));
  c.width = square ? Math.min(w, h) : w; c.height = square ? Math.min(w, h) : h;
  c.getContext('2d')!.drawImage(p.src, (c.width - w) / 2, (c.height - h) / 2, w, h);
  return new Promise((ok, ng) => c.toBlob(b => { c.width = c.height = 0; if (b) ok(b); else ng(new Error('写真を保存できませんでした。')); }, 'image/jpeg', q));
}
/** 動画の最初のほうの1コマを縮小画像にする。作れなくても動画自体は保存する */
async function videoThumb(f: Blob): Promise<Blob | null> {
  const v = document.createElement('video'), url = URL.createObjectURL(f);
  const wait = (e: string) => new Promise<void>((ok, ng) => { v.addEventListener(e, () => ok(), { once: true }); v.addEventListener('error', () => ng(new Error()), { once: true }); setTimeout(() => ng(new Error()), 6000); });
  try {
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url; v.load();
    await wait('loadeddata');
    if (v.duration > 0.3) { const s = wait('seeked'); v.currentTime = 0.2; await s; }
    return await draw({ src: v, w: v.videoWidth, h: v.videoHeight, close: () => {} }, 240, true, 0.8);
  } catch { return null; } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}
/** 撮影時刻と場所。写真に残っていなければファイルの日時を使う */
async function meta(f: File): Promise<{ t: number; lat?: number; lng?: number }> {
  if (f.type.startsWith('image/')) try {
    const { parse } = (await import('exifr/dist/lite.esm.mjs')).default;
    const x = await parse(f, { pick: ['DateTimeOriginal', 'GPSLatitude', 'GPSLatitudeRef', 'GPSLongitude', 'GPSLongitudeRef'] });
    if (x) return { t: x.DateTimeOriginal instanceof Date ? +x.DateTimeOriginal : f.lastModified || Date.now(), lat: x.latitude, lng: x.longitude };
  } catch { /* 情報がない写真 */ }
  return { t: f.lastModified || Date.now() };
}
export interface Place { walkId: string; start: number; end: number; pts: TrackPoint[]; here?: { lat: number; lng: number } | null }

/** 撮影時刻から、歩いた経路上の位置を求める */
export function placeByTime(t: number, pts: TrackPoint[]): { lat: number; lng: number } | null {
  if (!pts.length || t < pts[0][2] - 5 * 60_000 || t > pts[pts.length - 1][2] + 5 * 60_000) return null;
  let b = pts[0];
  for (const p of pts) if (Math.abs(p[2] - t) < Math.abs(b[2] - t)) b = p;
  return { lat: b[0], lng: b[1] };
}
export async function importMedia(f: File, at: Place): Promise<Media> {
  const video = f.type.startsWith('video/') || (!f.type && /\.(mp4|mov|webm|m4v)$/i.test(f.name));
  if (!video && !f.type.startsWith('image/') && !/\.(jpe?g|png|heic|webp)$/i.test(f.name)) throw new Error(`「${f.name}」は写真でも動画でもないため、追加できません。`);
  if (video && f.size > MAX_VIDEO) throw new Error('1本300MBまでの動画を追加できます。短くしてからお試しください。');
  const m = await meta(f);
  let pos = m.lat != null && m.lng != null && at.pts.some(p => distanceM(p[0], p[1], m.lat!, m.lng!) < 1000) ? { lat: m.lat, lng: m.lng } : placeByTime(m.t, at.pts);
  // 記録中にその場で撮ったものは、今いる場所に置く
  if (!pos && at.here && m.t >= at.start - 60_000) pos = at.here;
  let body: Blob = f, thumb: Blob | null;
  if (video) thumb = await videoThumb(f);
  else {
    const p = await decode(f);
    try { body = await draw(p, 2048, false, 0.86); thumb = await draw(p, 240, true, 0.8); } finally { p.close(); }
  }
  const rec: Media = { id: uid(), walkId: at.walkId, kind: video ? 'video' : 'photo', t: m.t, lat: pos?.lat ?? null, lng: pos?.lng ?? null, caption: '', mime: video ? f.type || 'video/mp4' : 'image/jpeg', size: body.size, thumb, updatedAt: Date.now() };
  await mediaRepo.put(rec, body);
  return rec;
}

const urls = new Map<string, string>();
/** 縮小画像のURL。同じものを使い回す */
export function thumbUrl(m: Media): string | null {
  if (!m.thumb) return null;
  let u = urls.get(m.id);
  if (!u) urls.set(m.id, u = URL.createObjectURL(m.thumb));
  return u;
}
export const extOf = (m: Media) => m.kind === 'photo' ? 'jpg' : /quicktime/.test(m.mime) ? 'mov' : /webm/.test(m.mime) ? 'webm' : 'mp4';
