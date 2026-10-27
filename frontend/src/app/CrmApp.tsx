import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import { AppShell, InlineMessage, Tabs, type TabItem } from '../design-system';
import { api, errorMessage, setSession, useSession } from '../shared/api/client';
import { buildNavigation } from './navigation';
import { legacySettingsMenu, menus, readSearch, type CrmSearch, type MenuId } from './search';

const weeklyTabs: TabItem<NonNullable<CrmSearch['weeklyTab']>>[] = [
  { id: 'today', label: '안건 점검' },
  { id: 'report', label: '주간 보고' },
];
/** 메뉴·헤더 탭·로그인 사용자를 조합함. 업무 조회와 화면 상태는 Page가 소유함. */
export function CrmApp() {
  const navigate = useNavigate();
  const location = useRouterState({ select: (state) => state.location });
  const requestedMenuId = /^\/crm\/([^/]+)/.exec(location.pathname)?.[1] ?? 'pipeline';
  const search = readSearch(location.search as Record<string, unknown>);
  const user = useSession()?.user;
  const menuId = (
    requestedMenuId === 'settings' || requestedMenuId === 'codes'
      ? legacySettingsMenu(
          requestedMenuId === 'settings' ? search.settingsTab : undefined,
          user?.role,
        )
      : requestedMenuId
  ) as MenuId;
  const active = menus.find((menu) => menu.id === menuId);
  const client = useQueryClient();
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  if (!user) return null;

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError('');
    try {
      await api('POST', '/auth/logout');
      void client.cancelQueries();
      client.clear();
      setSession({ user: null, setupRequired: false });
    } catch (failure) {
      setLogoutError(errorMessage(failure));
    } finally {
      setLoggingOut(false);
    }
  }

  function go(menu: string, next: CrmSearch = {}) {
    void navigate({ to: '/crm/$menuId', params: { menuId: menu }, search: next });
  }

  const tabs =
    menuId === 'weekly' ? (
      <Tabs
        label="업체 점검"
        idPrefix="weekly-tab"
        panelId="crm-panel"
        value={search.weeklyTab ?? 'today'}
        onChange={(weeklyTab) => go('weekly', { ...search, weeklyTab })}
        items={weeklyTabs}
      />
    ) : undefined;

  return (
    <AppShell
      brandLabel="로지바토 CRM"
      title={active?.title ?? 'CRM'}
      navigation={buildNavigation(user.role)}
      activeMenuId={active?.id ?? 'pipeline'}
      onNavigate={(id) => go(id === 'dashboard' ? 'pipeline' : id)}
      onHome={() => go('pipeline')}
      contentKey={location.href}
      user={{
        name: user.name,
        loginId: user.username,
        role: user.role === 'admin' ? '관리자' : '사용자',
      }}
      onProfile={() => go('profile')}
      onLogout={() => void logout()}
      tabs={tabs}
    >
      <div id="crm-panel" className="crm-panel">
        {logoutError && <InlineMessage>{logoutError}</InlineMessage>}
        <Outlet />
      </div>
    </AppShell>
  );
}
