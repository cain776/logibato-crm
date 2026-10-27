import {
  type Activity,
  type Case,
  type Company,
  type CompanyNews,
  type DocumentRecord,
  type SelectionGroup,
  type Settings,
  type SettingsView,
  type WeeklyReport,
} from './domain.ts';
import { Collection, JsonDocument } from './store.ts';

export const companies = new Collection<Company>('companies', 'CO');
export const cases = new Collection<Case>('cases', 'CS');
export const activities = new Collection<Activity>('activities', 'AC');
export const documents = new Collection<DocumentRecord>('documents', 'DC');
export const weeklyReports = new Collection<WeeklyReport>('weekly-reports', 'WR');
export const companyNews = new Collection<CompanyNews>('company-news', 'NW');

/** 업무 입력의 기본 선택값임. 별도 편집·사용 중지 기능은 두지 않음. */
export const selectionDefaults: Record<SelectionGroup, string[]> = {
  category: ['화주', '파트너', '플랫폼', '내부 과제'],
  serviceType: ['Express', 'Fulfillment', 'Freight Forwarding', 'B2B', 'ETC'],
  route: ['KR-JP', 'KR-WW', 'UPS', 'FEDEX', 'Resell'],
  activityType: ['미팅', '통화', '메일', '견적', '제안', '계약', '입고', 'CS', '내부 검토', '메모'],
  documentType: ['회사소개서', '견적서', '제안서', '계약서', 'SOP', '요율표', '회의록', '기타'],
  source: ['소개', '인바운드', '아웃바운드', '전시회', '플랫폼', '기존 거래'],
};

export const settings = new JsonDocument<Settings>('settings', () => ({
  updatedAt: '',
  users: [{ id: 'US-01', name: '관리자', active: true }],
}));

/** 기존 업체·사업에 저장된 서비스도 계속 선택할 수 있도록 함께 반환함. */
export async function readSettings(): Promise<SettingsView> {
  const [current, allCompanies] = await Promise.all([settings.read(), companies.all()]);
  const usedRoutes = allCompanies.flatMap((item) => [
    ...(item.routes ?? []),
    ...(item.businessPipelines ?? []).flatMap((line) => [
      ...(line.routes ?? []),
      ...(line.service ? [line.service] : []),
    ]),
  ]);
  return {
    updatedAt: current.updatedAt,
    users: current.users,
    options: {
      ...selectionDefaults,
      route: [
        ...new Set([
          ...selectionDefaults.route,
          ...usedRoutes.map((value) => value.trim()).filter(Boolean),
        ]),
      ],
    },
  };
}
