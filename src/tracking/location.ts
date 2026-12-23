import { Capacitor, registerPlugin } from '@capacitor/core';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';
import type { Fix } from '../core/gpsFilter';

export type GpsErrorKind = 'denied' | 'unavailable' | 'timeout' | 'insecure' | 'unsupported';
export interface LocationSource {
  start(onFix: (f: Fix) => void, onError: (k: GpsErrorKind) => void): Promise<() => void>;
}
export const isNative = () => Capacitor.isNativePlatform();

/** ブラウザの測位。画面が消えている間はOSが止める */
const web: LocationSource = {
  async start(onFix, onError) {
    if (!isSecureContext) { onError('insecure'); return () => {}; }
    if (!navigator.geolocation) { onError('unsupported'); return () => {}; }
    const id = navigator.geolocation.watchPosition(
      p => onFix({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: p.timestamp, speed: p.coords.speed }),
      e => onError(e.code === 1 ? 'denied' : e.code === 2 ? 'unavailable' : 'timeout'),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  },
};

/** ネイティブ版。画面を消しても、他のアプリを使っていても記録が続く */
const BG = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');
const native: LocationSource = {
  async start(onFix, onError) {
    if (Capacitor.getPlatform() === 'android') {
      // Android 13以降は、記録中の通知を出すのに許可が要る。断られても記録自体は続けられる
      try { await (await import('@capacitor/local-notifications')).LocalNotifications.requestPermissions(); } catch { /* 続行 */ }
    }
    const id = await BG.addWatcher(
      { backgroundTitle: '散歩を記録しています', backgroundMessage: '終了するまで位置情報を記録します', requestPermissions: true, stale: false, distanceFilter: 0 },
      (l, e) => {
        if (e) return onError(e.code === 'NOT_AUTHORIZED' ? 'denied' : 'unavailable');
        if (l) onFix({ lat: l.latitude, lng: l.longitude, acc: l.accuracy, t: l.time ?? Date.now(), speed: l.speed });
      },
    );
    return () => { void BG.removeWatcher({ id }); };
  },
};
export const locationSource = (): LocationSource => (isNative() ? native : web);
export const openOsSettings = () => (isNative() ? BG.openSettings() : Promise.resolve());

/** 現在地を1回だけ取得する(地図の現在地ボタン用) */
export const currentPosition = () => new Promise<Fix>((ok, ng) => {
  if (!isSecureContext) return ng('insecure' satisfies GpsErrorKind);
  if (!navigator.geolocation) return ng('unsupported' satisfies GpsErrorKind);
  navigator.geolocation.getCurrentPosition(
    p => ok({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: p.timestamp }),
    e => ng((e.code === 1 ? 'denied' : e.code === 2 ? 'unavailable' : 'timeout') satisfies GpsErrorKind),
    { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10_000 });
});

export const GPS_ERROR_TEXT: Record<GpsErrorKind, string> = {
  denied: '位置情報の利用が許可されていません。',
  unavailable: '位置情報を取得できません。空の見える場所に移動してください。',
  timeout: 'GPSの電波を探しています。',
  insecure: '安全な接続(https)で開いていないため、位置情報を使えません。',
  unsupported: 'このブラウザは位置情報に対応していません。',
};
