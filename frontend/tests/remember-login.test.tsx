import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LoginPage } from '../src/pages/auth/LoginPage';
import { setSession, type Session } from '../src/shared/api/client';

const USERNAME_KEY = 'logibato-crm-login-username';
const signedIn: Session = {
  user: {
    id: 'AU-remember',
    username: 'remembered-user',
    userId: 'US-remember',
    name: '저장 테스트 담당자',
    role: 'member',
    active: true,
    updatedAt: '2026-10-27T01:00:00.000Z',
  },
  csrfToken: 'remembered-session-csrf',
  setupRequired: false,
};
const signedOut: Session = { user: null, setupRequired: false };
const fetchMock = vi.fn<typeof fetch>();
const credentialStore = vi.fn().mockResolvedValue(undefined);
const originalCredentials = Object.getOwnPropertyDescriptor(navigator, 'credentials');

class PasswordCredentialMock {
  readonly type = 'password';
  id: string;
  password: string;
  name?: string;

  constructor(data: { id: string; password: string; name?: string }) {
    this.id = data.id;
    this.password = data.password;
    this.name = data.name;
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function show(onAuthenticated = vi.fn()) {
  return {
    ...render(<LoginPage session={signedOut} onAuthenticated={onAuthenticated} />),
    onAuthenticated,
  };
}

async function fill(username = 'REMEMBERED-USER', password = 'Remember login passphrase') {
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox', { name: '아이디' }), username);
  await user.type(screen.getByLabelText('비밀번호'), password);
  return user;
}

beforeEach(() => {
  localStorage.clear();
  setSession(undefined);
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(json(signedIn));
  credentialStore.mockReset();
  credentialStore.mockResolvedValue(undefined);
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('PasswordCredential', PasswordCredentialMock);
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: { store: credentialStore },
  });
});

afterEach(() => {
  localStorage.clear();
  setSession(undefined);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (originalCredentials) Object.defineProperty(navigator, 'credentials', originalCredentials);
  else Reflect.deleteProperty(navigator, 'credentials');
});

test('저장을 선택하고 로그인하면 정규화된 아이디를 기억하고 비밀번호는 브라우저에만 맡김', async () => {
  const page = show();
  const password = 'Remember login passphrase';
  const user = await fill('REMEMBERED-USER', password);
  await user.click(screen.getByRole('checkbox', { name: '아이디·비밀번호 저장' }));
  await user.click(screen.getByRole('button', { name: /^로그인$/ }));

  await waitFor(() => expect(page.onAuthenticated).toHaveBeenCalledWith(signedIn));
  await waitFor(() => expect(credentialStore).toHaveBeenCalledTimes(1));
  expect(credentialStore.mock.calls[0][0]).toMatchObject({
    id: signedIn.user!.username,
    name: signedIn.user!.name,
    password,
  });
  expect(localStorage.getItem(USERNAME_KEY)).toBe(signedIn.user!.username);
  const storedValues = Array.from({ length: localStorage.length }, (_, index) =>
    localStorage.getItem(localStorage.key(index)!),
  );
  expect(storedValues.join('\n')).not.toContain(password);

  page.unmount();
  show();
  expect(screen.getByRole('textbox', { name: '아이디' })).toHaveValue(signedIn.user!.username);
  expect(screen.getByRole('checkbox', { name: '아이디·비밀번호 저장' })).toBeChecked();
  expect(screen.getByLabelText('비밀번호')).toHaveValue('');
});

test('로그인이 거절되면 체크되어 있어도 아이디와 비밀번호 저장을 요청하지 않음', async () => {
  const page = show();
  fetchMock.mockResolvedValue(
    json({ code: 'INVALID_CREDENTIALS', message: '아이디 또는 비밀번호를 확인해주세요.' }, 401),
  );
  const user = await fill();
  await user.click(screen.getByRole('checkbox', { name: '아이디·비밀번호 저장' }));
  await user.click(screen.getByRole('button', { name: /^로그인$/ }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    '아이디 또는 비밀번호를 확인해주세요.',
  );
  expect(localStorage.getItem(USERNAME_KEY)).toBeNull();
  expect(credentialStore).not.toHaveBeenCalled();
  expect(page.onAuthenticated).not.toHaveBeenCalled();
});

test('저장 선택을 해제하면 로그인하지 않아도 기억한 아이디를 지움', async () => {
  localStorage.setItem(USERNAME_KEY, 'remembered-user');
  show();
  const user = userEvent.setup();
  const checkbox = screen.getByRole('checkbox', { name: '아이디·비밀번호 저장' });
  expect(checkbox).toBeChecked();

  await user.click(checkbox);

  expect(localStorage.getItem(USERNAME_KEY)).toBeNull();
  expect(checkbox).not.toBeChecked();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(credentialStore).not.toHaveBeenCalled();
});

test('브라우저가 비밀번호 저장을 거절해도 성공한 로그인은 계속 진행함', async () => {
  const page = show();
  credentialStore.mockRejectedValue(new DOMException('저장 거절', 'NotAllowedError'));
  const user = await fill();
  await user.click(screen.getByRole('checkbox', { name: '아이디·비밀번호 저장' }));
  await user.click(screen.getByRole('button', { name: /^로그인$/ }));

  await waitFor(() => expect(credentialStore).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(page.onAuthenticated).toHaveBeenCalledWith(signedIn));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(localStorage.getItem(USERNAME_KEY)).toBe(signedIn.user!.username);
});

test('브라우저 자동완성으로 DOM 값만 바뀌어도 실제 입력된 로그인 정보를 전송함', async () => {
  const page = show();
  const username = screen.getByRole('textbox', { name: '아이디' }) as HTMLInputElement;
  const password = screen.getByLabelText('비밀번호') as HTMLInputElement;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setValue.call(username, 'autofill-user');
  setValue.call(password, 'Autofilled passphrase');
  fireEvent.submit(username.form!);

  await waitFor(() => expect(page.onAuthenticated).toHaveBeenCalledWith(signedIn));
  const [path, request] = fetchMock.mock.calls[0];
  expect(path).toBe('/api/auth/login');
  expect(JSON.parse(request!.body as string)).toEqual({
    username: 'autofill-user',
    password: 'Autofilled passphrase',
  });
  expect(localStorage.getItem(USERNAME_KEY)).toBeNull();
  expect(credentialStore).not.toHaveBeenCalled();
});
