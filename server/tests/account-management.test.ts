import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import type { AuthUser } from '../src/auth-accounts.ts';
import { savedDocument, sql } from './storage-helpers.ts';

type Client = { cookie: string; csrfToken: string; user: AuthUser };
const port = 5460 + Math.floor(Math.random() * 100);
const url = `http://127.0.0.1:${port}`;
const password = '4826';
let dataDir = '';
let server: ChildProcess;
let admin: Client;
let account: AuthUser;
let member: Client;

async function call(method: string, route: string, body?: unknown, client?: Client) {
  const response = await fetch(url + route, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(client ? { cookie: client.cookie, 'x-csrf-token': client.csrfToken } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return {
    status: response.status,
    body: (await response.json()) as any,
    headers: response.headers,
  };
}

async function login(username: string): Promise<Client> {
  const result = await call('POST', '/api/auth/login', { username, password });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return {
    user: result.body.user,
    csrfToken: result.body.csrfToken,
    cookie: result.headers.get('set-cookie')!.split(';')[0],
  };
}

const input = (patch: Record<string, unknown> = {}) => ({
  username: account.username,
  name: account.name,
  role: account.role,
  active: account.active,
  updatedAt: account.updatedAt,
  settingsUpdatedAt: account.settingsUpdatedAt,
  ...patch,
});

async function savedSettings() {
  return savedDocument(dataDir, 'settings');
}

before(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), 'crm-account-management-'));
  await writeFile(
    path.join(dataDir, 'settings.json'),
    JSON.stringify({
      updatedAt: '2026-10-01T00:00:00.000Z',
      users: [
        { id: 'US-01', name: '관리자', active: true },
        { id: 'US-02', name: '기존 담당자', active: true },
      ],
    }),
  );
  const previous = process.env.CRM_DATA_DIR;
  process.env.CRM_DATA_DIR = dataDir;
  try {
    const { createInitialAdmin } = await import('../src/auth-accounts.ts');
    await createInitialAdmin({ username: 's-admin', password, userId: 'US-01' });
  } finally {
    (await import('../src/store.ts')).closeDatabase();
    if (previous === undefined) delete process.env.CRM_DATA_DIR;
    else process.env.CRM_DATA_DIR = previous;
  }
  server = spawn(process.execPath, [path.join(import.meta.dirname, '..', 'src', 'main.ts')], {
    env: {
      ...process.env,
      CRM_DATA_DIR: dataDir,
      CRM_API_PORT: String(port),
      CRM_API_HOST: '127.0.0.1',
      CRM_PUBLIC_ORIGIN: '',
      CRM_COOKIE_SECURE: 'false',
    },
    stdio: 'pipe',
  });
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      if ((await fetch(url + '/api/health')).ok) {
        ready = true;
        break;
      }
    } catch {
      /* 기동 대기 */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(ready, '계정 관리 테스트 서버가 시작되지 않음');
  admin = await login('s-admin');
});

after(async () => {
  if (server?.exitCode === null) {
    const stopped = once(server, 'exit');
    server.kill();
    await stopped;
  }
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

test('아이디와 이름으로 준비 계정을 만들며 담당자를 자동 등록하고 대소문자 중복을 막음', async () => {
  const created = await call(
    'POST',
    '/api/auth/accounts',
    { username: 'Colin', name: 'Colin', role: 'member' },
    admin,
  );
  assert.equal(created.status, 201);
  account = created.body;
  assert.equal(account.username, 'Colin');
  assert.equal(account.name, 'Colin');
  assert.equal(account.passwordSet, false);
  assert.equal(account.active, false);
  assert.equal(account.userId, 'US-03');
  assert.equal(typeof account.settingsUpdatedAt, 'string');
  const settings = await savedSettings();
  assert.equal(settings.users.find((user: any) => user.id === account.userId).active, true);
  assert.deepEqual(
    settings.users.slice(0, 2).map((user: any) => user.id),
    ['US-01', 'US-02'],
  );
  assert.equal(
    (await call('POST', '/api/auth/login', { username: 'colin', password })).status,
    401,
  );
  assert.equal(
    (
      await call(
        'POST',
        '/api/auth/accounts',
        { username: 'COLIN', name: '다른 사람', role: 'member' },
        admin,
      )
    ).status,
    409,
  );
  assert.equal((await savedSettings()).users.length, 3);
});

test('준비 계정 이름은 같은 담당자 ID에 반영하며 계정과 설정 두 수정 기준을 확인함', async () => {
  const changed = await call(
    'PUT',
    `/api/auth/accounts/${account.id}`,
    input({ name: 'Colin Lee' }),
    admin,
  );
  assert.equal(changed.status, 200);
  assert.equal(changed.body.userId, account.userId);
  const previous = account;
  account = changed.body;
  const user = (await savedSettings()).users.find((item: any) => item.id === account.userId);
  assert.equal(user.name, 'Colin Lee');
  assert.equal(user.active, true);
  assert.equal(
    (
      await call(
        'PUT',
        `/api/auth/accounts/${account.id}`,
        input({ updatedAt: previous.updatedAt }),
        admin,
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await call(
        'PUT',
        `/api/auth/accounts/${account.id}`,
        input({ settingsUpdatedAt: 'old' }),
        admin,
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await call(
        'PUT',
        `/api/auth/accounts/${account.id}`,
        {
          username: account.username,
          name: account.name,
          role: account.role,
          active: false,
          updatedAt: account.updatedAt,
        },
        admin,
      )
    ).status,
    409,
  );
});

test('비밀번호 없는 계정은 활성화할 수 없으며 숫자 4자리 설정 후에는 대소문자 구분 없이 로그인함', async () => {
  assert.equal(
    (await call('PUT', `/api/auth/accounts/${account.id}`, input({ active: true }), admin)).status,
    400,
  );
  const changed = await call(
    'PUT',
    `/api/auth/accounts/${account.id}`,
    input({ active: true, password }),
    admin,
  );
  assert.equal(changed.status, 200);
  account = changed.body;
  assert.equal(account.passwordSet, true);
  assert.equal(account.active, true);
  member = await login('COLIN');
  assert.equal(member.user.username, 'Colin');
  assert.equal(member.user.userId, account.userId);
  assert.equal(
    (await savedSettings()).users.find((user: any) => user.id === account.userId).active,
    true,
  );
});

test('다른 계정의 이름 변경은 기존 세션을 유지하면서 오래된 이름 수정 요청을 거절함', async () => {
  const created = await call(
    'POST',
    '/api/auth/accounts',
    { username: 'other.member', name: '다른 담당자', role: 'member' },
    admin,
  );
  assert.equal(created.status, 201);
  account = (await call('GET', '/api/auth/accounts', undefined, admin)).body.items.find(
    (item: AuthUser) => item.id === account.id,
  );
  const other = created.body;
  const changed = await call(
    'PUT',
    `/api/auth/accounts/${other.id}`,
    {
      username: other.username,
      name: '바뀐 담당자 이름',
      role: other.role,
      active: other.active,
      updatedAt: other.updatedAt,
      settingsUpdatedAt: other.settingsUpdatedAt,
    },
    admin,
  );
  assert.equal(changed.status, 200);
  assert.equal(
    (await call('GET', '/api/auth/session', undefined, member)).body.user.id,
    account.id,
  );
  assert.equal(
    (await call('PUT', `/api/auth/accounts/${account.id}`, input({ name: '오래된 이름' }), admin))
      .status,
    409,
  );
  account = (await call('GET', '/api/auth/accounts', undefined, admin)).body.items.find(
    (item: AuthUser) => item.id === account.id,
  );
});

test('계정 저장 실패 시 같은 트랜잭션의 담당자 이름도 롤백하고 실패를 응답함', async () => {
  const previous = account;
  sql(dataDir, db => db.exec(`CREATE TRIGGER block_accounts BEFORE UPDATE ON documents
    WHEN NEW.name='auth-accounts' BEGIN SELECT RAISE(ABORT, 'test account write failure'); END`));
  try {
    const result = await call(
      'PUT',
      `/api/auth/accounts/${account.id}`,
      input({ name: '남으면 안 되는 이름' }),
      admin,
    );
    assert.equal(result.status, 500);
  } finally {
    sql(dataDir, db => db.exec('DROP TRIGGER block_accounts'));
  }
  const user = (await savedSettings()).users.find((item: any) => item.id === account.userId);
  assert.equal(user.name, previous.name);
  account = (await call('GET', '/api/auth/accounts', undefined, admin)).body.items.find(
    (item: AuthUser) => item.id === account.id,
  );
  assert.equal(account.updatedAt, previous.updatedAt);
  assert.equal(account.name, previous.name);
});

test('계정을 중지하면 연결 담당자와 세션도 중지하며 다시 사용할 때 ID를 유지함', async () => {
  const changed = await call(
    'PUT',
    `/api/auth/accounts/${account.id}`,
    input({ active: false }),
    admin,
  );
  assert.equal(changed.status, 200);
  account = changed.body;
  assert.equal(
    (await savedSettings()).users.find((user: any) => user.id === account.userId).active,
    false,
  );
  assert.equal((await call('GET', '/api/settings', undefined, member)).status, 401);
  const restored = await call(
    'PUT',
    `/api/auth/accounts/${account.id}`,
    input({ active: true }),
    admin,
  );
  assert.equal(restored.status, 200);
  assert.equal(restored.body.userId, account.userId);
  assert.equal(
    (await savedSettings()).users.find((user: any) => user.id === account.userId).active,
    true,
  );
});
