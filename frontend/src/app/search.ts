// URL search가 메뉴별 선택 항목·탭·주차를 소유함. 새로고침·뒤로가기에도 같은 화면을 엶.

export const menus = [
  { id: 'dashboard', title: '대시보드', group: 'sales' },
  { id: 'prospects', title: '영업 타겟팅 업체', group: 'sales' },
  { id: 'pipeline', title: '파이프라인', group: 'sales' },
  { id: 'activities', title: '활동·일정', group: 'sales' },
  { id: 'quotes', title: '견적·계약', group: 'sales' },
  { id: 'reports', title: '실적·예측', group: 'sales' },
  { id: 'weekly', title: '업체 점검', group: 'sales' },
  { id: 'news', title: '업체 뉴스', group: 'sales' },
  { id: 'companies', title: '관리 업체 정보', group: 'master' },
  { id: 'accounts', title: '계정관리', group: 'settings' },
  { id: 'profile', title: '내 계정', group: 'settings' },
  { id: 'backup', title: '백업', group: 'settings' },
] as const;
export type MenuId = (typeof menus)[number]['id'];

export type WeeklyTab = 'today' | 'report';
/** 활동·일정 헤더 탭임. 활동 기록(log) · 업무 일정(schedule). */
export type ActivityTab = 'log' | 'schedule';
export type SettingsTab = 'profile' | 'users' | 'accounts' | 'backup';
export type SettingsMenuId = 'accounts' | 'profile' | 'backup';

/** 기존 설정 탭 주소도 현재 설정 하위 메뉴로 연결함. */
export function legacySettingsMenu(
  tab: SettingsTab | undefined,
  role?: 'admin' | 'member',
): SettingsMenuId {
  if (role !== 'admin') return 'profile';
  return tab === 'profile' || tab === 'backup' ? tab : 'accounts';
}

export type CrmSearch = {
  case?: string;
  /** 업체 뉴스에서 고른 기사 ID임. */
  article?: string;
  company?: string;
  business?: string;
  service?: string;
  weeklyTab?: WeeklyTab;
  activityTab?: ActivityTab;
  checkView?: 'company' | 'date';
  week?: string;
  settingsTab?: SettingsTab;
};

const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  allowed.includes(value as T) ? (value as T) : undefined;
const id = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export function readSearch(search: Record<string, unknown>): CrmSearch {
  const caseId = id(search.case);
  const article = id(search.article);
  const company = id(search.company);
  const business =
    typeof search.business === 'string' && search.business.trim().length <= 50
      ? search.business.trim()
      : undefined;
  const service =
    typeof search.service === 'string' &&
    search.service.trim() &&
    search.service.trim().length <= 100
      ? search.service.trim()
      : undefined;
  const weeklyTab = pick(search.weeklyTab, ['today', 'report'] as const);
  const activityTab = pick(search.activityTab, ['log', 'schedule'] as const);
  const checkView = pick(search.checkView, ['company', 'date'] as const);
  const week = typeof search.week === 'string' && /^\d{4}-W\d{2}$/.test(search.week);
  const settingsTab = pick(search.settingsTab, ['profile', 'users', 'accounts', 'backup'] as const);
  return {
    ...(caseId ? { case: caseId } : {}),
    ...(article ? { article } : {}),
    ...(company ? { company } : {}),
    ...(business !== undefined ? { business } : {}),
    ...(service ? { service } : {}),
    ...(weeklyTab ? { weeklyTab } : {}),
    ...(activityTab ? { activityTab } : {}),
    ...(checkView ? { checkView } : {}),
    ...(week ? { week: search.week as string } : {}),
    ...(settingsTab ? { settingsTab } : {}),
  };
}
