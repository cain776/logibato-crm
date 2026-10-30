import { Icon, type IconName } from '../design-system';
import type { MenuId } from './search';
import './mobile-tab-bar.css';

const tabs: { id: MenuId; label: string; icon: IconName | 'handshake' }[] = [
  { id: 'dashboard', label: '대시보드', icon: 'home' },
  { id: 'pipeline', label: '파이프라인', icon: 'handshake' },
  { id: 'activities', label: '활동·일정', icon: 'clock' },
  { id: 'weekly', label: '업체 점검', icon: 'calendar' },
  { id: 'companies', label: '관리 업체 정보', icon: 'store' },
];

/**
 * 휴대폰(600px 이하) 하단 탭임(기획 11.3 2-D). 매일 보는 순서(오늘 할 일 → 파이프라인 → 활동)로 다섯 개만 두고,
 * 업체 뉴스·설정은 햄버거 서랍에서 엶. 내 계정·로그아웃은 오른쪽 위 사용자 메뉴에도 있음.
 */
export function MobileTabBar({
  active,
  onNavigate,
}: {
  active: MenuId;
  onNavigate: (menu: MenuId) => void;
}) {
  return (
    <nav className="crm-tabbar" aria-label="주 메뉴">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          data-menu={tab.id}
          type="button"
          aria-current={tab.id === active ? 'page' : undefined}
          onClick={() => onNavigate(tab.id)}
        >
          <span className="crm-tabbar-item">
            <span className="crm-tabbar-icon">
              {tab.icon === 'handshake' ? (
                <span className="crm-tabbar-handshake" aria-hidden />
              ) : (
                <Icon
                  name={tab.icon}
                  size="lg"
                  fill={tab.id === active ? 'currentColor' : 'none'}
                  aria-hidden
                />
              )}
            </span>
            <span className="crm-tabbar-label">{tab.label}</span>
          </span>
        </button>
      ))}
    </nav>
  );
}
