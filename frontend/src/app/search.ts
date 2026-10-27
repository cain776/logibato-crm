// URL search가 메뉴별 선택 항목·탭·주차를 소유함. 새로고침·뒤로가기에도 같은 화면을 엶.

export const menus = [
  { id: 'pipeline', title: '파이프라인', group: 'sales' },
  { id: 'weekly', title: '업체 점검', group: 'sales' },
  { id: 'documents', title: '자료실', group: 'sales' },
  { id: 'companies', title: '업체 정보', group: 'master' },
  { id: 'settings', title: '설정', group: 'master' },
] as const;
export type MenuId = (typeof menus)[number]['id'];

export type WeeklyTab = 'today' | 'report';
export type SettingsTab = 'codes' | 'users' | 'backup';

export type CrmSearch = {
  case?: string;
  company?: string;
  business?: string;
  service?: string;
  weeklyTab?: WeeklyTab;
  checkView?: 'company' | 'date';
  week?: string;
  settingsTab?: SettingsTab;
};

const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  allowed.includes(value as T) ? (value as T) : undefined;
const id = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export function readSearch(search: Record<string, unknown>): CrmSearch {
  const caseId = id(search.case);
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
  const checkView = pick(search.checkView, ['company', 'date'] as const);
  const week = typeof search.week === 'string' && /^\d{4}-W\d{2}$/.test(search.week);
  const settingsTab = pick(search.settingsTab, ['codes', 'users', 'backup'] as const);
  return {
    ...(caseId ? { case: caseId } : {}),
    ...(company ? { company } : {}),
    ...(business !== undefined ? { business } : {}),
    ...(service ? { service } : {}),
    ...(weeklyTab ? { weeklyTab } : {}),
    ...(checkView ? { checkView } : {}),
    ...(week ? { week: search.week as string } : {}),
    ...(settingsTab ? { settingsTab } : {}),
  };
}
