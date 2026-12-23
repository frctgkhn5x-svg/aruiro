import { useEffect, useRef, type ReactNode } from 'react';
import { get, useApp } from './store';

const P: Record<string, string> = {
  home: 'M4 11l8-7 8 7v8.5a.5.5 0 0 1-.5.5H15v-6H9v6H4.5a.5.5 0 0 1-.5-.5z',
  map: 'M9 4L3.5 6.5v13L9 17l6 3 5.5-2.5v-13L15 7zM9 4v13M15 7v13',
  stats: 'M5 20v-7M12 20V4M19 20v-11',
  history: 'M12 7.5V12l3 2M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4 4.5v4h4',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4',
  back: 'M14.5 5l-7 7 7 7', next: 'M9.5 5l7 7-7 7', close: 'M6 6l12 12M18 6L6 18',
  locate: 'M20 4L4 11l7 2 2 7z', palette: 'M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-.9 2-1.8 0-1.5-1.3-1.7-1.3-2.9 0-.9.7-1.5 1.7-1.5h2.3c2.2 0 3.8-1.6 3.8-3.7 0-4-3.8-7.1-8.5-7.1zM7.5 12h.01M9.5 8h.01M14.5 8h.01',
  layers: 'M12 4l8.5 4.5L12 13 3.5 8.5zM3.5 12.5L12 17l8.5-4.5M3.5 16.2L12 20.7l8.5-4.5',
  route: 'M6 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 8.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 17.5h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7',
  play: 'M7.5 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', stop: 'M6.5 6.5h11v11h-11z', moon: 'M19.5 14A8 8 0 0 1 10 4.5a8 8 0 1 0 9.5 9.5z',
  calendar: 'M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 4v4M15.5 4v4', trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7M10.5 10.5v6M13.5 10.5v6', share: 'M12 15V4M8 7.5L12 3.5l4 4M6 11.5v8h12v-8', camera: 'M4 8.5h3.5l1.5-2.5h6l1.5 2.5H20V19H4zM12 17a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6', flame: 'M12 3.5c1 3.5 5.5 5 5.5 10a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2.2-4.5.3 1.5 1 2 1.6 2.2C10 8.5 10.5 5.5 12 3.5z', medal: 'M12 21a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8.5 10L5.5 3.5h4L12 9l2.5-5.5h4L15.5 10',
  film: 'M4 5.5h16v13H4zM8 5.5v13M16 5.5v13M4 10h4M4 14h4M16 10h4M16 14h4', town: 'M4 20V10l5-3.5M9 20V4.5h7V20M16 11h4v9M3 20h18M12 8.5h1M12 12h1M12 15.5h1', pin: 'M12 21s6.5-6 6.5-11a6.5 6.5 0 0 0-13 0c0 5 6.5 11 6.5 11zM12 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6',
  plus: 'M12 5v14M5 12h14', list: 'M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01',
};
export const Icon = ({ n, size = 24, fill }: { n: string; size?: number; fill?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
);

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return <div className="seg" role="group" aria-label={label}>{options.map(([v, t]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{t}</button>)}</div>;
}
export const Switch = ({ on, onChange, label, note }: { on: boolean; onChange: (v: boolean) => void; label: string; note?: string }) => (
  <label className="row"><span className="row-t">{label}{note && <small>{note}</small>}</span><input type="checkbox" role="switch" className="switch" checked={on} onChange={e => onChange(e.target.checked)} /></label>
);
export const Range = ({ label, value, min, max, step = 1, unit = '', onChange, note, track }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void; note?: string; track?: string }) => (
  <label className="range"><span className="range-h"><span>{label}</span><output>{value}{unit}</output></span>
    <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(+e.target.value)} style={track ? { background: track } : undefined} className={track ? 'tinted' : ''} />{note && <small>{note}</small>}</label>
);
/** 入力中は自由に打て、範囲外の値は確定時に直す数値欄 */
export function NumRow({ label, value, min, max, step = 1, unit, onChange }: { label: string; value: number; min: number; max: number; step?: number; unit: string; onChange: (v: number) => void }) {
  const commit = (el: HTMLInputElement) => {
    const v = parseFloat(el.value);
    const n = Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v / step) * step)) : value;
    const r = +n.toFixed(2);
    el.value = String(r);
    if (r !== value) onChange(r);
  };
  return <label className="row"><span className="row-t">{label}</span><span className="num"><input key={value} type="text" inputMode="decimal" defaultValue={value} onFocus={e => e.target.select()} onBlur={e => commit(e.target)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />{unit}</span></label>;
}
export const Pick = <T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) => (
  <label className="row"><span className="row-t">{label}</span><select value={value} onChange={e => onChange(options.find(o => String(o[0]) === e.target.value)![0])}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
);
export const Card = ({ title, children, note, className = '' }: { title?: string; children: ReactNode; note?: ReactNode; className?: string }) => (
  <section className={'block ' + className}>{title && <h2>{title}</h2>}<div className="card">{children}</div>{note && <p className="note">{note}</p>}</section>
);
export const Stat = ({ label, v, u, sub }: { label: string; v: string; u?: string; sub?: string }) => (
  <div className="stat"><span className="stat-l">{label}</span><span className="stat-v">{v}{u && <i>{u}</i>}</span>{sub && <span className="stat-s">{sub}</span>}</div>
);

export function Sheet({ title, onClose, children, clear }: { title: string; onClose: () => void; children: ReactNode; clear?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !get().dialog) onClose(); };
    addEventListener('keydown', k);
    return () => { removeEventListener('keydown', k); prev?.focus?.(); };
  }, []);
  return <div className={'sheet-bg' + (clear ? ' clear' : '')} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="sheet" role="dialog" aria-label={title} tabIndex={-1} ref={ref}>
      <header><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="閉じる"><Icon n="close" size={20} /></button></header>
      <div className="sheet-body">{children}</div>
    </div>
  </div>;
}
export function Overlays() {
  const { toast, dialog } = useApp();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus(); }, [dialog]);
  return <>
    <div className="toast-box" role="status">{toast && <div className="toast" key={toast.id}>{toast.text}</div>}</div>
    {dialog && <div className="dialog-bg"><div className="dialog" role="alertdialog" aria-label={dialog.title}>
      <h2>{dialog.title}</h2>{dialog.body && <p>{dialog.body}</p>}
      {dialog.actions.map((a, i) => <button key={a.value} ref={i ? undefined : first} className={'btn ' + (a.kind ?? 'plain')} onClick={() => dialog.resolve(a.value)}>{a.label}</button>)}
    </div></div>}
  </>;
}
