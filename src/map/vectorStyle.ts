import type { StyleSpecification, LayerSpecification, ExpressionSpecification } from 'maplibre-gl';

export type VectorKind = 'pastel' | 'chic';
interface Palette {
  land: string; town: string; wood: string; grass: string; sand: string; water: string; waterText: string;
  building: string; buildingLine: string; school: string; hospital: string;
  road: string; casing: string; major: string; majorCasing: string; motorway: string; motorwayCasing: string; path: string; rail: string; railDash: string;
  border: string; text: string; sub: string; halo: string; font: string;
  poi: [food: string, green: string, shop: string, other: string];
}
/** 自作の配色。塗りつぶしの色が主役になるように、地図は淡くまとめる */
export const PALETTES: Record<VectorKind, { light: Palette; dark: Palette }> = {
  pastel: {
    light: {
      land: '#fff9f1', town: '#fff3ee', wood: '#c3ebcd', grass: '#d8f3cf', sand: '#ffeec2', water: '#b5e3fa', waterText: '#4b8fb5',
      building: '#f9e4ec', buildingLine: '#f0cfdc', school: '#ffeccb', hospital: '#ffdbe0',
      road: '#ffffff', casing: '#f1dce5', major: '#ffeaa6', majorCasing: '#f3d27e', motorway: '#ffc9b3', motorwayCasing: '#f4a98c', path: '#f3cbb6', rail: '#c8b3e0', railDash: '#ffffff',
      border: '#e0a9c4', text: '#6b4559', sub: '#94697f', halo: '#fffaf6', font: '"Hiragino Maru Gothic ProN","Hiragino Sans","Noto Sans JP",sans-serif',
      poi: ['#ff9b6b', '#5fc584', '#f47fae', '#a98be0'],
    },
    dark: {
      land: '#2b2233', town: '#30263a', wood: '#2a4a42', grass: '#305045', sand: '#4d4434', water: '#2c4b70', waterText: '#93c3ea',
      building: '#3b2e47', buildingLine: '#4a3a58', school: '#46392f', hospital: '#4b2f3b',
      road: '#51415f', casing: '#251d2d', major: '#76603f', majorCasing: '#2b2233', motorway: '#8a5448', motorwayCasing: '#2b2233', path: '#6a5164', rail: '#7d689b', railDash: '#2b2233',
      border: '#8f5f7c', text: '#f5e2ec', sub: '#c8a9ba', halo: '#2b2233', font: '"Hiragino Maru Gothic ProN","Hiragino Sans","Noto Sans JP",sans-serif',
      poi: ['#ffab84', '#7fd6a0', '#ff9dc2', '#c0a8f0'],
    },
  },
  chic: {
    light: {
      land: '#f5f4f1', town: '#f2f0ec', wood: '#e1e6dc', grass: '#e7ebe2', sand: '#efebdf', water: '#cfd9de', waterText: '#7a8d96',
      building: '#eae7e2', buildingLine: '#dfdbd4', school: '#efece6', hospital: '#f0e9e6',
      road: '#ffffff', casing: '#e5e1db', major: '#ffffff', majorCasing: '#d6d1c9', motorway: '#e9dfcd', motorwayCasing: '#cfc3ac', path: '#dcd7cf', rail: '#bcb8b1', railDash: '#f5f4f1',
      border: '#b5afa6', text: '#4a4844', sub: '#8b877f', halo: '#f8f7f5', font: '"Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif',
      poi: ['#b0a08c', '#97a68c', '#a8a29a', '#a8a29a'],
    },
    dark: {
      land: '#1b1f24', town: '#1e2227', wood: '#1f2a26', grass: '#223029', sand: '#2a2925', water: '#122534', waterText: '#6d8da3',
      building: '#252a30', buildingLine: '#2f353c', school: '#22272d', hospital: '#29262a',
      road: '#3a4149', casing: '#15181c', major: '#525b66', majorCasing: '#15181c', motorway: '#70654f', motorwayCasing: '#15181c', path: '#353b43', rail: '#59626c', railDash: '#1b1f24',
      border: '#66707b', text: '#d5dae0', sub: '#929aa4', halo: '#1b1f24', font: '"Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif',
      poi: ['#a39380', '#7f927a', '#8b939d', '#8b939d'],
    },
  },
};
export const VECTOR_ATTRIBUTION = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

type E = ExpressionSpecification;
const cls = (...v: string[]): E => ['in', ['get', 'class'], ['literal', v]];
const all = (...e: E[]): E => ['all', ...e] as E;
const line: E = ['==', ['geometry-type'], 'LineString'];
const ground: E = ['!=', ['get', 'brunnel'], 'tunnel'];
const name: E = ['coalesce', ['get', 'name:ja'], ['get', 'name']];
/** ズームに応じた太さ(指数的に太くなる) */
const w = (...s: number[]): E => ['interpolate', ['exponential', 1.6], ['zoom'], ...s] as unknown as E;

export function vectorStyle(kind: VectorKind, dark: boolean): StyleSpecification {
  const p = PALETTES[kind][dark ? 'dark' : 'light'], cute = kind === 'pastel';
  const R = ['Noto Sans Regular'], B = ['Noto Sans Bold'];
  const S = { source: 'omt' } as const;
  const fill = (id: string, layer: string, filter: E | null, color: string, minzoom = 0, extra: object = {}): LayerSpecification =>
    ({ id, type: 'fill', ...S, 'source-layer': layer, minzoom, ...(filter ? { filter } : {}), paint: { 'fill-color': color, ...extra } }) as LayerSpecification;
  const road = (id: string, filter: E, color: string, width: E, minzoom: number, extra: object = {}): LayerSpecification =>
    ({ id, type: 'line', ...S, 'source-layer': 'transportation', minzoom, filter: all(line, filter), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width, ...extra } }) as LayerSpecification;
  const label = (id: string, layer: string, filter: E | null, minzoom: number, layout: object, color: string, extra: object = {}): LayerSpecification =>
    ({ id, type: 'symbol', ...S, 'source-layer': layer, minzoom, ...(filter ? { filter } : {}), layout: { 'text-field': name, 'text-font': R, 'text-max-width': 8, 'text-padding': 6, ...layout }, paint: { 'text-color': color, 'text-halo-color': p.halo, 'text-halo-width': 1.6, ...extra } }) as LayerSpecification;

  const small = cls('minor', 'service'), mid = cls('tertiary', 'secondary'), big = cls('primary', 'trunk'), mw = cls('motorway');
  const wSmall = w(13, 0.8, 15, 3, 18, 15), wMid = w(10, 0.8, 14, 4, 18, 22), wBig = w(8, 0.9, 13, 4, 18, 26), wMw = w(6, 0.9, 12, 4, 18, 26);
  const more = (e: E, px: number): E => { const a = [...(e as unknown as (number | unknown)[])]; for (let i = 4; i < a.length; i += 2) a[i] = (a[i] as number) + px; return a as unknown as E; };
  const c = cute ? 2 : 1.4;
  const poiColor: E = ['match', ['get', 'class'], ['restaurant', 'cafe', 'fast_food', 'bakery', 'bar', 'beer', 'ice_cream'], p.poi[0], ['park', 'garden', 'playground', 'zoo', 'campsite'], p.poi[1], ['shop', 'grocery', 'clothing_store', 'alcohol_shop'], p.poi[2], p.poi[3]] as unknown as E;

  return {
    version: 8,
    sources: { omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: VECTOR_ATTRIBUTION } },
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': p.land } },
      fill('town', 'landuse', cls('residential', 'commercial', 'retail', 'neighbourhood', 'suburb'), p.town),
      fill('sand', 'landcover', cls('sand'), p.sand),
      fill('wood', 'landcover', cls('wood', 'forest'), p.wood, 0, { 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0.6, 12, 0.9] }),
      fill('grass', 'landcover', cls('grass', 'farmland', 'wetland'), p.grass, 0, { 'fill-opacity': 0.75 }),
      fill('park', 'park', null, p.grass, 9, { 'fill-opacity': 0.55 }),
      fill('school', 'landuse', cls('school', 'university', 'kindergarten', 'college', 'library'), p.school, 12),
      fill('hospital', 'landuse', cls('hospital'), p.hospital, 12),
      fill('pitch', 'landuse', cls('pitch', 'playground', 'stadium', 'track', 'cemetery'), p.grass, 13),
      fill('water', 'water', ground, p.water),
      { id: 'waterway', type: 'line', ...S, 'source-layer': 'waterway', minzoom: 9, filter: ground, layout: { 'line-cap': 'round' }, paint: { 'line-color': p.water, 'line-width': w(9, 0.8, 14, 3, 18, 12) } },
      fill('building', 'building', null, p.building, 14, { 'fill-outline-color': p.buildingLine, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, 1] }),
      road('tunnel', all(cls('motorway', 'primary', 'trunk', 'secondary', 'tertiary', 'minor'), ['==', ['get', 'brunnel'], 'tunnel']), p.casing, wSmall, 13, { 'line-dasharray': [1, 1.6] }),
      road('path', all(cls('path', 'track'), ground), p.path, w(14, 1, 18, cute ? 5 : 3), 14, { 'line-dasharray': cute ? [0.1, 1.9] : [2, 1.6] }),
      road('small-c', all(small, ground), p.casing, more(wSmall, c), 14),
      road('mid-c', all(mid, ground), p.casing, more(wMid, c), 11),
      road('big-c', all(big, ground), p.majorCasing, more(wBig, c), 9),
      road('mw-c', all(mw, ground), p.motorwayCasing, more(wMw, c), 7),
      road('small', all(small, ground), p.road, wSmall, 12.5),
      road('mid', all(mid, ground), p.road, wMid, 9),
      road('big', all(big, ground), p.major, wBig, 7),
      road('mw', all(mw, ground), p.motorway, wMw, 5),
      road('rail', all(cls('rail', 'transit'), ground), p.rail, w(10, 0.8, 14, 2.4, 18, 6), 9),
      road('rail-d', all(cls('rail', 'transit'), ground), p.railDash, w(13, 0.6, 14, 1.2, 18, 3.4), 13, { 'line-dasharray': [3, 3] }),
      { id: 'border', type: 'line', ...S, 'source-layer': 'boundary', filter: all(['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]), paint: { 'line-color': p.border, 'line-width': w(3, 0.6, 12, 1.8), 'line-dasharray': [3, 2.4], 'line-opacity': 0.8 } },

      label('river-name', 'waterway', null, 13, { 'symbol-placement': 'line', 'text-size': 12, 'text-letter-spacing': 0.15 }, p.waterText, { 'text-halo-color': p.water }),
      label('water-name', 'water_name', ['==', ['geometry-type'], 'Point'], 5, { 'text-size': 13, 'text-letter-spacing': 0.2 }, p.waterText, { 'text-halo-color': p.water }),
      label('road-name', 'transportation_name', cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor'), 14, { 'symbol-placement': 'line', 'text-size': 11.5, 'symbol-spacing': 320 }, p.sub),
      ...(cute ? [{ id: 'poi-dot', type: 'circle', ...S, 'source-layer': 'poi', minzoom: 15.5, filter: all(['has', 'name'], ['<=', ['get', 'rank'], 20], ['!', cls('bus', 'railway')]), paint: { 'circle-color': poiColor, 'circle-radius': 4.5, 'circle-stroke-color': p.halo, 'circle-stroke-width': 2 } } as LayerSpecification] : []),
      label('poi', 'poi', all(['<=', ['get', 'rank'], cute ? 20 : 8], ['!', cls('bus', 'railway')]), 15.5, { 'text-size': 11.5, 'text-anchor': cute ? 'top' : 'center', 'text-offset': cute ? [0, 0.7] : [0, 0] }, cute ? p.text : p.sub),
      { id: 'station-dot', type: 'circle', ...S, 'source-layer': 'poi', minzoom: 13, filter: cls('railway'), paint: { 'circle-color': cute ? p.poi[3] : p.text, 'circle-radius': cute ? 6 : 3.5, 'circle-stroke-color': p.halo, 'circle-stroke-width': 2.5 } },
      label('station', 'poi', cls('railway'), 13, { 'text-font': B, 'text-size': 13, 'text-anchor': 'top', 'text-offset': [0, 0.8] }, p.text),
      label('quarter', 'place', cls('suburb', 'quarter', 'neighbourhood', 'hamlet', 'island'), 12, { 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 16, 14] }, p.sub),
      label('town-name', 'place', cls('town', 'village'), 8, { 'text-font': B, 'text-size': ['interpolate', ['linear'], ['zoom'], 8, 11, 14, 17] }, p.text),
      label('city', 'place', cls('city'), 4, { 'text-font': B, 'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11, 12, 20] }, p.text),
      label('state', 'place', cls('state', 'province'), 5, { 'text-size': 12, 'text-letter-spacing': 0.15 }, p.sub, { 'text-opacity': ['step', ['zoom'], 1, 9, 0] }),
      label('country', 'place', cls('country'), 1, { 'text-font': B, 'text-size': 14 }, p.text, { 'text-opacity': ['step', ['zoom'], 1, 6, 0] }),
    ],
  };
}
