import { useEffect, useMemo, useRef, useState } from 'react';
import type { Media } from '../core/types';
import { extOf, mediaRepo, thumbUrl } from '../data/media';
import { saveFile } from '../data/backup';
import { dayKey } from '../core/dates';
import { confirm, deleteMedia, editMedia, fail, get, set, toast, useApp } from './store';
import { dateJa, timeJa } from './format';
import { Icon } from './kit';

/** カメラまたは写真ライブラリを開くボタン */
export function PickMedia({ onPick, className, children, label }: { onPick: (f: File[]) => Promise<void>; className: string; children: React.ReactNode; label?: string }) {
  const [busy, setBusy] = useState(false);
  return <label className={className + (busy ? ' busy' : '')} aria-label={label}>
    <input type="file" accept="image/*,video/*" multiple disabled={busy} data-testid="pick" onChange={async e => {
      const fs = [...(e.target.files ?? [])]; e.target.value = '';
      if (!fs.length) return;
      setBusy(true); try { await onPick(fs); } catch (x) { fail(x); } setBusy(false);
    }} />{busy ? <><i className="spin" />{!label && '追加中…'}</> : children}</label>;
}
export function Tile({ m, onOpen }: { m: Media; onOpen: () => void }) {
  const u = thumbUrl(m);
  return <button className="tile" onClick={onOpen} aria-label={`${m.kind === 'photo' ? '写真' : '動画'} ${timeJa(m.t)}${m.caption ? ' ' + m.caption : ''}`}>{u ? <img src={u} alt="" /> : <Icon n="film" size={26} />}{m.kind === 'video' && <i><Icon n="play" size={14} fill /></i>}</button>;
}
export const MediaGrid = ({ ms }: { ms: Media[] }) => <div className="tiles">{ms.map((m, i) => <Tile key={m.id} m={m} onOpen={() => set({ viewer: { ids: ms.map(x => x.id), i } })} />)}</div>;

export function Viewer() {
  const { viewer: v, media, walks } = useApp();
  const list = useMemo(() => v ? v.ids.map(id => media.find(m => m.id === id)).filter((m): m is Media => !!m) : [], [v, media]);
  const i = Math.min(v?.i ?? 0, list.length - 1), m = list[i];
  const [src, setSrc] = useState<{ id: string; url: string } | null>(null), [cap, setCap] = useState(''), x0 = useRef<number | null>(null);
  useEffect(() => { if (v && !list.length) set({ viewer: null }); }, [v, list.length]);
  useEffect(() => {
    if (!m) return;
    setCap(m.caption);
    let url = '', gone = false;
    mediaRepo.body(m.id).then(b => {
      if (gone) return;
      if (!b) return toast('この写真・動画の本体が見つかりませんでした。');
      url = URL.createObjectURL(b.type ? b : new Blob([b], { type: m.mime })); setSrc({ id: m.id, url });
    }, fail);
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [m?.id]);
  if (!v || !m) return null;
  const go = (n: number) => { if (n >= 0 && n < list.length) set({ viewer: { ids: v.ids, i: v.ids.indexOf(list[n].id) } }); };
  const saved = walks.some(w => w.id === m.walkId);
  const save = async () => { try { const b = await mediaRepo.body(m.id); if (b && await saveFile(`${dayKey(m.t)}-${m.id.slice(0, 6)}.${extOf(m)}`, b, m.mime) === 'saved') toast('保存しました。'); } catch (e) { fail(e); } };
  return <div className="viewer" role="dialog" aria-label="写真と動画">
    <header><button className="icon-btn" onClick={() => set({ viewer: null })} aria-label="閉じる"><Icon n="close" /></button><span>{dateJa(m.t)} {timeJa(m.t)}</span><span className="count">{list.length > 1 ? `${i + 1}/${list.length}` : ''}</span></header>
    <div className="stage-m" onPointerDown={e => { x0.current = e.clientX; }} onPointerUp={e => { const d = e.clientX - (x0.current ?? e.clientX); x0.current = null; if (Math.abs(d) > 60) go(i + (d < 0 ? 1 : -1)); }}>
      {src?.id === m.id ? m.kind === 'photo' ? <img src={src.url} alt={m.caption || '散歩の写真'} draggable={false} /> : <video src={src.url} controls playsInline preload="metadata" onError={() => toast('この端末では再生できない形式の動画です。「保存」から他のアプリで開けます。')} /> : <i className="spin" />}
      {i > 0 && <button className="nav l" onClick={() => go(i - 1)} aria-label="前へ"><Icon n="back" /></button>}{i < list.length - 1 && <button className="nav r" onClick={() => go(i + 1)} aria-label="次へ"><Icon n="next" /></button>}
    </div>
    <footer>
      <input value={cap} maxLength={100} placeholder="ひとことメモ" aria-label="ひとことメモ" onChange={e => setCap(e.target.value)} onBlur={() => { if (cap !== m.caption) editMedia(m.id, { caption: cap.trim() }).catch(fail); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      <div>
        {saved && <button onClick={() => set({ viewer: null, detail: m.walkId, placing: m.id, page: null, toast: null })}><Icon n="pin" size={20} />{m.lat == null ? '場所を決める' : '場所を変える'}</button>}
        <button onClick={save}><Icon n="share" size={20} />保存</button>
        <button onClick={async () => { if (await confirm(m.kind === 'photo' ? 'この写真を削除しますか？' : 'この動画を削除しますか？', 'アプリの中から消えます。元の写真アプリのデータは消えません。', '削除', true)) deleteMedia(m.id).catch(fail); }}><Icon n="trash" size={20} />削除</button>
      </div>
    </footer>
  </div>;
}
export const openMedia = (ids: string[]) => set({ viewer: { ids, i: 0 } });
export const mediaOf = (walkId: string) => get().media.filter(m => m.walkId === walkId);
