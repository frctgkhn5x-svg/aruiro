import { GpsFilter, type Fix } from '../core/gpsFilter';
import { PaintIndex } from '../core/paint';
import { dayNumber } from '../core/dates';
import type { GpsSettings, Settings, TrackPoint } from '../core/types';
import { repo, uid, type LiveSession } from '../data/repository';
import { isNative, locationSource, type GpsErrorKind } from './location';

export type GpsStatus = 'searching' | 'good' | 'weak' | 'lost' | 'vehicle' | GpsErrorKind;
export interface TrackerView {
  state: 'idle' | 'recording' | 'paused';
  start: number; distance: number; activeMs: number;
  gps: GpsStatus; acc: number | null;
  here: { lat: number; lng: number } | null;
  /** 点が増えるたびに変わる番号 */
  rev: number;
}
type PaintCfg = Pick<Settings, 'brush' | 'fill'>;
type PaintListener = (bbox: [number, number, number, number] | null) => void;

const IDLE: TrackerView = { state: 'idle', start: 0, distance: 0, activeMs: 0, gps: 'searching', acc: null, here: null, rev: 0 };

class Tracker {
  view: TrackerView = IDLE;
  pts: TrackPoint[] = [];
  paint = new PaintIndex(12);
  onNotice: (msg: string) => void = () => {};
  /** 記録中の散歩のid。写真を結び付けるのに使う */
  id = '';
  private cfg!: GpsSettings;
  private filter!: GpsFilter;
  private stopGps: (() => void) | null = null;
  private epoch = 0;
  private banked = 0;
  private since = 0;
  private lastFixAt = 0;
  private lastUsed = 0;
  private lastSave = 0;
  private hiddenAt = 0;
  private timer = 0;
  private lock: WakeLockSentinel | null = null;
  private subs = new Set<() => void>();
  private paintSubs = new Set<PaintListener>();
  private saving: Promise<void> = Promise.resolve();
  private saveFailed = false;
  private loopAt = 0;

  constructor() {
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => this.visibility());
  }
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.view;
  onPaint(f: PaintListener) { this.paintSubs.add(f); return () => { this.paintSubs.delete(f); }; }
  private set(p: Partial<TrackerView>) { this.view = { ...this.view, ...p }; this.subs.forEach(f => f()); }
  private active = () => this.banked + (this.view.state === 'recording' ? Date.now() - this.since : 0);

  async start(cfg: GpsSettings, paint: PaintCfg) {
    if (this.view.state !== 'idle') return;
    this.id = uid(); this.cfg = cfg; this.pts = []; this.banked = 0; this.saveFailed = false;
    this.paint = new PaintIndex(paint.brush, paint.fill); this.loopAt = 0;
    const now = Date.now();
    this.paint.beginWalk(dayNumber(now));
    this.since = now;
    this.set({ ...IDLE, state: 'recording', start: now });
    this.paintSubs.forEach(f => f(null));
    await repo.live.begin(this.session());
    await this.run();
  }

  pause() {
    if (this.view.state !== 'recording') return;
    const rest = this.filter.flush();
    if (rest) this.append(rest.point, rest.added);
    this.banked = this.active();
    this.halt();
    this.set({ state: 'paused', activeMs: this.banked });
    this.save();
  }
  async resume() {
    if (this.view.state !== 'paused') return;
    this.since = Date.now();
    this.set({ state: 'recording', gps: 'searching' });
    this.save();
    await this.run();
  }

  /** 記録を止めて結果を返す。保存が済んだら reset() を呼ぶ */
  finish() {
    if (this.view.state === 'recording') this.pause();
    return { id: this.id, start: this.view.start, end: Date.now(), distance: this.view.distance, duration: this.banked, pts: this.pts, paint: this.paint.current };
  }
  /** 保存の書き込みが残っていないことを保証する */
  settled = () => this.saving;
  async discard() { this.halt(); await this.saving; await repo.live.clear(); this.reset(); }
  reset() {
    this.halt(); this.pts = []; this.paint = new PaintIndex(this.paint.brush, this.paint.fill);
    this.set(IDLE);
    this.paintSubs.forEach(f => f(null));
  }

  /** 前回の記録が途中で終わっていたら、一時停止の状態で復元する */
  async restore(cfg: GpsSettings, paint: PaintCfg): Promise<boolean> {
    if (this.view.state !== 'idle') return false;
    const l = await repo.live.load();
    if (!l) return false;
    this.id = l.session.id; this.cfg = cfg; this.pts = l.pts; this.banked = l.session.activeMs;
    this.paint = new PaintIndex(paint.brush, paint.fill); this.loopAt = 0;
    this.paint.beginWalk(dayNumber(l.session.start));
    this.paint.addTrack(l.pts);
    const last = l.pts.at(-1);
    this.set({ ...IDLE, state: 'paused', start: l.session.start, distance: l.session.distance, activeMs: this.banked, here: last ? { lat: last[0], lng: last[1] } : null, rev: l.pts.length });
    this.paintSubs.forEach(f => f(null));
    return true;
  }

  private session(): LiveSession {
    return { id: this.id, start: this.view.start, activeMs: this.active(), distance: this.view.distance, state: this.view.state === 'paused' ? 'paused' : 'recording', savedAt: Date.now() };
  }
  private save(p?: TrackPoint) {
    this.lastSave = Date.now();
    const s = this.session();
    this.saving = this.saving.then(() => repo.live.put(s, p)).then(() => { this.saveFailed = false; }, (e: Error) => {
      if (!this.saveFailed) this.onNotice(e.message);
      this.saveFailed = true;
    });
  }

  private async run() {
    this.filter = new GpsFilter(this.cfg);
    this.lastFixAt = Date.now(); this.lastUsed = 0;
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.tick(), 1000);
    void this.keepAwake();
    await this.watch();
  }
  private async watch() {
    const e = ++this.epoch;
    this.stopGps?.(); this.stopGps = null;
    const stop = await locationSource().start(f => { if (e === this.epoch) this.fix(f); }, k => { if (e === this.epoch) this.gpsError(k); });
    if (e === this.epoch) this.stopGps = stop; else stop();
  }
  private halt() {
    this.epoch++;
    this.stopGps?.(); this.stopGps = null;
    clearInterval(this.timer);
    void this.lock?.release().catch(() => {}); this.lock = null;
  }
  private gpsError(k: GpsErrorKind) {
    // 一時的な失敗は歩行中にもよく起きるため、測位が10秒以上途切れたときだけ知らせる
    if ((k === 'unavailable' || k === 'timeout') && this.view.acc != null && Date.now() - this.lastFixAt < 10_000) return;
    this.set({ gps: k });
  }

  private fix(f: Fix) {
    this.lastFixAt = Date.now();
    if (this.lastUsed && f.t - this.lastUsed < this.cfg.interval * 1000 - 200) return;
    // 記録開始より前の古い測位(端末に残っていた位置)は使わない
    if (f.t < this.since - 5000) return;
    this.lastUsed = f.t;
    const r = this.filter.push(f);
    const gps: GpsStatus = this.filter.suspended ? 'vehicle' : r.type === 'reject' && r.reason !== 'speed' ? 'weak' : 'good';
    const usable = r.type !== 'reject' || r.reason === 'warmup';
    const here = usable ? { lat: f.lat, lng: f.lng } : this.view.here;
    if (r.type !== 'accept') return this.set({ gps, acc: f.acc, here });
    this.append(r.point, r.added, { gps, acc: f.acc });
  }
  private append(p: TrackPoint, added: number, extra: Partial<TrackerView> = {}) {
    this.pts.push(p);
    const loop = this.paint.fill === 'loop', box = loop ? null : this.paint.addPoint(p), changed = !loop || this.closeLoop();
    this.set({ ...extra, here: { lat: p[0], lng: p[1] }, distance: this.view.distance + added, activeMs: this.active(), rev: this.view.rev + 1 });
    if (changed) this.paintSubs.forEach(x => x(box));
    this.save(p);
  }

  /** 一周して囲めたかを数秒ごとに調べ、囲んだ面積が変わったら true */
  private closeLoop(): boolean {
    const now = Date.now(), old = this.paint.current.area;
    if (now - this.loopAt < 3000) return false;
    const t = performance.now(), ix = new PaintIndex(this.paint.brush, 'loop');
    ix.beginWalk(dayNumber(this.view.start)); ix.addTrack(this.pts);
    // 長い散歩で計算が重くなったら、調べる間隔をあける
    this.loopAt = now + Math.max(0, (performance.now() - t) * 20 - 3000);
    const area = ix.current.area;
    if (Math.abs(area - old) < 1) return false;
    this.paint = ix;
    if (area - old > 300) this.onNotice('ぐるっと囲めました！');
    return true;
  }
  private tick() {
    const quiet = Date.now() - this.lastFixAt;
    const patch: Partial<TrackerView> = { activeMs: this.active() };
    // 30秒測位が来なければ、止まっている可能性があるので測位をやり直す
    if (quiet > 30_000 && this.view.gps !== 'denied') {
      patch.gps = 'lost';
      if (quiet % 30_000 < 1000 && document.visibilityState === 'visible') void this.watch();
    }
    this.set(patch);
    if (Date.now() - this.lastSave > 10_000) this.save();
  }

  private async keepAwake() {
    if (!this.cfg.keepAwake || isNative() || this.lock) return;
    try {
      this.lock = await navigator.wakeLock?.request('screen') ?? null;
      this.lock?.addEventListener('release', () => { this.lock = null; });
    } catch { this.lock = null; }
  }
  private visibility() {
    if (this.view.state !== 'recording') return;
    if (document.visibilityState === 'hidden') { this.hiddenAt = Date.now(); this.save(); return; }
    void this.keepAwake();
    const away = this.hiddenAt ? Date.now() - this.hiddenAt : 0;
    this.hiddenAt = 0;
    if (isNative()) return;
    if (away > 30_000) {
      this.onNotice(`画面を閉じていた約${Math.max(1, Math.round(away / 60000))}分間は、ルートが途切れている可能性があります。`);
      void this.watch();
    }
  }
}
export const tracker = new Tracker();
