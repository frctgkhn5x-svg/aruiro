import { Capacitor } from '@capacitor/core';
import type { Media, Settings, TrackPoint, Walk } from '../core/types';
import { dayKey } from '../core/dates';
import type { WalkRecord } from './repository';
import { extOf, mediaRepo } from './media';
import { makeZip, readZip } from './zip';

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

/** 記録・設定・写真・動画を1つのファイルにまとめる。写真も動画もなければJSONだけにする */
export async function packBackup(rs: WalkRecord[], settings: Settings, media: Media[]): Promise<{ name: string; blob: Blob }> {
  const day = dayKey(Date.now());
  if (!media.length) return { name: `aruiro-backup-${day}.json`, blob: new Blob([backupJson(rs, settings)], { type: 'application/json' }) };
  const files: { name: string; data: Blob }[] = [], list = [];
  for (const m of media) {
    const body = await mediaRepo.body(m.id);
    if (!body) continue;
    const { thumb, ...rest } = m, file = `media/${dayKey(m.t)}-${m.id.slice(0, 8)}.${extOf(m)}`;
    files.push({ name: file, data: body });
    if (thumb) files.push({ name: `thumb/${m.id}.jpg`, data: thumb });
    list.push({ ...rest, file });
  }
  const json = JSON.stringify({ ...JSON.parse(backupJson(rs, settings)), media: list });
  return { name: `aruiro-backup-${day}.zip`, blob: await makeZip([{ name: 'backup.json', data: new Blob([json]) }, ...files]) };
}
export async function openBackup(f: Blob): Promise<ReturnType<typeof parseBackup> & { media: { m: Media; body: () => Promise<Blob> }[] }> {
  const zip = new Uint8Array(await f.slice(0, 2).arrayBuffer());
  if (zip[0] !== 0x50 || zip[1] !== 0x4b) return { ...parseBackup(await f.text()), media: [] };
  const z = await readZip(f), key = [...z.keys()].find(k => k === 'backup.json' || k.endsWith('/backup.json'));
  if (!key) throw new Error('このアプリのバックアップファイルではありません。');
  const root = key.slice(0, -'backup.json'.length), text = await (await z.get(key)!()).text(), b = parseBackup(text), media = [];
  for (const x of (JSON.parse(text).media ?? []) as (Media & { file: string })[]) {
    const { file, ...m } = x, body = z.get(root + file);
    if (!body || typeof m.id !== 'string' || typeof m.walkId !== 'string' || !['photo', 'video'].includes(m.kind) || !num(m.t, 0, 1e14)) { b.dropped++; continue; }
    const th = z.get(`${root}thumb/${m.id}.jpg`);
    media.push({ m: { ...m, caption: String(m.caption ?? ''), thumb: th ? new Blob([await th()], { type: 'image/jpeg' }) : null }, body: async () => new Blob([await body()], { type: m.mime }) });
  }
  return { ...b, media };
}

/** 準備に時間がかかると、端末が共有画面を開かせてくれないことがある。そのときに押してもらうボタンを画面側で出す */
export const shareGate: { ask: () => Promise<boolean> } = { ask: async () => false };

/** ファイルを書き出す。ネイティブ版とスマホでは共有シート、それ以外はダウンロード */
export async function saveFile(name: string, data: string | Blob, type: string): Promise<'shared' | 'saved' | 'cancelled'> {
  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const at = { path: name, directory: Directory.Cache };
    if (typeof data === 'string') await Filesystem.writeFile({ ...at, data, encoding: Encoding.UTF8 });
    else {
      // 大きなファイルは少しずつ書く(3の倍数で区切るとBase64をそのままつなげられる)
      const step = 3 << 20;
      for (let o = 0; o === 0 || o < data.size; o += step) {
        const part = await new Promise<string>((ok, ng) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => ng(r.error); r.readAsDataURL(data.slice(o, o + step)); });
        await (o ? Filesystem.appendFile({ ...at, data: part }) : Filesystem.writeFile({ ...at, data: part }));
      }
    }
    const { uri } = await Filesystem.getUri(at);
    try { await Share.share({ title: name, url: uri }); return 'shared'; } catch { return 'cancelled'; }
  }
  const file = new File([data], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    for (let i = 0; i < 2; i++) {
      try { await navigator.share({ files: [file] }); return 'shared'; }
      catch (e) {
        const n = (e as DOMException).name;
        if (n === 'AbortError') return 'cancelled';
        if (n !== 'NotAllowedError' || i) break;
        if (!(await shareGate.ask())) return 'cancelled';
      }
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return 'saved';
}
