import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, request as httpRequest, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import type { AuthUser } from '../src/auth-accounts.ts';

type Client = { cookie: string; csrfToken: string; user: AuthUser };
const firstPassword = 'First admin passphrase 2026';
const secondPassword = 'Second admin passphrase 2026';
const savedEnv = {
  CRM_DATA_DIR: process.env.CRM_DATA_DIR,
  CRM_PUBLIC_ORIGIN: process.env.CRM_PUBLIC_ORIGIN,
  CRM_COOKIE_SECURE: process.env.CRM_COOKIE_SECURE,
};
let dataDir = '';
let url = '';
let server: Server;
let firstId = '';
let targetId = '';
let second: Client;
let bodyStarted: (() => void) | undefined;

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

async function login(username: string, password: string): Promise<Client> {
  const response = await call('POST', '/api/auth/login', { username, password });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return {
    cookie: response.headers.get('set-cookie')!.split(';')[0],
    csrfToken: response.body.csrfToken,
    user: response.body.user,
  };
}

/** 실제 HTTP 본문을 보류하고 서버가 인증을 통과해 읽기를 시작했을 때만 다음 단계로 감. */
function delayedRequest(method: string, route: string, client: Client) {
  let notify!: () => void;
  const started = new Promise<void>((resolve) => {
    notify = resolve;
  });
  bodyStarted = notify;
  const pending = httpRequest(url + route, {
    method,
    headers: {
      cookie: client.cookie,
      'x-csrf-token': client.csrfToken,
      'content-type': 'application/json',
      'transfer-encoding': 'chunked',
      'x-test-delayed-body': 'yes',
    },
  });
  const result = new Promise<{
    status: number;
    body: any;
    headers: import('node:http').IncomingHttpHeaders;
  }>((resolve, reject) => {
    pending.once('error', reject);
    pending.once('response', (response) => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        text += chunk;
      });
      response.once('error', reject);
      response.once('end', () => {
        try {
          resolve({
            status: response.statusCode!,
            body: JSON.parse(text),
            headers: response.headers,
          });
        } catch (error) {
          reject(error);
        }
      });
    });
  });
  pending.flushHeaders();
  return {
    ready: Promise.race([
      started,
      result.then(() => {
        throw new Error('본문 읽기 전에 요청이 종료됨');
      }),
    ]),
    finish: (body: unknown) => pending.end(JSON.stringify(body)),
    result,
  };
}

before(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), 'crm-auth-race-'));
  process.env.CRM_DATA_DIR = dataDir;
  process.env.CRM_PUBLIC_ORIGIN = '';
  process.env.CRM_COOKIE_SECURE = 'false';
  // 저장 위치를 격리한 뒤 실제 서버 모듈을 불러옴. 인증을 우회하는 환경 설정은 없음.
  const accounts = await import('../src/auth-accounts.ts');
  const { settings } = await import('../src/db.ts');
  const { Router, sendJson } = await import('../src/http.ts');
  const { authorizeRequest } = await import('../src/auth-session.ts');
  const { registerAuthRoutes } = await import('../src/routes-auth.ts');
  const { registerAdminRoutes } = await import('../src/routes-admin.ts');
  await settings.replace({
    users: [
      { id: 'US-01', name: '첫 관리자', active: true },
      { id: 'US-02', name: '둘째 관리자', active: true },
      { id: 'US-03', name: '수정 대상', active: true },
      { id: 'US-04', name: '추가 대상', active: true },
    ],
  });
  const first = await accounts.createInitialAdmin({
    username: 'first-admin',
    password: firstPassword,
    userId: 'US-01',
  });
  firstId = first.id;
  await accounts.createAccount(
    { username: 'second-admin', password: secondPassword, userId: 'US-02', role: 'admin' },
    first,
  );
  const target = await accounts.createAccount(
    {
      username: 'target-member',
      password: 'Target member passphrase 2026',
      userId: 'US-03',
      role: 'member',
    },
    first,
  );
  targetId = target.id;
  const router = new Router(authorizeRequest);
  registerAuthRoutes(router);
  registerAdminRoutes(router);
  server = createServer((request, response) => {
    if (request.headers['x-test-delayed-body'] === 'yes') {
      const iterator = request[Symbol.asyncIterator].bind(request);
      request[Symbol.asyncIterator] = () => {
        const notify = bodyStarted;
        bodyStarted = undefined;
        notify?.();
        return iterator();
      };
    }
    void router
      .handle(request, response)
      .then((handled) => {
        if (!handled) sendJson(response, 404, { code: 'NOT_FOUND' });
      })
      .catch((error) => {
        response.destroy(error instanceof Error ? error : new Error(String(error)));
      });
  });
  const listening = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await listening;
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  url = `http://127.0.0.1:${address.port}`;
  second = await login('second-admin', secondPassword);
});

after(async () => {
  if (server?.listening) {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
  for (const [name, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  (await import('../src/store.ts')).closeDatabase();
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

test(
  '권한을 통과한 느린 요청도 본문 대기 중 계정이 변경되면 저장 직전에 거절함',
  { timeout: 30_000 },
  async (context) => {
    const operations = [
      { name: '계정 생성', method: 'POST', path: '/api/auth/accounts' },
      { name: '계정 수정', method: 'PUT', path: () => `/api/auth/accounts/${targetId}` },
      { name: '본인 비밀번호', method: 'PUT', path: '/api/auth/password' },
    ];
    for (const operation of operations)
      await context.test(operation.name, async () => {
        let listed = (await call('GET', '/api/auth/accounts', undefined, second)).body
          .items as AuthUser[];
        let first = listed.find((item) => item.id === firstId)!;
        if (first.role !== 'admin' || !first.active) {
          const restored = await call(
            'PUT',
            `/api/auth/accounts/${firstId}`,
            { ...first, role: 'admin', active: true },
            second,
          );
          assert.equal(restored.status, 200);
          first = restored.body;
        }
        const client = await login(first.username, firstPassword);
        const target = listed.find((item) => item.id === targetId)!;
        const currentSettings = (await call('GET', '/api/settings', undefined, second)).body;
        const route = typeof operation.path === 'function' ? operation.path() : operation.path;
        const pending = delayedRequest(operation.method, route, client);
        await pending.ready;
        const revoke =
          operation.path === '/api/auth/accounts' ? { active: false } : { role: 'member' };
        const revoked = await call(
          'PUT',
          `/api/auth/accounts/${firstId}`,
          { ...first, ...revoke },
          second,
        );
        assert.equal(revoked.status, 200);
        const input =
          operation.path === '/api/auth/accounts'
            ? {
                username: 'late-created',
                password: 'Delayed creation passphrase 2026',
                userId: 'US-04',
                role: 'admin',
              }
            : operation.path === '/api/auth/password'
              ? // 본문이 최신 버전을 알아도 인증할 때 받은 이전 actor 버전은 재사용할 수 없음.
                {
                  currentPassword: firstPassword,
                  password: 'Unwanted changed passphrase 2026',
                  updatedAt: revoked.body.updatedAt,
                }
              : { ...target, username: 'late-renamed' };
        pending.finish(input);
        const denied = await pending.result;
        assert.equal(denied.status, 401, JSON.stringify(denied.body));
        assert.equal(denied.headers['set-cookie'], undefined);
        listed = (await call('GET', '/api/auth/accounts', undefined, second)).body.items;
        assert.equal(
          listed.some(
            (item) => item.username === 'late-created' || item.username === 'late-renamed',
          ),
          false,
        );
        assert.deepEqual(
          (await call('GET', '/api/settings', undefined, second)).body,
          currentSettings,
        );
      });
  },
);

test('이전 세션의 늦은 401·세션 조회 응답은 새 로그인 쿠키를 삭제하지 않음', async () => {
  const previous = await login('second-admin', secondPassword);
  const logout = await call('POST', '/api/auth/logout', {}, previous);
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('set-cookie')!, /Max-Age=0/);
  const current = await login('second-admin', secondPassword);
  const unauthorized = await call('GET', '/api/settings', undefined, previous);
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.headers.get('set-cookie'), null);
  const expired = await call('GET', '/api/auth/session', undefined, previous);
  assert.equal(expired.body.user, null);
  assert.equal(expired.headers.get('set-cookie'), null);
  assert.equal((await call('GET', '/api/settings', undefined, current)).status, 200);
});
