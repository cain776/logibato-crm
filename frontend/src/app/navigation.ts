import type { NavigationGroup } from '../design-system';
import { menus } from './search';

/** 공통 사이드바의 그룹 아래에 설정 기능을 각각의 하위 메뉴로 배치함. */
export function buildNavigation(role: 'admin' | 'member'): NavigationGroup[] {
  return [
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
    {
      id: 'settings',
      label: '설정',
      icon: 'settings',
      items: menus
        .filter((menu) => menu.group === 'settings' && (role === 'admin' || menu.id === 'profile'))
        .map((menu) => ({ id: menu.id, label: menu.title })),
    },
  ];
}
