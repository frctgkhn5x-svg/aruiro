import { distanceM } from './geo';
import type { GpsSettings, TrackPoint } from './types';

export interface Fix { lat: number; lng: number; acc: number; t: number; speed?: number | null }

export type FilterResult =
  | { type: 'accept'; point: TrackPoint; added: number }
  | { type: 'still' }
  | { type: 'reject'; reason: 'invalid' | 'accuracy' | 'warmup' | 'speed' };

/** 測位が途切れたとみなす条件 */
const GAP_MS = 45_000;
const GAP_M = 60;
/** この時間進まなければ立ち止まりとみなし、大きく動くまで距離に加えない */
const STILL_MS = 14_000;
const MAX_BRIDGE_MS = 30 * 60_000;
/** 位置飛び・乗り物の後、この回数つじつまが合ったら新しい区間として再開する */
const RESUME_FIXES = 4;

/**
 * GPSの誤差で距離が膨らむのを防ぐフィルタ。
 *  1. 精度の悪い測位を捨てる
 *  2. 歩行ではありえない速さの移動(位置飛び・乗り物)を捨てる
 *  3. カルマンフィルタで揺れをならす
 *  4. 誤差の範囲内の動きは「静止」とみなし、距離に加えない。
 *     立ち止まった後は、誤差を明らかに超えて動くまで再開しない(動き出した分は後から全量加える)
 */
export class GpsFilter {
  private anchor: { lat: number; lng: number } | null = null;
  private anchorT = 0;
  private raw: Fix | null = null;
  private k = { lat: 0, lng: 0, v: 0, t: 0 };
  private outlier: Fix | null = null;
  private outliers = 0;
  private consistent = 0;
  private firstSeen = 0;
  private lastT = 0;

  constructor(private cfg: GpsSettings) {}

  /** 乗り物などで計測を止めている状態 */
  get suspended() { return this.outliers >= 4; }

  push(f: Fix): FilterResult {
    if (![f.lat, f.lng, f.acc, f.t].every(Number.isFinite) || Math.abs(f.lat) > 85 || f.t <= this.lastT) {
      return { type: 'reject', reason: 'invalid' };
    }
    this.lastT = f.t;
    if (f.acc > this.cfg.maxAccuracy) return { type: 'reject', reason: 'accuracy' };

    if (!this.anchor || !this.raw) {
      // 開始直後の測位は粗いので、最大20秒は精度が上がるのを待つ
      this.firstSeen ||= f.t;
      if (f.acc > 20 && f.t - this.firstSeen < 20_000) return { type: 'reject', reason: 'warmup' };
      return this.begin(f);
    }

    const maxV = this.cfg.maxSpeed / 3.6;
    const speedOk = (a: Fix, b: Fix) => {
      const d = Math.max(0, distanceM(a.lat, a.lng, b.lat, b.lng) - Math.max(a.acc, b.acc) * 0.5);
      return d / Math.max(0.5, (b.t - a.t) / 1000) <= maxV;
    };
    const sensorTooFast = f.speed != null && f.speed > maxV * 1.3;
    const longStreak = this.outliers >= 3 && f.t - this.raw.t > 20_000;

    if (sensorTooFast || longStreak || !speedOk(this.raw, f)) {
      this.outliers++;
      this.consistent = !sensorTooFast && this.outlier && speedOk(this.outlier, f) ? this.consistent + 1 : 0;
      this.outlier = f;
      if (this.consistent >= RESUME_FIXES) return this.begin(f);
      return { type: 'reject', reason: 'speed' };
    }
    this.outliers = 0; this.consistent = 0; this.outlier = null;

    const dt = f.t - this.raw.t;
    const rawD = distanceM(this.anchor.lat, this.anchor.lng, f.lat, f.lng);
    if (dt > GAP_MS && rawD > GAP_M) {
      if (!this.cfg.bridgeGaps || dt > MAX_BRIDGE_MS) return this.begin(f);
      const r = this.begin(f);
      if (r.type === 'accept') { r.point[4] = 2; r.added = rawD; }
      return r;
    }
    this.raw = f;

    // カルマンフィルタ(等方・定位置モデル。歩行の動きに合わせて不確かさを増やす)
    const sec = Math.max(0.1, (f.t - this.k.t) / 1000);
    const v = this.k.v + sec * 6;
    const g = v / (v + f.acc * f.acc);
    this.k = {
      lat: this.k.lat + g * (f.lat - this.k.lat),
      lng: this.k.lng + g * (f.lng - this.k.lng),
      v: (1 - g) * v, t: f.t,
    };

    const d = distanceM(this.anchor.lat, this.anchor.lng, this.k.lat, this.k.lng);
    let need = Math.max(this.cfg.minMove, Math.min(18, f.acc * 0.9));
    if (f.speed != null && f.speed >= 0 && f.speed < 0.3) need *= 2;
    if (f.t - this.anchorT > STILL_MS) need = Math.max(need * 2, Math.min(28, f.acc * 2.8));
    if (d < need) return { type: 'still' };

    this.anchor = { lat: this.k.lat, lng: this.k.lng };
    this.anchorT = f.t;
    return { type: 'accept', added: d, point: this.pt(this.k.lat, this.k.lng, f, 0) };
  }

  /** 停止・終了の直前に呼ぶ。歩いている途中なら、まだ加えていない最後の数mを足す */
  flush(): { point: TrackPoint; added: number } | null {
    if (!this.anchor || !this.raw || this.outliers || this.raw.t - this.anchorT > STILL_MS) return null;
    // ならした位置は実際より少し遅れるため、最後だけは測位そのものを使う
    const { lat, lng } = this.raw, d = distanceM(this.anchor.lat, this.anchor.lng, lat, lng);
    if (d < 2.5) return null;
    this.anchor = { lat, lng }; this.anchorT = this.raw.t;
    return { added: d, point: this.pt(lat, lng, this.raw, 0) };
  }

  private begin(f: Fix): FilterResult {
    this.anchor = { lat: f.lat, lng: f.lng };
    this.anchorT = f.t;
    this.raw = f;
    this.k = { lat: f.lat, lng: f.lng, v: f.acc * f.acc, t: f.t };
    this.outliers = 0; this.consistent = 0; this.outlier = null;
    return { type: 'accept', added: 0, point: this.pt(f.lat, f.lng, f, 1) };
  }

  private pt(lat: number, lng: number, f: Fix, kind: 0 | 1): TrackPoint {
    return [+lat.toFixed(6), +lng.toFixed(6), Math.round(f.t), Math.round(f.acc), kind];
  }
}
