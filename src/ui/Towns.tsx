import { useEffect, useMemo, useRef, useState } from 'react';
import { tilesOf, townsOnTrack, type Town } from '../core/towns';
import { fetchRoads, townsNear } from '../data/towns';
import { addTown, set, townWalked, useApp } from './store';
import { dateJa, km } from './format';
import { Icon } from './kit';

export const pct = (r: number) => (r <= 0 ? '0' : r < 0.01 ? '0.01未満' : r < 10 ? r.toFixed(2) : r.toFixed(1)) + '%';
export default function Towns() {
  const s = useApp(), { walks, tracks, towns } = s;
  const [list, setList] = useState<{ t: Town; n: number; tiles: number }[] | null>(null), [err, setErr] = useState('');
  const [run, setRun] = useState<{ code: string; p: number } | null>(null), stop = useRef<AbortController | null>(null), [try_, setTry] = useState(0);
  useEffect(() => {
    let gone = false; setErr('');
    void (async () => {
      const count = new Map<string, number>(), by = new Map<string, Town>();
      for (const [i, w] of walks.entries()) {
        const pts = tracks.get(w.id) ?? [], near = await townsNear(pts);
        near.forEach(t => by.set(t.code, t));
        for (const [c, n] of townsOnTrack(pts, near)) count.set(c, (count.get(c) ?? 0) + n);
        if (i % 40 === 39) await new Promise(r => setTimeout(r));
        if (gone) return;
      }
      setList([...count].sort((a, b) => b[1] - a[1]).map(([c, n]) => ({ t: by.get(c)!, n, tiles: tilesOf(by.get(c)!).length })));
    })().catch(e => { if (!gone) setErr(e instanceof Error ? e.message : '調べられませんでした。'); });
    return () => { gone = true; };
  }, [walks, tracks, try_]);
  useEffect(() => () => stop.current?.abort(), []);
  const walked = useMemo(() => townWalked(s), [s.index, towns]);
  const go = async (t: Town) => {
    const c = stop.current = new AbortController(); setErr(''); setRun({ code: t.code, p: 0 });
    try { await addTown(await fetchRoads(t, (d, a) => setRun({ code: t.code, p: d / a }), c.signal)); }
    catch (e) { if ((e as DOMException).name !== 'AbortError') setErr(e instanceof Error ? e.message : '調べられませんでした。'); }
    setRun(null);
  };
  return <div className="page detail" role="dialog" aria-label="市区町村ごとの達成率">
    <header className="top"><button className="icon-btn" onClick={() => set({ page: null })} aria-label="戻る"><Icon n="back" /></button><h1>まちの達成率</h1></header>
    <div className="scroll">
      <p className="note">歩いた市区町村の道路のうち、何%を歩いたかを表示します。最初に1回だけ道路のデータを読み込みます。広い市だと10MBほどになるので、Wi-Fiがおすすめです。</p>
      {err && <p className="err">{err} {!list && <button className="link" onClick={() => setTry(try_ + 1)}>もう一度試す</button>}</p>}
      {!list && !err && <p className="note" role="status">歩いた市区町村を調べています…</p>}
      {list?.length === 0 && <div className="card empty"><Icon n="town" size={30} /><p>{walks.length ? '日本の市区町村の中で歩いた記録がありません。' : '散歩をすると、歩いたまちがここに並びます。'}</p></div>}
      {list?.map(({ t, tiles }) => {
        const r = towns.find(x => x.code === t.code), w = walked.get(t.code) ?? 0, p = r ? (w / r.total) * 100 : 0, on = run?.code === t.code;
        return <section className="card town" key={t.code} data-testid="town">
          <header><div><small>{t.pref}</small><h2>{t.name}</h2></div>{r && <strong>{pct(p)}</strong>}</header>
          {r && <><span className="bar big-bar"><i style={{ width: `${Math.max(p > 0 ? 1.5 : 0, Math.min(100, p))}%` }} /></span><p className="sub">歩いた道 {km(w)} km / 全部で {km(r.total, 0)} km</p></>}
          {on ? <div className="loading"><span className="bar"><i style={{ width: `${run!.p * 100}%` }} /></span><span>{Math.round(run!.p * 100)}%</span><button className="link" onClick={() => stop.current?.abort()}>やめる</button></div>
            : <button className={r ? 'link' : 'btn soft'} disabled={!!run} onClick={() => go(t)}>{r ? `道路を調べ直す(${dateJa(r.at)}に調べた)` : `道路を調べる(地図${tiles}枚分)`}</button>}
        </section>;
      })}
      <p className="note">数えるのは、車も通る一般の道路です。高速道路、歩道だけの線、私道や駐車場の通路は含みません。塗った場所から約8m以内の道を「歩いた」とみなすため、目安の数字です。境界は2021年時点の区分で、おおまかな形を使っています。<br />道路: © OpenStreetMap(OpenFreeMap) / 境界: 「国土数値情報(行政区域データ)」(国土交通省)を加工して作成</p>
    </div>
  </div>;
}
