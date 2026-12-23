import { useEffect, useRef, useState } from 'react';
import type { Bucket } from '../core/stats';
import type { Unit } from '../core/dates';
import { int, km, dur } from './format';

export type Metric = 'distance' | 'kcal' | 'duration';
export const METRICS: Record<Metric, { title: string; color: string; val: (b: { distance: number; kcal: number; duration: number }) => number; fmt: (b: { distance: number; kcal: number; duration: number }) => string; unit: string }> = {
  distance: { title: '歩行距離', color: 'var(--c-dist)', val: b => b.distance / 1000, fmt: b => km(b.distance) + ' km', unit: 'km' },
  kcal: { title: '消費カロリー(推定)', color: 'var(--c-kcal)', val: b => b.kcal, fmt: b => int(b.kcal) + ' kcal', unit: 'kcal' },
  duration: { title: '歩行時間', color: 'var(--c-time)', val: b => b.duration / 60000, fmt: b => dur(b.duration), unit: '分' },
};
const md = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`;
export const bucketName = (b: Bucket, u: Unit) => u === 'day' ? b.from.toLocaleDateString('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' })
  : u === 'week' ? `${md(b.from)} 〜 ${md(new Date(+b.to - 1))}` : u === 'month' ? `${b.from.getFullYear()}年${b.from.getMonth() + 1}月` : `${b.from.getFullYear()}年`;
const tickName = (b: Bucket, u: Unit) => u === 'day' || u === 'week' ? md(b.from) : u === 'month' ? `${b.from.getMonth() + 1}月` : String(b.from.getFullYear());

function niceMax(v: number): [number, number] {
  if (v <= 0) return [1, 0.5];
  const raw = v / 3, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw)!;
  return [step * Math.ceil(v / step - 1e-9), step];
}

export default function Chart({ data, unit, metric }: { data: Bucket[]; unit: Unit; metric: Metric }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320), [sel, setSel] = useState<number | null>(null), [table, setTable] = useState(false);
  useEffect(() => { const ro = new ResizeObserver(([e]) => { if (e.contentRect.width) setW(e.contentRect.width); }); ro.observe(box.current!); return () => ro.disconnect(); }, []);
  useEffect(() => setSel(null), [unit, +data[0].from]);
  const m = METRICS[metric], H = 178, T = 22, B = 22, R = 38;
  const top = Math.max(...data.map(m.val)), hours = metric === 'duration' && top >= 120;
  // 歩行時間は、長い期間では「時間」単位の目盛りにする
  const [max, step] = hours ? niceMax(top / 60).map(v => v * 60) : niceMax(top);
  const tick = (v: number) => { const n = +(hours ? v / 60 : v).toFixed(2); return n >= 10000 ? `${n / 1000}k` : n.toLocaleString(); };
  const pw = w - R, band = pw / data.length, bw = Math.min(24, Math.max(4, band * 0.62)), y = (v: number) => T + (H - T - B) * (1 - v / max);
  const total = data.reduce((a, b) => ({ distance: a.distance + b.distance, kcal: a.kcal + b.kcal, duration: a.duration + b.duration }), { distance: 0, kcal: 0, duration: 0 });
  const empty = !data.some(b => m.val(b) > 0);
  const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(pw / 46))));
  const shown = sel == null ? null : data[sel];
  const pick = (x: number) => { const r = box.current!.getBoundingClientRect(); setSel(Math.max(0, Math.min(data.length - 1, Math.floor((x - r.left) / band)))); };
  return <section className="card chart">
    <header><div><h3>{m.title}</h3>
      <p className="chart-v" aria-live="polite">{m.fmt(shown ?? total)}</p>
      <p className="chart-s">{shown ? bucketName(shown, unit) : `表示中の合計(${bucketName(data[0], unit).split(' 〜 ')[0]} 〜 ${bucketName(data[data.length - 1], unit).split(' 〜 ').at(-1)})`}</p></div>
      <button className="link" onClick={() => setTable(!table)} aria-pressed={table}>{table ? 'グラフ' : '表'}</button></header>
    <div ref={box} hidden={table} className="plot" tabIndex={0} role="img" aria-label={`${m.title}の棒グラフ。左右キーで値を確認できます`}
      onPointerDown={e => pick(e.clientX)} onPointerMove={e => { if (e.pointerType === 'mouse' || e.buttons) pick(e.clientX); }} onPointerLeave={e => { if (e.pointerType === 'mouse') setSel(null); }}
      onKeyDown={e => { const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (d) { e.preventDefault(); setSel(s => Math.max(0, Math.min(data.length - 1, (s ?? data.length) + d))); } }}>
      <svg width={w} height={H}>
        <text x={w} y={9} textAnchor="end">{hours ? '時間' : m.unit}</text>
        {Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step).map(v => <g key={v}>
          <line x1="0" x2={pw} y1={y(v)} y2={y(v)} className={v ? 'grid' : 'axis'} />
          {!(empty && v) && <text x={w} y={y(v) + 4} textAnchor="end">{tick(v)}</text>}</g>)}
        {data.map((b, i) => {
          const v = m.val(b), x = i * band + (band - bw) / 2, h = v > 0 ? Math.max(2, y(0) - y(v)) : 0, r = Math.min(4, bw / 2, h);
          return <g key={+b.from}>
            {sel === i && <line x1={x + bw / 2} x2={x + bw / 2} y1={T} y2={y(0)} className="cursor" />}
            {h > 0 && <path d={`M${x} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} fill={m.color} opacity={sel == null || sel === i ? 1 : 0.4} />}
            {(data.length - 1 - i) % every === 0 && <text x={Math.min(pw - 2, Math.max(12, x + bw / 2))} y={H - 4} textAnchor="middle">{tickName(b, unit)}</text>}
          </g>;
        })}
      </svg>
      {empty && <p className="plot-empty">この期間の記録はありません</p>}
    </div>
    {table && <div className="tbl"><table><thead><tr><th>期間</th><th>{m.title}</th></tr></thead><tbody>{[...data].reverse().map(b => <tr key={+b.from}><td>{bucketName(b, unit)}</td><td>{m.val(b) ? m.fmt(b) : '―'}</td></tr>)}</tbody></table></div>}
  </section>;
}
