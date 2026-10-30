import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { storageConflict } from './storage-errors.ts';

export const dataRoot = path.resolve(
  process.env.CRM_DATA_DIR ?? path.join(import.meta.dirname, '..', '..', 'data'),
);
export const databaseFile = path.join(dataRoot, 'crm.sqlite');
export const collectionTables: Record<string, string> = {
  companies: 'companies',
  prospects: 'prospects',
  cases: 'cases',
  activities: 'activities',
  'weekly-reports': 'weekly_reports',
  quotes: 'quotes',
  targets: 'targets',
  'company-news': 'company_news',
};
export const documentNames = ['settings', 'auth-accounts'];
export type FileShape<T> = {
  collection: string;
  version: 1;
  nextSeq: number;
  updatedAt: string;
  items: T[];
};
export type Stored = {
  name: string;
  kind: 'collection' | 'document';
  revision: number;
  value: unknown;
};
export type Pending = { before: Stored; value?: unknown; changed: boolean };
let connection: DatabaseSync | undefined;

function tableFor(name: string) {
  if (!Object.hasOwn(collectionTables, name)) throw new Error(`알 수 없는 컬렉션: ${name}`);
  return collectionTables[name];
}

function schema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS store_state (
      name TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('collection','document')),
      revision INTEGER NOT NULL, next_seq INTEGER, updated_at TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS documents (
      name TEXT PRIMARY KEY REFERENCES store_state(name), body TEXT NOT NULL CHECK(json_valid(body))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS change_backups (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, stamp TEXT NOT NULL,
      body TEXT NOT NULL CHECK(json_valid(body))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS change_backups_name ON change_backups(name, id DESC);
    CREATE TABLE IF NOT EXISTS storage_migrations (
      version INTEGER PRIMARY KEY, migrated_at TEXT NOT NULL, manifest TEXT NOT NULL
    ) STRICT;
  `);
  for (const table of Object.values(collectionTables)) {
    db.exec(`CREATE TABLE IF NOT EXISTS ${table} (
      id TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body) AND json_extract(body, '$.id') = id),
      position INTEGER NOT NULL,
      updated_at TEXT GENERATED ALWAYS AS (json_extract(body, '$.updatedAt')) VIRTUAL,
      company_id TEXT GENERATED ALWAYS AS (json_extract(body, '$.companyId')) VIRTUAL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ${table}_company ON ${table}(company_id);
    CREATE INDEX IF NOT EXISTS ${table}_updated ON ${table}(updated_at);`);
  }
}

function validateLegacy(name: string, kind: Stored['kind'], value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`${name}: 잘못된 JSON 자료임`);
  const data = value as Record<string, unknown>;
  if (typeof data.updatedAt !== 'string') throw new Error(`${name}: 수정 시각이 없음`);
  if (kind === 'document') {
    if (!Array.isArray(data[name === 'settings' ? 'users' : 'accounts']))
      throw new Error(`${name}: 문서 목록 형식이 잘못됨`);
    return;
  }
  if (
    data.collection !== name ||
    data.version !== 1 ||
    !Array.isArray(data.items) ||
    !Number.isSafeInteger(data.nextSeq) ||
    Number(data.nextSeq) < 1
  )
    throw new Error(`${name}: 컬렉션 형식이 잘못됨`);
  const ids = new Set<string>();
  for (const item of data.items) {
    if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id))
      throw new Error(`${name}: 비어 있거나 중복된 ID가 있음`);
    ids.add(item.id);
  }
}

function writeValue(
  db: DatabaseSync,
  name: string,
  kind: Stored['kind'],
  value: unknown,
  revision: number,
) {
  const data = value as FileShape<{ id: string }>;
  db.prepare(
    `INSERT INTO store_state(name,kind,revision,next_seq,updated_at) VALUES(?,?,?,?,?)
    ON CONFLICT(name) DO UPDATE SET revision=excluded.revision,next_seq=excluded.next_seq,updated_at=excluded.updated_at`,
  ).run(name, kind, revision, kind === 'collection' ? data.nextSeq : null, data.updatedAt);
  if (kind === 'document') {
    db.prepare(
      'INSERT INTO documents(name,body) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET body=excluded.body',
    ).run(name, JSON.stringify(value));
    return;
  }
  const table = tableFor(name);
  const previous = new Map(
    db
      .prepare(`SELECT id,body,position FROM ${table}`)
      .all()
      .map((row) => [row.id, row]),
  );
  const upsert = db.prepare(`INSERT INTO ${table}(id,body,position) VALUES(?,?,?)
    ON CONFLICT(id) DO UPDATE SET body=excluded.body,position=excluded.position`);
  const ids = new Set<string>();
  for (const [position, item] of data.items.entries()) {
    if (ids.has(item.id)) throw new Error(`${name}: 중복 ID ${item.id}`);
    ids.add(item.id);
    const body = JSON.stringify(item);
    const old = previous.get(item.id);
    if (!old || old.body !== body || old.position !== position) upsert.run(item.id, body, position);
  }
  const remove = db.prepare(`DELETE FROM ${table} WHERE id=?`);
  for (const id of previous.keys()) if (!ids.has(String(id))) remove.run(id);
}

/** JSON 원문을 별도 보관한 뒤 전체를 한 SQL 트랜잭션으로 가져옴. 완료 후에는 JSON을 다시 읽지 않음. */
function importLegacy(db: DatabaseSync) {
  const inputs: { name: string; kind: Stored['kind']; bytes: Buffer; value: unknown }[] = [];
  for (const [name, kind] of [
    ...Object.keys(collectionTables).map((name) => [name, 'collection'] as const),
    ...documentNames.map((name) => [name, 'document'] as const),
  ]) {
    const filename = path.join(dataRoot, `${name}.json`);
    if (!existsSync(filename)) continue;
    const bytes = readFileSync(filename);
    const value: unknown = JSON.parse(bytes.toString('utf8'));
    validateLegacy(name, kind, value);
    inputs.push({ name, kind, bytes, value });
  }
  const manifest = inputs.map((input) => ({
    name: input.name,
    bytes: input.bytes.length,
    sha256: createHash('sha256').update(input.bytes).digest('hex'),
  }));
  db.exec('BEGIN IMMEDIATE');
  try {
    // 다른 프로세스가 먼저 초기화를 마쳤으면 원문을 다시 덮어쓰지 않음.
    if ((db.prepare('PRAGMA user_version').get()?.user_version as number) !== 0) {
      db.exec('ROLLBACK');
      return;
    }
    if (inputs.length) {
      const archive = path.join(
        dataRoot,
        'legacy-json',
        new Date().toISOString().replace(/[:.]/g, '-'),
      );
      mkdirSync(archive, { recursive: true });
      for (const input of inputs)
        writeFileSync(path.join(archive, `${input.name}.json`), input.bytes, { mode: 0o600 });
      writeFileSync(path.join(archive, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', {
        mode: 0o600,
      });
    }
    for (const input of inputs) writeValue(db, input.name, input.kind, input.value, 1);
    db.prepare('INSERT INTO storage_migrations(version,migrated_at,manifest) VALUES(1,?,?)').run(
      new Date().toISOString(),
      JSON.stringify(manifest),
    );
    db.exec('PRAGMA application_id = 1129467185; PRAGMA user_version = 1; COMMIT');
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

export function database(): DatabaseSync {
  if (connection) return connection;
  mkdirSync(dataRoot, { recursive: true });
  const db = new DatabaseSync(databaseFile, { timeout: 5000 });
  try {
    const appId = Number(db.prepare('PRAGMA application_id').get()?.application_id);
    const version = Number(db.prepare('PRAGMA user_version').get()?.user_version);
    if (
      (appId && appId !== 1129467185) ||
      ![0, 1].includes(version) ||
      (version === 1 && appId !== 1129467185)
    )
      throw new Error('지원하지 않는 CRM SQLite 파일임');
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;');
    if (!version) {
      schema(db);
      importLegacy(db);
    }
    // 이미 이관한 DB의 유실 테이블을 빈 테이블로 다시 만들지 않음.
    const tables = new Set(
      db
        .prepare("SELECT name FROM sqlite_schema WHERE type='table'")
        .all()
        .map((row) => String(row.name)),
    );
    for (const name of [
      'store_state',
      'documents',
      'change_backups',
      'storage_migrations',
      ...Object.values(collectionTables),
    ])
      if (!tables.has(name)) throw new Error(`SQLite 테이블이 유실됨: ${name}`);
    chmodSync(databaseFile, 0o600);
    connection = db;
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function closeDatabase() {
  connection?.close();
  connection = undefined;
}

export function readStored(name: string, kind: Stored['kind']): Stored {
  if (kind === 'collection') tableFor(name);
  else if (!documentNames.includes(name)) throw new Error(`알 수 없는 문서: ${name}`);
  const db = database();
  // 메타데이터와 실제 행을 같은 읽기 스냅샷에서 읽음.
  const ownTransaction = !db.isTransaction;
  if (ownTransaction) db.exec('BEGIN');
  try {
    const state = db.prepare('SELECT * FROM store_state WHERE name=?').get(name);
    if (!state) return { name, kind, revision: 0, value: undefined };
    if (state.kind !== kind) throw new Error(`${name}: 저장 자료 종류가 다름`);
    if (kind === 'document') {
      const row = db.prepare('SELECT body FROM documents WHERE name=?').get(name);
      if (!row) throw new Error(`${name}: 문서가 유실됨`);
      return { name, kind, revision: Number(state.revision), value: JSON.parse(String(row.body)) };
    }
    const items = db
      .prepare(`SELECT body FROM ${tableFor(name)} ORDER BY position`)
      .all()
      .map((row) => JSON.parse(String(row.body)));
    return {
      name,
      kind,
      revision: Number(state.revision),
      value: {
        collection: name,
        version: 1,
        nextSeq: Number(state.next_seq),
        updatedAt: String(state.updated_at),
        items,
      },
    };
  } finally {
    if (ownTransaction) db.exec('ROLLBACK');
  }
}

/** 대기·외부 조회·정리는 먼저 끝내고, 실제 쓰기와 충돌 검사는 짧은 SQL 트랜잭션 안에서 처리함. */
export function commitStored(pending: Pending[]) {
  if (!pending.some((item) => item.changed)) return;
  const db = database();
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const { before } of pending) {
      const current = db.prepare('SELECT revision FROM store_state WHERE name=?').get(before.name);
      if (Number(current?.revision ?? 0) !== before.revision) throw storageConflict();
    }
    for (const { before, value, changed } of pending) {
      if (!changed) continue;
      if (before.revision) {
        db.prepare('INSERT INTO change_backups(name,stamp,body) VALUES(?,?,?)').run(
          before.name,
          new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15),
          JSON.stringify(before.value),
        );
        db.prepare(
          `DELETE FROM change_backups WHERE name=? AND id NOT IN
          (SELECT id FROM change_backups WHERE name=? ORDER BY id DESC LIMIT 50)`,
        ).run(before.name, before.name);
      }
      writeValue(db, before.name, before.kind, value, before.revision + 1);
    }
    db.exec('COMMIT');
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}
