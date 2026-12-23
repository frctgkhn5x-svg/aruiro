import { Component, useEffect, type ReactNode } from 'react';
import { init, set, useApp, type Tab } from './store';
import { Icon, Overlays } from './kit';
import { MiniBar } from './Record';
import { Walker } from './Walker';
import { WalkDetail } from './walk';
import Badges from './Badges';
import Towns from './Towns';
import Movie from './Movie';
import Guide from './Guide';
import { Viewer } from './MediaUi';
import Home from './Home';
import MapScreen from './MapScreen';
import Stats from './Stats';
import History from './History';
import Settings from './Settings';

const TABS: [Tab, string][] = [['home', 'ホーム'], ['map', '地図'], ['stats', '統計'], ['history', '履歴'], ['settings', '設定']];
export default function App() {
  const s = useApp();
  useEffect(() => { void init(); }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = s.dark ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', s.dark ? '#21171f' : '#fff1f5');
  }, [s.dark]);
  if (s.fatal) return <div className="fatal"><h1>データを開けませんでした</h1><p>{s.fatal}</p><button className="btn primary" onClick={() => void init()}>もう一度試す</button></div>;
  if (!s.ready) return <div className="fatal"><Walker color={s.settings.theme.color} mood="walk" /><p role="status">記録を読み込んでいます…</p></div>;
  return <div className="app">
    <MiniBar />
    <div className="stage">
      <MapScreen visible={s.tab === 'map'} />
      {s.tab === 'home' && <Home />}{s.tab === 'stats' && <Stats />}{s.tab === 'history' && <History />}{s.tab === 'settings' && <Settings />}
      {s.detail && <WalkDetail key={s.detail} />}
      {s.page === 'badges' && <Badges />}{s.page === 'towns' && <Towns />}{s.page === 'movie' && <Movie />}{s.page === 'guide' && <Guide />}
    </div>
    <nav className="tabs">{TABS.map(([k, n]) => <button key={k} aria-current={s.tab === k ? 'page' : undefined} onClick={() => set({ tab: k, detail: null, page: null, placing: null })}><Icon n={k} size={25} /><span>{n}</span></button>)}</nav>
    <Viewer />
    <Overlays />
  </div>;
}
/** 想定外のエラーでも、記録が残っていることを伝えて復帰できるようにする */
export class Guard extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e: unknown) { console.error(e); }
  render() {
    return this.state.bad ? <div className="fatal"><h1>表示中に問題が起きました</h1><p>保存済みの記録は残っています。記録中だった散歩も、読み込み直すと続きから再開できます。</p><button className="btn primary" onClick={() => location.reload()}>読み込み直す</button></div> : this.props.children;
  }
}
