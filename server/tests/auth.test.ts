import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { after, before, test } from 'node:test';
import type { AuthUser } from '../src/auth-accounts.ts';
import { savedDocument } from './storage-helpers.ts';

type Client = { cookie: string; csrfToken: string; user: AuthUser };
const port = 5260 + Math.floor(Math.random() * 100);
const url = `http://127.0.0.1:${port}`;
const adminPassword = 'Test admin passphrase 2026';
const memberPassword = 'Test member passphrase 2026';
let server: ChildProcess;
let dataDir = '';
let admin: Client;
let member: AuthUser;
let memberClient: Client;

async function call(
  method: string,
  route: string,
  body?: unknown,
  client?: Client,
  headers: Record<string, string> = {},
) {
  const response = await fetch(url + route, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(client ? { cookie: client.cookie, 'x-csrf-token': client.csrfToken } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return {
    status: response.status,
    body: (await response.json()) as any,
    headers: response.headers,
  };
}

async function login(username: string, password: string): Promise<Client> {
  const result = await call('POST', '/api/auth/login', { username, password }, undefined, {
    origin: url,
  });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return {
    user: result.body.user,
    csrfToken: result.body.csrfToken,
    cookie: result.headers.get('set-cookie')!.split(';')[0],
  };
}

async function bootstrap() {
  const module = pathToFileURL(
    path.join(import.meta.dirname, '..', 'src', 'auth-accounts.ts'),
  ).href;
  const program = `import { createInitialAdmin } from ${JSON.stringify(module)};
    let body = ''; for await (const chunk of process.stdin) body += chunk;
    try { await createInitialAdmin(JSON.parse(body)); }
    catch (error) { console.error(error.message); process.exitCode = 1; }`;
  const child = spawn(process.execPath, ['--input-type=module', '--eval', program], {
    env: { ...process.env, CRM_DATA_DIR: dataDir },
    stdio: 'pipe',
  });
  let error = '';
  child.stderr!.on('data', (chunk) => {
    error += String(chunk);
  });
  child.stdin!.end(JSON.stringify({ username: 'admin', password: adminPassword, userId: 'US-01' }));
  const [code] = await once(child, 'exit');
  assert.equal(code, 0, error);
}

before(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), 'crm-auth-'));
  await writeFile(
    path.join(dataDir, 'settings.json'),
    JSON.stringify({
      updatedAt: '2026-10-01T00:00:00.000Z',
      users: [
        { id: 'US-01', name: '관리자', active: true },
        { id: 'US-02', name: '팀원', active: true },
        { id: 'US-03', name: '두 번째 관리자', active: true },
        { id: 'US-off', name: '중지 담당자', active: false },
        { id: 'US-04', name: '추가 담당자', active: true },
      ],
    }),
  );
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
  assert.ok(ready, '인증 테스트 서버가 시작되지 않음');
  const initial = await call('GET', '/api/auth/session');
  assert.deepEqual(initial.body, { user: null, setupRequired: true });
  assert.equal((await call('POST', '/api/auth/setup', {})).status, 404);
  await bootstrap();
  admin = await login('admin', adminPassword);
});

after(async () => {
  if (server?.exitCode === null) {
    const stopped = once(server, 'exit');
    server.kill();
    await stopped;
  }
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

test('익명 API·첨부·백업 접근을 차단하고 임의 작성자 헤더를 인증으로 사용하지 않음', async () => {
  const session = await call('GET', '/api/auth/session');
  assert.deepEqual(session.body, { user: null, setupRequired: false });
  for (const route of [
    '/api/companies',
    '/api/cases',
    '/api/settings',
    '/api/auth/accounts',
    '/api/export',
    '/api/backups',
    '/api/backup/database',
  ])
    assert.equal(
      (await call('GET', route, undefined, undefined, { 'x-crm-user': 'US-01' })).status,
      401,
      route,
    );
  assert.equal((await call('POST', '/api/companies', { name: '익명' })).status, 401);
  assert.equal(
    (await call('GET', '/api/companies', undefined, undefined, { cookie: 'crm_session=forged' }))
      .status,
    401,
  );
});

test('관리자의 전체 DB 다운로드에 로그인 계정까지 포함하고 정상 SQLite 파일을 반환함', async () => {
  const response = await fetch(url + '/api/backup/database', { headers: { cookie: admin.cookie } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/vnd.sqlite3');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(response.headers.get('content-disposition')!, /attachment;.*\.sqlite/);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.subarray(0, 16).toString(), 'SQLite format 3\0');
  const filename = path.join(dataDir, 'download.sqlite');
  await writeFile(filename, bytes);
  const copy = new DatabaseSync(filename, { readOnly: true });
  try {
    assert.equal(copy.prepare('PRAGMA integrity_check').get()?.integrity_check, 'ok');
    const accounts = JSON.parse(String(copy.prepare("SELECT body FROM documents WHERE name='auth-accounts'").get()!.body));
    assert.equal(accounts.accounts.length, 1);
    assert.ok(accounts.accounts[0].hash);
  } finally { copy.close(); }
});

test('로그인은 같은 사이트 JSON 요청을 사용하며 아이디 정규화·일반 오류·보호 쿠키를 적용함', async () => {
  const wrong = await call('POST', '/api/auth/login', { username: 'admin', password: 'wrong' });
  const unknown = await call('POST', '/api/auth/login', { username: 'missing', password: 'wrong' });
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.body, unknown.body);
  assert.equal(
    (
      await call(
        'POST',
        '/api/auth/login',
        { username: 'admin', password: adminPassword },
        undefined,
        { origin: 'https://other.example' },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await call(
        'POST',
        '/api/auth/login',
        { username: 'admin', password: adminPassword },
        undefined,
        { 'sec-fetch-site': 'cross-site' },
      )
    ).status,
    403,
  );
  assert.equal(
    (await call('POST', '/api/auth/login', {}, undefined, { 'content-type': 'text/plain' })).status,
    415,
  );
  assert.equal((await call('POST', '/api/auth/login', null)).status, 400);
  const result = await call(
    'POST',
    '/api/auth/login',
    { username: '  ADMIN  ', password: adminPassword },
    undefined,
    { origin: url },
  );
  assert.equal(result.status, 200);
  assert.equal(result.body.user.userId, 'US-01');
  assert.match(result.headers.get('set-cookie')!, /HttpOnly/);
  assert.match(result.headers.get('set-cookie')!, /SameSite=Lax/);
  assert.match(result.headers.get('cache-control')!, /no-store/);
  assert.ok(result.body.csrfToken);
  assert.equal(Object.hasOwn(result.body.user, 'hash'), false);
  assert.equal(Object.hasOwn(result.body.user, 'salt'), false);
});

test('로그인 후 수정은 CSRF 토큰과 같은 원본 검사가 필요함', async () => {
  const body = { name: '토큰검사', category: '화주', ownerId: 'US-01' };
  assert.equal(
    (await call('POST', '/api/companies', body, admin, { 'x-csrf-token': '' })).status,
    403,
  );
  assert.equal(
    (await call('POST', '/api/companies', body, admin, { 'x-csrf-token': 'x'.repeat(43) })).status,
    403,
  );
  assert.equal(
    (await call('POST', '/api/companies', body, admin, { 'x-csrf-token': 'ä'.repeat(43) })).status,
    403,
  );
  assert.equal(
    (await call('POST', '/api/companies', body, admin, { origin: 'https://other.example' })).status,
    403,
  );
});

test('관리자가 기존 담당자에 계정을 연결하며 중복·중지 담당자·약한 비밀번호를 거절함', async () => {
  const input = {
    username: 'Team.Member',
    password: memberPassword,
    userId: 'US-02',
    role: 'member',
  };
  const created = await call('POST', '/api/auth/accounts', input, admin);
  assert.equal(created.status, 201);
  member = created.body;
  assert.deepEqual(
    [member.username, member.name, member.userId, member.role, member.active],
    ['Team.Member', '팀원', 'US-02', 'member', true],
  );
  assert.equal(
    (
      await call(
        'POST',
        '/api/auth/accounts',
        { ...input, username: 'TEAM.MEMBER', userId: 'US-04' },
        admin,
      )
    ).status,
    409,
  );
  assert.equal(
    (await call('POST', '/api/auth/accounts', { ...input, username: 'another' }, admin)).status,
    409,
  );
  assert.equal(
    (
      await call(
        'POST',
        '/api/auth/accounts',
        { ...input, username: 'inactive', userId: 'US-off' },
        admin,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await call(
        'POST',
        '/api/auth/accounts',
        { ...input, username: 'short-password', userId: 'US-04', password: '123' },
        admin,
      )
    ).status,
    400,
  );
  const storedText = JSON.stringify(savedDocument(dataDir, 'auth-accounts'));
  const stored = JSON.parse(storedText).accounts.find((item: any) => item.id === member.id);
  assert.match(stored.salt, /^[a-f0-9]{32}$/);
  assert.match(stored.hash, /^[a-f0-9]{128}$/);
  assert.equal(storedText.includes(memberPassword), false);
  assert.equal(storedText.includes(adminPassword), false);
  const listed = await call('GET', '/api/auth/accounts', undefined, admin);
  assert.ok(listed.body.items.some((item: AuthUser) => item.id === member.id));
  assert.equal(JSON.stringify(listed.body).includes(stored.hash), false);
  assert.equal(
    JSON.stringify((await call('GET', '/api/export', undefined, admin)).body).includes(stored.hash),
    false,
  );
  memberClient = await login('team.member', memberPassword);
});

test('팀원에게 업무는 허용하고 계정·전체백업은 제한하며 작성자는 세션으로 기록함', async () => {
  assert.equal((await call('GET', '/api/companies', undefined, memberClient)).status, 200);
  for (const route of ['/api/auth/accounts', '/api/backups', '/api/export', '/api/backup/database'])
    assert.equal((await call('GET', route, undefined, memberClient)).status, 403, route);
  assert.equal((await call('PUT', '/api/settings', {}, memberClient)).status, 405);
  assert.equal((await call('POST', '/api/auth/accounts', {}, memberClient)).status, 403);
  const created = await call(
    'POST',
    '/api/companies',
    { name: '작성자검사', category: '화주', ownerId: 'US-01' },
    memberClient,
    { 'x-crm-user': 'US-01' },
  );
  assert.equal(created.status, 201);
  assert.equal(created.body.createdBy, 'US-02');
});

test('계정 수정은 updatedAt으로 충돌을 막고 아이디·비밀번호 변경 시 기존 세션을 폐기함', async () => {
  const stale = await call(
    'PUT',
    `/api/auth/accounts/${member.id}`,
    { ...member, username: 'changed.member', updatedAt: 'old' },
    admin,
  );
  assert.equal(stale.status, 409);
  assert.equal(
    (
      await call(
        'PUT',
        `/api/auth/accounts/${member.id}`,
        { ...member, updatedAt: undefined },
        admin,
      )
    ).status,
    409,
  );
  const renamed = await call(
    'PUT',
    `/api/auth/accounts/${member.id}`,
    { ...member, username: 'changed.member' },
    admin,
  );
  assert.equal(renamed.status, 200);
  assert.notEqual(renamed.body.updatedAt, member.updatedAt);
  member = renamed.body;
  assert.equal((await call('GET', '/api/auth/session', undefined, memberClient)).body.user, null);
  assert.equal((await call('GET', '/api/companies', undefined, memberClient)).status, 401);
  assert.equal(
    (await call('POST', '/api/auth/login', { username: 'team.member', password: memberPassword }))
      .status,
    401,
  );
  memberClient = await login('changed.member', memberPassword);
  const secondSession = await login('changed.member', memberPassword);
  const changedPassword = 'New member passphrase 2026';
  const changed = await call(
    'PUT',
    `/api/auth/accounts/${member.id}`,
    { ...member, password: changedPassword },
    admin,
  );
  assert.equal(changed.status, 200);
  member = changed.body;
  assert.equal((await call('GET', '/api/companies', undefined, memberClient)).status, 401);
  assert.equal((await call('GET', '/api/companies', undefined, secondSession)).status, 401);
  assert.equal(
    (await call('POST', '/api/auth/login', { username: member.username, password: memberPassword }))
      .status,
    401,
  );
  memberClient = await login(member.username, changedPassword);
});

test('본인 비밀번호 변경은 현재 비밀번호·수정 기준을 확인하고 다시 로그인하게 함', async () => {
  const nextPassword = 'Own changed passphrase 2026';
  const input = {
    currentPassword: 'New member passphrase 2026',
    password: nextPassword,
    updatedAt: member.updatedAt,
  };
  assert.equal(
    (await call('PUT', '/api/auth/password', { ...input, currentPassword: 'wrong' }, memberClient))
      .status,
    400,
  );
  assert.equal((await call('GET', '/api/companies', undefined, memberClient)).status, 200);
  assert.equal(
    (await call('PUT', '/api/auth/password', { ...input, updatedAt: 'stale' }, memberClient))
      .status,
    409,
  );
  const changed = await call('PUT', '/api/auth/password', input, memberClient);
  assert.equal(changed.status, 200);
  assert.match(changed.headers.get('set-cookie')!, /Max-Age=0/);
  member = changed.body;
  assert.equal((await call('GET', '/api/auth/session', undefined, memberClient)).body.user, null);
  assert.equal(
    (
      await call('POST', '/api/auth/login', {
        username: member.username,
        password: input.currentPassword,
      })
    ).status,
    401,
  );
  memberClient = await login(member.username, nextPassword);
});

test('계정 사용 중지는 기존 세션과 새로운 로그인을 모두 막음', async () => {
  const changed = await call(
    'PUT',
    `/api/auth/accounts/${member.id}`,
    { ...member, active: false },
    admin,
  );
  assert.equal(changed.status, 200);
  assert.equal(changed.body.active, false);
  member = changed.body;
  assert.equal((await call('GET', '/api/companies', undefined, memberClient)).status, 401);
  assert.equal(
    (
      await call('POST', '/api/auth/login', {
        username: member.username,
        password: 'Own changed passphrase 2026',
      })
    ).status,
    401,
  );
});

test('현재 관리자의 사용·권한·담당자 연결 변경을 통한 잠금을 막음', async () => {
  for (const patch of [{ active: false }, { role: 'member' }, { userId: 'US-04' }])
    assert.equal(
      (await call('PUT', `/api/auth/accounts/${admin.user.id}`, { ...admin.user, ...patch }, admin))
        .status,
      400,
    );
  assert.equal((await call('GET', '/api/companies', undefined, admin)).status, 200);
});

test('관리자 본인 아이디를 수정하면 기존 세션을 폐기하고 새 아이디로 로그인함', async () => {
  const changed = await call(
    'PUT',
    `/api/auth/accounts/${admin.user.id}`,
    { ...admin.user, username: 'renamed-admin' },
    admin,
  );
  assert.equal(changed.status, 200);
  assert.equal((await call('GET', '/api/auth/session', undefined, admin)).body.user, null);
  admin = await login('renamed-admin', adminPassword);
});

test('로그아웃은 서버 세션과 브라우저 쿠키를 모두 폐기함', async () => {
  const loggedOut = await call('POST', '/api/auth/logout', {}, admin);
  assert.equal(loggedOut.status, 200);
  assert.match(loggedOut.headers.get('set-cookie')!, /Max-Age=0/);
  assert.equal((await call('GET', '/api/companies', undefined, admin)).status, 401);
  assert.equal((await call('GET', '/api/auth/session', undefined, admin)).body.user, null);
});

test('반복 로그인 실패를 제한함', async () => {
  for (let index = 0; index < 10; index++)
    assert.equal(
      (await call('POST', '/api/auth/login', { username: 'rate-limit-user', password: 'wrong' }))
        .status,
      401,
    );
  assert.equal(
    (await call('POST', '/api/auth/login', { username: 'rate-limit-user', password: 'wrong' }))
      .status,
    429,
  );
});

test('화면 서버를 거친 로그인 시도는 실제 접속 주소별로 따로 셈', async () => {
  const attempt = (address: string) =>
    call(
      'POST',
      '/api/auth/login',
      { username: 'proxied-user', password: 'wrong' },
      undefined,
      // 화면 서버(같은 PC)가 실제 접속 주소를 마지막에 붙임. 앞쪽 값은 접속한 쪽이 꾸민 값임.
      { 'x-forwarded-for': `10.9.9.9, ${address}` },
    );
  for (let index = 0; index < 10; index++) assert.equal((await attempt('100.64.0.10')).status, 401);
  assert.equal((await attempt('100.64.0.10')).status, 429);
  // 다른 사람(다른 접속 주소)은 앞 사람의 실패에 막히지 않음.
  assert.equal((await attempt('100.64.0.20')).status, 401);
});
