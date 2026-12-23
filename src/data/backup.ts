import { Capacitor } from '@capacitor/core';
import type { Settings, TrackPoint, Walk } from '../core/types';
import { dayKey } from '../core/dates';
import type { WalkRecord } from './repository';

const FORMAT = 'aruiro-backup';
export const backupJson = (rs: WalkRecord[], settings: Settings) =>
  JSON.stringify({ format: FORMAT, version: 1, exportedAt: new Date().toISOString(), settings, records: rs });

export function parseBackup(text: string): { records: WalkRecord[]; settings?: Partial<Settings>; dropped: number } {
  let j: { format?: string; version?: number; records?: unknown; settings?: Partial<Settings> };
  try { j = JSON.parse(text); } catch { throw new Error('ファイルを読み取れませんでした。バックアップのJSONファイルを選んでください。'); }
  if (j?.format !== FORMAT || !Array.isArray(j.records)) throw new Error('このアプリのバックアップファイルではありません。');
  if ((j.version ?? 1) > 1) throw new Error('新しい版のアプリで作られたバックアップです。アプリを更新してください。');
  const ok = (j.records as WalkRecord[]).filter(validRecord);
  return { records: ok, settings: j.settings, dropped: j.records.length - ok.length };
}
const num = (v: unknown, lo: number, hi: number) => typeof v === 'number' && v >= lo && v <= hi;
function validRecord(r: { walk?: Walk; pts?: TrackPoint[] }): r is WalkRecord {
  const w = r?.walk;
  return !!w && typeof w.id === 'string' && [w.start, w.end, w.updatedAt].every(v => num(v, 0, 1e14))
    && [w.distance, w.duration, w.kcal].every(v => num(v, 0, 1e12)) && Array.isArray(r.pts)
    && r.pts.every(p => Array.isArray(p) && num(p[0], -85, 85) && num(p[1], -180, 180) && num(p[2], 0, 1e14) && [0, 1, 2].includes(p[4]));
}

export function toCsv(ws: Walk[]): string {
  const rows = ws.map(w => [dayKey(w.start), new Date(w.start).toLocaleTimeString('ja-JP'), (w.distance / 1000).toFixed(3),
    (w.duration / 60000).toFixed(1), w.kcal.toFixed(0), w.distance ? (w.duration / 60000 / (w.distance / 1000)).toFixed(2) : '']);
  // Excelで文字化けしないようBOMを付ける
  return '\ufeff' + [['日付', '開始時刻', '距離(km)', '時間(分)', '推定消費カロリー(kcal)', '平均ペース(分/km)'], ...rows].map(r => r.join(',')).join('\r\n');
}

export function toGpx(rs: WalkRecord[]): string {
  const trk = rs.map(({ walk, pts }) => {
    const segs: TrackPoint[][] = [];
    pts.forEach((p, i) => { if (!i || p[4] !== 0) segs.push([]); segs[segs.length - 1].push(p); });
    return `<trk><name>${dayKey(walk.start)} 散歩</name>${segs.map(s => `<trkseg>${s.map(p => `<trkpt lat="${p[0]}" lon="${p[1]}"><time>${new Date(p[2]).toISOString()}</time></trkpt>`).join('')}</trkseg>`).join('')}</trk>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Aruiro" xmlns="http://www.topografix.com/GPX/1/1">\n${trk}\n</gpx>`;
}

/** ファイルを書き出す。ネイティブ版とスマホでは共有シート、それ以外はダウンロード */
export async function saveFile(name: string, text: string, type: string): Promise<'shared' | 'saved' | 'cancelled'> {
  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    try { await Share.share({ title: name, url: uri }); return 'shared'; } catch { return 'cancelled'; }
  }
  const file = new File([text], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; }
    catch (e) { if ((e as DOMException).name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return 'saved';
}
