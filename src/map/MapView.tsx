import { useEffect, useRef, type ReactNode } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { BASEMAPS, isVector, PaintLayer } from './layers';
import { makePainter } from '../core/color';
import { boundsOf, toSegments } from '../core/geo';
import type { PaintIndex } from '../core/paint';
import type { BaseMap, Media, PaintTheme, TrackPoint } from '../core/types';
import { thumbUrl } from '../data/media';
import { walkerSvg } from '../ui/Walker';
import { tracker } from '../tracking/tracker';

export interface MapViewProps {
  base: BaseMap; dark: boolean; theme: PaintTheme;
  /** これまでの塗りつぶし。null なら表示しない */
  index: PaintIndex | null;
  /** 今回・選択中の散歩の塗りつぶし */
  focus?: { index: PaintIndex | null; pts: TrackPoint[] } | null;
  /** 記録中の散歩を描く */
  live?: boolean;
  routes?: TrackPoint[][];
  /** 塗りが道の上にないとき。線をテーマの色で、縮小しても表示する */
  thin?: boolean;
  here?: { lat: number; lng: number; acc?: number | null } | null;
  follow?: boolean;
  onUserMove?: () => void;
  /** 自作デザインの地図を読み込めず、国土地理院の地図に替えたとき */
  onBaseFail?: () => void;
  /** 地図に置く写真・動画 */
  pics?: Media[];
  onPics?: (ids: string[]) => void;
  onTap?: (lat: number, lng: number) => void;
  /** 値が変わったときに、この範囲へ移動する */
  fit?: { key: string; box: [[number, number], [number, number]] } | null;
  /** 上下に重なる部品の高さ(範囲を合わせるときの余白) */
  pad?: [top: number, bottom: number];
  interactive?: boolean;
  /** 非表示→表示に切り替わったときに大きさを測り直す */
  visible?: boolean;
  label: string;
  children?: ReactNode;
}
const JAPAN: L.LatLngExpression = [36.2, 137.5];
let lastView: { c: L.LatLng; z: number } | null = null;

export default function MapView(p: MapViewProps) {
  const el = useRef<HTMLDivElement>(null);
  const m = useRef<{ map: L.Map; past: PaintLayer; now: PaintLayer; lines: L.LayerGroup; focusLines: L.LayerGroup; liveLine: L.LayerGroup; me: L.LayerGroup; pics: L.LayerGroup; auto: boolean } | null>(null);
  const cb = useRef(p); cb.current = p;
  const interactive = p.interactive !== false;

  useEffect(() => {
    const map = L.map(el.current!, {
      zoomControl: false, attributionControl: false, minZoom: 5, maxZoom: 19,
      dragging: interactive, touchZoom: interactive, doubleClickZoom: interactive, scrollWheelZoom: interactive, boxZoom: interactive, keyboard: interactive,
      zoomSnap: interactive ? 0.5 : 0.25, preferCanvas: true, maxBoundsViscosity: 1,
    }).setView(interactive && lastView ? lastView.c : JAPAN, interactive && lastView ? lastView.z : 5);
    L.control.attribution({ prefix: false, position: 'bottomleft' }).addTo(map);
    ['past', 'now'].forEach((n, i) => { const e = map.createPane(n); e.style.zIndex = String(300 + i * 10); e.style.pointerEvents = 'none'; });
    const past = new PaintLayer('past').addTo(map), now = new PaintLayer('now').addTo(map);
    m.current = { map, past, now, lines: L.layerGroup().addTo(map), focusLines: L.layerGroup().addTo(map), liveLine: L.layerGroup().addTo(map), me: L.layerGroup().addTo(map), pics: L.layerGroup().addTo(map), auto: false };
    const user = () => cb.current.onUserMove?.();
    map.on('dragstart', user);
    map.on('click', e => cb.current.onTap?.(e.latlng.lat, e.latlng.lng));
    if (interactive) map.on('moveend', () => { lastView = { c: map.getCenter(), z: map.getZoom() }; });
    // 縮小すると線で塗りが隠れるため、ルート線は拡大時だけ表示する
    map.on('zoomend', () => { const g = m.current?.lines; if (g) { if (map.getZoom() < 14 && !cb.current.thin) g.remove(); else g.addTo(map); } });
    const ro = new ResizeObserver(() => { if (el.current?.clientWidth) map.invalidateSize({ animate: false }); });
    ro.observe(el.current!);
    return () => { ro.disconnect(); map.remove(); m.current = null; };
  }, [interactive]);

  // 背景地図
  useEffect(() => {
    const { map } = m.current!, base = p.base;
    let off = () => {}, gone = false;
    const raster = (k: keyof typeof BASEMAPS) => {
      const b = BASEMAPS[k];
      const t = L.tileLayer(b.url, { minZoom: b.min, maxNativeZoom: b.native, maxZoom: 19, attribution: b.attribution, crossOrigin: true, detectRetina: false, className: p.dark && b.invert ? 'tile-dark' : '' }).addTo(map);
      off = () => { t.remove(); };
    };
    if (!isVector(base)) raster(base);
    else {
      // 自作デザインの地図は部品が大きいので、選ばれたときだけ読み込む。使えなければ国土地理院の地図に替える
      const fail = () => { if (gone) return; off(); raster('pale'); if (interactive) cb.current.onBaseFail?.(); };
      import('./vectorLayer').then(v => { if (!gone) off = v.addVector(map, base, p.dark, fail); }).catch(fail);
    }
    return () => { gone = true; off(); };
  }, [p.base, p.dark, interactive]);

  // 塗りつぶし
  useEffect(() => { m.current!.past.setData(p.index, makePainter(p.theme, p.dark)); }, [p.index, p.theme, p.dark, interactive]);
  useEffect(() => {
    const { map } = m.current!;
    map.getPane('past')!.style.opacity = String(p.theme.opacity / 100);
    map.getPane('now')!.style.opacity = String(Math.min(1, p.theme.opacity / 100 + 0.15));
  }, [p.theme.opacity, interactive]);
  useEffect(() => {
    const { now } = m.current!, col = () => p.theme.currentColor;
    if (!p.live) { now.setData(p.focus?.index ?? null, col); return; }
    now.setData(tracker.paint, col);
    return tracker.onPaint(box => { if (box) now.invalidate(box); else now.setData(tracker.paint, col); });
  }, [p.live, p.focus?.index, p.theme.currentColor, interactive]);

  // ルートの線
  useEffect(() => {
    const g = m.current!.lines; g.clearLayers();
    for (const pts of p.routes ?? []) p.thin ? drawRoute(g, pts, p.theme.color, 2.5, 0.75, false) : drawRoute(g, pts, p.dark ? '#e8eceb' : '#4a2c3d', 1, 0.45, false);
    if (p.thin) g.addTo(m.current!.map);
  }, [p.routes, p.thin, p.theme.color, p.dark, interactive]);
  useEffect(() => {
    const g = m.current!.focusLines; g.clearLayers();
    if (p.focus) drawRoute(g, p.focus.pts, p.dark ? '#fff' : '#4a2c3d', 3, 0.9, true);
  }, [p.focus, p.dark, interactive]);
  useEffect(() => {
    const g = m.current!.liveLine;
    if (!p.live) { g.clearLayers(); return; }
    let rev = -1;
    const up = () => {
      if (tracker.view.rev === rev) return;
      rev = tracker.view.rev; g.clearLayers();
      drawRoute(g, tracker.pts, p.dark ? '#fff' : '#4a2c3d', 3, 0.9, false);
    };
    up();
    const off = tracker.subscribe(up);
    return () => { off(); g.clearLayers(); };
  }, [p.live, p.dark, interactive]);

  // 写真・動画。重なるものは1つにまとめて枚数を出す
  useEffect(() => {
    const { map, pics } = m.current!;
    const put = () => {
      pics.clearLayers();
      const groups: { x: number; y: number; ms: Media[] }[] = [];
      for (const x of p.pics ?? []) {
        if (x.lat == null || x.lng == null) continue;
        const q = map.project([x.lat, x.lng], map.getZoom()), g = groups.find(o => Math.abs(o.x - q.x) < 44 && Math.abs(o.y - q.y) < 44);
        if (g) g.ms.push(x); else groups.push({ x: q.x, y: q.y, ms: [x] });
      }
      for (const { ms } of groups) {
        const a = ms[0], u = thumbUrl(a), e = document.createElement('div');
        if (u) { const i = new Image(); i.src = u; i.alt = ''; e.append(i); }
        if (a.kind === 'video') e.insertAdjacentHTML('beforeend', '<i>▶</i>');
        if (ms.length > 1) { const b = document.createElement('b'); b.textContent = String(ms.length); e.append(b); }
        L.marker([a.lat!, a.lng!], { icon: L.divIcon({ className: 'pic', html: e, iconSize: [46, 46], iconAnchor: [23, 52] }), title: `写真・動画 ${ms.length}件`, keyboard: true, interactive })
          .on('click', () => cb.current.onPics?.(ms.map(o => o.id))).addTo(pics);
      }
    };
    put(); map.on('zoomend', put);
    return () => { map.off('zoomend', put); };
  }, [p.pics, interactive]);

  // 現在地
  useEffect(() => {
    const { me, map } = m.current!; me.clearLayers();
    if (!p.here) return;
    const at: L.LatLngExpression = [p.here.lat, p.here.lng];
    if (p.here.acc && p.here.acc > 8) L.circle(at, { radius: p.here.acc, stroke: false, fillColor: '#1c7df2', fillOpacity: 0.12, interactive: false }).addTo(me);
    L.marker(at, { icon: L.divIcon({ className: 'me-pet', html: walkerSvg(p.theme.color, p.live ? 'walk' : 'happy', 46), iconSize: [46, 46], iconAnchor: [23, 43] }), interactive: false, keyboard: false }).addTo(me);
    if (p.follow && p.visible !== false) {
      if (map.getZoom() < 15) map.setView(at, 17); else map.panTo(at, { animate: true, duration: 0.6 });
    }
  }, [p.here?.lat, p.here?.lng, p.here?.acc, p.follow, p.visible, p.theme.color, p.live, interactive]);

  useEffect(() => { if (p.visible) requestAnimationFrame(() => m.current?.map.invalidateSize({ animate: false })); }, [p.visible]);
  useEffect(() => {
    if (!p.fit || p.visible === false) return;
    const [t, b] = p.pad ?? [24, 24], fit = p.fit;
    const go = () => {
      const x = m.current; if (!x || !el.current?.clientWidth) return;
      x.map.invalidateSize({ animate: false });
      x.map.fitBounds(fit.box, { paddingTopLeft: [24, t], paddingBottomRight: [24, b], maxZoom: 17, animate: false });
    };
    const id = requestAnimationFrame(go);
    return () => cancelAnimationFrame(id);
  }, [p.fit?.key, p.visible, interactive]);

  return <div className="map-wrap"><div ref={el} className="map" role="application" aria-label={p.label} />{p.children}</div>;
}

function drawRoute(g: L.LayerGroup, pts: TrackPoint[], color: string, weight: number, opacity: number, ends: boolean) {
  for (const s of toSegments(pts)) {
    if (s.line.length < 2) continue;
    L.polyline(s.line, { color, weight, opacity: s.gap ? opacity * 0.6 : opacity, dashArray: s.gap ? '2 7' : undefined, lineJoin: 'round', interactive: false, smoothFactor: 1.2 }).addTo(g);
  }
  if (ends && pts.length) {
    const dot = (p: TrackPoint, fill: string) => L.circleMarker([p[0], p[1]], { radius: 6, color: '#fff', weight: 2.5, fillColor: fill, fillOpacity: 1, interactive: false }).addTo(g);
    dot(pts[0], '#2fb380'); dot(pts[pts.length - 1], '#e0507a');
  }
}
export const fitOf = (key: string, pts: TrackPoint[]) => { const box = boundsOf(pts); return box ? { key, box } : null; };
