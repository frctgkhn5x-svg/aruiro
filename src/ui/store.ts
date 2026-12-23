import { useSyncExternalStore } from 'react';
import type { Settings, TrackPoint, Walk } from '../core/types';
import { DEFAULTS } from '../core/defaults';
import { PaintIndex } from '../core/paint';
import { calories } from '../core/calories';
import { dayNumber } from '../core/dates';
import { repo, type WalkRecord } from '../data/repository';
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
  toast: { id: number; text: string } | null;
  dialog: DialogSpec | null;
}
export interface DialogSpec { title: string; body?: string; actions: { label: string; value: string; kind?: 'primary' | 'danger' }[]; resolve: (v: string) => void }

const media = typeof matchMedia === 'undefined' ? null : matchMedia('(prefers-color-scheme: dark)');
let st: AppState = {
  ready: false, fatal: null, walks: [], tracks: new Map(), settings: DEFAULTS, index: new PaintIndex(12), newArea: new Map(),
  dark: !!media?.matches, tab: 'home', detail: null, fresh: null, focus: null, mapPeriod: { kind: 'all' }, toast: null, dialog: null,
};
const subs = new Set<() => void>();
export const set = (p: Partial<AppState>) => { st = { ...st, ...p }; subs.forEach(f => f()); };
export const get = () => st;
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useApp = () => useSyncExternalStore(sub, get);
export const useTracker = () => useSyncExternalStore(tracker.subscribe, tracker.snapshot);

export function buildIndex(walks: Walk[], tracks: Map<string, TrackPoint[]>, brush: number) {
  const index = new PaintIndex(brush), newArea = new Map<string, number>();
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

let deviceId = '';
async function reload() {
  const { walks, tracks } = await repo.loadAll();
  set({ walks: sorted(walks), tracks, ...buildIndex(walks, tracks, st.settings.brush) });
}
export async function init() {
  set({ fatal: null });
  try {
    const settings = await repo.loadSettings();
    set({ settings, dark: isDark(settings) });
    deviceId = await repo.deviceId();
    await reload();
    tracker.onNotice = toast;
    const restored = await tracker.restore(settings.gps, settings.brush);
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
  if (settings.brush !== st.settings.brush) Object.assign(patch, buildIndex(st.walks, st.tracks, settings.brush));
  set(patch);
  // スライダー操作中に何度も書き込まないよう少し待つ
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(flushSettings, 250);
}
const flushSettings = () => { clearTimeout(saveTimer); saveTimer = 0; repo.saveSettings(st.settings).catch(fail); };
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { if (saveTimer) flushSettings(); });

export async function finishWalk(): Promise<'saved' | 'discarded' | 'cancelled'> {
  const v = tracker.view;
  if (v.distance < 10) {
    const a = await ask({ title: '移動がほとんど記録されていません', body: 'この散歩は保存せずに終了できます。', actions: [{ label: '保存せずに終了', value: 'drop', kind: 'danger' }, { label: '記録を続ける', value: 'no' }] });
    if (a !== 'drop') return 'cancelled';
    await tracker.discard();
    return 'discarded';
  }
  const a = await ask({ title: '散歩を終了しますか？', body: 'ここまでの記録を保存します。', actions: [{ label: '終了して保存', value: 'ok', kind: 'primary' }, { label: '保存せずに破棄', value: 'drop', kind: 'danger' }, { label: '散歩を続ける', value: 'no' }] });
  if (a === 'no') return 'cancelled';
  if (a === 'drop') {
    if (!(await confirm('この記録を破棄しますか？', '破棄した記録は元に戻せません。', '破棄する', true))) return 'cancelled';
    await tracker.discard();
    return 'discarded';
  }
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
  tracker.reset();
  return 'saved';
}
const rewrap = (i: PaintIndex): PaintIndex => Object.assign(Object.create(Object.getPrototypeOf(i)), i);

export async function deleteWalk(id: string) {
  const w = st.walks.find(x => x.id === id);
  if (!w) return;
  await repo.remove(w);
  const walks = st.walks.filter(x => x.id !== id), tracks = new Map(st.tracks);
  tracks.delete(id);
  set({ walks, tracks, detail: null, focus: st.focus === id ? null : st.focus, ...buildIndex(walks, tracks, st.settings.brush) });
}
export async function importRecords(rs: WalkRecord[], settings?: Settings) {
  const r = await repo.merge(rs, true);
  if (settings) saveSettings(settings);
  await reload();
  return r;
}
export async function wipeAll() { await repo.wipe(); set({ focus: null, detail: null }); await reload(); }
export async function recalcCalories() {
  const now = Date.now();
  const walks = st.walks.map(w => ({ ...w, kcal: calories(w.distance, w.duration, st.settings.profile), updatedAt: now }));
  await repo.updateWalks(walks);
  set({ walks });
}
export const allRecords = (): WalkRecord[] => st.walks.map(walk => ({ walk, pts: st.tracks.get(walk.id) ?? [] }));
