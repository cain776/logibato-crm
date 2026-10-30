import { useSyncExternalStore } from 'react';

export type AuthUser = {
  id: string;
  username: string;
  userId: string;
  name: string;
  role: 'admin' | 'member';
  active: boolean;
  updatedAt: string;
  passwordSet?: boolean;
  settingsUpdatedAt?: string;
  email?: string;
};
export type Session = {
  user: AuthUser | null;
  csrfToken?: string;
  setupRequired: boolean;
  authMode?: 'cloudflare-access';
  /** 화면 전환 안내임. 서버에 보내지 않음. */
  notice?: string;
  /**
   * 로그인이 끊김(401)임. 업무 화면은 그대로 두고 다시 로그인 창을 띄우며, 그동안의 요청은 기다렸다가
   * 같은 계정으로 다시 로그인하면 다시 보냄.
   */
  expired?: boolean;
};

/** 인증 cookie는 브라우저가 관리하고 화면에는 사용자·CSRF 정보만 유지함. */
let session: Session | undefined;
// 이전 요청의 늦은 401이 새 로그인 상태를 지우지 않게 세션 변경을 구분함.
let sessionGeneration = 0;
const listeners = new Set<() => void>();
const unauthorizedListeners = new Set<() => void>();
export const getSession = () => session;
export const usesAccess = () =>
  session?.authMode === 'cloudflare-access' ||
  import.meta.env.VITE_AUTH_MODE === 'cloudflare-access';
// 로그인이 끊긴 동안 다시 로그인을 기다리는 요청들임. 같은 계정으로 다시 로그인하면 true로 풀림.
const loginWaiters: ((sameUser: boolean) => void)[] = [];
export function setSession(next: Session | undefined) {
  sessionGeneration += 1;
  const previous = session;
  session = next;
  if (previous?.expired && !next?.expired) {
    const sameUser = !!next?.user && next.user.id === previous.user?.id;
    loginWaiters.splice(0).forEach((resolve) => resolve(sameUser));
  }
  listeners.forEach((listener) => listener());
}
const waitForLogin = () => new Promise<boolean>((resolve) => loginWaiters.push(resolve));
/** 로그인이 끊겼다고 표시함(사용자 정보는 둬서 업무 화면이 그대로 남게 함). */
function expireSession() {
  if (session?.user && !session.expired) setSession({ ...session, expired: true });
}
export function useSession() {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, getSession);
}
export function onUnauthorized(listener: () => void) {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

/** 기존 업무 폼의 기본 담당자는 로그인 계정에 연결된 담당자임. */
export const getCurrentUserId = () => session?.user?.userId ?? '';

/** CRM API(`/api`) 호출임. 실패는 ApiError로 던지며 조회 실패를 빈 목록으로 바꾸지 않음. */

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function parse<T>(response: Response, path: string, requestGeneration: number): Promise<T> {
  if (usesAccess() && !response.headers.get('content-type')?.includes('application/json')) {
    throw new ApiError(
      response.status >= 400 ? response.status : 502,
      'BAD_RESPONSE',
      '서버 응답을 확인하지 못했습니다. 잠시 후 다시 시도해주세요.',
    );
  }
  const body = await response.json().catch(() => undefined);
  if (!response.ok) {
    if (
      response.status === 401 &&
      path !== '/auth/login' &&
      requestGeneration === sessionGeneration
    ) {
      unauthorizedListeners.forEach((listener) => listener());
      setSession({
        user: null,
        setupRequired: session?.setupRequired ?? false,
        notice: session?.notice,
        authMode: session?.authMode,
      });
    }
    throw new ApiError(
      response.status,
      body?.code ?? 'HTTP',
      body?.message ?? `요청을 처리하지 못했습니다. (${response.status})`,
    );
  }
  return body as T;
}

function csrfHeaders(method: string, path: string): Record<string, string> {
  return !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase()) &&
    path !== '/auth/login' &&
    session?.csrfToken
    ? { 'X-CSRF-Token': session.csrfToken }
    : {};
}

/**
 * 다른 탭에서 다시 로그인하면 쿠키는 새것이지만 이 탭의 CSRF 값은 예전 것이라 저장이 403이 됨.
 * 같은 계정의 세션이면 CSRF 값만 새로 받아 true, 다른 계정이거나 로그아웃 상태면 로그인 화면으로 보냄.
 */
async function refreshCsrf(): Promise<boolean> {
  const next = (await fetch('/api/auth/session', {
    credentials: 'same-origin',
    ...(usesAccess() ? { redirect: 'manual' as const } : {}),
  })
    .then((response) => {
      if (usesAccess() && (response.type === 'opaqueredirect' || response.status === 0))
        expireSession();
      return response.ok ? response.json() : undefined;
    })
    .catch(() => undefined)) as Session | undefined;
  if (next?.user && next.csrfToken && next.user.id === session?.user?.id) {
    setSession({ ...session, user: next.user, csrfToken: next.csrfToken, setupRequired: false });
    return true;
  }
  // 다른 탭에서 로그아웃만 했으면 이 탭도 다시 로그인을 기다림. 다른 계정으로 바뀌었으면 로그인 화면으로 보냄.
  if (next && !next.user) expireSession();
  else if (next) {
    unauthorizedListeners.forEach((listener) => listener());
    setSession({ user: null, setupRequired: next.setupRequired ?? false });
  }
  return false;
}

export async function api<T>(
  method: string,
  path: string,
  body?: unknown,
  retry = true,
): Promise<T> {
  const requestGeneration = sessionGeneration;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      ...(usesAccess() ? { redirect: 'manual' as const } : {}),
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...csrfHeaders(method, path),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK',
      'CRM 서버에 연결하지 못했습니다. 서버 실행 상태를 확인해주세요.',
    );
  }
  if (response.status === 403 && retry && csrfHeaders(method, path)['X-CSRF-Token']) {
    const code = (await response
      .clone()
      .json()
      .catch(() => undefined)) as { code?: string } | undefined;
    if (code?.code === 'CSRF') {
      if (await refreshCsrf()) return api<T>(method, path, body, false);
      if (session?.expired && (await waitForLogin())) return api<T>(method, path, body, false);
    }
  }
  // 로그인이 끊기면(401) 화면을 내리지 않고 다시 로그인을 기다렸다가, 같은 계정이면 이 요청을 다시 보냄.
  const accessRedirect =
    usesAccess() && (response.type === 'opaqueredirect' || response.status === 0);
  if ((response.status === 401 || accessRedirect) && retry && !path.startsWith('/auth/')) {
    if (requestGeneration === sessionGeneration) expireSession();
    // 새 로그인 뒤 도착한 예전 세션의 늦은 401은 기다리지 않고 그대로 실패시킴(새 로그인을 건드리지 않음).
    if (session?.expired && (await waitForLogin())) return api<T>(method, path, body, false);
  }
  if (accessRedirect) {
    if (requestGeneration === sessionGeneration) expireSession();
    throw new ApiError(
      401,
      'ACCESS_REQUIRED',
      'Cloudflare 로그인이 만료되었습니다. 다시 로그인해주세요.',
    );
  }
  return parse<T>(response, path, requestGeneration);
}

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : '알 수 없는 오류가 발생했습니다.';
