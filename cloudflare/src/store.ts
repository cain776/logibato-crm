import { AsyncLocalStorage } from "node:async_hooks";
import type { Base } from "../../server/src/domain.ts";
import { Draft, stamp, type FileShape } from "../../server/src/store-draft.ts";
import { HttpError, storageConflict } from "../../server/src/storage-errors.ts";
import {
  commitStored,
  database,
  readStored,
  type Pending,
  type Stored,
} from "./d1.ts";
import { currentRuntime } from "./runtime.ts";
export { HttpError } from "../../server/src/storage-errors.ts";
export { Draft } from "../../server/src/store-draft.ts";
const transaction = new AsyncLocalStorage<{
  reads: Map<string, Promise<Pending>>;
  extra: D1PreparedStatement[];
  checks: D1PreparedStatement[];
}>();
export function stageSQL(statement: D1PreparedStatement) {
  const current = transaction.getStore();
  if (!current) throw new Error("저장 트랜잭션이 없음");
  current.extra.push(statement);
}
export function stageCheck(statement: D1PreparedStatement) {
  const current = transaction.getStore();
  if (!current) throw new Error("저장 트랜잭션이 없음");
  current.checks.push(statement);
}

/** 같은 요청 안에서만 변경 순서를 지킴. 다른 요청의 I/O Promise를 공유하지 않음. */
export function serialize<T>(name: string, task: () => Promise<T>) {
  const queues = currentRuntime().queues;
  const next = (queues.get(name) ?? Promise.resolve())
    .catch(() => undefined)
    .then(task);
  queues.set(name, next);
  return next;
}
export async function atomic<T>(work: () => Promise<T>): Promise<T> {
  if (transaction.getStore()) return work();
  const pending = new Map<string, Promise<Pending>>();
  return transaction.run(
    { reads: pending, extra: [], checks: [] },
    async () => {
      const result = await work();
      await commitStored(
        await Promise.all(pending.values()),
        transaction.getStore()!.extra,
        transaction.getStore()!.checks,
      );
      return result;
    },
  );
}
async function load(name: string, kind: Stored["kind"]) {
  const pending = transaction.getStore()?.reads;
  if (!pending) return (await readStored(name, kind)).value;
  let loading = pending.get(name);
  if (!loading) {
    loading = readStored(name, kind).then((before) => ({
      before,
      changed: false,
    }));
    pending.set(name, loading);
  }
  const entry = await loading;
  return structuredClone(entry.changed ? entry.value : entry.before.value);
}
async function stage(name: string, value: unknown) {
  const entry = await transaction.getStore()?.reads.get(name);
  if (!entry) throw new Error("저장 트랜잭션이 없음");
  entry.value = structuredClone(value);
  entry.changed = true;
}
export class Collection<T extends Base> {
  readonly name: string;
  readonly prefix: string;
  constructor(name: string, prefix: string) {
    this.name = name;
    this.prefix = prefix;
  }
  private async load(): Promise<FileShape<T>> {
    return (
      ((await load(this.name, "collection")) as FileShape<T> | undefined) ?? {
        collection: this.name,
        version: 1,
        nextSeq: 1,
        updatedAt: "",
        items: [],
      }
    );
  }
  async all(): Promise<T[]> {
    return (await this.load()).items;
  }
  async get(id: string): Promise<T> {
    const item = (await this.all()).find((entry) => entry.id === id);
    if (!item)
      throw new HttpError(404, "NOT_FOUND", `${id} 자료를 찾을 수 없습니다.`);
    return item;
  }
  transact<R>(mutate: (draft: Draft<T>) => R | Promise<R>): Promise<R> {
    return serialize(this.name, () =>
      atomic(async () => {
        const file = await this.load();
        const draft = new Draft(file, this.prefix);
        const result = await mutate(draft);
        if (draft.changed) {
          file.updatedAt = stamp(file.updatedAt);
          await stage(this.name, file);
        }
        return result;
      }),
    );
  }
}
export class StoredDocument<T extends { updatedAt: string }> {
  readonly name: string;
  private fallback: () => T;
  constructor(name: string, fallback: () => T) {
    this.name = name;
    this.fallback = fallback;
  }
  async read(): Promise<T> {
    return (
      ((await load(this.name, "document")) as T | undefined) ?? this.fallback()
    );
  }
  replace(next: Omit<T, "updatedAt">, expectedUpdatedAt?: string): Promise<T> {
    return serialize(this.name, () =>
      atomic(async () => {
        const current = await this.read();
        if (current.updatedAt && expectedUpdatedAt !== current.updatedAt)
          throw storageConflict();
        const value = { ...next, updatedAt: stamp(current.updatedAt) } as T;
        await stage(this.name, value);
        return value;
      }),
    );
  }
}
export async function listBackups() {
  const { results } = await database()
    .prepare(
      "SELECT name AS collection,count(*) AS count,max(stamp) AS latest FROM change_backups GROUP BY name ORDER BY name",
    )
    .all();
  return results.map((row) => ({
    collection: String(row.collection),
    count: Number(row.count),
    latest: String(row.latest),
  }));
}
