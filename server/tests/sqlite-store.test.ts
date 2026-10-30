import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { sql, savedBackups, savedDocument } from './storage-helpers.ts';

let directory = '';
let store: typeof import('../src/store.ts');
let db: typeof import('../src/db.ts');
const stamp = '2026-10-01T00:00:00.000Z';
const original = {
  collection: 'companies',
  version: 1,
  nextSeq: 73,
  updatedAt: stamp,
  items: [
    {
      id: 'CO-0009',
      name: '원문 업체',
      aliases: ['브랜드'],
      category: '화주' as const,
      status: 'active' as const,
      ownerId: 'US-01',
      services: [],
      competitors: [],
      contacts: [],
      createdAt: stamp,
      updatedAt: stamp,
      createdBy: 'US-01',
    },
  ],
};
const maintenance = path.join(import.meta.dirname, '../src/storage-maintenance.ts');
const run = (data: string, args: string[]) =>
  JSON.parse(
    execFileSync(process.execPath, [maintenance, ...args], {
      env: { ...process.env, CRM_DATA_DIR: data, CRM_API_PORT: '59999' },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }),
  );

before(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'crm-sqlite-'));
  await writeFile(path.join(directory, 'companies.json'), JSON.stringify(original));
  await writeFile(
    path.join(directory, 'settings.json'),
    JSON.stringify({ updatedAt: stamp, users: [{ id: 'US-01', name: '관리자', active: true }] }),
  );
  await writeFile(
    path.join(directory, 'auth-accounts.json'),
    JSON.stringify({
      updatedAt: stamp,
      accounts: [{ id: 'AU-01', hash: 'hash-preserved', salt: 'salt-preserved' }],
    }),
  );
  process.env.CRM_DATA_DIR = directory;
  store = await import('../src/store.ts');
  db = await import('../src/db.ts');
});
after(async () => {
  store?.closeDatabase();
  if (directory) await rm(directory, { recursive: true, force: true });
});

test('JSON 원문·ID·순서·해시·다음 번호를 보존해 행별로 이관하고 원문을 따로 보관함', async () => {
  assert.deepEqual(await db.companies.all(), original.items);
  assert.equal(savedDocument(directory, 'auth-accounts').accounts[0].hash, 'hash-preserved');
  const mode = sql(
    directory,
    (database) => database.prepare('PRAGMA journal_mode').get()?.journal_mode,
  );
  assert.equal(mode, 'wal');
  const archives = await readdir(path.join(directory, 'legacy-json'));
  assert.equal(archives.length, 1);
  assert.deepEqual(
    JSON.parse(
      await readFile(path.join(directory, 'legacy-json', archives[0], 'companies.json'), 'utf8'),
    ),
    original,
  );
  const inserted = await db.companies.transact((draft) =>
    draft.insert({ ...original.items[0], name: '다음 업체' }, 'US-01'),
  );
  assert.equal(inserted.id, 'CO-0073');
  store.closeDatabase();
  assert.equal((await db.companies.all()).length, 2);
});

test('이관 후 남은 JSON을 수정해도 SQLite를 덮어쓰거나 새 자료를 지우지 않음', async () => {
  await writeFile(
    path.join(directory, 'companies.json'),
    JSON.stringify({ ...original, items: [] }),
  );
  store.closeDatabase();
  assert.equal((await db.companies.all()).length, 2);
});

test('여러 컬렉션을 바꾼 뒤 실패해도 SQLite 자료와 변경 전 백업이 함께 롤백됨', async () => {
  const before = await db.companies.all();
  const backupCount = savedBackups(directory, 'companies').length;
  await assert.rejects(
    store.atomic(async () => {
      await db.companies.transact((draft) => draft.update(before[0].id, { memo: '남으면 안 됨' }));
      await db.targets.transact((draft) =>
        draft.insert({ quarter: '2026-Q4', wonCount: 1 }, 'US-01'),
      );
      throw new Error('마지막 저장 실패');
    }),
    /마지막 저장 실패/,
  );
  assert.deepEqual(await db.companies.all(), before);
  assert.deepEqual(await db.targets.all(), []);
  assert.equal(savedBackups(directory, 'companies').length, backupCount);
});

test('커밋 대기 중인 변경은 다른 조회에 보이지 않으며 다른 프로세스의 먼저 수정을 409로 막음', async () => {
  const original = (await db.companies.all())[0];
  let release!: () => void;
  let started!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  const delayed = db.companies.transact(async (draft) => {
    draft.update(original.id, { memo: '늦은 수정' });
    started();
    await gate;
  });
  await ready;
  assert.deepEqual((await db.companies.all())[0], original);
  sql(directory, (database) => {
    database
      .prepare('UPDATE companies SET body=? WHERE id=?')
      .run(JSON.stringify({ ...original, memo: '먼저 저장' }), original.id);
    database.exec("UPDATE store_state SET revision=revision+1 WHERE name='companies'");
  });
  release();
  await assert.rejects(delayed, { status: 409 });
  assert.equal((await db.companies.get(original.id)).memo, '먼저 저장');
});

test('동시 등록의 ID가 겹치지 않고 변경 전 백업은 종류별 최근 50개만 유지함', async () => {
  const created = await Promise.all(
    Array.from({ length: 10 }, (_, index) =>
      db.companies.transact((draft) =>
        draft.insert({ ...original.items[0], name: `동시 ${index}` }, 'US-01'),
      ),
    ),
  );
  assert.equal(new Set(created.map((item) => item.id)).size, 10);
  for (let index = 0; index < 55; index++)
    await db.companies.transact((draft) => draft.update(created[0].id, { memo: String(index) }));
  assert.equal(savedBackups(directory, 'companies').length, 50);
});

test('계정·자료·제외 목록을 포함한 온라인 전체 백업은 새 폴더에서 그대로 복원됨', async () => {
  const { backupDatabase } = await import('../src/storage-backup.ts');
  await db.companyNews.transact((draft) =>
    draft.insert(
      {
        collectedAt: stamp,
        articles: [],
        excluded: [
          { title: '삭제한 기사', link: 'https://example.com/deleted', publishedAt: stamp },
        ],
      },
      'US-01',
      'CO-0009',
    ),
  );
  const restoreDirectory = path.join(directory, 'restored');
  await mkdir(restoreDirectory);
  const filename = await backupDatabase(path.join(restoreDirectory, 'crm.sqlite'));
  const backupBytes = await readFile(filename);
  await assert.rejects(backupDatabase(filename), /이미 있음/);
  assert.deepEqual(await readFile(filename), backupBytes);
  const copy = new DatabaseSync(filename, { readOnly: true });
  try {
    assert.equal(copy.prepare('PRAGMA integrity_check').get()?.integrity_check, 'ok');
  } finally {
    copy.close();
  }
  const restored = run(restoreDirectory, ['verify']);
  assert.equal(restored.counts.companies, (await db.companies.all()).length);
  assert.equal(savedDocument(restoreDirectory, 'auth-accounts').accounts[0].hash, 'hash-preserved');
  assert.equal(
    sql(
      restoreDirectory,
      (database) =>
        JSON.parse(String(database.prepare('SELECT body FROM company_news').get()!.body))
          .excluded[0].title,
    ),
    '삭제한 기사',
  );
  const commandDirectory = path.join(directory, 'restore-command');
  assert.equal(
    run(commandDirectory, ['restore', filename]).counts.companies,
    restored.counts.companies,
  );
  assert.equal(savedDocument(commandDirectory, 'auth-accounts').accounts[0].hash, 'hash-preserved');
  const replacement = (await import('../src/storage-backup.ts')).backupDatabase;
  await replacement(path.join(commandDirectory, 'replacement.sqlite'));
  const second = run(commandDirectory, [
    'restore',
    path.join(commandDirectory, 'replacement.sqlite'),
  ]);
  assert.equal(second.integrity, 'ok');
  assert.ok((await readdir(second.previousDatabase)).includes('crm.sqlite'));
});

test('잘못된 JSON 이관은 오류로 중단하고, 원문 수정 후 재실행하면 부분 자료 없이 이관됨', async () => {
  const broken = path.join(directory, 'broken');
  await mkdir(broken);
  await writeFile(path.join(broken, 'companies.json'), JSON.stringify(original));
  await writeFile(path.join(broken, 'settings.json'), '{invalid');
  assert.throws(() => run(broken, ['migrate']), /Command failed/);
  sql(broken, (database) => {
    assert.equal(database.prepare('SELECT count(*) count FROM companies').get()?.count, 0);
    assert.equal(database.prepare('PRAGMA user_version').get()?.user_version, 0);
  });
  await writeFile(
    path.join(broken, 'settings.json'),
    JSON.stringify({ updatedAt: stamp, users: [] }),
  );
  assert.equal(run(broken, ['migrate', '--compare-json']).counts.companies, 1);
});

test('이관한 DB에서 테이블이 유실되면 빈 자료로 재생성하지 않고 오류로 중단함', async () => {
  const damaged = path.join(directory, 'damaged');
  assert.equal(run(damaged, ['migrate']).integrity, 'ok');
  sql(damaged, (database) => database.exec('DROP TABLE companies'));
  assert.throws(() => run(damaged, ['verify']), /테이블이 유실됨/);
  sql(damaged, (database) =>
    assert.equal(
      database.prepare("SELECT count(*) count FROM sqlite_schema WHERE name='companies'").get()
        ?.count,
      0,
    ),
  );
});
