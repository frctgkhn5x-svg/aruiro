import { repo, type WalkRecord } from './repository';

/**
 * 将来のクラウド同期の差し込み口。
 * Firebase / Supabase / 自作API などを使うときは、このインターフェースを実装して syncOnce に渡す。
 * 記録は id・updatedAt・deleted を持つため、「新しい方を残す」方式でそのまま同期できる。
 */
export interface SyncAdapter {
  /** cursor 以降にサーバーで変わった記録と、次回用の cursor を返す */
  pull(cursor: string | null): Promise<{ records: WalkRecord[]; cursor: string }>;
  push(records: WalkRecord[]): Promise<void>;
}
export interface SyncState { cursor: string | null; pushedAt: number }

export async function syncOnce(a: SyncAdapter, st: SyncState): Promise<SyncState> {
  const startedAt = Date.now();
  const { records, cursor } = await a.pull(st.cursor);
  await repo.merge(records);
  const local = await repo.changesSince(st.pushedAt);
  if (local.length) await a.push(local);
  return { cursor, pushedAt: startedAt };
}
