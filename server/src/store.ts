import { AsyncLocalStorage } from 'node:async_hooks';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Base } from './domain.ts';
import {
  commitStored,
  database,
  dataRoot,
  readStored,
  type FileShape,
  type Pending,
  type Stored,
} from './sqlite.ts';
import { HttpError, storageConflict } from './storage-errors.ts';

export { HttpError } from './storage-errors.ts';
export { closeDatabase, databaseFile, dataRoot } from './sqlite.ts';

const stamp = (previous = '') =>
  new Date(Math.max(Date.now(), (Date.parse(previous) || 0) + 1)).toISOString();
const queues = new Map<string, Promise<unknown>>();
const transaction = new AsyncLocalStorage<Map<string, Pending>>();

/** 같은 자료의 변경을 순서대로 실행함. 앞 작업 실패가 다음 작업을 막지 않음. */
export function serialize<T>(name: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(name) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  queues.set(name, next);
  return next;
}

/** 중첩된 업체·타겟·계정 변경도 함께 저장함. await 중에는 SQL 쓰기 잠금을 잡지 않음. */
export async function atomic<T>(work: () => Promise<T>): Promise<T> {
  if (transaction.getStore()) return work();
  const pending = new Map<string, Pending>();
  return transaction.run(pending, async () => {
    const result = await work();
    commitStored([...pending.values()]);
    return result;
  });
}

function load(name: string, kind: Stored['kind']): unknown {
  const pending = transaction.getStore();
  if (!pending) return readStored(name, kind).value;
  let entry = pending.get(name);
  if (!entry) {
    entry = { before: readStored(name, kind), changed: false };
    pending.set(name, entry);
  }
  return structuredClone(entry.changed ? entry.value : entry.before.value);
}

function stage(name: string, value: unknown) {
  const entry = transaction.getStore()?.get(name);
  if (!entry) throw new Error('저장 트랜잭션이 없음');
  entry.value = structuredClone(value);
  entry.changed = true;
}

/** 기존 호출부는 유지하면서 컬렉션의 각 자료를 SQLite의 별도 행으로 저장함. */
export class Collection<T extends Base> {
  readonly name: string;
  readonly prefix: string;
  constructor(name: string, prefix: string) {
    this.name = name;
    this.prefix = prefix;
  }
  private async load(): Promise<FileShape<T>> {
    return (
      (load(this.name, 'collection') as FileShape<T> | undefined) ?? {
        collection: this.name,
        version: 1,
        nextSeq: 1,
        updatedAt: '',
        items: [],
      }
    );
  }
  async all(): Promise<T[]> {
    return (await this.load()).items;
  }
  async get(id: string): Promise<T> {
    const item = (await this.all()).find((entry) => entry.id === id);
    if (!item) throw new HttpError(404, 'NOT_FOUND', `${id} 자료를 찾을 수 없습니다.`);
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
          stage(this.name, file);
        }
        return result;
      }),
    );
  }
}

export class Draft<T extends Base> {
  changed = false;
  private file: FileShape<T>;
  private prefix: string;
  constructor(file: FileShape<T>, prefix: string) {
    this.file = file;
    this.prefix = prefix;
  }
  get items(): readonly T[] {
    return this.file.items;
  }
  find(id: string, expectedUpdatedAt?: string): T {
    const item = this.file.items.find((entry) => entry.id === id);
    if (!item) throw new HttpError(404, 'NOT_FOUND', `${id} 자료를 찾을 수 없습니다.`);
    if (expectedUpdatedAt && expectedUpdatedAt !== item.updatedAt) throw storageConflict();
    return item;
  }
  insert(values: Omit<T, keyof Base>, user: string, id?: string): T {
    const now = stamp();
    const nextId = id ?? `${this.prefix}-${String(this.file.nextSeq++).padStart(4, '0')}`;
    if (this.file.items.some((item) => item.id === nextId))
      throw new HttpError(409, 'DUPLICATE', `${nextId} 자료가 이미 있습니다.`);
    const item = { ...values, id: nextId, createdAt: now, updatedAt: now, createdBy: user } as T;
    this.file.items.push(item);
    this.changed = true;
    return item;
  }
  update(id: string, patch: Partial<T>, expectedUpdatedAt?: string): T {
    const item = this.find(id, expectedUpdatedAt);
    const { id: _id, createdAt: _c, createdBy: _b, ...rest } = patch;
    Object.assign(item, rest, { updatedAt: stamp(item.updatedAt) });
    this.changed = true;
    return item;
  }
  remove(id: string, expectedUpdatedAt?: string): T {
    const item = this.find(id, expectedUpdatedAt);
    this.file.items = this.file.items.filter((entry) => entry !== item);
    this.changed = true;
    return item;
  }
}

/** 설정·로그인 계정처럼 한 묶음으로 수정하는 문서도 SQLite에 저장함. */
export class StoredDocument<T extends { updatedAt: string }> {
  readonly name: string;
  private fallback: () => T;
  constructor(name: string, fallback: () => T) {
    this.name = name;
    this.fallback = fallback;
  }
  async read(): Promise<T> {
    return (load(this.name, 'document') as T | undefined) ?? this.fallback();
  }
  replace(next: Omit<T, 'updatedAt'>, expectedUpdatedAt?: string): Promise<T> {
    return serialize(this.name, () =>
      atomic(async () => {
        const current = await this.read();
        if (current.updatedAt && expectedUpdatedAt !== current.updatedAt) throw storageConflict();
        const value = { ...next, updatedAt: stamp(current.updatedAt) } as T;
        stage(this.name, value);
        return value;
      }),
    );
  }
}

export async function listBackups() {
  const rows = database()
    .prepare(
      `SELECT name AS collection, count(*) AS count, max(stamp) AS latest
    FROM change_backups GROUP BY name ORDER BY name`,
    )
    .all();
  const items = rows.map((row) => ({
    collection: String(row.collection),
    count: Number(row.count),
    latest: String(row.latest),
  }));
  let files: string[] = [];
  try {
    files = (await readdir(path.join(dataRoot, 'backups', 'sqlite')))
      .filter((name) => name.endsWith('.sqlite'))
      .sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  if (files.length)
    items.push({ collection: 'sqlite', count: files.length, latest: files.at(-1)!.slice(0, 15) });
  return items;
}
