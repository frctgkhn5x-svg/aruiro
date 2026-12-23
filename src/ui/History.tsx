import { useMemo, useState } from 'react';
import { dayKey } from '../core/dates';
import { sum } from '../core/stats';
import { useApp } from './store';
import { int, km } from './format';
import { Walker } from './Walker';
import { WalkRow } from './walk';

export default function History() {
  const { walks, settings } = useApp();
  const [from, setFrom] = useState(''), [to, setTo] = useState(''), [n, setN] = useState(60);
  const hit = useMemo(() => walks.filter(w => { const k = dayKey(w.start); return (!from || k >= from) && (!to || k <= to); }), [walks, from, to]);
  const groups = useMemo(() => {
    const g = new Map<string, typeof hit>();
    for (const w of hit) { const k = dayKey(w.start).slice(0, 7); if (!g.has(k)) g.set(k, []); g.get(k)!.push(w); }
    return [...g];
  }, [hit]);
  const on = !!(from || to), bad = !!from && !!to && from > to;
  let left = n;
  return <main className="page scroll">
    <header className="title"><h1>履歴</h1></header>
    <div className="card pad dates"><label>開始日<input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label><label>終了日<input type="date" value={to} onChange={e => setTo(e.target.value)} /></label></div>
    {bad && <p className="err">終了日は開始日より後にしてください。</p>}
    {on && <p className="note find">{hit.length}件・{km(sum(hit).distance)} km <button className="link" onClick={() => { setFrom(''); setTo(''); }}>検索をやめる</button></p>}
    {groups.map(([k, ws]) => {
      if (left <= 0) return null;
      const show = ws.slice(0, left); left -= show.length;
      const s = sum(ws), [y, m] = k.split('-');
      return <section className="block" key={k}><div className="block-h"><h2>{y}年{+m}月</h2><span className="sub">{ws.length}回・{km(s.distance)} km・{int(s.kcal)} kcal</span></div><div className="card flush">{show.map(w => <WalkRow key={w.id} w={w} />)}</div></section>;
    })}
    {hit.length > n && <button className="btn soft" onClick={() => setN(n + 60)}>さらに表示</button>}
    {!hit.length && <div className="card empty"><Walker color={settings.theme.color} mood={on ? 'oops' : 'walk'} size={84} /><p>{on ? 'この期間の散歩はありません。' : '散歩を終えると、ここに記録が並びます。'}</p></div>}
  </main>;
}
