import { mix, parseHex, toHex, type RGB } from '../core/color';

export type Mood = 'happy' | 'joy' | 'sleep' | 'walk' | 'oops';
const lum = (c: RGB) => { const f = c.map(v => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };

/** 塗りつぶしの色に染まる丸の中を、人が歩いているマーク。明るい色でも白い人が見えるように少し濃くする */
export function walkerSvg(color: string, mood: Mood, size: number): string {
  let c = parseHex(color) ?? [47, 125, 246];
  for (let i = 0; i < 12 && lum(c) > 0.33; i++) c = mix(c, [90, 30, 70], 0.09);
  const bg = toHex(c), pale = toHex(mix(c, [255, 255, 255], 0.35)), still = mood === 'sleep' || mood === 'oops';
  const limbs = still
    ? '<path d="M53 63L51 96M61 63L65 96"/><path d="M53 45L43 66M61 45L73 66"/>'
    : `<g class="leg-b"><path d="M57 65L49 81 35 91"/></g><g class="leg-a"><path d="M57 65L70 78 73 96"/></g><g class="arm-b"><path d="M60 45L45 51 39 64"/></g>`
      + (mood === 'joy' ? '<path d="M61 45L77 41 85 27"/>' : '<g class="arm-a"><path d="M61 45L73 57 86 56"/></g>');
  const z = mood === 'sleep' ? '<path d="M77 36h9l-9 11h9M88 24h6l-6 8h6" stroke-width="4"/>' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="${size}" height="${size}" aria-hidden="true"><circle cx="60" cy="60" r="56" fill="${bg}"/>`
    + `<path d="M30 103h60" stroke="${pale}" stroke-width="5" stroke-linecap="round" stroke-dasharray="17 11"/>`
    + `<g fill="none" stroke="#fff" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round">${limbs}<path d="M60 47L57 64" stroke-width="14"/>${z}</g>`
    + `<circle cx="${still ? 57 : 65}" cy="25" r="10.5" fill="#fff"/></svg>`;
}
export const Walker = ({ color, mood = 'happy', size = 96, className = '' }: { color: string; mood?: Mood; size?: number; className?: string }) =>
  <span className={'mascot m-' + mood + ' ' + className} dangerouslySetInnerHTML={{ __html: walkerSvg(color, mood, size) }} />;
