import { useMemo, useState } from 'react';
import { buckets, between, summarize } from '../core/stats';
import { addUnit, dayKey, fromKey, startOf, type Unit } from '../core/dates';
import Chart, { type Metric } from './Chart';
import { set, useApp } from './store';
import { dateJa, dur, int, km, pace } from './format';
import { Icon, Seg, Stat } from './kit';

const COUNT: Record<Unit, number> = { day: 14, week: 12, month: 12, year: 6 };
type Range = 'day' | 'yesterday' | 'week' | 'month' | 'year' | 'all' | 'custom';
export default function Stats() {
  const { walks, settings } = useApp();
  const [unit, setUnit] = useState<Unit>('day'), [off, setOff] = useState(0), [range, setRange] = useState<Range>('month');
  const [cf, setCf] = useState(dayKey(addUnit(new Date(), 'day', -29))), [ct, setCt] = useState(dayKey(Date.now()));
  const data = useMemo(() => buckets(walks, unit, COUNT[unit], off, settings.weekStart), [walks, unit, off, settings.weekStart]);
  const scoped = useMemo(() => {
    const now = new Date(), d0 = startOf(now, 'day');
    if (range === 'all') return walks;
    if (range === 'yesterday') return between(walks, addUnit(d0, 'day', -1), d0);
    if (range === 'custom') return between(walks, cf ? fromKey(cf) : null, ct ? addUnit(fromKey(ct), 'day', 1) : null);
    return between(walks, startOf(now, range, settings.weekStart), null);
  }, [walks, range, cf, ct, settings.weekStart]);
  const s = useMemo(() => summarize(scoped), [scoped]), all = useMemo(() => summarize(walks), [walks]);
  const older = walks.length > 0 && walks[walks.length - 1].start < +data[0].from;
  const rec = (l: string, v: string, id?: string, t?: number) => <button className="rec-row" disabled={!id} onClick={() => id && set({ detail: id })}><span>{l}<small>{t ? dateJa(t, true) : ''}</small></span><b>{v}</b></button>;
  return <main className="page scroll">
    <header className="title"><h1>統計</h1></header>
    <section className="block"><h2>期間のまとめ</h2>
      <div className="chips inline" role="group" aria-label="まとめる期間">{([['day', '今日'], ['yesterday', '昨日'], ['week', '今週'], ['month', '今月'], ['year', '今年'], ['all', '累計'], ['custom', '期間指定']] as [Range, string][]).map(([k, n]) => <button key={k} aria-pressed={range === k} onClick={() => setRange(k)}>{n}</button>)}</div>
      {range === 'custom' && <div className="card pad dates"><label>開始日<input type="date" value={cf} onChange={e => setCf(e.target.value)} /></label><label>終了日<input type="date" value={ct} onChange={e => setCt(e.target.value)} /></label></div>}
      <div className="card"><div className="big"><strong data-testid="range-km">{km(s.distance)}</strong><i>km</i></div>
        <div className="stats"><Stat label="歩行時間" v={dur(s.duration)} /><Stat label="消費カロリー(推定)" v={int(s.kcal)} u="kcal" /><Stat label="散歩した日数" v={String(s.days)} u="日" /><Stat label="歩いた日の平均" v={km(s.avgPerDay)} u="km/日" /><Stat label="最長距離" v={km(s.longestDistance?.distance ?? 0)} u="km" /><Stat label="最長時間" v={dur(s.longestDuration?.duration ?? 0)} /></div></div>
    </section>
    <section className="block"><h2>推移</h2>
      <Seg label="グラフの単位" value={unit} onChange={u => { setUnit(u); setOff(0); }} options={[['day', '日ごと'], ['week', '週ごと'], ['month', '月ごと'], ['year', '年ごと']]} />
      <div className="pager"><button className="icon-btn" disabled={!older} onClick={() => setOff(off + 1)} aria-label="前の期間"><Icon n="back" size={20} /></button><span>{dayKey(data[0].from).replaceAll('-', '/')} 〜 {dayKey(+data[data.length - 1].to - 1).replaceAll('-', '/')}</span><button className="icon-btn" disabled={!off} onClick={() => setOff(off - 1)} aria-label="次の期間"><Icon n="next" size={20} /></button></div>
      {(['distance', 'kcal', 'duration'] as Metric[]).map(m => <Chart key={m} metric={m} data={data} unit={unit} />)}
      <p className="note">カロリーは計算による推定値です。計算方法は「設定」で確認できます。</p>
    </section>
    <section className="block"><h2>自己ベスト</h2><div className="card flush">
      {rec('1日の最長距離', all.bestDay ? km(all.bestDay.distance) + ' km' : '―', walks.find(w => all.bestDay && dayKey(w.start) === all.bestDay.key)?.id, all.bestDay ? +fromKey(all.bestDay.key) : 0)}
      {rec('1回の最長距離', all.longestDistance ? km(all.longestDistance.distance) + ' km' : '―', all.longestDistance?.id, all.longestDistance?.start)}
      {rec('1回の最長時間', all.longestDuration ? dur(all.longestDuration.duration) : '―', all.longestDuration?.id, all.longestDuration?.start)}
      {rec('最速ペース(500m以上)', all.fastest ? pace(all.fastest.distance, all.fastest.duration) + '/km' : '―', all.fastest?.id, all.fastest?.start)}
    </div></section>
  </main>;
}
