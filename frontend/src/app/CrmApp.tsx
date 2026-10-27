import { useEffect } from 'react';
import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import { AppShell, Tabs, type NavigationGroup, type TabItem } from '../design-system';
import { useSettings } from '../entities/crm/queries';
import { setCurrentUserId, useCurrentUserId } from '../shared/api/client';
import { menus, readSearch, type CrmSearch, type MenuId } from './search';

const navigation: NavigationGroup[] = [
  {
    id: 'sales',
    label: '영업 관리',
    icon: 'store',
    items: menus
      .filter((menu) => menu.group === 'sales')
      .map((menu) => ({ id: menu.id, label: menu.title })),
  },
  {
    id: 'master',
    label: '기준 정보',
    icon: 'settings',
    items: menus
      .filter((menu) => menu.group === 'master')
      .map((menu) => ({ id: menu.id, label: menu.title })),
  },
];

const weeklyTabs: TabItem<NonNullable<CrmSearch['weeklyTab']>>[] = [
  { id: 'today', label: '안건 점검' },
  { id: 'report', label: '주간 보고' },
];
const settingsTabs: TabItem<NonNullable<CrmSearch['settingsTab']>>[] = [
  { id: 'codes', label: '코드' },
  { id: 'users', label: '담당자' },
  { id: 'backup', label: '백업' },
];

/** 메뉴·헤더 탭·작성자 선택을 조합함. 업무 조회와 화면 상태는 Page가 소유함. */
export function CrmApp() {
  const navigate = useNavigate();
  const location = useRouterState({ select: (state) => state.location });
  const menuId = (/^\/crm\/([^/]+)/.exec(location.pathname)?.[1] ?? 'pipeline') as MenuId;
  const search = readSearch(location.search as Record<string, unknown>);
  const active = menus.find((menu) => menu.id === menuId);
  const settings = useSettings();
  const userId = useCurrentUserId();

  // 저장된 작성자가 없거나 사용 중지되었으면 첫 사용 담당자로 맞춤.
  useEffect(() => {
    const users = settings.data?.users.filter((user) => user.active) ?? [];
    if (users.length && !users.some((user) => user.id === userId)) setCurrentUserId(users[0].id);
  }, [settings.data, userId]);
  const user = settings.data?.users.find((item) => item.id === userId);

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
    ) : menuId === 'settings' ? (
      <Tabs
        label="설정"
        idPrefix="settings-tab"
        panelId="crm-panel"
        value={search.settingsTab ?? 'codes'}
        onChange={(settingsTab) => go('settings', { settingsTab })}
        items={settingsTabs}
      />
    ) : undefined;

  return (
    <AppShell
      brandLabel="로지바토 CRM"
      title={active?.title ?? 'CRM'}
      navigation={navigation}
      activeMenuId={active?.id ?? 'pipeline'}
      onNavigate={(id) => go(id)}
      onHome={() => go('pipeline')}
      contentKey={location.href}
      user={{ name: user?.name ?? '담당자 선택', role: '작성자' }}
      onProfile={() => go('settings', { settingsTab: 'users' })}
      tabs={tabs}
    >
      <div id="crm-panel" className="crm-panel">
        <Outlet />
      </div>
    </AppShell>
  );
}
