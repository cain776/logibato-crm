import { Icon, type IconName } from '../design-system';
import { legacySettingsMenu, menus, type MenuId } from './search';
import './mobile-tab-bar.css';

const tabs: { id: MenuId | 'settings'; label: string; icon: IconName }[] = [
  { id: 'pipeline', label: '파이프라인', icon: 'list' },
  { id: 'weekly', label: '업체 점검', icon: 'calendar' },
  { id: 'documents', label: '자료실', icon: 'book' },
  { id: 'companies', label: '업체 정보', icon: 'store' },
  { id: 'settings', label: '설정', icon: 'settings' },
];

/**
 * 휴대폰(600px 이하) 하단 탭임. 자주 쓰는 메뉴만 두고 나머지(업체 뉴스·설정 하위 메뉴·계정)는 햄버거 서랍에서 엶.
 * 설정 탭은 권한에 맞는 첫 설정 화면(관리자 계정관리, 사용자 내 계정)으로 감.
 */
export function MobileTabBar({
  active,
  role,
  onNavigate,
}: {
  active: MenuId;
  role: 'admin' | 'member';
  onNavigate: (menu: MenuId) => void;
}) {
  const activeTab =
    menus.find((menu) => menu.id === active)?.group === 'settings' ? 'settings' : active;
  return (
    <nav className="crm-tabbar" aria-label="주 메뉴">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          aria-current={tab.id === activeTab ? 'page' : undefined}
          onClick={() =>
            onNavigate(tab.id === 'settings' ? legacySettingsMenu(undefined, role) : tab.id)
          }
        >
          <span className="crm-tabbar-item">
            <Icon name={tab.icon} size="lg" aria-hidden />
            {tab.label}
          </span>
        </button>
      ))}
    </nav>
  );
}
