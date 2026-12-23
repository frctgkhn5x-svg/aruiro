import { useEffect, useState } from 'react';
import type { PaintTheme, PeriodRule } from '../core/types';
import { BASIC_COLORS, PRESETS } from '../core/defaults';
import { countRamp, makePainter, mix, parseHex, toHex, withIntensity } from '../core/color';
import { dayKey, dayNumberOfKey } from '../core/dates';
import { uid } from '../data/repository';
import { confirm, saveSettings, toast, useApp } from './store';
import { Icon, Range, Seg, Switch } from './kit';

/** 基本色・カラーパレット・HEX・RGB のどれからでも選べる色の選択 */
export function ColorPick({ label, value, onChange, open: init = false }: { label: string; value: string; onChange: (v: string) => void; open?: boolean }) {
  const [open, setOpen] = useState(init), [hex, setHex] = useState(value), [bad, setBad] = useState(false);
  useEffect(() => { setHex(value); setBad(false); }, [value]);
  const rgb = parseHex(value) ?? [0, 0, 0];
  const ch = (i: number, v: number) => { const c = [...rgb] as [number, number, number]; c[i] = Math.max(0, Math.min(255, v || 0)); onChange(toHex(c)); };
  return <div className="cp">
    <button type="button" className="row" aria-expanded={open} onClick={() => setOpen(!open)}><span className="row-t">{label}</span><span className="cp-now"><i style={{ background: value }} />{value.toUpperCase()}</span></button>
    {open && <div className="cp-body">
      <div className="swatches">{BASIC_COLORS.map(([n, c]) => <button type="button" key={c} style={{ background: c }} aria-label={n} title={n} aria-pressed={c === value.toLowerCase()} onClick={() => onChange(c)} />)}</div>
      <div className="cp-line">
        <label className="cp-wheel"><input type="color" value={value} onChange={e => onChange(e.target.value)} />カラーパレット</label>
        <label className="cp-hex">HEX<input value={hex} maxLength={7} spellCheck={false} autoCapitalize="off" aria-invalid={bad}
          onChange={e => { setHex(e.target.value); const c = parseHex(e.target.value); setBad(!c); if (c && e.target.value.replace('#', '').length === 6) onChange(toHex(c)); }}
          onBlur={() => { const c = parseHex(hex); if (c) onChange(toHex(c)); else setHex(value); setBad(false); }} /></label>
      </div>
      {bad && <p className="err">#2F7DF6 のように、6桁の英数字で入力してください。</p>}
      {['R', 'G', 'B'].map((n, i) => <label className="rgb" key={n}><span>{n}</span>
        <input type="range" min={0} max={255} value={rgb[i]} onChange={e => ch(i, +e.target.value)} className="tinted" style={{ background: `linear-gradient(90deg,${toHex(rgb.map((v, j) => j === i ? 0 : v) as [number, number, number])},${toHex(rgb.map((v, j) => j === i ? 255 : v) as [number, number, number])})` }} />
        <input type="number" min={0} max={255} value={rgb[i]} onChange={e => ch(i, +e.target.value)} aria-label={`${n}の数値`} /></label>)}
    </div>}
  </div>;
}

export function ThemeStrip({ t, dark, n = 6 }: { t: PaintTheme; dark: boolean; n?: number }) {
  const cs = t.mode === 'count' ? Array.from({ length: n }, (_, i) => toHex(countRamp(t, dark)(1 + (i * (t.countMax - 1)) / (n - 1))))
    : t.mode === 'period' ? [...t.periods.map(p => toHex(withIntensity(p.color, t.intensity))), toHex(withIntensity(t.color, t.intensity))].slice(0, 12)
    : [toHex(withIntensity(t.color, t.intensity))];
  return <span className="strip">{cs.map((c, i) => <i key={i} style={{ background: c, opacity: Math.max(0.25, t.opacity / 100) }} />)}<i className="now" style={{ background: t.currentColor }} /></span>;
}

export default function ThemeEditor() {
  const { settings: { theme: t, savedThemes }, dark, walks } = useApp();
  const [name, setName] = useState(''), [naming, setNaming] = useState(false);
  const up = (p: Partial<PaintTheme>) => saveSettings({ theme: { ...t, ...p } });
  const rule = (i: number, p: Partial<PeriodRule>) => up({ periods: t.periods.map((r, j) => j === i ? { ...r, ...p } : r) });
  const base = toHex(withIntensity(t.color, t.intensity));
  const c = parseHex(t.color) ?? [0, 0, 0];
  const years = [...new Set(walks.map(w => new Date(w.start).getFullYear()))];
  const auto = (kind: 'month' | 'year') => {
    const y = new Date().getFullYear(), pal = ['#2f7df6', '#22a7e0', '#12a594', '#2ba84a', '#8bc926', '#f5c518', '#f79321', '#f4622a', '#e5383b', '#f0619a', '#c13fb0', '#8a4fd8'];
    up({ periods: kind === 'month' ? pal.map((color, i) => ({ from: dayKey(new Date(y, i, 1)), to: dayKey(new Date(y, i + 1, 0)), color }))
      : (years.length ? [...years].sort() : [y]).map((v, i) => ({ from: `${v}-01-01`, to: `${v}-12-31`, color: pal[(i * 5) % 12] })) });
  };
  const save = () => {
    const n = name.trim();
    if (!n) return;
    const same = savedThemes.find(s => s.name === n), id = same?.id ?? uid(), nt = { ...t, id, name: n };
    saveSettings({ theme: nt, savedThemes: same ? savedThemes.map(s => s.id === id ? nt : s) : [...savedThemes, nt] });
    setNaming(false); setName(''); toast(same ? `「${n}」を上書きしました。` : `「${n}」を保存しました。`);
  };
  return <div className="theme">
    <h3>テーマ</h3>
    <div className="themes">{[...PRESETS, ...savedThemes].map(s => <div className="theme-chip" key={s.id} data-on={s.id === t.id || undefined}>
      <button type="button" onClick={() => saveSettings({ theme: { ...s } })} aria-pressed={s.id === t.id}><ThemeStrip t={s} dark={dark} n={5} /><span>{s.name}</span></button>
      {savedThemes.includes(s) && <button type="button" className="theme-x" aria-label={`テーマ「${s.name}」を削除`} onClick={async () => { if (await confirm(`「${s.name}」を削除しますか？`, '保存したテーマだけが消えます。散歩の記録は残ります。', '削除', true)) saveSettings({ savedThemes: savedThemes.filter(x => x.id !== s.id) }); }}><Icon n="close" size={14} /></button>}
    </div>)}</div>
    {naming ? <form className="save-line" onSubmit={e => { e.preventDefault(); save(); }}><input autoFocus value={name} maxLength={20} placeholder="テーマの名前" aria-label="テーマの名前" onChange={e => setName(e.target.value)} /><button className="btn primary sm" disabled={!name.trim()}>保存</button></form>
      : <button type="button" className="link" onClick={() => setNaming(true)}>今の設定をテーマとして保存</button>}

    <h3>塗り方</h3>
    <Seg label="塗り方" value={t.mode} onChange={mode => up({ mode })} options={[['count', '回数で濃く'], ['single', '1色'], ['period', '期間で色分け']]} />
    <div className="card flush">
      <ColorPick key={t.mode} label={t.mode === 'period' ? 'どの期間にも入らない場所' : '塗りつぶしの色'} value={t.color} onChange={color => up({ color })} open={t.mode !== 'period' && !(t.mode === 'count' && t.countCustom)} />
      <ColorPick label="今回の散歩の色" value={t.currentColor} onChange={currentColor => up({ currentColor })} />
    </div>
    <div className="card pad">
      <Range label="色の濃さ" value={t.intensity} min={0} max={100} onChange={intensity => up({ intensity })} track={`linear-gradient(90deg,${toHex(mix(c, [255, 255, 255], .75))},${t.color},${toHex(mix(c, [0, 0, 0], .6))})`} />
      <Range label="不透明度" value={t.opacity} min={5} max={100} unit="%" onChange={opacity => up({ opacity })} track={`linear-gradient(90deg,transparent,${base})`} note="下げるほど、下の地図が透けて見えます。" />
    </div>
    {t.mode === 'count' && <div className="card pad">
      <Range label="最も濃くなる回数" value={t.countMax} min={2} max={30} unit="回" onChange={countMax => up({ countMax })} />
      <div className="ramp">{Array.from({ length: Math.min(t.countMax, 10) }, (_, i) => { const n = Math.round(1 + (i * (t.countMax - 1)) / (Math.min(t.countMax, 10) - 1)); return <span key={i}><i style={{ background: makePainter(t, dark)(n, 0, 0), opacity: t.opacity / 100 }} />{n}</span>; })}</div>
      <Switch label="始めと終わりの色を自分で決める" on={t.countCustom} onChange={countCustom => up({ countCustom })} />
      {t.countCustom && <><ColorPick label="初めて歩いた場所" value={t.countFrom} onChange={countFrom => up({ countFrom })} /><ColorPick label={`${t.countMax}回以上歩いた場所`} value={t.countTo} onChange={countTo => up({ countTo })} /></>}
    </div>}
    {t.mode === 'period' && <div className="card pad">
      <Seg label="色分けに使う日付" value={t.periodBasis} onChange={periodBasis => up({ periodBasis })} options={[['last', '最後に歩いた日'], ['first', '初めて歩いた日']]} />
      <div className="auto"><button type="button" className="btn soft sm" onClick={() => auto('month')}>今年を月ごとに</button><button type="button" className="btn soft sm" onClick={() => auto('year')}>年ごとに</button></div>
      {t.periods.map((r, i) => <div className="rule" key={i}>
        <input type="color" value={r.color} aria-label="この期間の色" onChange={e => rule(i, { color: e.target.value })} />
        <input type="date" value={r.from} aria-label="開始日" onChange={e => rule(i, { from: e.target.value })} /><span>〜</span><input type="date" value={r.to} aria-label="終了日" onChange={e => rule(i, { to: e.target.value })} />
        <button type="button" className="icon-btn" aria-label="この期間を削除" onClick={() => up({ periods: t.periods.filter((_, j) => j !== i) })}><Icon n="close" size={16} /></button>
        {r.from && r.to && dayNumberOfKey(r.from) > dayNumberOfKey(r.to) && <p className="err">終了日が開始日より前になっています。</p>}
      </div>)}
      <button type="button" className="link" onClick={() => up({ periods: [...t.periods, { from: dayKey(Date.now()), to: '', color: BASIC_COLORS[(t.periods.length * 5) % 14][1] }] })}><Icon n="plus" size={16} /> 期間を追加</button>
      {t.periods.length > 1 && <small>期間が重なったときは、下にあるものを優先します。</small>}
    </div>}
  </div>;
}
