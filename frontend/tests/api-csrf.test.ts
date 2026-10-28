import { afterEach, expect, test, vi } from 'vitest';
import { api, getSession, setSession } from '../src/shared/api/client';

const user = {
  id: 'AU-1',
  username: 'kim',
  userId: 'US-01',
  name: '김영업',
  role: 'member' as const,
  active: true,
  updatedAt: '2026-10-28T00:00:00Z',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.restoreAllMocks());

test('다른 탭에서 다시 로그인해 CSRF 값이 바뀌면 같은 계정이면 새 값을 받아 한 번 다시 보냄', async () => {
  setSession({ user, csrfToken: 'old-token', setupRequired: false });
  const sent: (string | undefined)[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (String(input) === '/api/auth/session')
      return json(200, { user, csrfToken: 'new-token', setupRequired: false });
    sent.push((init?.headers as Record<string, string>)['X-CSRF-Token']);
    return sent.length === 1
      ? json(403, { code: 'CSRF', message: '화면을 새로고침한 뒤 다시 시도해주세요.' })
      : json(200, { ok: true });
  });
  await expect(api('PUT', '/cases/CS-1', { title: 'x' })).resolves.toEqual({ ok: true });
  expect(sent).toEqual(['old-token', 'new-token']);
  expect(getSession()?.csrfToken).toBe('new-token');
});

test('다른 계정으로 바뀌었으면 다시 보내지 않고 로그인 화면으로 보냄', async () => {
  setSession({ user, csrfToken: 'old-token', setupRequired: false });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
    String(input) === '/api/auth/session'
      ? json(200, { user: { ...user, id: 'AU-2' }, csrfToken: 'other', setupRequired: false })
      : json(403, { code: 'CSRF', message: '화면을 새로고침한 뒤 다시 시도해주세요.' }),
  );
  await expect(api('PUT', '/cases/CS-1', {})).rejects.toMatchObject({ status: 403 });
  expect(getSession()?.user).toBeNull();
});
