import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import type { TrackPoint } from '../core/types';
import { decodePref, K, RoadBuilder, tilesOf, type PrefFile, type Roads, type Town } from '../core/towns';
import { tx } from './db';

export interface TownRoads extends Roads { code: string; name: string; pref: string; at: number }
type Pref = PrefFile & { id: string; box: [number, number, number, number] };
let japan: Promise<Pref[]> | null = null;
const decoded = new Map<string, Town[]>();
/** 全国の境界(約1.4MB)は、この機能を使うときに1回だけ読み込む */
const load = () => japan ??= fetch(new URL('./towns/japan.json', document.baseURI)).then(r => r.ok ? r.json() as Promise<Pref[]> : Promise.reject(new Error())).catch(() => {
  japan = null;
  throw new Error('市区町村のデータを読み込めませんでした。通信できる場所でもう一度お試しください。');
});
/** 経路の近くにある都道府県の市区町村だけを取り出す */
export async function townsNear(pts: TrackPoint[]): Promise<Town[]> {
  const all = await load(), hit = new Set<Pref>();
  for (let i = 0; i < pts.length; i += 20) for (const p of all) {
    const x = pts[i][1] * K, y = pts[i][0] * K;
    if (x >= p.box[0] && x <= p.box[2] && y >= p.box[1] && y <= p.box[3]) hit.add(p);
  }
  return [...hit].flatMap(p => { if (!decoded.has(p.id)) decoded.set(p.id, decodePref(p)); return decoded.get(p.id)!; });
}

export const townRepo = {
  all: () => tx<TownRoads[]>(['towns'], 'readonly', s => s('towns').getAll()),
  put: (t: TownRoads) => tx<void>(['towns'], 'readwrite', s => { s('towns').put(t); }),
};
/** 数える道路。高速道路・歩道だけの線・私道や駐車場の通路は除く */
const ROADS = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'minor']);
const LIMIT = 50 * 1024 * 1024;

/** 市区町村の道路をOpenStreetMapのデータから集める。配布元の決まりに合わせ、同時に4件まで・合計50MBまでにする */
export async function fetchRoads(t: Town, onProgress: (done: number, all: number) => void, signal: AbortSignal): Promise<TownRoads> {
  const tiles = tilesOf(t), stop = () => { if (signal.aborted) throw new DOMException('中止', 'AbortError'); };
  if (tiles.length > 3000) throw new Error('範囲が広すぎるため、この市区町村は調べられません。');
  const offline = new Error('道路のデータを読み込めませんでした。通信できる場所でもう一度お試しください。');
  const meta = await fetch('https://tiles.openfreemap.org/planet', { signal }).then(r => r.ok ? r.json() : Promise.reject(offline)).catch(() => { stop(); throw offline; }) as { tiles: string[] };
  const b = new RoadBuilder();
  let next = 0, done = 0, bytes = 0;
  const get = async (url: string): Promise<ArrayBuffer | null> => {
    for (let i = 0; ; i++) {
      stop();
      try {
        const r = await fetch(url, { signal });
        if (r.status === 404 || r.status === 204) return null;
        if (!r.ok) throw offline;
        return await r.arrayBuffer();
      } catch { stop(); if (i >= 2) throw offline; await new Promise(k => setTimeout(k, 800 * (i + 1))); }
    }
  };
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < tiles.length) {
      const k = tiles[next++], buf = await get(meta.tiles[0].replace('{z}', '14').replace('{x}', String(k.x)).replace('{y}', String(k.y)) + '?roads');
      if (buf?.byteLength) {
        bytes += buf.byteLength;
        if (bytes > LIMIT) throw new Error('道路のデータが多すぎるため、この市区町村は調べられません。');
        const l = new VectorTile(new PbfReader(buf) as never).layers.transportation;
        for (let i = 0; l && i < l.length; i++) {
          const f = l.feature(i);
          if (f.type === 2 && ROADS.has(String(f.properties.class))) for (const line of f.loadGeometry()) b.add(line, k, l.extent, t);
        }
      }
      onProgress(++done, tiles.length);
    }
  }));
  const r: TownRoads = { ...b.done(), code: t.code, name: t.name, pref: t.pref, at: Date.now() };
  if (!r.total) throw new Error('この市区町村の道路データが見つかりませんでした。');
  await townRepo.put(r);
  return r;
}
