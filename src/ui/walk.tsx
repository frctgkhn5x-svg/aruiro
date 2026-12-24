import { useMemo } from 'react';
import type { TrackPoint, Walk } from '../core/types';
import { toSegments } from '../core/geo';
import { dayNumber } from '../core/dates';
import { PaintIndex } from '../core/paint';
import { toGpx, saveFile } from '../data/backup';
import { dayKey } from '../core/dates';
import MapView, { fitOf } from '../map/MapView';
import { addMedia, badges, confirm, deleteWalk, editMedia, fail, set, toast, useApp } from './store';
import { Medal } from './Badges';
import { MediaGrid, openMedia, PickMedia } from './MediaUi';
import { area, dateJa, dur, int, km, pace, timeJa } from './format';
import { Icon, Stat } from './kit';
import { Walker } from './Walker';

/** 一覧用の小さなルート図 */
export function Thumb({ pts, color }: { pts: TrackPoint[]; color: string }) {
  const d = useMemo(() => {
    if (pts.length < 2) return '';
    const k = Math.cos((pts[0][0] * Math.PI) / 180), xs = pts.map(p => p[1] * k), ys = pts.map(p => -p[0]);
    const min = (a: number[]) => a.reduce((x, y) => Math.min(x, y)), max = (a: number[]) => a.reduce((x, y) => Math.max(x, y));
    const x0 = min(xs), y0 = min(ys), w = max(xs) - x0, h = max(ys) - y0, s = 40 / Math.max(w, h, 1e-6), ox = 28 - (w * s) / 2, oy = 28 - (h * s) / 2;
    return toSegments(pts).filter(g => !g.gap && g.line.length > 1).map(g => 'M' + g.line.map(([a, b]) => `${(ox + (b * k - x0) * s).toFixed(1)} ${(oy + (-a - y0) * s).toFixed(1)}`).join('L')).join('');
  }, [pts]);
  return <svg className="thumb" viewBox="0 0 56 56" aria-hidden="true"><path d={d} stroke={color} strokeWidth="7" opacity=".28" /><path d={d} stroke={color} strokeWidth="2" /></svg>;
}
export function WalkRow({ w, onOpen }: { w: Walk; onOpen?: () => void }) {
  const { tracks, settings } = useApp();
  return <button className="walk" onClick={onOpen ?? (() => set({ detail: w.id }))}>
    <Thumb pts={tracks.get(w.id) ?? []} color={settings.theme.color} />
    <span className="walk-m"><span className="walk-d">{dateJa(w.start)} {timeJa(w.start)}</span>
      <span className="walk-k">{km(w.distance)}<i>km</i></span>
      <span className="walk-s">{dur(w.duration)}・{int(w.kcal)} kcal・{pace(w.distance, w.duration)}/km</span></span>
    <Icon n="next" size={18} />
  </button>;
}
export const EMPTY: TrackPoint[] = [];
export function useFocus(id: string | null) {
  const { walks, tracks, settings } = useApp();
  return useMemo(() => {
    const walk = id ? walks.find(w => w.id === id) : null;
    if (!walk) return null;
    const pts = tracks.get(walk.id) ?? EMPTY, index = new PaintIndex(settings.brush, settings.fill);
    const res = index.addWalk(pts, dayNumber(walk.start));
    return { walk, pts, index, area: res.area };
  }, [id, walks, tracks, settings.brush, settings.fill]);
}

export function WalkDetail() {
  const s = useApp(), { detail, fresh, settings, dark, index, newArea, media, placing, won } = s;
  const f = useFocus(detail);
  const fit = useMemo(() => f ? fitOf('d' + f.walk.id, f.pts) : null, [f]);
  const pics = useMemo(() => media.filter(m => m.walkId === detail), [media, detail]);
  if (!f) return null;
  const loop = settings.fill === 'loop', w = f.walk, got = fresh === w.id ? badges(s).filter(b => won.includes(b.id)) : [], a = area(newArea.get(w.id) ?? 0), b = area(f.area);
  const gpx = async () => { try { if (await saveFile(`walk-${dayKey(w.start)}.gpx`, toGpx([{ walk: w, pts: f.pts }]), 'application/gpx+xml') === 'saved') toast('GPXファイルを保存しました。'); } catch (e) { fail(e); } };
  return <div className="page detail" role="dialog" aria-label="散歩の詳細">
    <header className="top"><button className="icon-btn" onClick={() => set({ detail: null, placing: null })} aria-label="戻る"><Icon n="back" /></button><h1>{dateJa(w.start, true)}</h1></header>
    <div className="detail-map"><MapView label="この散歩のルート" base={settings.baseMap} dark={dark} theme={settings.theme} index={settings.showPaint ? index : null} focus={f} fit={fit} visible pad={[28, 28]}
      pics={pics} onPics={ids => { if (!placing) openMedia(ids); }} onTap={(lat, lng) => { if (placing) { editMedia(placing, { lat, lng }).then(() => toast('場所を決めました。'), fail); set({ placing: null }); } }} />
      {placing && <p className="place-hint">撮った場所を、地図の上でタップしてください<button className="link" onClick={() => set({ placing: null })}>やめる</button></p>}</div>
    <div className="scroll">
      {fresh === w.id && <div className="cheer"><Walker color={settings.theme.color} mood="joy" size={76} /><p><b>おつかれさま！</b>{(newArea.get(w.id) ?? 0) >= 1 ? `あたらしく ${a[0]}${a[1]} ぬれたよ` : loop ? (f.area >= 1 ? 'いつもの場所が また こくなったよ' : 'ぐるっと一周すると 中がぬれるよ') : 'いつもの道が また こくなったよ'}</p></div>}
      {got.length > 0 && <button className="card won" onClick={() => set({ page: 'badges' })}><span>あたらしいバッジ！</span><div>{got.map(b => <span key={b.id}><Medal b={b} size={78} /><b>{b.name}</b></span>)}</div></button>}
      <div className="big"><strong>{km(w.distance)}</strong><i>km</i><span>{timeJa(w.start)} 〜 {timeJa(w.end)}</span></div>
      <div className="card stats">
        <Stat label="歩行時間" v={dur(w.duration)} /><Stat label="平均ペース" v={pace(w.distance, w.duration)} u="/km" />
        <Stat label="消費カロリー(推定)" v={int(w.kcal)} u="kcal" /><Stat label="平均時速" v={w.duration ? (w.distance / 1000 / (w.duration / 3.6e6)).toFixed(1) : '0'} u="km/h" />
        <Stat label="新しく塗れた面積" v={a[0]} u={a[1]} /><Stat label={loop ? 'この散歩で囲んだ面積' : 'この散歩で歩いた面積'} v={b[0]} u={b[1]} />
      </div>
      <section className="block"><div className="block-h"><h2>写真と動画</h2><PickMedia className="link" onPick={fs => addMedia(fs, { walkId: w.id, start: w.start, end: w.end, pts: f.pts })}><Icon n="plus" size={18} />追加</PickMedia></div>
        {pics.length ? <MediaGrid ms={pics} /> : <p className="note">撮った時刻から、歩いた道のどこで撮ったかを探して地図に置きます。</p>}</section>
      {f.pts.some(p => p[4] === 2) && <p className="note">点線は、GPSが途切れていた区間を直線で補ったものです。距離には含みますが、地図は塗っていません。</p>}
      <button className="btn soft" onClick={() => set({ detail: null, focus: w.id, tab: 'map' })}><Icon n="map" size={20} />全体の地図で見る</button>
      <button className="btn soft" onClick={gpx}><Icon n="share" size={20} />ルートをGPXで書き出す</button>
      <button className="btn danger-text" onClick={async () => { if (await confirm('この散歩を削除しますか？', '距離の合計や地図の塗りつぶしからも消えます。' + (pics.length ? `写真・動画${pics.length}件も消えます。` : '') + '元に戻せません。', '削除', true)) deleteWalk(w.id).then(() => toast('散歩を削除しました。'), fail); }}>この散歩を削除</button>
    </div>
  </div>;
}
