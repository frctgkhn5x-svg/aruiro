/** 点の種類: 0=通常 1=区間の始点(前の点とつながない) 2=GPSが途切れた後に直線で補った点 */
export type PointKind = 0 | 1 | 2;
/** [緯度, 経度, 時刻(ms), 精度(m), 種類] 保存容量を抑えるためタプルで持つ */
export type TrackPoint = [lat: number, lng: number, t: number, acc: number, kind: PointKind];

/** 同期対象のレコードが必ず持つ項目 */
export interface SyncMeta {
  id: string;
  updatedAt: number;
  /** 削除印。同期先へ削除を伝えるため、レコード自体は残す */
  deleted?: boolean;
}

export interface Walk extends SyncMeta {
  start: number;
  end: number;
  /** m */
  distance: number;
  /** 一時停止を除いた時間 ms */
  duration: number;
  kcal: number;
  deviceId: string;
}

export interface Track { id: string; pts: TrackPoint[] }

export interface Media extends SyncMeta {
  walkId: string;
  kind: 'photo' | 'video';
  /** 撮った時刻 */
  t: number;
  lat: number | null;
  lng: number | null;
  caption: string;
  mime: string;
  size: number;
  thumb: Blob | null;
}

export type Sex = 'none' | 'male' | 'female';
export type PaceSetting = 'auto' | 'slow' | 'normal' | 'brisk' | 'fast';
export type CalorieMethod = 'mets' | 'bmr';

export interface Profile {
  weight: number;
  age: number;
  height: number;
  sex: Sex;
  pace: PaceSetting;
  method: CalorieMethod;
}

export interface GpsSettings {
  /** 測位を処理する間隔(秒) */
  interval: number;
  /** これより誤差の大きい測位は使わない(m) */
  maxAccuracy: number;
  /** これより速い移動は乗り物・位置飛びとみなす(km/h) */
  maxSpeed: number;
  /** この距離動くまで静止とみなす(m) */
  minMove: number;
  /** 途切れた区間の距離を直線で補う */
  bridgeGaps: boolean;
  /** 記録中に画面を消さない */
  keepAwake: boolean;
}

export type PaintMode = 'single' | 'count' | 'period';
export interface PeriodRule { from: string; to: string; color: string }

export interface PaintTheme {
  id: string;
  name: string;
  mode: PaintMode;
  color: string;
  /** 0-100。50が元の色 */
  intensity: number;
  /** 5-100 (%) */
  opacity: number;
  /** 今回の散歩・選択中の散歩の色 */
  currentColor: string;
  /** 回数モード: 色を手動指定するとき */
  countCustom: boolean;
  countFrom: string;
  countTo: string;
  /** この回数で最も濃くなる */
  countMax: number;
  periods: PeriodRule[];
  /** 期間モードで、初回と最後のどちらの日付を使うか */
  periodBasis: 'first' | 'last';
}

/** 塗る場所。loop=ぐるっと囲んだ内側 road=歩いた道の両側 */
export type Fill = 'loop' | 'road';
export type BaseMap = 'pastel' | 'chic' | 'pale' | 'std' | 'photo' | 'osm';
export interface Settings {
  profile: Profile;
  gps: GpsSettings;
  theme: PaintTheme;
  savedThemes: PaintTheme[];
  baseMap: BaseMap;
  showPaint: boolean;
  showRoutes: boolean;
  fill: Fill;
  /** 道の左右に塗る幅(m)。fill が road のとき使う */
  brush: number;
  appearance: 'auto' | 'light' | 'dark';
  weekStart: 0 | 1;
  consent: boolean;
  /** 1日の目標距離(m)。0 なら目標なし */
  goal: number;
  showMedia: boolean;
  backup: { at: number; snooze: number };
}
