import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Outlet, useBlocker, useNavigate, useRouterState } from '@tanstack/react-router';
import { AppShell, InlineMessage, Tabs, type TabItem } from '../design-system';
import { api, errorMessage, setSession, useSession } from '../shared/api/client';
import { logoutAccess } from '../features/auth/access-logout';
import { hasUnsavedChanges } from '../shared/lib/dirty-guard';
import { useMobile, wantsViewTransition } from '../shared/lib/media';
import { MobileTabBar } from './MobileTabBar';
import { buildNavigation } from './navigation';
import {
  legacySettingsMenu,
  menus,
  readSearch,
  type CrmSearch,
  type MenuId,
  type SettingsMenuId,
} from './search';

// 휴대폰 서랍의 로고 아래 서비스 글자임. 공통 셸(design-system)의 serviceLabel 타입이 OMS·WMS만 두어 형만 맞춰 넘김.
// 글자로만 쓰이므로 동작에는 영향이 없음. 타입을 넓히는 것은 WMS 원문에서 할 일임.
const serviceLabel = 'CRM' as unknown as 'WMS';
const activityTabs: TabItem<NonNullable<CrmSearch['activityTab']>>[] = [
  { id: 'log', label: '활동 기록' },
  { id: 'schedule', label: '업무 일정' },
];
const weeklyTabs: TabItem<NonNullable<CrmSearch['weeklyTab']>>[] = [
  { id: 'today', label: '활동 점검' },
  { id: 'report', label: '주간 보고' },
];
/**
 * 메뉴·헤더 탭·로그인 사용자를 조합함. 업무 조회와 화면 상태는 Page가 소유함.
 * 휴대폰에서는 하단 탭을 더하고, 헤더 탭(업체 점검)과 설정 하위 메뉴(내 계정·계정관리·백업)를 헤더 아래 보조 탭 줄로 둠.
 */
export function CrmApp() {
  const navigate = useNavigate();
  // 다른 메뉴로 옮길 때(사이드바·하단 탭·뒤로가기) 저장하지 않은 변경이 있으면 확인함. 같은 메뉴 안의 선택 이동은 각 화면이 확인함.
  useBlocker({
    shouldBlockFn: ({ current, next }) =>
      current.pathname !== next.pathname &&
      hasUnsavedChanges() &&
      !window.confirm('저장하지 않은 변경이 있습니다. 변경을 버리고 이동할까요?'),
    enableBeforeUnload: false,
  });
  const location = useRouterState({ select: (state) => state.location });
  const requestedMenuId = /^\/crm\/([^/]+)/.exec(location.pathname)?.[1] ?? 'dashboard';
  const search = readSearch(location.search as Record<string, unknown>);
  const session = useSession();
  const user = session?.user;
  const mobile = useMobile();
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
      if (session?.authMode === 'cloudflare-access') {
        await logoutAccess();
        await client.cancelQueries();
        client.clear();
        setSession({ user: null, setupRequired: false, authMode: 'cloudflare-access' });
        window.location.replace('/');
        return;
      }
      void client.cancelQueries();
      client.clear();
      setSession({ user: null, setupRequired: false });
    } catch (failure) {
      setLogoutError(errorMessage(failure));
    } finally {
      setLoggingOut(false);
    }
  }

  // 휴대폰에서는 메뉴·탭 이동을 브라우저 View Transition(이전 화면 → 새 화면 크로스페이드)으로 감쌈. 웹과 동작 줄이기 설정은 바로 바뀜.
  function go(menu: string, next: CrmSearch = {}) {
    void navigate({
      to: '/crm/$menuId',
      params: { menuId: menu },
      search: next,
      viewTransition: wantsViewTransition(),
    });
  }

  const tabs =
    menuId === 'activities' ? (
      <Tabs
        label="활동·일정"
        idPrefix="activity-tab"
        panelId="crm-panel"
        value={search.activityTab ?? 'log'}
        onChange={(activityTab) => go('activities', { ...search, activityTab })}
        items={activityTabs}
      />
    ) : menuId === 'weekly' ? (
      <Tabs
        label="업체 점검"
        idPrefix="weekly-tab"
        panelId="crm-panel"
        value={search.weeklyTab ?? 'today'}
        onChange={(weeklyTab) => go('weekly', { ...search, weeklyTab })}
        items={weeklyTabs}
      />
    ) : mobile && active?.group === 'settings' ? (
      <Tabs<SettingsMenuId>
        label="설정"
        idPrefix="settings-tab"
        panelId="crm-panel"
        value={menuId as SettingsMenuId}
        onChange={(id) => go(id)}
        items={[
          { id: 'profile', label: '내 계정' },
          ...(user.role === 'admin'
            ? ([
                { id: 'accounts', label: '계정관리' },
                { id: 'backup', label: '백업' },
              ] as const)
            : []),
        ]}
      />
    ) : undefined;

  return (
    <AppShell
      brandLabel="로지바토 CRM"
      serviceLabel={serviceLabel}
      title={active?.title ?? 'CRM'}
      navigation={buildNavigation(user.role)}
      activeMenuId={active?.id ?? 'dashboard'}
      onNavigate={(id) => go(id)}
      onHome={() => go('dashboard')}
      contentKey={location.href}
      // 사용자 메뉴는 이름·권한만 보여줌(디자인 서랍 '관리자 | 관리자'). 아이디는 내 계정에서 봄.
      user={{ name: user.name, role: user.role === 'admin' ? '관리자' : '사용자' }}
      onProfile={() => go('profile')}
      onLogout={() => void logout()}
      tabs={mobile ? undefined : tabs}
    >
      <div id="crm-panel" className="crm-panel">
        {mobile && tabs && <div className="crm-m-tabs">{tabs}</div>}
        {logoutError && <InlineMessage>{logoutError}</InlineMessage>}
        <Outlet />
        {mobile && (
          <MobileTabBar active={active?.id ?? 'dashboard'} onNavigate={(menu) => go(menu)} />
        )}
      </div>
    </AppShell>
  );
}
