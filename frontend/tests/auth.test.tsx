import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { AuthGate } from '../src/app/AuthGate';
import { PasswordEditor } from '../src/features/auth/PasswordEditor';
import { LoginPage } from '../src/pages/auth/LoginPage';
import { api, getSession, setSession, type Session } from '../src/shared/api/client';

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
const signedOut: Session = { user: null, setupRequired: false };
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
  // jsdom has no native dialog lifecycle; use the actual modal contents and controls.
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

test('로그인 성공 시 아이디와 비밀번호를 보내고 받은 세션으로 진입함', async () => {
  const user = userEvent.setup();
  const onAuthenticated = vi.fn();
  fetchMock.mockResolvedValue(json(signedIn));
  show(<LoginPage session={signedOut} onAuthenticated={onAuthenticated} />);

  await user.type(screen.getByRole('textbox', { name: '아이디' }), 'tester');
  await user.type(screen.getByLabelText('비밀번호'), 'correct-password-123!');
  await user.click(screen.getByRole('button', { name: /^로그인$/ }));

  await waitFor(() => expect(onAuthenticated).toHaveBeenCalledWith(signedIn));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [path, init] = fetchMock.mock.calls[0];
  expect(path).toBe('/api/auth/login');
  expect(init?.method).toBe('POST');
  expect(JSON.parse(init?.body as string)).toEqual({
    username: 'tester',
    password: 'correct-password-123!',
  });
  expect(new Headers(init?.headers).has('x-crm-user')).toBe(false);
});

test('Access 인증이 필요하면 오류 화면 대신 기존 로고·카드·로그인 버튼을 표시함', async () => {
  vi.stubEnv('VITE_AUTH_MODE', 'cloudflare-access');
  fetchMock.mockResolvedValue({ type: 'opaqueredirect', status: 0 } as Response);
  show(
    <AuthGate>
      <p>업무 자료</p>
    </AuthGate>,
  );
  try {
    const button = await screen.findByRole('button', { name: /^로그인$/ });
    expect(screen.getByRole('img', { name: 'logibato' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '로지바토 CRM' })).toBeInTheDocument();
    expect(button.closest('form')).toHaveAttribute('action', '/api/auth/entry');
    expect(button.closest('form')).toHaveAttribute('method', 'get');
    expect(screen.queryByLabelText('비밀번호')).not.toBeInTheDocument();
    expect(screen.queryByText('업무 자료')).not.toBeInTheDocument();
    expect(screen.queryByText(/로그인 상태를 확인하지 못했습니다/)).not.toBeInTheDocument();
  } finally {
    vi.unstubAllEnvs();
  }
});

test('로그인 거절 사유를 표시하고 업무 화면 진입을 막음', async () => {
  const user = userEvent.setup();
  const onAuthenticated = vi.fn();
  fetchMock.mockResolvedValue(
    json({ code: 'INVALID_CREDENTIALS', message: '아이디 또는 비밀번호를 확인해주세요.' }, 401),
  );
  show(<LoginPage session={signedOut} onAuthenticated={onAuthenticated} />);

  await user.type(screen.getByRole('textbox', { name: '아이디' }), 'tester');
  await user.type(screen.getByLabelText('비밀번호'), 'wrong-password-123!');
  await user.click(screen.getByRole('button', { name: /^로그인$/ }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    '아이디 또는 비밀번호를 확인해주세요.',
  );
  expect(onAuthenticated).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: /^로그인$/ })).toBeEnabled();
});

test('첫 관리자 계정이 없으면 제품 화면에 관리자 준비 안내를 표시함', () => {
  show(<LoginPage session={{ user: null, setupRequired: true }} onAuthenticated={vi.fn()} />);
  expect(screen.getByText(/관리자 계정이 준비되지 않았습니다\./)).toBeInTheDocument();
  expect(screen.queryByText(/create-admin|node server|CLI/)).not.toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalled();
});

test('세션 확인이 끝나기 전에는 업무 화면을 렌더하지 않음', async () => {
  let finish!: (value: Response) => void;
  fetchMock.mockImplementation(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  show(
    <AuthGate>
      <div>보호된 CRM 자료</div>
    </AuthGate>,
  );

  expect(screen.queryByText('보호된 CRM 자료')).not.toBeInTheDocument();
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  await act(async () => finish(json(signedOut)));
  expect(await screen.findByRole('textbox', { name: '아이디' })).toBeInTheDocument();
  expect(screen.queryByText('보호된 CRM 자료')).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.every(([path]) => path === '/api/auth/session')).toBe(true);
});

test('세션 조회 실패를 로그아웃으로 바꾸지 않고 재시도할 수 있게 함', async () => {
  const user = userEvent.setup();
  fetchMock
    .mockRejectedValueOnce(new TypeError('Network unavailable'))
    .mockResolvedValue(json(signedIn));
  show(
    <AuthGate>
      <div>보호된 CRM 자료</div>
    </AuthGate>,
  );

  expect(await screen.findByText(/로그인 상태를 확인하지 못했습니다\./)).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: '아이디' })).not.toBeInTheDocument();
  expect(screen.queryByText('보호된 CRM 자료')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByText('보호된 CRM 자료')).toBeInTheDocument();
});

test('업무 API가 401이면 화면을 그대로 두고 다시 로그인 창을 띄우며, 같은 계정으로 로그인하면 멈춘 요청을 다시 보냄', async () => {
  const user = userEvent.setup();
  let loggedIn = false;
  fetchMock.mockImplementation(async (path) => {
    if (path === '/api/auth/session') return json(signedIn);
    if (path === '/api/auth/login') {
      loggedIn = true;
      return json({ ...signedIn, csrfToken: 'csrf-relogin-token' });
    }
    return loggedIn
      ? json({ ok: true })
      : json({ code: 'UNAUTHENTICATED', message: '로그인이 필요합니다.' }, 401);
  });
  let saved: unknown;
  const client = show(
    <AuthGate>
      <button
        onClick={() =>
          void api('PUT', '/companies/CO-1', { memo: '입력 중' }).then((value) => {
            saved = value;
          })
        }
      >
        보호된 업무 저장
      </button>
    </AuthGate>,
  );

  await screen.findByRole('button', { name: '보호된 업무 저장' });
  client.setQueryData(['crm', 'companies'], { items: [{ id: 'CO-PRIVATE' }] });
  await user.click(screen.getByRole('button', { name: '보호된 업무 저장' }));

  // 업무 화면과 자료는 그대로 두고 다시 로그인 창을 띄움. 아이디는 끊긴 계정으로 채움.
  expect(await screen.findByRole('dialog', { name: '다시 로그인' })).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: '보호된 업무 저장', hidden: true }),
  ).toBeInTheDocument();
  expect(client.getQueryData(['crm', 'companies'])).toEqual({ items: [{ id: 'CO-PRIVATE' }] });
  expect(screen.getByRole('textbox', { name: '아이디' })).toHaveValue('tester');

  await user.type(screen.getByLabelText('비밀번호'), 'correct-password-123!');
  await user.click(screen.getByRole('button', { name: /^로그인$/ }));

  await waitFor(() => expect(saved).toEqual({ ok: true }));
  expect(screen.queryByRole('dialog', { name: '다시 로그인' })).not.toBeInTheDocument();
  const retried = fetchMock.mock.calls.filter(([path]) => path === '/api/companies/CO-1');
  expect(retried).toHaveLength(2);
  expect(new Headers(retried[1][1]?.headers).get('x-csrf-token')).toBe('csrf-relogin-token');
});

test('다시 로그인 창에서 로그인 화면으로 가면 기다리던 요청은 실패하고 업무 캐시를 지움', async () => {
  const user = userEvent.setup();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  fetchMock.mockImplementation(async (path) =>
    path === '/api/auth/session'
      ? json(signedIn)
      : json({ code: 'UNAUTHENTICATED', message: '로그인이 필요합니다.' }, 401),
  );
  let failure: unknown;
  const client = show(
    <AuthGate>
      <button
        onClick={() =>
          void api('GET', '/companies').catch((error: unknown) => {
            failure = error;
          })
        }
      >
        보호된 업무 조회
      </button>
    </AuthGate>,
  );
  await screen.findByRole('button', { name: '보호된 업무 조회' });
  client.setQueryData(['crm', 'companies'], { items: [{ id: 'CO-PRIVATE' }] });
  await user.click(screen.getByRole('button', { name: '보호된 업무 조회' }));
  await screen.findByRole('dialog', { name: '다시 로그인' });
  await user.click(screen.getByRole('button', { name: '로그인 화면으로' }));

  await waitFor(() => expect(failure).toMatchObject({ status: 401 }));
  expect(await screen.findByRole('heading', { name: '로지바토 CRM' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '보호된 업무 조회' })).not.toBeInTheDocument();
  expect(client.getQueryData(['crm', 'companies'])).toBeUndefined();
});

test('비밀번호 변경 성공은 후속 세션 조회 없이 재로그인으로 전환하고 업무 캐시를 지움', async () => {
  const user = userEvent.setup();
  const onNotice = vi.fn();
  setSession(signedIn);
  let sessionReads = 0;
  fetchMock.mockImplementation(async (path) => {
    if (path === '/api/auth/session') {
      if (sessionReads++ > 0) throw new TypeError('Follow-up session unavailable');
      return json(signedIn);
    }
    return json({ ok: true });
  });
  const client = show(
    <AuthGate>
      <PasswordEditor onNotice={onNotice} />
    </AuthGate>,
  );

  await user.type(await screen.findByLabelText('현재 비밀번호'), 'current-password-123!');
  client.setQueryData(['crm', 'companies'], { items: [{ id: 'CO-PRIVATE' }] });
  await user.type(screen.getByLabelText('새 비밀번호', { exact: true }), '4826');
  await user.type(screen.getByLabelText('새 비밀번호 확인'), '4826');
  await user.click(screen.getByRole('button', { name: '비밀번호 변경' }));

  expect(await screen.findByRole('textbox', { name: '아이디' })).toBeInTheDocument();
  expect(screen.getByText('비밀번호를 변경했습니다. 다시 로그인해주세요.')).toBeInTheDocument();
  const call = fetchMock.mock.calls.find(([path]) => path === '/api/auth/password');
  expect(call).toBeDefined();
  expect(call![1]?.method).toBe('PUT');
  expect(JSON.parse(call![1]?.body as string)).toEqual({
    currentPassword: 'current-password-123!',
    password: '4826',
    updatedAt: signedIn.user!.updatedAt,
  });
  expect(new Headers(call![1]?.headers).get('x-csrf-token')).toBe(signedIn.csrfToken);
  expect(new Headers(call![1]?.headers).has('x-crm-user')).toBe(false);
  expect(getSession()?.user).toBeNull();
  expect(screen.queryByLabelText('현재 비밀번호')).not.toBeInTheDocument();
  expect(client.getQueryData(['crm', 'companies'])).toBeUndefined();
  expect(fetchMock.mock.calls.filter(([path]) => path === '/api/auth/session')).toHaveLength(1);
});

test('새 비밀번호 확인이 다르면 변경 요청을 보내지 않음', async () => {
  const user = userEvent.setup();
  setSession(signedIn);
  show(<PasswordEditor onNotice={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('현재 비밀번호'), {
    target: { value: 'current-password-123!' },
  });
  fireEvent.change(screen.getByLabelText('새 비밀번호', { exact: true }), {
    target: { value: '4826' },
  });
  fireEvent.change(screen.getByLabelText('새 비밀번호 확인'), {
    target: { value: 'different-password-789!' },
  });
  await user.click(screen.getByRole('button', { name: '비밀번호 변경' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/일치|같/);
  expect(fetchMock).not.toHaveBeenCalled();
});

test('비밀번호 길이의 최소·최대는 UTF-16 코드 단위가 아닌 Unicode 문자 수로 검증함', async () => {
  const user = userEvent.setup();
  const onNotice = vi.fn();
  const password = '🔐'.repeat(128);
  setSession(signedIn);
  fetchMock.mockResolvedValue(json({ ok: true }));
  show(<PasswordEditor onNotice={onNotice} />);
  fireEvent.change(screen.getByLabelText('현재 비밀번호'), {
    target: { value: 'current-password-123!' },
  });
  const shortPassword = '🔐'.repeat(3);
  fireEvent.change(screen.getByLabelText('새 비밀번호', { exact: true }), {
    target: { value: shortPassword },
  });
  fireEvent.change(screen.getByLabelText('새 비밀번호 확인'), { target: { value: shortPassword } });
  await user.click(screen.getByRole('button', { name: '비밀번호 변경' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    '새 비밀번호는 4~128자로 입력해주세요.',
  );
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('새 비밀번호', { exact: true }), {
    target: { value: password },
  });
  fireEvent.change(screen.getByLabelText('새 비밀번호 확인'), { target: { value: password } });
  await user.click(screen.getByRole('button', { name: '비밀번호 변경' }));

  await waitFor(() => expect(onNotice).toHaveBeenCalled());
  const call = fetchMock.mock.calls.find(([path]) => path === '/api/auth/password');
  expect(call).toBeDefined();
  expect(JSON.parse(call![1]?.body as string).password).toBe(password);
  expect(getSession()?.user).toBeNull();
});

test.each([false, true] as const)(
  '동일 계정=%s: 이전 세션의 지연된 401은 새 로그인과 새 업무 캐시를 지우지 않음',
  async (sameUser) => {
    let finish!: (response: Response) => void;
    const delayedResponse = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    fetchMock.mockImplementation(async (path) =>
      path === '/api/auth/session' ? json(signedIn) : delayedResponse,
    );
    const client = show(
      <AuthGate>
        <div>인증된 업무 화면</div>
      </AuthGate>,
    );
    await screen.findByText('인증된 업무 화면');

    const request = api('GET', '/companies');
    const outcome = request.catch((error: unknown) => error);
    client.setQueryData(['crm', 'companies'], { items: [{ id: 'CO-OLD' }] });
    const nextSession: Session = {
      ...signedIn,
      user: sameUser
        ? { ...signedIn.user! }
        : {
            ...signedIn.user!,
            id: 'AU-NEW',
            username: 'new-user',
            userId: 'US-99',
            name: '새 담당자',
          },
      csrfToken: 'new-session-csrf-token',
    };
    await act(async () => {
      setSession(nextSession);
    });
    if (!sameUser) expect(client.getQueryData(['crm', 'companies'])).toBeUndefined();
    const nextData = { items: [{ id: 'CO-NEW' }] };
    client.setQueryData(['crm', 'companies'], nextData);

    let failure: unknown;
    await act(async () => {
      finish(json({ code: 'UNAUTHORIZED', message: '이전 세션이 만료되었습니다.' }, 401));
      failure = await outcome;
    });

    expect(failure).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    expect(getSession()).toEqual(nextSession);
    expect(client.getQueryData(['crm', 'companies'])).toEqual(nextData);
    expect(screen.getByText('인증된 업무 화면')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: '아이디' })).not.toBeInTheDocument();
  },
);

test('이전 비밀번호 변경의 늦은 성공은 동일 계정의 새 로그인과 업무 캐시를 해제하지 않음', async () => {
  const user = userEvent.setup();
  let finish!: (response: Response) => void;
  const delayedResponse = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  fetchMock.mockImplementation(async (path) => {
    if (path === '/api/auth/session') return json(signedIn);
    if (path === '/api/auth/password') return delayedResponse;
    throw new Error(`Unexpected request: ${String(path)}`);
  });
  const client = show(
    <AuthGate>
      <PasswordEditor onNotice={vi.fn()} />
    </AuthGate>,
  );
  fireEvent.change(await screen.findByLabelText('현재 비밀번호'), {
    target: { value: 'current-password-123!' },
  });
  fireEvent.change(screen.getByLabelText('새 비밀번호', { exact: true }), {
    target: { value: '4826' },
  });
  fireEvent.change(screen.getByLabelText('새 비밀번호 확인'), {
    target: { value: '4826' },
  });
  await user.click(screen.getByRole('button', { name: '비밀번호 변경' }));
  await waitFor(() =>
    expect(fetchMock.mock.calls.some(([path]) => path === '/api/auth/password')).toBe(true),
  );

  const nextSession: Session = { ...signedIn, csrfToken: 'renewed-login-csrf-token' };
  await act(async () => {
    setSession(nextSession);
  });
  const nextData = { items: [{ id: 'CO-NEW-LOGIN' }] };
  client.setQueryData(['crm', 'companies'], nextData);
  await act(async () => {
    finish(json({ ok: true }));
  });
  await waitFor(() => expect(screen.getByRole('button', { name: '비밀번호 변경' })).toBeEnabled());

  expect(getSession()).toEqual(nextSession);
  expect(client.getQueryData(['crm', 'companies'])).toEqual(nextData);
  expect(screen.getByLabelText('현재 비밀번호')).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: '아이디' })).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.filter(([path]) => path === '/api/auth/session')).toHaveLength(1);
});
