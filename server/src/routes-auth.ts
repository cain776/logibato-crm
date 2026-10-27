import {
  authenticate,
  changeOwnPassword,
  createAccount,
  listAccounts,
  setupRequired,
  updateAccount,
} from './auth-accounts.ts';
import {
  assertSameOrigin,
  clearSessionCookie,
  currentSession,
  endSession,
  invalidateAccountSessions,
  requireJson,
  startSession,
  throttleLogin,
} from './auth-session.ts';
import { sendJson, type Request, type Router } from './http.ts';
import { HttpError } from './store.ts';

async function body(request: Request): Promise<Record<string, unknown>> {
  requireJson(request.raw);
  const value = await request.json<unknown>();
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new HttpError(400, 'VALIDATION', '요청 정보 형식이 올바르지 않습니다.');
  return value as Record<string, unknown>;
}

export function registerAuthRoutes(router: Router) {
  router
    .get('/api/auth/session', async (request) => {
      const session = await currentSession(request.raw);
      return {
        user: session?.account ?? null,
        ...(session ? { csrfToken: session.csrfToken } : {}),
        setupRequired: await setupRequired(),
      };
    })
    .post('/api/auth/login', async (request, response) => {
      assertSameOrigin(request.raw);
      const input = await body(request);
      const success = throttleLogin(request.raw, input.username);
      const account = await authenticate(input.username, input.password);
      // 로그인 성공 시 기존 브라우저 세션을 교체하고 세션 고정을 막음.
      const previous = await currentSession(request.raw);
      if (previous) endSession(previous.sessionId, response);
      success();
      sendJson(response, 200, startSession(account, response));
    })
    .post('/api/auth/logout', (request, response) => {
      endSession(request.sessionId, response);
      sendJson(response, 200, { ok: true });
    })
    .get('/api/auth/accounts', async () => ({ items: await listAccounts() }))
    .post('/api/auth/accounts', async (request) =>
      createAccount(await body(request), request.account!),
    )
    .put('/api/auth/accounts/:id', async (request, response) => {
      const account = await updateAccount(request.params.id, await body(request), request.account!);
      invalidateAccountSessions(account.id);
      if (account.id === request.account!.id) clearSessionCookie(response);
      return account;
    })
    .put('/api/auth/password', async (request, response) => {
      const account = await changeOwnPassword(request.account!, await body(request));
      invalidateAccountSessions(account.id);
      clearSessionCookie(response);
      return account;
    });
}
