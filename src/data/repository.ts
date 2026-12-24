import { tx } from './db';
import type { Settings, Track, TrackPoint, Walk } from '../core/types';
import { DEFAULTS } from '../core/defaults';

export interface WalkRecord { walk: Walk; pts: TrackPoint[] }
export interface LiveSession {
  id: string; start: number; activeMs: number; distance: number; state: 'recording' | 'paused'; savedAt: number;
}

export const uid = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

/** 保存先への窓口。画面側はここだけを使うので、保存方法を替えても画面は変えなくてよい */
export const repo = {
  async loadAll(): Promise<{ walks: Walk[]; tracks: Map<string, TrackPoint[]> }> {
    const [walks, tracks] = await Promise.all([
      tx<Walk[]>(['walks'], 'readonly', s => s('walks').getAll()),
      tx<Track[]>(['tracks'], 'readonly', s => s('tracks').getAll()),
    ]);
    return { walks: walks.filter(w => !w.deleted), tracks: new Map(tracks.map(t => [t.id, t.pts])) };
  },
  /** 記録の本体と経路を1つのトランザクションで保存する。fromLive=true なら記録途中の控えも同時に消す */
  save: (r: WalkRecord, fromLive = false) => tx<void>(['walks', 'tracks', 'live', 'kv'], 'readwrite', s => {
    s('walks').put(r.walk);
    s('tracks').put({ id: r.walk.id, pts: r.pts } satisfies Track);
    if (fromLive) { s('live').clear(); s('kv').delete('live'); }
  }),
  updateWalks: (ws: Walk[]) => tx<void>(['walks'], 'readwrite', s => { for (const w of ws) s('walks').put(w); }),
  remove: (w: Walk) => tx<void>(['walks', 'tracks'], 'readwrite', s => {
    s('walks').put({ ...w, deleted: true, updatedAt: Date.now() });
    s('tracks').delete(w.id);
  }),
  /** 端末内の散歩データを完全に消す(設定は残す) */
  wipe: () => tx<void>(['walks', 'tracks', 'live', 'kv'], 'readwrite', s => {
    s('walks').clear(); s('tracks').clear(); s('live').clear(); s('kv').delete('live');
  }),

  /** ---- 同期・バックアップ復元の共通処理 ---- */
  changesSince: async (t: number): Promise<{ walk: Walk; pts: TrackPoint[] }[]> => {
    const ws = await tx<Walk[]>(['walks'], 'readonly', s => s('walks').index('updatedAt').getAll(IDBKeyRange.lowerBound(t, true)));
    const ts = new Map((await tx<Track[]>(['tracks'], 'readonly', s => s('tracks').getAll())).map(x => [x.id, x.pts]));
    return ws.map(walk => ({ walk, pts: ts.get(walk.id) ?? [] }));
  },
  /** 外から来た記録を取り込む。同じidは更新日時が新しい方を残す */
  async merge(rs: WalkRecord[], restoreDeleted = false): Promise<{ added: number; updated: number; skipped: number }> {
    const cur = new Map((await tx<Walk[]>(['walks'], 'readonly', s => s('walks').getAll())).map(w => [w.id, w]));
    const r = { added: 0, updated: 0, skipped: 0 }, use: WalkRecord[] = [];
    for (const x of rs) {
      const c = cur.get(x.walk.id);
      if (c?.deleted && restoreDeleted) { use.push({ ...x, walk: { ...x.walk, updatedAt: Date.now() } }); r.added++; }
      else if (!c) { use.push(x); if (!x.walk.deleted) r.added++; }
      else if (x.walk.updatedAt > c.updatedAt) { use.push(x); r.updated++; }
      else r.skipped++;
    }
    await tx<void>(['walks', 'tracks'], 'readwrite', s => {
      for (const x of use) {
        s('walks').put(x.walk);
        if (x.walk.deleted) s('tracks').delete(x.walk.id); else s('tracks').put({ id: x.walk.id, pts: x.pts });
      }
    });
    return r;
  },

  /** ---- 設定 ---- */
  async loadSettings(): Promise<Settings> {
    const s = await tx<Partial<Settings> | undefined>(['kv'], 'readonly', g => g('kv').get('settings'));
    return mergeSettings(s);
  },
  saveSettings: (v: Settings) => tx<void>(['kv'], 'readwrite', s => { s('kv').put(v, 'settings'); }),
  async deviceId(): Promise<string> {
    const id = await tx<string | undefined>(['kv'], 'readonly', s => s('kv').get('deviceId'));
    if (id) return id;
    const n = uid();
    await tx<void>(['kv'], 'readwrite', s => { s('kv').put(n, 'deviceId'); });
    return n;
  },

  /** ---- 記録途中の控え(アプリが落ちても続きから再開するため) ---- */
  live: {
    begin: (v: LiveSession) => tx<void>(['kv', 'live'], 'readwrite', s => { s('live').clear(); s('kv').put(v, 'live'); }),
    put: (v: LiveSession, p?: TrackPoint) => tx<void>(['kv', 'live'], 'readwrite', s => { s('kv').put(v, 'live'); if (p) s('live').add(p); }),
    async load(): Promise<{ session: LiveSession; pts: TrackPoint[] } | null> {
      const session = await tx<LiveSession | undefined>(['kv'], 'readonly', s => s('kv').get('live'));
      return session ? { session, pts: await tx<TrackPoint[]>(['live'], 'readonly', s => s('live').getAll()) } : null;
    },
    clear: () => tx<void>(['kv', 'live'], 'readwrite', s => { s('kv').delete('live'); s('live').clear(); }),
  },
};

/** 古い版の設定に、増えた項目の初期値を補う */
export function mergeSettings(s?: Partial<Settings>): Settings {
  if (!s) return structuredClone(DEFAULTS);
  return {
    ...DEFAULTS, ...s,
    // 「囲んだ中を塗る」が加わる前の設定では、道が見えるように線も表示する
    showRoutes: s.fill ? s.showRoutes ?? true : true,
    profile: { ...DEFAULTS.profile, ...s.profile }, gps: { ...DEFAULTS.gps, ...s.gps }, theme: { ...DEFAULTS.theme, ...s.theme },
    savedThemes: (s.savedThemes ?? []).map(t => ({ ...DEFAULTS.theme, ...t })),
  };
}
