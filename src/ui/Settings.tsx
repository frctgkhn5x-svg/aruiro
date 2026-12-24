import { useEffect, useRef, useState } from 'react';
import type { GpsSettings, Profile } from '../core/types';
import { bmr } from '../core/calories';
import { dayKey } from '../core/dates';
import { saveFile, toCsv, toGpx } from '../data/backup';
import { mergeSettings } from '../data/repository';
import { isNative } from '../tracking/location';
import { allRecords, ask, backupNow, confirm, fail, openBackup, restoreBackup, recalcCalories, saveSettings, set, toast, useApp, useTracker, wipeAll } from './store';
import { dateJa, int } from './format';
import { Card, Icon, NumRow, Pick, Range, Seg, Sheet, Switch } from './kit';
import { MapOptions } from './MapScreen';
import ThemeEditor, { ThemeStrip } from './ThemeEditor';

const GPS_PRESETS: Record<string, [string, Partial<GpsSettings>]> = {
  fine: ['精度優先', { interval: 1, maxAccuracy: 25, minMove: 4 }], normal: ['標準', { interval: 2, maxAccuracy: 35, minMove: 5 }], eco: ['省電力', { interval: 5, maxAccuracy: 50, minMove: 8 }],
};
export default function Settings() {
  const s = useApp(), t = useTracker(), { profile: p, gps: g, theme } = s.settings;
  const [sheet, setSheet] = useState<'color' | 'map' | null>(null), [busy, setBusy] = useState(false), file = useRef<HTMLInputElement>(null);
  const [use, setUse] = useState('');
  useEffect(() => { void navigator.storage?.estimate?.().then(async e => setUse(`使用量 約${((e.usage ?? 0) / 1048576).toFixed(1)}MB${await navigator.storage.persisted?.() ? '・自動削除されない保存' : ''}`)).catch(() => {}); }, [s.walks]);
  const up = (x: Partial<Profile>) => saveSettings({ profile: { ...p, ...x } }), ug = (x: Partial<GpsSettings>) => saveSettings({ gps: { ...g, ...x } });
  const preset = Object.keys(GPS_PRESETS).find(k => Object.entries(GPS_PRESETS[k][1]).every(([a, b]) => g[a as keyof GpsSettings] === b)) ?? 'custom';
  const out = async (kind: 'csv' | 'gpx') => {
    if (!s.walks.length) return toast('書き出す記録がまだありません。');
    setBusy(true);
    try {
      const d = dayKey(Date.now()), r = kind === 'csv' ? await saveFile(`aruiro-${d}.csv`, toCsv(s.walks), 'text/csv') : await saveFile(`aruiro-${d}.gpx`, toGpx(allRecords()), 'application/gpx+xml');
      if (r === 'saved') toast('ファイルを保存しました。');
    } catch (e) { fail(e); }
    setBusy(false);
  };
  const load = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try {
      const b = await openBackup(f);
      const a = await ask({ title: `${b.records.length}件の散歩を読み込みますか？`, body: '' + (b.media.length ? `写真・動画${b.media.length}件も読み込みます。` : '') + '今ある記録は残したまま追加します。同じ記録は重複しません。' + (b.dropped ? `壊れている${b.dropped}件は除きます。` : ''), actions: [{ label: '記録だけ読み込む', value: 'rec', kind: 'primary' }, ...(b.settings ? [{ label: '記録と設定を読み込む', value: 'all' }] : []), { label: 'キャンセル', value: 'no' }] });
      if (a !== 'no') { const r = await restoreBackup(b, a === 'all' ? mergeSettings(b.settings) : undefined); toast(`${r.added}件を追加、${r.updated}件を更新しました。${r.pics ? `写真・動画は${r.pics}件です。` : ''}${r.skipped ? `${r.skipped}件はすでにありました。` : ''}`); }
    } catch (e) { fail(e); }
    if (file.current) file.current.value = '';
    setBusy(false);
  };
  return <main className="page scroll">
    <header className="title"><h1>設定</h1></header>
    <div className="card flush"><button className="row" onClick={() => set({ page: 'guide' })}><span className="row-t">使い方</span><Icon n="next" size={18} /></button></div>
    <Card title="目標" note="達成した日は、今週のスタンプに金色の輪が付きます。">
      <Switch label="1日の目標を決める" on={s.settings.goal > 0} onChange={on => saveSettings({ goal: on ? 3000 : 0 })} />
      {s.settings.goal > 0 && <div className="row-pad"><Range label="1日に歩く距離" value={s.settings.goal / 1000} min={0.5} max={20} step={0.5} unit="km" onChange={v => saveSettings({ goal: v * 1000 })} /></div>}
    </Card>
    <Card title="からだとカロリー" note={<>推定値です。実際の消費量は、体質・坂道・荷物などで変わります。{p.method === 'mets'
      ? '計算式: METs(歩く速さごとの運動強度)× 体重 × 時間 × 1.05。この方法では年齢・性別・身長は使いません。使うときは「個人補正」を選んでください。'
      : `計算式: METs × 安静時代謝(基礎代謝 × 1.1)× 時間。あなたの基礎代謝は約${int(bmr(p))} kcal/日です(国立健康・栄養研究所の式)。`}</>}>
      <NumRow label="体重" value={p.weight} min={20} max={250} step={0.1} unit="kg" onChange={weight => up({ weight })} />
      <NumRow label="身長" value={p.height} min={100} max={230} unit="cm" onChange={height => up({ height })} />
      <NumRow label="年齢" value={p.age} min={5} max={110} unit="歳" onChange={age => up({ age })} />
      <Pick label="性別(任意)" value={p.sex} options={[['none', '設定しない'], ['male', '男性'], ['female', '女性']]} onChange={sex => up({ sex })} />
      <Pick label="歩行ペース" value={p.pace} options={[['auto', 'GPSの速さを使う'], ['slow', 'ゆっくり 3.2km/h'], ['normal', 'ふつう 4.4km/h'], ['brisk', '速め 5.6km/h'], ['fast', 'かなり速い 6.4km/h']]} onChange={pace => up({ pace })} />
      <Pick label="計算方法" value={p.method} options={[['mets', '標準(体重)'], ['bmr', '個人補正']]} onChange={method => up({ method })} />
      <button className="row link" disabled={!s.walks.length} onClick={async () => { if (await confirm('過去のカロリーを計算し直しますか？', 'すべての散歩を、今の体重と計算方法で計算し直します。', '計算し直す')) recalcCalories().then(() => toast('過去のカロリーを計算し直しました。'), fail); }}>過去の記録も今の設定で計算し直す</button>
    </Card>
    <Card title="地図と色">
      <button className="row" onClick={() => setSheet('color')}><span className="row-t">塗りつぶしの色</span><ThemeStrip t={theme} dark={s.dark} n={5} /></button>
      <button className="row" onClick={() => setSheet('map')}><span className="row-t">背景・塗る場所・ルート線</span><span className="sub">{s.settings.fill === 'loop' ? '囲んだ中' : `左右 ${s.settings.brush}m`}</span></button>
    </Card>
    <Card title="GPS" note={isNative() ? '画面を消しても、他のアプリを使っていても記録を続けます。' : 'Web版は、画面が消えるとOSがGPSを止めます。記録中は画面を点けたままにし、ポケットに入れるときは「ポケットモード」を使ってください。'}>
      <div className="row-pad"><Seg label="GPSの設定" value={preset} onChange={k => GPS_PRESETS[k] && ug(GPS_PRESETS[k][1])} options={[...Object.entries(GPS_PRESETS).map(([k, v]) => [k, v[0]] as [string, string]), ...(preset === 'custom' ? [['custom', 'カスタム'] as [string, string]] : [])]} /></div>
      {!isNative() && <Switch label="記録中は画面を消さない" on={g.keepAwake} onChange={keepAwake => ug({ keepAwake })} />}
      <Switch label="途切れた区間の距離を補う" note="30分以内なら、直線距離を加えます(地図は塗りません)" on={g.bridgeGaps} onChange={bridgeGaps => ug({ bridgeGaps })} />
      <details><summary>詳しい設定</summary><div className="row-pad">
        <Range label="測位の間隔" value={g.interval} min={1} max={15} unit="秒" onChange={interval => ug({ interval })} />
        <Range label="使う測位の誤差の上限" value={g.maxAccuracy} min={10} max={100} step={5} unit="m" onChange={maxAccuracy => ug({ maxAccuracy })} />
        <Range label="静止とみなす動き" value={g.minMove} min={2} max={20} unit="m" onChange={minMove => ug({ minMove })} />
        <Range label="歩行とみなす速さの上限" value={g.maxSpeed} min={6} max={25} unit="km/h" onChange={maxSpeed => ug({ maxSpeed })} note="これより速い移動は、乗り物やGPSの飛びとして距離に含めません。" />
      </div></details>
      {t.state !== 'idle' && <p className="note in">変更は、次の散歩から反映されます。</p>}
    </Card>
    <Card title="表示">
      <div className="row-pad"><Seg label="外観" value={s.settings.appearance} onChange={appearance => saveSettings({ appearance })} options={[['auto', '端末に合わせる'], ['light', 'ライト'], ['dark', 'ダーク']]} /></div>
      <Pick label="週の始まり" value={s.settings.weekStart} options={[[1, '月曜日'], [0, '日曜日']]} onChange={weekStart => saveSettings({ weekStart: weekStart as 0 | 1 })} />
    </Card>
    <Card title="データ" note={`${s.walks.length}件の散歩${s.media.length ? `と、写真・動画${s.media.length}件` : ''}をこの端末に保存しています。${s.settings.backup.at ? `最後のバックアップは${dateJa(s.settings.backup.at, true)}です。` : 'まだバックアップしていません。'}${use}。新しい散歩があると、2週間ごとにホームでお知らせします。`}>
      <button className="row link" disabled={busy} onClick={async () => { setBusy(true); try { await backupNow(); } catch (e) { fail(e); } setBusy(false); }}>{busy ? '準備しています…' : 'バックアップを書き出す'}</button>
      <button className="row link" disabled={busy || t.state !== 'idle'} onClick={() => file.current?.click()}>バックアップから復元</button>
      <button className="row link" disabled={busy} onClick={() => out('csv')}>記録の一覧をCSVで書き出す</button>
      <button className="row link" disabled={busy} onClick={() => out('gpx')}>全ルートをGPXで書き出す</button>
      <button className="row danger-text" disabled={busy || t.state !== 'idle' || !s.walks.length} onClick={async () => {
        if (await confirm('すべての散歩を削除しますか？', `${s.walks.length}件の記録と塗りつぶし${s.media.length ? `、写真・動画${s.media.length}件` : ''}が消えます。設定は残ります。`, '次へ', true) && await confirm('本当に削除しますか？', 'バックアップがない場合、元に戻せません。', 'すべて削除', true)) wipeAll().then(() => toast('すべての散歩を削除しました。'), fail);
      }}>すべての散歩を削除</button>
      <input ref={file} type="file" accept=".json,.zip,application/json,application/zip" hidden data-testid="import" onChange={e => void load(e.target.files?.[0])} />
    </Card>
    <p className="note center">あるいろ {__APP_VERSION__}<br />記録はこの端末の中だけに保存されます。</p>
    {sheet === 'color' && <Sheet title="塗りつぶしの色" onClose={() => setSheet(null)}><ThemeEditor /></Sheet>}
    {sheet === 'map' && <Sheet title="地図の表示" onClose={() => setSheet(null)}><MapOptions /></Sheet>}
  </main>;
}
