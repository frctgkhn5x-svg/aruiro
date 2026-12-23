import { useMemo } from 'react';
import { startOf } from '../core/dates';
import { between, sum } from '../core/stats';
import { boundsOf } from '../core/geo';
import MapView from '../map/MapView';
import { set, useApp } from './store';
import { area, dateJa, int, km } from './format';
import { Icon, Stat } from './kit';
import { StartButton } from './Record';
import { WalkRow } from './walk';

export default function Home() {
  const { walks, tracks, settings, dark, index, newArea } = useApp();
  const now = new Date(), day = +startOf(now, 'day'), today = sum(between(walks, new Date(day), null)), all = sum(walks);
  const month = walks.filter(w => w.start >= +startOf(now, 'month')).reduce((a, w) => a + (newArea.get(w.id) ?? 0), 0);
  // 直近の散歩がまとまっている範囲を映す
  const fit = useMemo(() => {
    const last = walks.find(w => tracks.get(w.id)?.length);
    if (!last) return null;
    const near = walks.slice(0, 8).map(w => tracks.get(w.id) ?? []), c = tracks.get(last.id)![0];
    const box = boundsOf(near.flat().filter(p => Math.abs(p[0] - c[0]) < 0.04 && Math.abs(p[1] - c[1]) < 0.04));
    return box && { key: last.id + walks.length, box };
  }, [walks, tracks]);
  const a = area(index.area), m = area(month), domes = index.area / 46755;
  return <main className="page scroll home">
    <header className="home-h"><p>{dateJa(now)}</p><h1>今日の散歩</h1></header>
    <section className="hero">
      <div className="big"><strong data-testid="today-km">{km(today.distance)}</strong><i>km</i></div>
      <div className="hero-side"><span className="k-kcal">{int(today.kcal)}<i>kcal(推定)</i></span><span className="k-all">累計 {km(all.distance)} km</span></div>
    </section>
    <StartButton big />
    <section className="card paint-card">
      <button className="paint-map" onClick={() => set({ tab: 'map', focus: null })} aria-label="地図を開く">
        <MapView label="塗りつぶした地図の縮小表示" base={settings.baseMap} dark={dark} theme={settings.theme} index={index} fit={fit} interactive={false} visible />
        {!walks.length && <span className="paint-empty">歩いた場所が、ここに色づいていきます</span>}
      </button>
      <div className="paint-s"><Stat label="塗った面積" v={a[0]} u={a[1]} sub={domes >= 0.1 ? `東京ドーム ${domes.toFixed(1)}個分` : undefined} /><Stat label="今月広がった面積" v={(month ? '+' : '') + m[0]} u={m[1]} /></div>
    </section>
    <section className="block"><div className="block-h"><h2>最近の記録</h2>{walks.length > 3 && <button className="link" onClick={() => set({ tab: 'history' })}>すべて見る</button>}</div>
      {walks.length ? <div className="card flush">{walks.slice(0, 3).map(w => <WalkRow key={w.id} w={w} />)}</div>
        : <div className="card empty"><Icon n="route" size={28} /><p>まだ記録がありません。<br />近所をひと回りしてみましょう。</p></div>}</section>
  </main>;
}
