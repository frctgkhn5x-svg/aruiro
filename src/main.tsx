import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import App, { Guard } from './ui/App';
import { tracker } from './tracking/tracker';
import './style.css';

createRoot(document.getElementById('root')!).render(<Guard><App /></Guard>);

// ネイティブ版はファイルを内蔵しているため、Service Worker はWeb版だけで使う
if (!Capacitor.isNativePlatform()) {
  void import('virtual:pwa-register').then(({ registerSW }) => {
    const update = registerSW({ onNeedRefresh() {
      // 使っている最中や記録中に再読み込みしないよう、裏に回ったときに更新する
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden' && tracker.view.state === 'idle') void update(true);
      });
    } });
  }).catch(() => {});
}
