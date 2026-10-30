import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { backup, DatabaseSync } from 'node:sqlite';
import { backupDatabase } from './storage-backup.ts';
import {
  closeDatabase,
  collectionTables,
  database,
  databaseFile,
  dataRoot,
  documentNames,
  readStored,
} from './sqlite.ts';

const names = [...Object.keys(collectionTables), ...documentNames];

export async function verifyStorage(compareJson = false) {
  const db = database();
  assert.deepEqual(Object.values(db.prepare('PRAGMA integrity_check').get()!), ['ok']);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  const counts: Record<string, number> = {};
  for (const name of names) {
    const kind = Object.hasOwn(collectionTables, name) ? 'collection' : 'document';
    const stored = readStored(name, kind).value;
    if (compareJson && existsSync(path.join(dataRoot, `${name}.json`))) {
      const original = JSON.parse(await readFile(path.join(dataRoot, `${name}.json`), 'utf8'));
      if (!isDeepStrictEqual(stored, original)) throw new Error(`${name} JSON과 SQLite가 다름`);
    }
    if (kind === 'collection')
      counts[name] = (stored as { items: unknown[] } | undefined)?.items.length ?? 0;
    else if (name === 'auth-accounts')
      counts[name] = (stored as { accounts: unknown[] } | undefined)?.accounts.length ?? 0;
    else counts[name] = (stored as { users: unknown[] } | undefined)?.users.length ?? 0;
  }
  return {
    databaseFile,
    integrity: 'ok',
    journalMode: db.prepare('PRAGMA journal_mode').get()?.journal_mode,
    counts,
  };
}

async function restore(source: string | undefined) {
  if (!source) throw new Error('복원할 .sqlite 백업 경로가 필요함');
  const filename = path.resolve(source);
  if (filename === databaseFile) throw new Error('현재 DB 자체를 복원 원본으로 사용할 수 없음');
  let serving = false;
  try {
    await fetch(`http://127.0.0.1:${process.env.CRM_API_PORT ?? 5187}/api/health`, {
      signal: AbortSignal.timeout(1000),
    });
    serving = true;
  } catch {
    /* 기동 중인 서버가 없어야 함. */
  }
  if (serving) throw new Error('먼저 CRM 서버를 중지해야 복원할 수 있음');
  const sourceDb = new DatabaseSync(filename, { readOnly: true });
  const temporary = path.join(dataRoot, `.restore-${randomUUID()}.sqlite`);
  try {
    assert.equal(
      sourceDb.prepare('PRAGMA application_id').get()?.application_id,
      1129467185,
      'CRM DB 백업이 아님',
    );
    assert.equal(
      sourceDb.prepare('PRAGMA user_version').get()?.user_version,
      1,
      '지원하지 않는 DB 버전임',
    );
    assert.deepEqual(Object.values(sourceDb.prepare('PRAGMA integrity_check').get()!), ['ok']);
    await mkdir(dataRoot, { recursive: true });
    await backup(sourceDb, temporary);
  } finally {
    sourceDb.close();
  }
  closeDatabase();
  const old = path.join(
    dataRoot,
    'backups',
    'pre-restore',
    new Date().toISOString().replace(/[:.]/g, '-'),
  );
  await mkdir(old, { recursive: true });
  const moved: string[] = [];
  try {
    for (const suffix of ['', '-wal', '-shm']) {
      const current = databaseFile + suffix;
      if (existsSync(current)) {
        await rename(current, path.join(old, path.basename(current)));
        moved.push(current);
      }
    }
    await rename(temporary, databaseFile);
  } catch (error) {
    for (const current of moved.reverse())
      await rename(path.join(old, path.basename(current)), current);
    throw error;
  }
  return { ...(await verifyStorage()), previousDatabase: old };
}

async function main() {
  const [command = 'verify', argument] = process.argv.slice(2);
  try {
    if (command === 'migrate' || command === 'verify') {
      console.log(
        JSON.stringify(await verifyStorage(process.argv.includes('--compare-json')), null, 2),
      );
    } else if (command === 'backup') {
      console.log(
        JSON.stringify({ backup: await backupDatabase(argument && path.resolve(argument)) }),
      );
    } else if (command === 'restore') {
      console.log(JSON.stringify(await restore(argument), null, 2));
    } else if (command === 'export-json') {
      if (!argument) throw new Error('내보낼 폴더 경로가 필요함');
      const directory = path.resolve(argument);
      const values = names
        .map((name) => ({
          name,
          value: readStored(name, Object.hasOwn(collectionTables, name) ? 'collection' : 'document')
            .value,
        }))
        .filter((item) => item.value !== undefined);
      for (const { name } of values)
        if (existsSync(path.join(directory, `${name}.json`)))
          throw new Error('대상 폴더에 같은 JSON 파일이 있음');
      await mkdir(directory, { recursive: true });
      for (const { name, value } of values)
        await writeFile(
          path.join(directory, `${name}.json`),
          JSON.stringify(value, null, 2) + '\n',
          { flag: 'wx', mode: 0o600 },
        );
      console.log(JSON.stringify({ directory, files: values.length }));
    } else throw new Error('migrate, verify, backup, restore, export-json 중 하나를 지정해야 함');
  } finally {
    closeDatabase();
  }
}

// 검증 함수는 운영 복사본 검사에서도 가져다 씀.
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename))
  await main();
