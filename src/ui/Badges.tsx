import { badges, set, useApp } from './store';
import type { Badge, BadgeGroup } from '../core/badges';
import { dateJa } from './format';
import { Icon } from './kit';

const LOOK: Record<BadgeGroup, [bg: string, rim: string, title: string]> = {
  total: ['#e0507f', '#a92450', '累計の距離'], single: ['#3b86de', '#1f5ba6', '1回の距離'], streak: ['#e8622f', '#ad4013', '連続記録'], days: ['#1c9c74', '#0f6b4e', '歩いた日数'],
  goal: ['#c2850c', '#865a00', '目標の達成'], area: ['#8a5bd0', '#5f35a0', 'ぬった広さ'], time: ['#4a5bb0', '#2f3c80', '時間帯'], media: ['#c4459c', '#8a2a6c', '写真と動画'], town: ['#2a8f9e', '#17616c', 'まちの達成率'],
};
/** 花の形のメダル。まだのものは輪郭だけ */
export function Medal({ b, size = 72 }: { b: Badge; size?: number }) {
  const [bg, rim] = LOOK[b.group], on = b.earned;
  const d = Array.from({ length: 73 }, (_, i) => { const a = (i / 72) * Math.PI * 2, r = 44 + 3.4 * Math.cos(a * 12); return `${i ? 'L' : 'M'}${(50 + r * Math.cos(a)).toFixed(1)} ${(50 + r * Math.sin(a)).toFixed(1)}`; }).join('');
  return <svg className="medal" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
    <path d={d + 'z'} fill={on ? rim : 'none'} stroke={on ? 'none' : 'var(--sub)'} strokeWidth="2" strokeDasharray={on ? undefined : '4 5'} opacity={on ? 1 : 0.55} />
    {on && <><circle cx="50" cy="50" r="38" fill={bg} /><circle cx="50" cy="50" r="33" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="1.6" /></>}
    <text x="50" y={b.unit ? 55 : 61} textAnchor="middle" fontSize={b.mark.length > 3 ? 22 : 31} fontWeight="900" fill={on ? '#fff' : 'var(--sub)'}>{b.mark}</text>
    {b.unit && <text x="50" y="71" textAnchor="middle" fontSize="13" fontWeight="900" fill={on ? '#fff' : 'var(--sub)'}>{b.unit}</text>}
  </svg>;
}
const fmt = (b: Badge) => b.group === 'total' || b.group === 'single' ? `${(b.value / 1000).toFixed(1)} / ${b.mark}km` : b.group === 'area' ? `${(b.value / 1e6).toFixed(2)} / ${b.mark}km²` : b.group === 'town' ? `${b.value.toFixed(1)} / ${b.mark}%` : `${b.value} / ${b.need}${b.unit}`;
export default function Badges() {
  const s = useApp(), all = badges(s), got = all.filter(b => b.earned).length;
  return <div className="page detail" role="dialog" aria-label="バッジ">
    <header className="top"><button className="icon-btn" onClick={() => set({ page: null })} aria-label="戻る"><Icon n="back" /></button><h1>バッジ</h1><span className="sub top-r">{got} / {all.length}</span></header>
    <div className="scroll">{(Object.keys(LOOK) as BadgeGroup[]).map(g => <section className="block" key={g}><h2>{LOOK[g][2]}</h2><div className="card medals">
      {all.filter(b => b.group === g).map(b => <div key={b.id} className={b.earned ? 'on' : ''}><Medal b={b} /><b>{b.name}</b><small>{b.hint}</small>
        {b.earned ? <small className="when">{b.at ? dateJa(b.at, true) : '達成'}</small> : b.group !== 'time' && <><span className="bar"><i style={{ width: `${Math.min(100, (b.value / b.need) * 100)}%` }} /></span><small>{fmt(b)}</small></>}</div>)}
    </div></section>)}
      <p className="note">バッジは今ある記録から計算しています。散歩を削除すると、バッジも外れることがあります。</p></div>
  </div>;
}
