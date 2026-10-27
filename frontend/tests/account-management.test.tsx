import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { AuthGate } from '../src/app/AuthGate';
import { AccountsEditor } from '../src/features/accounts/AccountsEditor';
import { getSession, setSession, type AuthUser, type Session } from '../src/shared/api/client';

const signedIn: Session = {
  user: {
    id: 'AU-1',
    username: 'tester',
    userId: 'US-01',
    name: '테스트 담당자',
    role: 'admin',
    active: true,
    updatedAt: '2026-10-27T01:00:00.000Z',
    settingsUpdatedAt: '2026-10-27T01:00:00.000Z',
    passwordSet: true,
  },
  csrfToken: 'csrf-session-token',
  setupRequired: false,
};

const fetchMock = vi.fn<typeof fetch>();
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
function show(children: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(<QueryClientProvider client={client}>{children}</QueryClientProvider>);
  return client;
}
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
beforeEach(() => {
  setSession(undefined);
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const memberAccount: AuthUser = {
  id: 'AU-2',
  username: 'member',
  userId: 'US-02',
  name: '두 번째 담당자',
  role: 'member',
  active: true,
  updatedAt: '2026-10-27T01:00:00.000Z',
  settingsUpdatedAt: '2026-10-27T01:00:00.000Z',
  passwordSet: true,
};
const staffSettings = {
  updatedAt: '2026-10-27T01:00:00.000Z',
  options: {
    category: [],
    serviceType: [],
    route: [],
    activityType: [],
    documentType: [],
    source: [],
  },
  users: [
    { id: 'US-01', name: '테스트 담당자', active: true },
    { id: 'US-02', name: '두 번째 담당자', active: true },
  ],
};

test('관리자가 계정과 이름을 직접 입력해 생성하며 내부 담당자 ID와 비밀번호 확인은 전송하지 않음', async () => {
  const user = userEvent.setup();
  const onNotice = vi.fn();
  setSession(signedIn);
  let stored: AuthUser[] = [];
  fetchMock.mockImplementation(async (path, init) => {
    if (path === '/api/settings') return json(staffSettings);
    if (init?.method === 'POST') {
      const body = JSON.parse(init.body as string);
      const created: AuthUser = { ...memberAccount, username: body.username, name: body.name };
      stored = [created];
      return json(created, 201);
    }
    return json({ items: stored });
  });
  show(<AccountsEditor onNotice={onNotice} />);

  await waitFor(() => expect(screen.getByRole('button', { name: '계정 추가' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: '계정 추가' }));
  const dialog = within(screen.getByRole('dialog', { name: '계정 추가' }));
  await user.type(dialog.getByRole('textbox', { name: '계정' }), 'new-user');
  await user.type(dialog.getByRole('textbox', { name: '이름' }), '새 담당자');
  expect(dialog.queryByRole('combobox', { name: '담당자' })).not.toBeInTheDocument();
  await user.type(dialog.getByLabelText('비밀번호', { exact: true }), 'account-password-123!');
  await user.type(dialog.getByLabelText('비밀번호 확인'), 'account-password-123!');
  if (!(dialog.getByRole('checkbox', { name: '계정 사용' }) as HTMLInputElement).checked)
    await user.click(dialog.getByRole('checkbox', { name: '계정 사용' }));
  await user.click(dialog.getByRole('button', { name: '생성' }));

  await waitFor(() => expect(onNotice).toHaveBeenCalledWith('계정을 저장했습니다.'));
  const call = fetchMock.mock.calls.find(
    ([path, init]) => path === '/api/auth/accounts' && init?.method === 'POST',
  );
  expect(call).toBeDefined();
  expect(JSON.parse(call![1]?.body as string)).toEqual({
    username: 'new-user',
    name: '새 담당자',
    role: 'member',
    password: 'account-password-123!',
    active: true,
  });
  expect(new Headers(call![1]?.headers).get('x-csrf-token')).toBe(signedIn.csrfToken);
  expect(fetchMock.mock.calls.some(([path]) => path === '/api/settings')).toBe(false);
  expect(screen.queryByRole('dialog', { name: '계정 추가' })).not.toBeInTheDocument();
});

test('계정 수정 시 최신 수정 기준과 CSRF를 보내고 빈 비밀번호는 전송하지 않음', async () => {
  const user = userEvent.setup();
  const onNotice = vi.fn();
  setSession(signedIn);
  let stored = { ...memberAccount };
  fetchMock.mockImplementation(async (path, init) => {
    if (path === '/api/settings') return json(staffSettings);
    if (init?.method === 'PUT') {
      stored = {
        ...stored,
        ...JSON.parse(init.body as string),
        updatedAt: '2026-10-27T02:00:00.000Z',
      };
      return json(stored);
    }
    return json({ items: [stored] });
  });
  const client = show(<AccountsEditor onNotice={onNotice} />);
  client.setQueryData(['crm', 'settings'], staffSettings);

  await user.click(await screen.findByRole('button', { name: 'member 계정 수정' }));
  const dialog = within(screen.getByRole('dialog', { name: '계정 수정' }));
  fireEvent.change(dialog.getByRole('textbox', { name: '계정' }), {
    target: { value: 'renamed-member' },
  });
  fireEvent.change(dialog.getByRole('textbox', { name: '이름' }), {
    target: { value: '수정한 이름' },
  });
  expect(dialog.getByLabelText('새 비밀번호')).toHaveValue('');
  await user.click(dialog.getByRole('button', { name: '저장' }));

  await waitFor(() => expect(onNotice).toHaveBeenCalled());
  const call = fetchMock.mock.calls.find(
    ([path, init]) => path === '/api/auth/accounts/AU-2' && init?.method === 'PUT',
  );
  expect(call).toBeDefined();
  const body = JSON.parse(call![1]?.body as string);
  expect(body).toEqual({
    username: 'renamed-member',
    name: '수정한 이름',
    role: 'member',
    active: true,
    updatedAt: memberAccount.updatedAt,
    settingsUpdatedAt: memberAccount.settingsUpdatedAt,
  });
  expect(body).not.toHaveProperty('password');
  expect(client.getQueryState(['crm', 'settings'])?.isInvalidated).toBe(true);
  expect(new Headers(call![1]?.headers).get('x-csrf-token')).toBe(signedIn.csrfToken);
});

test('계정 수정 409 시 입력을 보존하고 사용자가 최신 정보를 불러온 후 새 기준으로 저장함', async () => {
  const user = userEvent.setup();
  const onNotice = vi.fn();
  setSession(signedIn);
  let stored = { ...memberAccount };
  const updates: Record<string, unknown>[] = [];
  fetchMock.mockImplementation(async (path, init) => {
    if (path === '/api/settings') return json(staffSettings);
    if (init?.method === 'PUT') {
      updates.push(JSON.parse(init.body as string) as Record<string, unknown>);
      if (updates.length === 1) {
        stored = {
          ...stored,
          username: 'other-updated',
          updatedAt: '2026-10-27T03:00:00.000Z',
          settingsUpdatedAt: '2026-10-27T03:00:00.000Z',
        };
        return json(
          {
            code: 'CONFLICT',
            message: '다른 사용자가 먼저 변경했습니다. 최신 내용을 다시 확인해주세요.',
          },
          409,
        );
      }
      return json(stored);
    }
    return json({ items: [stored] });
  });
  show(<AccountsEditor onNotice={onNotice} />);

  await user.click(await screen.findByRole('button', { name: 'member 계정 수정' }));
  fireEvent.change(screen.getByRole('textbox', { name: '계정' }), {
    target: { value: 'unsaved-member' },
  });
  await user.click(screen.getByRole('button', { name: '저장' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('다른 사용자가 먼저 변경했습니다.');
  await screen.findByText('other-updated');
  expect(screen.getByRole('textbox', { name: '계정' })).toHaveValue('unsaved-member');
  expect(onNotice).not.toHaveBeenCalled();
  expect(
    fetchMock.mock.calls.filter(
      ([path, init]) => path === '/api/auth/accounts' && init?.method === 'GET',
    ).length,
  ).toBeGreaterThanOrEqual(2);
  await user.click(screen.getByRole('button', { name: '최신 정보 불러오기' }));
  expect(screen.getByRole('textbox', { name: '계정' })).toHaveValue('other-updated');
  await user.click(screen.getByRole('button', { name: '저장' }));

  await waitFor(() => expect(onNotice).toHaveBeenCalled());
  expect(updates[0].updatedAt).toBe(memberAccount.updatedAt);
  expect(updates[1].updatedAt).toBe('2026-10-27T03:00:00.000Z');
  expect(updates[0].settingsUpdatedAt).toBe(memberAccount.settingsUpdatedAt);
  expect(updates[1].settingsUpdatedAt).toBe('2026-10-27T03:00:00.000Z');
});

test('자기 계정 수정 후 계정 재조회가 401이어도 재로그인 안내를 남기고 업무 캐시를 지움', async () => {
  const user = userEvent.setup();
  const onNotice = vi.fn();
  let changed = false;
  let sessionReads = 0;
  fetchMock.mockImplementation(async (path, init) => {
    if (path === '/api/auth/session') {
      if (sessionReads++ > 0) throw new TypeError('Follow-up session unavailable');
      return json(signedIn);
    }
    if (path === '/api/settings') return json(staffSettings);
    if (path === '/api/auth/accounts/AU-1' && init?.method === 'PUT') {
      changed = true;
      return json({
        ...signedIn.user!,
        username: 'renamed-admin',
        updatedAt: '2026-10-27T04:00:00.000Z',
      });
    }
    if (path === '/api/auth/accounts') {
      return changed
        ? json({ code: 'UNAUTHORIZED', message: '로그인이 필요합니다.' }, 401)
        : json({ items: [signedIn.user!] });
    }
    throw new Error(`Unexpected request: ${String(path)}`);
  });
  const client = show(
    <AuthGate>
      <AccountsEditor onNotice={onNotice} />
    </AuthGate>,
  );

  await user.click(await screen.findByRole('button', { name: 'tester 계정 수정' }));
  client.setQueryData(['crm', 'companies'], { items: [{ id: 'CO-PRIVATE' }] });
  fireEvent.change(screen.getByRole('textbox', { name: '계정' }), {
    target: { value: 'renamed-admin' },
  });
  await user.click(screen.getByRole('button', { name: '저장' }));

  expect(await screen.findByRole('textbox', { name: '아이디' })).toBeInTheDocument();
  expect(await screen.findByText('계정을 변경했습니다. 다시 로그인해주세요.')).toBeInTheDocument();
  expect(changed).toBe(true);
  expect(getSession()?.user).toBeNull();
  expect(client.getQueryData(['crm', 'companies'])).toBeUndefined();
  expect(screen.queryByRole('dialog', { name: '계정 수정' })).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.filter(([path]) => path === '/api/auth/session')).toHaveLength(1);
});

const pendingAccount: AuthUser = {
  ...memberAccount,
  id: 'AU-3',
  username: 'Colin',
  userId: 'US-03',
  name: 'Colin',
  active: false,
  passwordSet: false,
};

test('계정과 이름만 입력해 비밀번호 미설정 상태로 준비할 수 있음', async () => {
  const user = userEvent.setup();
  const onNotice = vi.fn();
  setSession(signedIn);
  let stored: AuthUser[] = [];
  fetchMock.mockImplementation(async (_path, init) => {
    if (init?.method === 'POST') {
      const body = JSON.parse(init.body as string);
      const created = { ...pendingAccount, username: body.username, name: body.name };
      stored = [created];
      return json(created, 201);
    }
    return json({ items: stored });
  });
  show(<AccountsEditor onNotice={onNotice} />);
  await user.click(await screen.findByRole('button', { name: '계정 추가' }));
  const dialog = within(screen.getByRole('dialog', { name: '계정 추가' }));
  await user.type(dialog.getByRole('textbox', { name: '계정' }), 'Colin');
  await user.type(dialog.getByRole('textbox', { name: '이름' }), '콜린');
  expect(dialog.getByRole('checkbox', { name: '계정 사용' })).not.toBeChecked();
  await user.click(dialog.getByRole('button', { name: '생성' }));
  await waitFor(() => expect(onNotice).toHaveBeenCalledWith('계정을 저장했습니다.'));
  const call = fetchMock.mock.calls.find(([_path, init]) => init?.method === 'POST');
  expect(JSON.parse(call![1]?.body as string)).toEqual({
    username: 'Colin',
    name: '콜린',
    role: 'member',
    active: false,
  });
  expect(await screen.findByText('비밀번호 미설정')).toBeInTheDocument();
  expect(screen.queryByText('US-03')).not.toBeInTheDocument();
});

test('준비된 계정의 비밀번호를 설정하고 사용을 선택해 활성화함', async () => {
  const user = userEvent.setup();
  const onNotice = vi.fn();
  setSession(signedIn);
  let stored = { ...pendingAccount };
  fetchMock.mockImplementation(async (_path, init) => {
    if (init?.method === 'PUT') {
      const body = JSON.parse(init.body as string);
      stored = { ...stored, name: body.name, active: body.active, passwordSet: true };
      return json(stored);
    }
    return json({ items: [stored] });
  });
  show(<AccountsEditor onNotice={onNotice} />);
  await user.click(await screen.findByRole('button', { name: 'Colin 비밀번호 설정' }));
  const dialog = within(screen.getByRole('dialog', { name: '비밀번호 설정' }));
  expect(dialog.getByRole('textbox', { name: '이름' })).toHaveValue('Colin');
  await user.type(dialog.getByLabelText('새 비밀번호', { exact: true }), '4826');
  await user.type(dialog.getByLabelText('비밀번호 확인'), '4826');
  await user.click(dialog.getByRole('checkbox', { name: '계정 사용' }));
  await user.click(dialog.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(onNotice).toHaveBeenCalled());
  const call = fetchMock.mock.calls.find(([_path, init]) => init?.method === 'PUT');
  expect(JSON.parse(call![1]?.body as string)).toEqual({
    username: 'Colin',
    name: 'Colin',
    role: 'member',
    active: true,
    password: '4826',
    updatedAt: pendingAccount.updatedAt,
    settingsUpdatedAt: pendingAccount.settingsUpdatedAt,
  });
  await waitFor(() => expect(screen.queryByText('비밀번호 미설정')).not.toBeInTheDocument());
});

test('비밀번호가 없는 계정은 사용을 선택해도 저장 요청을 보내지 않음', async () => {
  const user = userEvent.setup();
  setSession(signedIn);
  fetchMock.mockResolvedValue(json({ items: [pendingAccount] }));
  show(<AccountsEditor onNotice={vi.fn()} />);
  await user.click(await screen.findByRole('button', { name: 'Colin 비밀번호 설정' }));
  const dialog = within(screen.getByRole('dialog', { name: '비밀번호 설정' }));
  await user.click(dialog.getByRole('checkbox', { name: '계정 사용' }));
  await user.click(dialog.getByRole('button', { name: '저장' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/비밀번호/);
  expect(fetchMock.mock.calls.some(([_path, init]) => init?.method === 'PUT')).toBe(false);
});
