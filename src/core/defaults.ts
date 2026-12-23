import type { PaintTheme, Settings } from './types';

export const BASIC_COLORS: [string, string][] = [
  ['赤', '#e5383b'], ['朱', '#f4622a'], ['橙', '#f79321'], ['黄', '#f5c518'], ['黄緑', '#8bc926'], ['緑', '#2ba84a'],
  ['青緑', '#12a594'], ['水色', '#22a7e0'], ['青', '#2f7df6'], ['藍', '#3f51c7'], ['紫', '#8a4fd8'], ['赤紫', '#c13fb0'],
  ['ピンク', '#f0619a'], ['桜', '#f7a8c0'], ['茶', '#9a6a43'], ['灰', '#6b7780'],
];

export const theme = (id: string, name: string, o: Partial<PaintTheme> = {}): PaintTheme => ({
  id, name, mode: 'count', color: '#2f7df6', intensity: 50, opacity: 70, currentColor: '#f4622a',
  countCustom: false, countFrom: '#b9d6ff', countTo: '#1148ad', countMax: 6, periods: [], periodBasis: 'last', ...o,
});
export const PRESETS: PaintTheme[] = [
  theme('blue', '青のグラデーション'),
  theme('leaf', '若葉', { color: '#2ba84a', currentColor: '#e5383b' }),
  theme('sakura', '桜', { color: '#f0619a', currentColor: '#3f51c7' }),
  theme('sunset', '夕焼け', { countCustom: true, countFrom: '#fbc343', countTo: '#c4213c', currentColor: '#3f51c7', opacity: 72 }),
  theme('violet', '紫一色', { mode: 'single', color: '#8a4fd8', currentColor: '#f79321' }),
];
export const DEFAULTS: Settings = {
  profile: { weight: 60, age: 30, height: 165, sex: 'none', pace: 'auto', method: 'mets' },
  gps: { interval: 2, maxAccuracy: 35, maxSpeed: 12, minMove: 5, bridgeGaps: true, keepAwake: true },
  theme: PRESETS[0], savedThemes: [], baseMap: 'pale', showPaint: true, showRoutes: false, brush: 12,
  appearance: 'auto', weekStart: 1, consent: false,
};
