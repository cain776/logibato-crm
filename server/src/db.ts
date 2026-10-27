import {
  type Activity,
  type Case,
  type CodeGroup,
  type Company,
  type DocumentRecord,
  type Settings,
  type WeeklyReport,
} from './domain.ts';
import { Collection, JsonDocument } from './store.ts';

export const companies = new Collection<Company>('companies', 'CO');
export const cases = new Collection<Case>('cases', 'CS');
export const activities = new Collection<Activity>('activities', 'AC');
export const documents = new Collection<DocumentRecord>('documents', 'DC');
export const weeklyReports = new Collection<WeeklyReport>('weekly-reports', 'WR');

const labels = (...values: string[]) => values.map((label) => ({ label, active: true }));
/** 사업(서비스 유형) 코드임. 파이프라인 시트의 Business 값(Express·Fulfillment·Freight Forwarding)에 B2B·ETC를 더함. */
export const businessCodes = ['Express', 'Fulfillment', 'Freight Forwarding', 'B2B', 'ETC'];
/** 서비스 기본 코드임(2026-10-26). 기존 자료에 있던 다른 서비스 값은 서버 시작 때 뒤에 덧붙임(migrate.ts). */
export const routeCodes = ['KR-JP', 'KR-WW', 'UPS', 'FEDEX', 'Resell'];
export const defaultCodes: Record<CodeGroup, { label: string; active: boolean }[]> = {
  category: labels('화주', '파트너', '플랫폼', '내부 과제'),
  serviceType: labels(...businessCodes),
  // 서비스(시트 Service) 코드임. 파이프라인 등록 팝업에서 고름.
  route: labels(...routeCodes),
  activityType: labels('미팅', '통화', '메일', '견적', '제안', '계약', '입고', 'CS', '내부 검토', '메모'),
  documentType: labels('회사소개서', '견적서', '제안서', '계약서', 'SOP', '요율표', '회의록', '기타'),
  source: labels('소개', '인바운드', '아웃바운드', '전시회', '플랫폼', '기존 거래'),
};

export const settings = new JsonDocument<Settings>('settings', () => ({
  updatedAt: '',
  users: [{ id: 'US-01', name: '관리자', active: true }],
  codes: defaultCodes,
}));

export async function activeCodes(group: CodeGroup): Promise<string[]> {
  const current = await settings.read();
  return (current.codes[group] ?? []).filter((item) => item.active).map((item) => item.label);
}
