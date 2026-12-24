import { useEffect, useMemo, useRef, useState } from 'react';
import { addUnit, dayKey, dayNumber, fromKey, startOf } from '../core/dates';
import type { BaseMap } from '../core/types';
import { BASEMAPS, isVector } from '../map/layers';
import { PALETTES } from '../map/vectorStyle';
import MapView, { fitOf } from '../map/MapView';
import { currentPosition, type GpsErrorKind } from '../tracking/location';
import { buildIndex, saveSettings, set, toast, useApp, useTracker, type Period } from './store';
import { area, dateJa, km } from './format';
import { Icon, Range, Seg, Sheet, Switch } from './kit';
import { PermissionHelp, RecordPanel, StartButton } from './Record';
import { openMedia } from './MediaUi';
import ThemeEditor from './ThemeEditor';
import { useFocus, WalkRow } from './walk';

export default function MapScreen({ visible }: { visible: boolean }) {
  const s = useApp(), t = useTracker(), { settings, walks, tracks, mapPeriod: pd, dark } = s;
  const [sheet, setSheet] = useState<'color' | 'layers' | 'walks' | 'period' | null>(null);
  const [here, setHere] = useState<{ lat: number; lng: number; acc?: number } | null>(null), [follow, setFollow] = useState(true);
  const [busy, setBusy] = useState(false), [help, setHelp] = useState<GpsErrorKind | null>(null);
  const live = t.state !== 'idle', focus = useFocus(live ? null : s.focus);
  useEffect(() => { if (live) setFollow(true); }, [live]);

  // 期間で絞ったときは、その期間の散歩だけで塗り直す
  const [from, to] = useMemo((): [number, number] => {
    if (pd.kind === 'all') return [0, Infinity];
    if (pd.kind === 'custom') return [pd.from ? +fromKey(pd.from) : 0, pd.to ? +addUnit(fromKey(pd.to), 'day', 1) : Infinity];
    return [+startOf(new Date(), pd.kind, settings.weekStart), Infinity];
  }, [pd, settings.weekStart]);
  const list = useMemo(() => pd.kind === 'all' ? walks : walks.filter(w => w.start >= from && w.start < to), [walks, from, to, pd]);
  const index = useMemo(() => pd.kind === 'all' ? s.index : buildIndex(list, tracks, settings).index, [list, s.index, pd, settings.brush, settings.fill]);
  const routes = useMemo(() => settings.showRoutes ? list.slice(0, 300).map(w => tracks.get(w.id) ?? []) : [], [list, tracks, settings.showRoutes]);

  const first = useRef<ReturnType<typeof fitOf>>(null);
  if (!first.current && walks[0]) first.current = fitOf('init', tracks.get(walks[0].id) ?? []);
  const fit = live ? null : focus ? fitOf('f' + focus.walk.id, focus.pts) : first.current;

  const locate = async () => {
    if (live && t.here) { setFollow(false); requestAnimationFrame(() => setFollow(true)); return; }
    setBusy(true);
    try { const f = await currentPosition(); setHere(f); setFollow(false); requestAnimationFrame(() => setFollow(true)); }
    catch (k) { if (k === 'timeout' || k === 'unavailable') toast('現在地を取得できませんでした。空の見える場所でもう一度お試しください。'); else setHelp(k as GpsErrorKind); }
    setBusy(false);
  };
  const tap = (lat: number, lng: number) => {
    const n = index.countAt(lat, lng);
    if (n) toast(settings.fill === 'loop' ? `ここは${n}回囲んでいます。` : `ここは${n}回歩いています。`);
  };
  const pics = useMemo(() => { if (pd.kind === 'all' || live) return s.media; const ids = new Set(list.map(w => w.id)); return s.media.filter(m => ids.has(m.walkId)); }, [s.media, list, pd, live]);
  const a = area(index.area);
  const names: Record<Period['kind'], string> = { all: 'すべて', week: '今週', month: '今月', year: '今年', custom: pd.from || pd.to ? `${pd.from?.slice(5).replace('-', '/') ?? ''}〜${pd.to?.slice(5).replace('-', '/') ?? ''}` : '期間を選ぶ' };
  return <main className="page map-page" hidden={!visible}>
    <MapView label="歩いた場所の地図" base={settings.baseMap} dark={dark} theme={settings.theme} index={settings.showPaint ? index : null} focus={focus} live={live} routes={routes} thin={settings.fill === 'loop'}
      here={live ? t.here && { ...t.here, acc: t.acc } : here} follow={follow} onUserMove={() => setFollow(false)} onTap={tap} pics={settings.showMedia ? pics : undefined} onPics={openMedia} onBaseFail={() => toast('この地図を読み込めなかったため、淡色の地図を表示しています。')} fit={fit} visible={visible} pad={[80, live ? 260 : 170]} />
    <div className="chips" role="group" aria-label="表示する期間">{(['all', 'year', 'month', 'week', 'custom'] as const).map(k => <button key={k} aria-pressed={pd.kind === k} onClick={() => k === 'custom' ? setSheet('period') : set({ mapPeriod: { kind: k } })}>{names[k]}</button>)}</div>
    <div className="map-btns">
      <button onClick={locate} disabled={busy} aria-label="現在地へ移動" className={live && follow ? 'on' : ''}><Icon n="locate" /></button>
      <button onClick={() => setSheet('color')} aria-label="塗りつぶしの色"><Icon n="palette" /></button>
      <button onClick={() => setSheet('layers')} aria-label="地図の表示設定"><Icon n="layers" /></button>
      <button onClick={() => saveSettings({ showRoutes: !settings.showRoutes })} aria-pressed={settings.showRoutes} className={settings.showRoutes ? 'on' : ''} aria-label="ルートの線を表示"><Icon n="route" /></button>
      <button onClick={() => setSheet('walks')} aria-label="過去の散歩を選ぶ"><Icon n="list" /></button>
    </div>
    <div className="map-foot">
      {live ? <RecordPanel /> : <>
        {focus ? <div className="pill"><i style={{ background: settings.theme.currentColor }} />{dateJa(focus.walk.start)}・{km(focus.walk.distance)} km<button className="icon-btn" aria-label="強調をやめる" onClick={() => set({ focus: null })}><Icon n="close" size={16} /></button></div>
          : <div className="pill"><i style={{ background: settings.theme.color }} />{pd.kind === 'all' ? '塗った面積' : names[pd.kind]} <b>{a[0]} {a[1]}</b></div>}
        <StartButton /></>}
    </div>
    {sheet === 'color' && <Sheet title="塗りつぶしの色" clear onClose={() => setSheet(null)}><ThemeEditor /></Sheet>}
    {sheet === 'layers' && <Sheet title="地図の表示" clear onClose={() => setSheet(null)}><MapOptions /></Sheet>}
    {sheet === 'walks' && <Sheet title="過去の散歩" onClose={() => setSheet(null)}>{list.length ? <div className="card flush">{list.slice(0, 200).map(w => <WalkRow key={w.id} w={w} onOpen={() => { set({ focus: w.id }); setSheet(null); }} />)}</div> : <p className="note">この期間の記録はありません。</p>}{live && <p className="note">記録中は、選んだ散歩を強調できません。終了後に確認してください。</p>}</Sheet>}
    {sheet === 'period' && <PeriodSheet onClose={() => setSheet(null)} />}
    {help && <PermissionHelp kind={help} onClose={() => setHelp(null)} />}
  </main>;
}
function PeriodSheet({ onClose }: { onClose: () => void }) {
  const { mapPeriod: p, walks } = useApp();
  const [f, setF] = useState(p.from ?? (walks.length ? dayKey(walks[walks.length - 1].start) : '')), [t, setT] = useState(p.to ?? dayKey(Date.now()));
  const bad = !!f && !!t && dayNumber(+fromKey(f)) > dayNumber(+fromKey(t));
  return <Sheet title="期間を選ぶ" onClose={onClose}>
    <div className="card pad dates"><label>開始日<input type="date" value={f} max={t || undefined} onChange={e => setF(e.target.value)} /></label><label>終了日<input type="date" value={t} min={f || undefined} onChange={e => setT(e.target.value)} /></label></div>
    {bad && <p className="err">終了日は開始日より後にしてください。</p>}
    <button className="btn primary" disabled={bad || (!f && !t)} onClick={() => { set({ mapPeriod: { kind: 'custom', from: f || undefined, to: t || undefined } }); onClose(); }}>この期間で塗りつぶしを表示</button>
  </Sheet>;
}
/** 地図の雰囲気が分かる小さな見本 */
function BaseThumb({ k, dark }: { k: BaseMap; dark: boolean }) {
  const v = isVector(k) ? PALETTES[k][dark ? 'dark' : 'light'] : null;
  const [land, water, green, road, major] = v ? [v.land, v.water, v.wood, v.road, v.majorCasing]
    : k === 'photo' ? ['#7d8a6a', '#2f4d5e', '#4c6343', '#b9b5a6', '#cfcabb'] : k === 'std' ? ['#ffffff', '#bed2ff', '#d5ecc4', '#ffd28a', '#5ab46a'] : k === 'osm' ? ['#f2efe9', '#aad3df', '#add19e', '#ffffff', '#fcd6a4'] : ['#fafafa', '#cfdcf5', '#eef0ea', '#d5d5d5', '#bdbdbd'];
  return <svg viewBox="0 0 90 56" aria-hidden="true"><rect width="90" height="56" fill={land} /><path d="M0 40Q24 30 40 44T90 42V56H0z" fill={water} /><circle cx="68" cy="14" r="13" fill={green} />
    <path d="M-2 22L92 28M30-2L24 38" stroke={road} strokeWidth="4.5" fill="none" /><path d="M50-2L58 60" stroke={major} strokeWidth="6" /></svg>;
}
export function MapOptions() {
  const { settings: s, dark } = useApp();
  return <>
    <h3>背景の地図</h3>
    <div className="bases" role="group" aria-label="背景の地図">{([['pastel', 'パステル'], ['chic', 'シック'], ...Object.entries(BASEMAPS).map(([k, v]) => [k, v.name])] as [BaseMap, string][]).map(([k, n]) =>
      <button key={k} type="button" aria-pressed={s.baseMap === k} onClick={() => saveSettings({ baseMap: k })}><BaseThumb k={k} dark={dark} />{n}</button>)}</div>
    <p className="note">パステル・シック・世界はOpenStreetMapのデータ、淡色・標準・写真は国土地理院の地図(日本国内)です。</p>
    <div className="card pad">
      <Switch label="塗りつぶしを表示" on={s.showPaint} onChange={showPaint => saveSettings({ showPaint })} />
      <Switch label="写真と動画を表示" on={s.showMedia} onChange={showMedia => saveSettings({ showMedia })} />
      <Switch label="ルートの線を表示" note="新しい順に300件まで" on={s.showRoutes} onChange={showRoutes => saveSettings({ showRoutes })} />
      <Seg label="塗る場所" value={s.fill} onChange={fill => saveSettings({ fill })} options={[['loop', '囲んだ中'], ['road', '歩いた道']]} />
      <p className="note">{s.fill === 'loop' ? 'ぐるっと一周した内側を塗ります。出発した所の約40m以内に戻れば、一周とみなします。行って戻るだけの道は、線だけになります。' : '歩いた線の両側を塗ります。'}</p>
      {s.fill === 'road' && <Range label="塗る幅(歩いた線の左右)" value={s.brush} min={5} max={50} unit="m" onChange={brush => saveSettings({ brush })} note="変えると、過去の記録も同じ幅で塗り直します。" />}
    </div>
  </>;
}
