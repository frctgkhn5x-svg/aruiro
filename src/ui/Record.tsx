import { useRef, useState } from 'react';
import { calories } from '../core/calories';
import { GPS_ERROR_TEXT, isNative, openOsSettings, type GpsErrorKind } from '../tracking/location';
import { tracker, type GpsStatus } from '../tracking/tracker';
import { PickMedia } from './MediaUi';
import { addMedia, fail, finishWalk, get, saveSettings, set, toast, useApp, useTracker } from './store';
import { area, clock, int, km, pace } from './format';
import { Icon, Sheet, Stat } from './kit';
import { Walker } from './Walker';

const STATUS: Record<GpsStatus, [string, string]> = {
  searching: ['GPSを探しています', 'warn'], good: ['GPS良好', 'ok'], weak: ['GPSの精度が低いため待機中', 'warn'], lost: ['GPSが途切れています', 'bad'],
  vehicle: ['速すぎる移動を除外中', 'warn'], denied: [GPS_ERROR_TEXT.denied, 'bad'], unavailable: ['位置情報を取得できません', 'bad'], timeout: ['GPSを探しています', 'warn'], insecure: [GPS_ERROR_TEXT.insecure, 'bad'], unsupported: [GPS_ERROR_TEXT.unsupported, 'bad'],
};
const begin = async () => {
  const { settings } = get();
  set({ tab: 'map', focus: null, detail: null });
  try { await tracker.start(settings.gps, settings); } catch (e) { fail(e); }
};
export function StartButton({ big }: { big?: boolean }) {
  const { settings } = useApp(), t = useTracker(), [ask, setAsk] = useState(false);
  if (t.state !== 'idle') return <button className="btn start" onClick={() => set({ tab: 'map' })}><Icon n="map" size={22} />記録中の散歩を見る</button>;
  return <>
    <button className={'btn start' + (big ? ' big-start' : '')} onClick={() => settings.consent ? void begin() : setAsk(true)}><Icon n="play" size={22} fill />おさんぽスタート</button>
    {ask && <Sheet title="位置情報の使い方" onClose={() => setAsk(false)}>
      <ul className="consent">
        <li><b>使う目的</b>歩いた距離の計算と、地図の塗りつぶしだけに使います。</li>
        <li><b>取得するとき</b>散歩の記録中と、現在地ボタンを押したときだけです。</li>
        <li><b>保存する場所</b>この端末の中だけです。記録がサーバーへ送られることはありません。</li>
        <li><b>地図の画像</b>表示する範囲の画像を、国土地理院などの地図サービスから読み込みます。</li>
      </ul>
      <p className="note">次の画面で端末から確認が出たら「許可」を選んでください。{isNative() ? '画面を消しても記録を続けるには、設定で「常に」または「使用中のみ許可」を選びます。' : ''}</p>
      <button className="btn primary" onClick={() => { saveSettings({ consent: true }); setAsk(false); void begin(); }}>同意して散歩を始める</button>
    </Sheet>}
  </>;
}

export function PermissionHelp({ kind, onClose }: { kind: GpsErrorKind; onClose: () => void }) {
  return <Sheet title="位置情報を使えません" onClose={onClose}>
    <p>{GPS_ERROR_TEXT[kind]}</p>
    {kind === 'denied' && (isNative() ? <button className="btn primary" onClick={() => void openOsSettings()}>設定を開く</button> : <ul className="consent">
      <li><b>iPhone</b>「設定」→「プライバシーとセキュリティ」→「位置情報サービス」をオンにし、「Safariのサイト」を「使用中のみ」、「正確な位置情報」をオンにします。</li>
      <li><b>Android</b>アドレスバー左のアイコン →「権限」→「位置情報」を許可します。</li></ul>)}
    {kind === 'insecure' && <p className="note">https:// で始まるアドレスから開いてください。</p>}
  </Sheet>;
}

export function RecordPanel() {
  const t = useTracker(), { settings } = useApp();
  const [pocket, setPocket] = useState(false), [busy, setBusy] = useState(false), [help, setHelp] = useState<GpsErrorKind | null>(null);
  if (t.state === 'idle') return null;
  const [text, tone] = t.state === 'paused' ? ['一時停止中', 'warn'] : STATUS[t.gps];
  const a = area(tracker.paint.current.area), err = t.gps === 'denied' || t.gps === 'insecure' || t.gps === 'unsupported';
  const end = async () => { setBusy(true); try { const r = await finishWalk(); if (r === 'discarded') { toast('保存せずに終了しました。'); set({ tab: 'home' }); } } catch (e) { fail(e); } setBusy(false); };
  return <div className="rec" data-testid="rec">
    <Walker color={settings.theme.color} mood={t.state === 'paused' ? 'sleep' : tone === 'bad' ? 'oops' : 'walk'} size={64} className="rec-pet" />
    <div className="rec-top"><span className={'gps ' + tone}>{text}{t.state === 'recording' && t.acc != null && tone === 'ok' ? `(誤差 約${Math.round(t.acc)}m)` : ''}</span>
      {err && t.state === 'recording' ? <button className="link" onClick={() => setHelp(t.gps as GpsErrorKind)}>解決方法</button> : !isNative() && t.state === 'recording' && <button className="link" onClick={() => setPocket(true)}><Icon n="moon" size={16} />ポケットモード</button>}</div>
    <div className="rec-main"><strong data-testid="rec-km">{km(t.distance)}</strong><i>km</i><span className="rec-time">{clock(t.activeMs)}</span></div>
    <div className="rec-stats"><Stat label="ペース" v={pace(t.distance, t.activeMs)} u="/km" /><Stat label="推定" v={int(calories(t.distance, t.activeMs, settings.profile))} u="kcal" /><Stat label={tracker.paint.fill === 'loop' ? '囲んだ面積' : '歩いた面積'} v={a[0]} u={a[1]} /></div>
    <div className="rec-btns">{t.state === 'recording'
      ? <button className="btn soft" onClick={() => tracker.pause()}><Icon n="pause" size={20} />一時停止</button>
      : <button className="btn primary" onClick={() => tracker.resume().catch(fail)}><Icon n="play" size={20} fill />再開</button>}
      <PickMedia className="btn cam" label="写真・動画を撮る" onPick={fs => addMedia(fs, { walkId: tracker.id, start: t.start, end: Date.now(), pts: tracker.pts, here: t.here })}><Icon n="camera" size={25} /></PickMedia>
      <button className="btn stop" disabled={busy} onClick={end}><Icon n="stop" size={20} fill />終了</button></div>
    {pocket && <Pocket onExit={() => setPocket(false)} />}
    {help && <PermissionHelp kind={help} onClose={() => setHelp(null)} />}
  </div>;
}

/** 画面を点けたまま誤操作を防ぐ、黒い画面。Web版でポケットに入れて歩くためのもの */
function Pocket({ onExit }: { onExit: () => void }) {
  const t = useTracker(), [v, setV] = useState(0), done = useRef(false);
  return <div className="pocket">
    <div><strong>{km(t.distance)}<i>km</i></strong><span>{clock(t.activeMs)}</span><small>{t.gps === 'good' ? '記録中' : STATUS[t.gps][0]}</small></div>
    <p>画面を点けたまま記録しています。<br />電源ボタンは押さず、このままポケットへ。</p>
    <label className="unlock"><span>右へスライドして解除</span><input type="range" min={0} max={100} value={v} aria-label="右へスライドして解除"
      onChange={e => { const n = +e.target.value; if (n - v > 45) return; setV(n); if (n >= 95 && !done.current) { done.current = true; onExit(); } }} onPointerUp={() => setV(0)} /></label>
  </div>;
}
/** 他の画面を見ている間も記録中だと分かる帯 */
export function MiniBar() {
  const t = useTracker(), { tab } = useApp();
  if (t.state === 'idle' || tab === 'map') return null;
  return <button className="mini" onClick={() => set({ tab: 'map' })}><i className={t.state} />{t.state === 'paused' ? '一時停止中' : '記録中'}<b>{km(t.distance)} km</b><span>{clock(t.activeMs)}</span><Icon n="next" size={16} /></button>;
}
