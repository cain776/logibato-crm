import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CrmApp } from '../src/app/CrmApp';
import { legacySettingsMenu, readSearch } from '../src/app/search';
import { setSession, type Session } from '../src/shared/api/client';

const route = vi.hoisted(() => ({
  pathname: '/crm/accounts',
  navigate: vi.fn(),
}));

vi.mock('@tanstack/react-router', () => ({
  Outlet: () => null,
  // 메뉴 이동 확인(저장하지 않은 변경)은 이 시험의 대상이 아니므로 아무것도 막지 않음.
  useBlocker: () => undefined,
  useNavigate: () => route.navigate,
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select({
      location: { pathname: route.pathname, href: route.pathname, search: {} },
    }),
}));

const admin: Session = {
  user: {
    id: 'AU-ADMIN',
    username: 's-admin',
    userId: 'US-ADMIN',
    name: '관리자',
    role: 'admin',
    active: true,
    updatedAt: '2026-10-27T01:00:00.000Z',
    settingsUpdatedAt: '2026-10-27T01:00:00.000Z',
    passwordSet: true,
  },
  csrfToken: 'test-csrf-token',
  setupRequired: false,
};

function show(session: Session) {
  setSession(session);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CrmApp />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  route.pathname = '/crm/accounts';
  route.navigate.mockReset();
});
afterEach(() => {
  setSession(undefined);
  vi.restoreAllMocks();
});

test('관리자는 설정 하위 메뉴에서 계정관리와 내 계정으로 이동하며 중복 설정 탭은 보이지 않음', async () => {
  const user = userEvent.setup();
  show(admin);
  const navigation = within(screen.getByRole('navigation', { name: '업무 메뉴' }));
  const heading = navigation.getByRole('button', { name: '설정' });
  expect(heading).toHaveAttribute('aria-expanded', 'true');
  const settings = within(heading.closest('.lb-nav-group') as HTMLElement);
  expect(settings.getByRole('button', { name: '계정관리' })).toBeInTheDocument();
  expect(settings.getByRole('button', { name: '내 계정' })).toBeInTheDocument();
  expect(settings.queryByRole('button', { name: '코드' })).not.toBeInTheDocument();
  expect(settings.getByRole('button', { name: '백업' })).toBeInTheDocument();
  expect(navigation.queryByRole('button', { name: '담당자' })).not.toBeInTheDocument();
  expect(navigation.queryByRole('button', { name: '로그인 계정' })).not.toBeInTheDocument();
  expect(screen.queryByRole('tablist', { name: '설정' })).not.toBeInTheDocument();

  await user.click(settings.getByRole('button', { name: '계정관리' }));
  expect(route.navigate).toHaveBeenLastCalledWith(
    expect.objectContaining({
      to: '/crm/$menuId',
      params: { menuId: 'accounts' },
    }),
  );
  await user.click(settings.getByRole('button', { name: '내 계정' }));
  expect(route.navigate).toHaveBeenLastCalledWith(
    expect.objectContaining({
      to: '/crm/$menuId',
      params: { menuId: 'profile' },
    }),
  );
});

test('일반 사용자는 설정의 내 계정만 볼 수 있음', () => {
  route.pathname = '/crm/profile';
  show({ ...admin, user: { ...admin.user!, id: 'AU-MEMBER', username: 'member', role: 'member' } });
  const navigation = within(screen.getByRole('navigation', { name: '업무 메뉴' }));
  expect(navigation.getByRole('button', { name: '설정' })).toBeInTheDocument();
  expect(navigation.getByRole('button', { name: '내 계정' })).toBeInTheDocument();
  expect(navigation.queryByRole('button', { name: '계정관리' })).not.toBeInTheDocument();
  expect(navigation.queryByRole('button', { name: '코드' })).not.toBeInTheDocument();
  expect(navigation.queryByRole('button', { name: '백업' })).not.toBeInTheDocument();
});

test('이전 코드 설정 주소는 계정관리로 연결하고 코드 메뉴를 다시 표시하지 않음', () => {
  const search = readSearch({ settingsTab: 'codes' });
  expect(search).not.toHaveProperty('settingsTab');
  expect(legacySettingsMenu(search.settingsTab, 'admin')).toBe('accounts');
  expect(legacySettingsMenu(search.settingsTab, 'member')).toBe('profile');

  route.pathname = '/crm/codes';
  show(admin);
  expect(screen.getByRole('heading', { name: '계정관리' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '코드' })).not.toBeInTheDocument();
});
