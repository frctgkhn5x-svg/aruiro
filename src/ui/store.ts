import { useSyncExternalStore } from 'react';
import type { Media, Settings, TrackPoint, Walk } from '../core/types';
import { DEFAULTS } from '../core/defaults';
import { PaintIndex } from '../core/paint';
import { calories } from '../core/calories';
import { dayNumber } from '../core/dates';
import { repo, type WalkRecord } from '../data/repository';
import { mediaRepo, importMedia, type Place } from '../data/media';
import { openBackup, packBackup, saveFile, shareGate } from '../data/backup';
import { townRepo, type TownRoads } from '../data/towns';
import { computeBadges, type Badge } from '../core/badges';
import { walkedLength } from '../core/towns';
import { tracker } from '../tracking/tracker';

export type Tab = 'home' | 'map' | 'stats' | 'history' | 'settings';
export interface Period { kind: 'all' | 'week' | 'month' | 'year' | 'custom'; from?: string; to?: string }
export interface AppState {
  ready: boolean; fatal: string | null;
  walks: Walk[]; // 新しい順
  tracks: Map<string, TrackPoint[]>;
  settings: Settings;
  index: PaintIndex;
  newArea: Map<string, number>;
  dark: boolean;
  tab: Tab;
  /** 詳細を開いている散歩 */
  detail: string | null;
  /** 歩き終えたばかりの散歩(ねぎらいを出す) */
  fresh: string | null;
  /** 地図で強調する散歩 */
  focus: string | null;
  mapPeriod: Period;
  media: Media[]; // 古い順
  /** 調べ終えた市区町村の道路 */
  towns: TownRoads[];
  /** 上に重ねて開くページ */
  page: 'badges' | 'movie' | 'towns' | 'guide' | null;
  /** 大きく表示している写真・動画 */
  viewer: { ids: string[]; i: number } | null;
  /** 地図をタップして場所を決めている写真・動画 */
  placing: string | null;
  /** 今回の散歩で手に入れたバッジ */
  won: string[];
  toast: { id: number; text: string } | null;
  dialog: DialogSpec | null;
}
export interface DialogSpec { title: string; body?: string; actions: { label: string; value: string; kind?: 'primary' | 'danger' }[]; resolve: (v: string) => void }

const media = typeof matchMedia === 'undefined' ? null : matchMedia('(prefers-color-scheme: dark)');
let st: AppState = {
  ready: false, fatal: null, walks: [], tracks: new Map(), settings: DEFAULTS, index: new PaintIndex(12), newArea: new Map(),
  dark: !!media?.matches, tab: 'home', detail: null, fresh: null, focus: null, mapPeriod: { kind: 'all' }, media: [], towns: [], page: null, viewer: null, placing: null, won: [], toast: null, dialog: null,
};
const subs = new Set<() => void>();
export const set = (p: Partial<AppState>) => { st = { ...st, ...p }; subs.forEach(f => f()); };
export const get = () => st;
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useApp = () => useSyncExternalStore(sub, get);
export const useTracker = () => useSyncExternalStore(tracker.subscribe, tracker.snapshot);

type PaintCfg = Pick<Settings, 'brush' | 'fill'>;
export function buildIndex(walks: Walk[], tracks: Map<string, TrackPoint[]>, { brush, fill }: PaintCfg) {
  const index = new PaintIndex(brush, fill), newArea = new Map<string, number>();
  for (const w of [...walks].sort((a, b) => a.start - b.start)) newArea.set(w.id, index.addWalk(tracks.get(w.id) ?? [], dayNumber(w.start)).newArea);
  return { index, newArea };
}
const sorted = (ws: Walk[]) => [...ws].sort((a, b) => b.start - a.start);
const isDark = (s: Settings) => s.appearance === 'dark' || (s.appearance === 'auto' && !!media?.matches);

let toastId = 0;
export function toast(text: string) {
  const id = ++toastId;
  set({ toast: { id, text } });
  setTimeout(() => { if (st.toast?.id === id) set({ toast: null }); }, 3200 + text.length * 45);
}
export const ask = (d: Omit<DialogSpec, 'resolve'>) => new Promise<string>(r => set({ dialog: { ...d, resolve: v => { set({ dialog: null }); r(v); } } }));
export const confirm = async (title: string, body: string, ok: string, danger = false) =>
  (await ask({ title, body, actions: [{ label: ok, value: 'ok', kind: danger ? 'danger' : 'primary' }, { label: 'キャンセル', value: 'no' }] })) === 'ok';
export const fail = (e: unknown) => toast(e instanceof Error ? e.message : '処理に失敗しました。もう一度お試しください。');

const byTime = (ms: Media[]) => [...ms].sort((a, b) => a.t - b.t);
shareGate.ask = () => confirm('ファイルの準備ができました', '「保存する」を押すと、保存先を選べます。', '保存する');

let deviceId = '';
async function reload() {
  const [{ walks, tracks }, media, towns] = await Promise.all([repo.loadAll(), mediaRepo.all(), townRepo.all()]);
  set({ walks: sorted(walks), tracks, media: byTime(media), towns, ...buildIndex(walks, tracks, st.settings) });
}
export async function init() {
  set({ fatal: null });
  try {
    const settings = await repo.loadSettings();
    set({ settings, dark: isDark(settings) });
    deviceId = await repo.deviceId();
    await reload();
    tracker.onNotice = toast;
    const restored = await tracker.restore(settings.gps, settings);
    set({ ready: true, tab: restored ? 'map' : st.tab });
    if (restored) toast('途中で終わっていた散歩を復元しました。「再開」か「終了」を選んでください。');
    void navigator.storage?.persist?.().catch(() => {});
  } catch (e) {
    set({ fatal: e instanceof Error ? e.message : 'データを読み込めませんでした。' });
  }
}
media?.addEventListener('change', () => set({ dark: isDark(st.settings) }));

let saveTimer = 0;
export function saveSettings(p: Partial<Settings>) {
  const settings = { ...st.settings, ...p };
  const patch: Partial<AppState> = { settings, dark: isDark(settings) };
  if (settings.fill !== st.settings.fill || (settings.brush !== st.settings.brush && settings.fill === 'road')) Object.assign(patch, buildIndex(st.walks, st.tracks, settings));
  set(patch);
  // スライダー操作中に何度も書き込まないよう少し待つ
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(flushSettings, 250);
}
const flushSettings = () => { clearTimeout(saveTimer); saveTimer = 0; repo.saveSettings(st.settings).catch(fail); };
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { if (saveTimer) flushSettings(); });

export async function finishWalk(): Promise<'saved' | 'discarded' | 'cancelled'> {
  const v = tracker.view;
  const pics = st.media.filter(m => m.walkId === tracker.id), lost = pics.length ? `この散歩で撮った写真・動画${pics.length}件も消えます。` : '';
  const drop = async () => { await tracker.discard(); if (pics.length) { await mediaRepo.remove(pics); set({ media: st.media.filter(m => !pics.includes(m)) }); } };
  if (v.distance < 10) {
    const a = await ask({ title: '移動がほとんど記録されていません', body: 'この散歩は保存せずに終了できます。' + lost, actions: [{ label: '保存せずに終了', value: 'drop', kind: 'danger' }, { label: '記録を続ける', value: 'no' }] });
    if (a !== 'drop') return 'cancelled';
    await drop();
    return 'discarded';
  }
  const a = await ask({ title: '散歩を終了しますか？', body: 'ここまでの記録を保存します。', actions: [{ label: '終了して保存', value: 'ok', kind: 'primary' }, { label: '保存せずに破棄', value: 'drop', kind: 'danger' }, { label: '散歩を続ける', value: 'no' }] });
  if (a === 'no') return 'cancelled';
  if (a === 'drop') {
    if (!(await confirm('この記録を破棄しますか？', '破棄した記録は元に戻せません。' + lost, '破棄する', true))) return 'cancelled';
    await drop();
    return 'discarded';
  }
  const before = new Set(badges().filter(b => b.earned).map(b => b.id));
  const r = tracker.finish();
  const pts = r.pts;
  const walk: Walk = { id: r.id, start: r.start, end: r.end, distance: r.distance, duration: r.duration, kcal: calories(r.distance, r.duration, st.settings.profile), deviceId, updatedAt: Date.now() };
  await tracker.settled();
  // 保存に失敗したら記録は一時停止のまま残り、もう一度終了を押せる
  await repo.save({ walk, pts }, true);
  const res = st.index.addWalk(pts, dayNumber(walk.start));
  // 同じ索引に足しているので、画面が変更に気づけるよう包み直す
  const tracks = new Map(st.tracks).set(walk.id, pts);
  set({ walks: sorted([walk, ...st.walks]), tracks, index: rewrap(st.index), newArea: new Map(st.newArea).set(walk.id, res.newArea), detail: walk.id, fresh: walk.id });
  set({ won: badges().filter(b => b.earned && !before.has(b.id)).map(b => b.id) });
  tracker.reset();
  return 'saved';
}
const rewrap = (i: PaintIndex): PaintIndex => Object.assign(Object.create(Object.getPrototypeOf(i)), i);

export async function deleteWalk(id: string) {
  const w = st.walks.find(x => x.id === id);
  if (!w) return;
  const pics = st.media.filter(m => m.walkId === id);
  await repo.remove(w);
  if (pics.length) await mediaRepo.remove(pics);
  const walks = st.walks.filter(x => x.id !== id), tracks = new Map(st.tracks);
  tracks.delete(id);
  set({ walks, tracks, media: st.media.filter(m => m.walkId !== id), detail: null, focus: st.focus === id ? null : st.focus, ...buildIndex(walks, tracks, st.settings) });
}
export async function restoreBackup(b: Awaited<ReturnType<typeof openBackup>>, settings?: Settings) {
  const empty = !st.walks.length;
  const r = await repo.merge(b.records, true), have = new Map((await mediaRepo.all()).map(m => [m.id, m]));
  let pics = 0;
  for (const { m, body } of b.media) {
    const c = have.get(m.id);
    if (c && c.updatedAt >= m.updatedAt) continue;
    await mediaRepo.put(m, c ? undefined : await body());
    pics++;
  }
  if (settings) saveSettings({ ...settings, consent: st.settings.consent, backup: st.settings.backup });
  // 空の状態から復元したときは、手元のファイルがそのままバックアップになっている
  if (empty) saveSettings({ backup: { at: Date.now(), snooze: 0 } });
  await reload();
  return { ...r, pics };
}
export { openBackup };

/** ---- バックアップ ---- */
export async function backupNow() {
  const at = Date.now(), { name, blob } = await packBackup(allRecords(), st.settings, st.media);
  const r = await saveFile(name, blob, blob.type);
  if (r === 'cancelled') return false;
  saveSettings({ backup: { at, snooze: 0 } });
  toast(st.media.length ? '記録と写真・動画をバックアップしました。' : '記録をバックアップしました。');
  return true;
}
const DAY = 86_400_000;
/** バックアップを勧めるべきか。前回から2週間、または一度もしていなくて記録がたまったとき */
export function backupDue(s: AppState, now = Date.now()): { count: number; days: number | null } | null {
  const { at, snooze } = s.settings.backup, news = s.walks.filter(w => w.updatedAt > at), count = news.length;
  if (!count || now < snooze) return null;
  if (at ? now - at < 14 * DAY : count < 3 && now - news[news.length - 1].start < 7 * DAY) return null;
  return { count, days: at ? Math.floor((now - at) / DAY) : null };
}

/** ---- バッジと市区町村 ---- */
/** 歩いた道そのものの索引。まちの達成率は、囲んだ中ではなく歩いた道で数える */
let roadFor: { tracks: AppState['tracks']; ix: PaintIndex } | null = null;
function roadIndex(s: AppState): PaintIndex {
  if (s.settings.fill === 'road') return s.index;
  if (roadFor?.tracks !== s.tracks) roadFor = { tracks: s.tracks, ix: buildIndex(s.walks, s.tracks, { brush: 12, fill: 'road' }).index };
  return roadFor.ix;
}
let ratioFor: { index: PaintIndex; towns: TownRoads[]; r: Map<string, number> } | null = null;
/** 市区町村ごとの歩いた長さ(m)。塗りつぶしが変わったときだけ計算し直す */
export function townWalked(s: AppState = st): Map<string, number> {
  if (!s.towns.length) return new Map();
  const ix = roadIndex(s);
  if (ratioFor?.index !== ix || ratioFor.towns !== s.towns) ratioFor = { index: ix, towns: s.towns, r: new Map(s.towns.map(t => [t.code, walkedLength(t, ix)])) };
  return ratioFor.r;
}
export const townBest = (s: AppState = st) => s.towns.reduce((a, t) => Math.max(a, ((townWalked(s).get(t.code) ?? 0) / t.total) * 100), 0);
let badgeFor: { k: unknown[]; r: Badge[] } | null = null;
export function badges(s: AppState = st): Badge[] {
  const k = [s.walks, s.newArea, s.media, s.settings.goal, s.index, s.towns];
  if (!badgeFor || k.some((v, i) => v !== badgeFor!.k[i])) badgeFor = { k, r: computeBadges(s.walks, s.newArea, s.media, s.settings.goal, townBest(s)) };
  return badgeFor.r;
}
/** 散歩以外のことでバッジが増えたら知らせる */
async function notice<T>(fn: () => Promise<T>): Promise<T> {
  const before = new Set(badges().filter(b => b.earned).map(b => b.id)), r = await fn();
  const got = badges().filter(b => b.earned && !before.has(b.id));
  if (got.length) toast(`バッジ「${got[got.length - 1].name}」を手に入れました！`);
  return r;
}
export const addTown = (t: TownRoads) => notice(async () => { set({ towns: [...st.towns.filter(x => x.code !== t.code), t] }); });

/** ---- 写真と動画 ---- */
export async function addMedia(files: File[], at: Place) {
  let ok = 0, noPlace = 0;
  const errors: string[] = [];
  await notice(async () => {
    for (const f of files) try {
      const m = await importMedia(f, at);
      if (m.lat == null) noPlace++;
      set({ media: byTime([...st.media, m]) }); ok++;
    } catch (e) { errors.push(e instanceof Error ? e.message : '追加できませんでした。'); }
  });
  if (errors.length) toast(errors[0]);
  else if (ok && noPlace) toast(`${ok}件を追加しました。撮った場所が分からないものは、開いて「場所」から決められます。`);
  else if (ok && !st.toast) toast(`${ok}件を追加しました。`);
}
export async function editMedia(id: string, p: Partial<Media>) {
  const m = st.media.find(x => x.id === id);
  if (!m) return;
  const n = { ...m, ...p, updatedAt: Date.now() };
  await mediaRepo.put(n);
  set({ media: st.media.map(x => x.id === id ? n : x) });
}
export async function deleteMedia(id: string) {
  const m = st.media.find(x => x.id === id);
  if (!m) return;
  await mediaRepo.remove([m]);
  set({ media: st.media.filter(x => x.id !== id) });
}
export async function wipeAll() { await repo.wipe(); await mediaRepo.wipe(); set({ focus: null, detail: null }); await reload(); }
export async function recalcCalories() {
  const now = Date.now();
  const walks = st.walks.map(w => ({ ...w, kcal: calories(w.distance, w.duration, st.settings.profile), updatedAt: now }));
  await repo.updateWalks(walks);
  set({ walks });
}
export const allRecords = (): WalkRecord[] => st.walks.map(walk => ({ walk, pts: st.tracks.get(walk.id) ?? [] }));
