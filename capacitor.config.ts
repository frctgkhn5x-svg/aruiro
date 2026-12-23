import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'jp.aruiro.app',
  appName: 'あるいろ',
  webDir: 'dist',
  // バックグラウンドで5分後に記録が止まるのを防ぐ(background-geolocation の必須設定)
  android: { useLegacyBridge: true },
};
export default config;
