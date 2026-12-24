import { useMemo, useState } from 'react';
import { addUnit, dayKey, dayNumberOfKey, startOf } from '../core/dates';
import { between, sum } from '../core/stats';
import { boundsOf } from '../core/geo';
import MapView from '../map/MapView';
import { backupDue, backupNow, badges, fail, saveSettings, set, townBest, useApp, useTracker } from './store';
import { pct } from './Towns';
import { dayStats } from '../core/streak';
import { area, dateJa, int, km } from './format';
import { Icon, Stat } from './kit';
import { Walker, type Mood } from './Walker';
import { StartButton } from './Record';
import { WalkRow } from './walk';

export default function Home() {
  const s = useApp(), { walks, tracks, settings, dark, index, newArea } = s;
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
  const routes = useMemo(() => settings.fill === 'loop' && settings.showRoutes ? walks.slice(0, 100).map(w => tracks.get(w.id) ?? []) : undefined, [walks, tracks, settings.fill, settings.showRoutes]);
  const col = settings.theme.color, rec = useTracker().state !== 'idle', h = now.getHours();
  const [mood, say]: [Mood, string] = rec ? ['walk', 'いっしょに おさんぽ中！'] : today.distance > 0 ? ['joy', `きょうは ${km(today.distance)}km あるいたね！`]
    : h >= 22 || h < 5 ? ['sleep', 'きょうは もう おやすみ…'] : walks.length ? ['happy', 'きょうは どこを ぬりにいく？'] : ['happy', 'はじめての おさんぽに いこう！'];
  // 今週歩いた日にスタンプを押す
  const w0 = startOf(now, 'week', settings.weekStart), walked = new Set(walks.map(w => dayKey(w.start)));
  const week = Array.from({ length: 7 }, (_, i) => addUnit(w0, 'day', i)), done = week.filter(d => walked.has(dayKey(d))).length;
  const { goal } = settings, done_ = goal ? today.distance / goal : 0, ds = useMemo(() => dayStats(walks, goal), [walks, goal, day]);
  const due = rec ? null : backupDue(s), bs = badges(s), best = s.towns.length ? townBest(s) : null, [busy, setBusy] = useState(false);
  const a = area(index.area), m = area(month), domes = index.area / 46755;
  return <main className="page scroll home">
    <header className="greet"><Walker color={col} mood={mood} size={104} /><div><p className="greet-d">{dateJa(now)}<button className="link" onClick={() => set({ page: 'guide' })}>使い方</button></p><h1 className="bubble">{say}</h1></div></header>
    <section className="hero card">
      <div className="ring"><svg viewBox="0 0 140 140" role="img" aria-label={goal ? `目標の${Math.round(done_ * 100)}%` : '今日の距離'}><circle cx="70" cy="70" r="61" className="ring-bg" />{goal > 0 && done_ > 0 && <circle cx="70" cy="70" r="61" className={'ring-fg' + (done_ >= 1 ? ' full' : '')} strokeDasharray={`${Math.min(1, done_) * 383.3} 400`} transform="rotate(-90 70 70)" />}</svg>
        <div><strong data-testid="today-km">{km(today.distance)}</strong><i>km</i></div></div>
      <div className="hero-side">
        {goal > 0 && <span className="k-goal">{done_ >= 1 ? '目標クリア！' : `目標まで ${km(goal - today.distance)} km`}</span>}
        <span className="k-streak" data-testid="streak"><Icon n="flame" size={21} />{ds.current > 0 ? `${ds.current}日連続` : 'きょうから連続記録'}</span>
        <span className="k-all">{int(today.kcal)} kcal(推定)</span><span className="k-all">累計 {km(all.distance)} km</span>{ds.best > 1 && <span className="k-all">最長 {ds.best}日連続</span>}</div>
    </section>
    <StartButton big />
    {due && <section className="card backup" data-testid="backup"><h2>バックアップしませんか？</h2><p>{due.days == null ? `${due.count}件の散歩が、まだこの端末の中だけにあります。` : `前回から${due.days}日たち、新しい散歩が${due.count}件あります。`}故障やアプリの削除で消えないよう、ファイルに保存できます。</p>
      <div><button className="btn primary sm" disabled={busy} onClick={async () => { setBusy(true); try { await backupNow(); } catch (e) { fail(e); } setBusy(false); }}>{busy ? '準備中…' : 'バックアップする'}</button><button className="link" onClick={() => saveSettings({ backup: { ...settings.backup, snooze: Date.now() + 3 * 86_400_000 } })}>3日後にまた知らせる</button></div></section>}
    <section className="card stamps" aria-label={`今週は${done}日歩きました`}>
      <h2>今週のスタンプ<span>{done}日</span></h2>
      <ol>{week.map(d => { const k = dayKey(d), on = walked.has(k), hit = goal > 0 && (ds.byDay.get(dayNumberOfKey(k)) ?? 0) >= goal; return <li key={k} className={(on ? 'on ' : '') + (hit ? 'hit ' : '') + (k === dayKey(now) ? 'today' : '')}><span>{on && <Walker color={col} mood="joy" size={38} />}</span>{'日月火水木金土'[d.getDay()]}</li>; })}</ol>
    </section>
    <section className="card paint-card">
      <button className="paint-map" onClick={() => set({ tab: 'map', focus: null })} aria-label="地図を開く">
        <MapView label="塗りつぶした地図の縮小表示" base={settings.baseMap} dark={dark} theme={settings.theme} index={index} fit={fit} routes={routes} thin interactive={false} visible />
        {!walks.length && <span className="paint-empty">{settings.fill === 'loop' ? 'ぐるっと歩いた中が、ここに色づいていきます' : '歩いた場所が、ここに色づいていきます'}</span>}
      </button>
      <div className="paint-s"><Stat label="塗った面積" v={a[0]} u={a[1]} sub={domes >= 0.1 ? `東京ドーム ${domes.toFixed(1)}個分` : undefined} /><Stat label="今月広がった面積" v={(month ? '+' : '') + m[0]} u={m[1]} /></div>
    </section>
    <div className="shortcuts">
      <button onClick={() => set({ page: 'badges' })}><Icon n="medal" size={28} />バッジ<b>{bs.filter(b => b.earned).length}<i>/{bs.length}</i></b></button>
      <button onClick={() => set({ page: 'towns' })}><Icon n="town" size={28} />まちの達成率<b>{best == null ? '調べる' : pct(best)}</b></button>
      <button onClick={() => set({ page: 'movie' })}><Icon n="film" size={28} />塗り広がる動画<b>見る</b></button>
    </div>
    <section className="block"><div className="block-h"><h2>最近の記録</h2>{walks.length > 3 && <button className="link" onClick={() => set({ tab: 'history' })}>すべて見る</button>}</div>
      {walks.length ? <div className="card flush">{walks.slice(0, 3).map(w => <WalkRow key={w.id} w={w} />)}</div>
        : <div className="card empty"><Walker color={col} mood="walk" size={84} /><p>まだ記録がありません。<br />近所をひと回りしてみましょう。</p><button className="link" onClick={() => set({ page: 'guide' })}>使い方を見る</button></div>}</section>
  </main>;
}
