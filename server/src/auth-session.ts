import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolveAccount, type AuthUser } from './auth-accounts.ts';
import { HttpError } from './store.ts';

type Session = {
  accountId: string;
  accountVersion: string;
  csrfToken: string;
  createdAt: number;
  lastUsedAt: number;
};
export type SessionPrincipal = {
  user: string;
  account?: AuthUser;
  csrfToken?: string;
  sessionId?: string;
};
const sessions = new Map<string, Session>();
const IDLE_MS = 30 * 60 * 1000;
const MAX_AGE_MS = 12 * 60 * 60 * 1000;
const COOKIE = 'crm_session';
const configuredOrigin = process.env.CRM_PUBLIC_ORIGIN?.trim().replace(/\/$/, '') || undefined;
if (configuredOrigin) {
  const value = new URL(configuredOrigin);
  if (!['http:', 'https:'].includes(value.protocol) || value.origin !== configuredOrigin)
    throw new Error('CRM_PUBLIC_ORIGIN은 경로가 없는 http(s) 원본 주소여야 합니다.');
}
const secureCookie =
  configuredOrigin?.startsWith('https://') ||
  ['1', 'true'].includes(process.env.CRM_COOKIE_SECURE ?? '');
const cookieFlags = `Path=/; HttpOnly; SameSite=Lax${secureCookie ? '; Secure' : ''}`;
const digest = (token: string) => createHash('sha256').update(token).digest('hex');

function tokenFrom(request: IncomingMessage): string | undefined {
  const value = request.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : undefined;
}

export function clearSessionCookie(response: ServerResponse) {
  response.setHeader(
    'set-cookie',
    `${COOKIE}=; ${cookieFlags}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`,
  );
}

export function invalidateAccountSessions(id: string) {
  for (const [key, session] of sessions) if (session.accountId === id) sessions.delete(key);
}

export function endSession(id: string | undefined, response: ServerResponse) {
  if (id) sessions.delete(id);
  clearSessionCookie(response);
}

export function startSession(account: AuthUser, response: ServerResponse) {
  const now = Date.now();
  for (const [key, session] of sessions)
    if (now - session.lastUsedAt >= IDLE_MS || now - session.createdAt >= MAX_AGE_MS)
      sessions.delete(key);
  while (sessions.size >= 2000) sessions.delete(sessions.keys().next().value!);
  const token = randomBytes(32).toString('hex');
  const csrfToken = randomBytes(32).toString('base64url');
  sessions.set(digest(token), {
    accountId: account.id,
    accountVersion: account.updatedAt,
    csrfToken,
    createdAt: now,
    lastUsedAt: now,
  });
  response.setHeader(
    'set-cookie',
    `${COOKIE}=${token}; ${cookieFlags}; Max-Age=${MAX_AGE_MS / 1000}`,
  );
  return { user: account, csrfToken, setupRequired: false };
}

export async function currentSession(
  request: IncomingMessage,
): Promise<SessionPrincipal | undefined> {
  const token = tokenFrom(request);
  if (!token) return undefined;
  const id = digest(token);
  const session = sessions.get(id);
  const now = Date.now();
  if (!session) return undefined;
  if (now - session.lastUsedAt >= IDLE_MS || now - session.createdAt >= MAX_AGE_MS) {
    sessions.delete(id);
    return undefined;
  }
  const account = await resolveAccount(session.accountId);
  if (!account || session.accountVersion !== account.updatedAt) {
    sessions.delete(id);
    return undefined;
  }
  session.lastUsedAt = now;
  return { user: account.userId, account, csrfToken: session.csrfToken, sessionId: id };
}

/** 프록시의 임의 forwarded 헤더는 신뢰하지 않고 운영 원본 주소를 명시적으로 설정함. */
export function assertSameOrigin(request: IncomingMessage) {
  const site = request.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none')
    throw new HttpError(403, 'CSRF', '같은 사이트에서 다시 요청해주세요.');
  const origin = request.headers.origin;
  if (!origin) return; // 브라우저 이외의 도구는 세션·CSRF 검증으로 보호함.
  const encrypted = Boolean(
    (request.socket as typeof request.socket & { encrypted?: boolean }).encrypted,
  );
  const expected =
    configuredOrigin ?? `${encrypted ? 'https' : 'http'}://${request.headers.host ?? ''}`;
  if (origin !== expected) throw new HttpError(403, 'CSRF', '같은 사이트에서 다시 요청해주세요.');
}

export function requireJson(request: IncomingMessage) {
  if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
    throw new HttpError(415, 'JSON_REQUIRED', 'JSON 형식으로 요청해주세요.');
}

function assertCsrf(request: IncomingMessage, expected: string) {
  const value = request.headers['x-csrf-token'];
  if (
    typeof value !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(value) ||
    value.length !== expected.length ||
    !timingSafeEqual(Buffer.from(value), Buffer.from(expected))
  )
    throw new HttpError(403, 'CSRF', '화면을 새로고침한 뒤 다시 시도해주세요.');
}

export async function authorizeRequest(
  request: IncomingMessage,
  _response: ServerResponse,
  path: string,
  method: string,
): Promise<SessionPrincipal> {
  if (path === '/api/health' || path === '/api/auth/session' || path === '/api/auth/login')
    return { user: 'system' };
  const session = await currentSession(request);
  if (!session?.account) {
    throw new HttpError(401, 'UNAUTHENTICATED', '로그인이 필요합니다.');
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    assertSameOrigin(request);
    assertCsrf(request, session.csrfToken!);
  }
  const adminOnly =
    path === '/api/auth/accounts' ||
    path.startsWith('/api/auth/accounts/') ||
    path === '/api/export' ||
    path === '/api/backups';
  if (adminOnly && session.account.role !== 'admin')
    throw new HttpError(403, 'FORBIDDEN', '관리자만 사용할 수 있습니다.');
  return session;
}

type Attempts = { count: number; until: number };
const attempts = new Map<string, Attempts>();
const ATTEMPT_WINDOW_MS = 5 * 60 * 1000;

/** 실제 연결 IP만 사용하며, IP 및 IP·아이디 조합의 시도를 제한함. */
export function throttleLogin(request: IncomingMessage, login: unknown): () => void {
  const now = Date.now();
  for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
  const ip = request.socket.remoteAddress ?? 'unknown';
  const pair = `${ip}|${String(login ?? '')
    .trim()
    .toLowerCase()
    .slice(0, 50)}`;
  for (const [key, limit] of [
    [`ip:${ip}`, 60],
    [`user:${pair}`, 10],
  ] as const) {
    const entry = attempts.get(key) ?? { count: 0, until: now + ATTEMPT_WINDOW_MS };
    if (entry.count >= limit)
      throw new HttpError(429, 'LOGIN_LIMIT', '로그인 시도가 많습니다. 5분 후 다시 시도해주세요.');
    entry.count += 1;
    attempts.set(key, entry);
  }
  while (attempts.size > 10_000) attempts.delete(attempts.keys().next().value!);
  return () => attempts.delete(`user:${pair}`);
}
