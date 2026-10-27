import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Base } from './domain.ts';

/**
 * JSON 파일 하나가 컬렉션 하나임. 파일 전체를 읽고 쓰며 쓰기는 컬렉션별로 직렬화함.
 * 저장은 임시 파일에 쓴 뒤 rename으로 교체하고, 바로 전 파일을 backups에 남김.
 */

export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type FileShape<T> = {
  collection: string;
  version: 1;
  nextSeq: number;
  updatedAt: string;
  items: T[];
};

const BACKUP_KEEP = 50;
export const dataRoot = path.resolve(
  process.env.CRM_DATA_DIR ?? path.join(import.meta.dirname, '..', '..', 'data'),
);

const stamp = () => new Date().toISOString();
const backupName = () =>
  new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fallback;
    throw error;
  }
}

/** tmp 기록 → 이전 파일 백업 → rename 교체 순서임. 백업은 최근 50개만 유지함. */
async function writeJson(name: string, value: unknown) {
  const file = path.join(dataRoot, `${name}.json`);
  const tmp = `${file}.tmp`;
  await mkdir(dataRoot, { recursive: true });
  await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  const backups = path.join(dataRoot, 'backups', name);
  try {
    await mkdir(backups, { recursive: true });
    await copyFile(
      file,
      path.join(backups, `${backupName()}-${process.hrtime.bigint() % 1000n}.json`),
    );
    const old = (await readdir(backups)).sort().slice(0, -BACKUP_KEEP);
    await Promise.all(old.map((entry) => rm(path.join(backups, entry))));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  await rename(tmp, file);
}

const queues = new Map<string, Promise<unknown>>();
/** 같은 이름의 쓰기를 순서대로 실행함. 앞 작업 실패가 다음 작업을 막지 않음. */
export function serialize<T>(name: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(name) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  queues.set(name, next);
  return next;
}

export class Collection<T extends Base> {
  readonly name: string;
  readonly prefix: string;
  constructor(name: string, prefix: string) {
    this.name = name;
    this.prefix = prefix;
  }

  private async load(): Promise<FileShape<T>> {
    return readJson<FileShape<T>>(path.join(dataRoot, `${this.name}.json`), {
      collection: this.name,
      version: 1,
      nextSeq: 1,
      updatedAt: stamp(),
      items: [],
    });
  }

  async all(): Promise<T[]> {
    return (await this.load()).items;
  }

  async get(id: string): Promise<T> {
    const item = (await this.all()).find((entry) => entry.id === id);
    if (!item) throw new HttpError(404, 'NOT_FOUND', `${id} 자료를 찾을 수 없습니다.`);
    return item;
  }

  /** 여러 변경을 한 번의 파일 쓰기로 처리함. mutate가 던지면 파일을 바꾸지 않음. */
  transact<R>(mutate: (draft: Draft<T>) => R | Promise<R>): Promise<R> {
    return serialize(this.name, async () => {
      const file = await this.load();
      const draft = new Draft(file, this.prefix);
      const result = await mutate(draft);
      if (draft.changed) {
        file.updatedAt = stamp();
        await writeJson(this.name, file);
      }
      return result;
    });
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

  /** expectedUpdatedAt을 주면 저장 값과 다를 때 409로 거절함. */
  find(id: string, expectedUpdatedAt?: string): T {
    const item = this.file.items.find((entry) => entry.id === id);
    if (!item) throw new HttpError(404, 'NOT_FOUND', `${id} 자료를 찾을 수 없습니다.`);
    if (expectedUpdatedAt && expectedUpdatedAt !== item.updatedAt)
      throw new HttpError(
        409,
        'CONFLICT',
        '다른 사용자가 먼저 변경했습니다. 최신 내용을 다시 확인해주세요.',
      );
    return item;
  }

  insert(values: Omit<T, keyof Base>, user: string, id?: string): T {
    const now = stamp();
    const item = {
      ...values,
      id: id ?? `${this.prefix}-${String(this.file.nextSeq++).padStart(4, '0')}`,
      createdAt: now,
      updatedAt: now,
      createdBy: user,
    } as T;
    this.file.items.push(item);
    this.changed = true;
    return item;
  }

  /** expectedUpdatedAt이 있으면 저장 값과 비교해 다른 사람의 먼저 변경을 409로 거절함. */
  update(id: string, patch: Partial<T>, expectedUpdatedAt?: string): T {
    const item = this.find(id, expectedUpdatedAt);
    const { id: _id, createdAt: _c, createdBy: _b, ...rest } = patch;
    Object.assign(item, rest, { updatedAt: stamp() });
    this.changed = true;
    return item;
  }

  /** 삭제도 수정과 같이 expectedUpdatedAt이 있으면 먼저 변경을 409로 거절함. */
  remove(id: string, expectedUpdatedAt?: string): T {
    const item = this.find(id, expectedUpdatedAt);
    this.file.items = this.file.items.filter((entry) => entry !== item);
    this.changed = true;
    return item;
  }
}

/** 컬렉션이 아닌 단일 JSON 문서(설정)임. */
export class JsonDocument<T extends { updatedAt: string }> {
  readonly name: string;
  private fallback: () => T;
  constructor(name: string, fallback: () => T) {
    this.name = name;
    this.fallback = fallback;
  }

  read(): Promise<T> {
    return readJson(path.join(dataRoot, `${this.name}.json`), this.fallback());
  }

  /** 한 번이라도 저장된 문서는 expectedUpdatedAt이 같아야 바꿈(빠지거나 다르면 409). 처음 저장만 기준 없이 받음. */
  replace(next: Omit<T, 'updatedAt'>, expectedUpdatedAt?: string): Promise<T> {
    return serialize(this.name, async () => {
      const current = await this.read();
      if (current.updatedAt && expectedUpdatedAt !== current.updatedAt)
        throw new HttpError(
          409,
          'CONFLICT',
          '다른 사용자가 먼저 변경했습니다. 최신 내용을 다시 확인해주세요.',
        );
      const value = { ...next, updatedAt: stamp() } as T;
      await writeJson(this.name, value);
      return value;
    });
  }
}

export async function listBackups() {
  const root = path.join(dataRoot, 'backups');
  const names = await readdir(root).catch(() => [] as string[]);
  return Promise.all(
    names.map(async (name) => {
      const files = (await readdir(path.join(root, name)).catch(() => [] as string[])).sort();
      return { collection: name, count: files.length, latest: files.at(-1)?.slice(0, 15) };
    }),
  );
}

export const filesRoot = path.join(dataRoot, 'files');
