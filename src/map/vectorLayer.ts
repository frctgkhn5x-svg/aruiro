import L from 'leaflet';
import { MaplibreGL } from '@maplibre/maplibre-gl-leaflet';
import 'maplibre-gl/dist/maplibre-gl.css';
import { PALETTES, VECTOR_ATTRIBUTION, vectorStyle, type VectorKind } from './vectorStyle';

type Gl = import('maplibre-gl').Map;
type GlLayer = { _map: L.Map | null; getMaplibreMap(): Gl; addTo(m: L.Map): void; remove(): void };
const Base = MaplibreGL as unknown as { new(o: object): GlLayer; prototype: { _transitionEnd(e: unknown): void } };

/** 地図を切り替えた直後に、外したレイヤーの後処理が動いてエラーになるのを防ぐ */
const original = Base.prototype._transitionEnd;
Base.prototype._transitionEnd = function (this: GlLayer, e: unknown) {
  // 元の処理は1フレーム後に動くため、その間に外されていたら何もしない
  const raf = L.Util.requestAnimFrame;
  L.Util.requestAnimFrame = ((fn: () => void, ctx: unknown) => raf.call(L.Util, () => { if (this._map && this.getMaplibreMap()) fn.call(ctx); })) as typeof raf;
  try { original.call(this, e); } finally { L.Util.requestAnimFrame = raf; }
};

/** 自作デザインの地図を加える。12秒たっても読めなければ onFail を呼ぶ */
export function addVector(map: L.Map, kind: VectorKind, dark: boolean, onFail: () => void): () => void {
  const layer = new Base({
    style: vectorStyle(kind, dark), attributionControl: { customAttribution: VECTOR_ATTRIBUTION }, padding: 0.1,
    localIdeographFontFamily: PALETTES[kind][dark ? 'dark' : 'light'].font, fadeDuration: 150, maxTileCacheSize: 60, pitchWithRotate: false,
  });
  layer.addTo(map);
  let ok = false;
  const gl = layer.getMaplibreMap();
  gl.on('sourcedata', e => { if (e.sourceId === 'omt' && e.tile) ok = true; });
  const t = setTimeout(() => { if (!ok) onFail(); }, 12_000);
  return () => { clearTimeout(t); layer.remove(); };
}
