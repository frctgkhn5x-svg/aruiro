/** IndexedDB の薄いラッパー。版を上げるときは upgrade に追記する */
const NAME = 'aruiro', VERSION = 2;
export type Store = 'walks' | 'tracks' | 'kv' | 'live' | 'media' | 'blobs' | 'towns';
let conn: Promise<IDBDatabase> | null = null;

export class StorageError extends Error {
  constructor(cause: unknown) {
    const n = (cause as DOMException | null)?.name;
    super(n === 'QuotaExceededError'
      ? '端末の空き容量が足りないため保存できませんでした。不要なデータを削除してください。'
      : 'データの保存・読み込みに失敗しました。プライベートブラウズ中は保存できないことがあります。');
    this.name = 'StorageError';
    this.cause = cause;
  }
}

function open(): Promise<IDBDatabase> {
  return conn ??= new Promise<IDBDatabase>((ok, ng) => {
    const r = indexedDB.open(NAME, VERSION);
    r.onupgradeneeded = e => {
      const db = r.result;
      if (e.oldVersion < 1) {
      db.createObjectStore('walks', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
      db.createObjectStore('tracks', { keyPath: 'id' });
      db.createObjectStore('kv');
      db.createObjectStore('live', { autoIncrement: true });
      }
      if (e.oldVersion < 2) {
        // 写真・動画(情報と本体を分け、一覧を開くときに本体を読まずに済むようにする)と、市区町村の道路
        db.createObjectStore('media', { keyPath: 'id' });
        db.createObjectStore('blobs');
        db.createObjectStore('towns', { keyPath: 'code' });
      }
    };
    r.onsuccess = () => {
      const db = r.result;
      // iOSは裏に回ったアプリの接続を切ることがあるため、次回つなぎ直す
      db.onclose = () => { conn = null; };
      db.onversionchange = () => { db.close(); conn = null; };
      ok(db);
    };
    r.onerror = () => ng(r.error);
    r.onblocked = () => ng(new Error('blocked'));
  }).catch(e => { conn = null; throw new StorageError(e); });
}

export async function tx<T>(stores: Store[], mode: IDBTransactionMode, fn: (s: (n: Store) => IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const db = await open();
    try {
      return await new Promise<T>((ok, ng) => {
        const t = db.transaction(stores, mode);
        const req = fn(n => t.objectStore(n));
        t.oncomplete = () => ok((req ? req.result : undefined) as T);
        t.onabort = () => ng(t.error ?? new Error('abort'));
        t.onerror = () => ng(t.error);
      });
    } catch (e) {
      if ((e as DOMException)?.name === 'InvalidStateError' && attempt === 0) { conn = null; continue; }
      throw new StorageError(e);
    }
  }
}
