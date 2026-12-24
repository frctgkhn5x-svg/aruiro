import { useEffect, useMemo, useRef, useState } from 'react';
import { startOf } from '../core/dates';
import { saveFile } from '../data/backup';
import { dayKey } from '../core/dates';
import { buildScene, mainArea, Player, recordType, type Clip, type Scene } from '../movie/engine';
import { ask, fail, set, toast, useApp } from './store';
import { Icon, Seg } from './kit';

const TAIL = 1800;
export default function Movie() {
  const { walks, tracks, settings } = useApp();
  const [range, setRange] = useState<'all' | 'year' | 'month'>('all'), [sec, setSec] = useState<'10' | '20' | '30'>('10'), [wide, setWide] = useState(false);
  const [state, setState] = useState<'load' | 'ready' | 'play' | 'record' | 'none'>('load'), [p, setP] = useState(0), [err, setErr] = useState('');
  const cv = useRef<HTMLCanvasElement>(null), pl = useRef<Player | null>(null), raf = useRef(0), rec = useRef<MediaRecorder | null>(null), pos = useRef(0);
  const all = useMemo((): Clip[] => walks.filter(w => range === 'all' || w.start >= +startOf(new Date(), range)).map(walk => ({ walk, pts: tracks.get(walk.id) ?? [] })).filter(c => c.pts.length > 1).reverse(), [walks, tracks, range]);
  const main = useMemo(() => mainArea(all), [all]), clips = wide ? all : main;
  const halt = () => { cancelAnimationFrame(raf.current); if (rec.current?.state === 'recording') { rec.current.ondataavailable = null; rec.current.onstop = null; rec.current.stop(); } rec.current = null; };
  useEffect(() => {
    halt(); setErr(''); pos.current = 0; setP(0);
    if (!clips.length) { setState('none'); return; }
    let gone = false; setState('load');
    buildScene(clips, settings.baseMap, settings.theme, settings).then((s: Scene) => {
      if (gone || !cv.current) return;
      if (!s.n) { setState('none'); return; }
      pl.current = new Player(cv.current, s); pl.current.draw(1, true); setState('ready');
    }).catch(() => { if (!gone) { setErr('動画の準備に失敗しました。通信できる場所でもう一度お試しください。'); setState('none'); } });
    return () => { gone = true; halt(); };
  }, [clips, settings.baseMap, settings.theme, settings.brush, settings.fill]);

  const run = (from: number, done: () => void) => {
    const total = +sec * 1000; let last = performance.now(), t = from * total;
    const step = (now: number) => {
      // 画面の切り替えなどで間が空いても、一気に進まないようにする
      t += Math.min(100, now - last); last = now;
      const f = Math.min(1, t / total);
      pl.current!.draw(f, t >= total); pos.current = f; setP(f);
      if (t < total + TAIL) raf.current = requestAnimationFrame(step); else done();
    };
    raf.current = requestAnimationFrame(step);
  };
  const play = () => {
    if (state === 'play') { halt(); setState('ready'); return; }
    setState('play'); run(pos.current >= 1 ? 0 : pos.current, () => { pos.current = 1; setState('ready'); });
  };
  const save = async () => {
    const type = recordType();
    if (!type) return toast('この端末では動画ファイルを作れません。画面収録をお使いください。');
    halt(); setState('record');
    try {
      const chunks: Blob[] = []; pl.current!.draw(0);
      const r = rec.current = new MediaRecorder(cv.current!.captureStream(30), { mimeType: type, videoBitsPerSecond: 7_000_000 });
      const blob = await new Promise<Blob>((ok, ng) => {
        r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        r.onerror = () => ng(new Error('動画を作れませんでした。もう一度お試しください。'));
        r.onstop = () => ok(new Blob(chunks, { type: type.split(';')[0] }));
        const hide = () => { if (document.visibilityState === 'hidden') { document.removeEventListener('visibilitychange', hide); halt(); ng(new Error('画面を閉じたため、動画づくりを中止しました。終わるまで開いたままにしてください。')); } };
        document.addEventListener('visibilitychange', hide);
        r.start(500);
        run(0, () => { document.removeEventListener('visibilitychange', hide); r.stop(); });
      });
      rec.current = null; setState('ready');
      if (!blob.size) throw new Error('動画を作れませんでした。もう一度お試しください。');
      if (await ask({ title: '動画ができました', body: `${(blob.size / 1048576).toFixed(1)}MBです。自宅の近くを歩いている場合、見る人に場所が分かることがあります。公開するときは気をつけてください。`, actions: [{ label: '保存・共有する', value: 'ok', kind: 'primary' }, { label: '閉じる', value: 'no' }] }) === 'ok'
        && await saveFile(`aruiro-movie-${dayKey(Date.now())}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`, blob, blob.type) === 'saved') toast('動画を保存しました。');
    } catch (e) { setState('ready'); fail(e); }
  };
  const busy = state === 'load' || state === 'record';
  return <div className="page detail" role="dialog" aria-label="塗り広がる動画">
    <header className="top"><button className="icon-btn" onClick={() => set({ page: null })} aria-label="戻る"><Icon n="back" /></button><h1>塗り広がる動画</h1></header>
    <div className="scroll movie">
      <div className="screen"><canvas ref={cv} hidden={state === 'none' || state === 'load'} aria-label="歩いた道が塗り広がる様子" />
        {state === 'load' && <p role="status"><i className="spin" />地図を準備しています…</p>}{state === 'none' && <p>{err || 'この期間に、動画にできる散歩がありません。'}</p>}
        {state === 'ready' && <button className="play" onClick={play} aria-label="再生"><Icon n="play" size={40} fill /></button>}{state === 'play' && <button className="play ghost" onClick={play} aria-label="一時停止" />}</div>
      <span className="bar"><i style={{ width: `${p * 100}%`, transition: 'none' }} /></span>
      {state === 'record' ? <p className="note" role="status">動画を作っています。{Math.ceil((1 - p) * +sec + TAIL / 1000)}秒ほど、画面を開いたままお待ちください。</p>
        : <button className="btn primary" disabled={state !== 'ready'} onClick={save}><Icon n="share" size={20} />動画ファイルとして保存</button>}
      <fieldset disabled={busy}><div className="card pad">
        <Seg label="期間" value={range} onChange={setRange} options={[['all', 'これまで全部'], ['year', '今年'], ['month', '今月']]} />
        <Seg label="長さ" value={sec} onChange={v => { halt(); setState('ready'); pos.current = 0; setSec(v); }} options={[['10', '10秒'], ['20', '20秒'], ['30', '30秒']]} />
        {all.length > main.length && <Seg label="範囲" value={wide ? 'w' : 'm'} onChange={v => setWide(v === 'w')} options={[['m', 'よく歩く地域'], ['w', '全部の場所']]} />}
      </div></fieldset>
      <p className="note">背景の地図と色は、「地図」タブで選んでいるものを使います。</p>
    </div>
  </div>;
}
