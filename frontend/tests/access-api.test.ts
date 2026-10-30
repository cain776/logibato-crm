import { afterEach, expect, test, vi } from 'vitest';
import { api, getSession, setSession } from '../src/shared/api/client';

const user = {
  id: 'AU-1',
  username: 's-admin',
  userId: 'US-04',
  name: 'Admin',
  role: 'admin' as const,
  active: true,
  updatedAt: '2026-10-30',
  email: 'admin@example.com',
};
const session = {
  user,
  csrfToken: 'old',
  setupRequired: false,
  authMode: 'cloudflare-access' as const,
};
afterEach(() => {
  setSession(undefined);
  vi.restoreAllMocks();
});
test('Access 로그인으로 넘겨지면 입력 화면을 유지하고 같은 사용자 재인증 뒤 원래 수정을 한 번 재전송함', async () => {
  setSession(session);
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce({ type: 'opaqueredirect', status: 0 } as Response)
    .mockResolvedValueOnce(Response.json({ ok: true }));
  const pending = api('PUT', '/companies/CO-1', { memo: '입력 중' });
  await vi.waitFor(() => expect(getSession()?.expired).toBe(true));
  expect(getSession()?.user?.id).toBe(user.id);
  setSession({ ...session, csrfToken: 'new' });
  await expect(pending).resolves.toEqual({ ok: true });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls[1][1]?.body).toBe(JSON.stringify({ memo: '입력 중' }));
  expect(fetcher.mock.calls[1][1]?.redirect).toBe('manual');
  expect((fetcher.mock.calls[1][1]?.headers as Record<string, string>)['X-CSRF-Token']).toBe('new');
});
test('Cloudflare 서버 오류를 로그인 만료로 바꾸지 않음', async () => {
  setSession(session);
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response('Worker error', { status: 503, headers: { 'content-type': 'text/html' } }),
  );
  await expect(api('GET', '/companies')).rejects.toMatchObject({
    status: 503,
    code: 'BAD_RESPONSE',
  });
  expect(getSession()?.expired).toBeUndefined();
});
