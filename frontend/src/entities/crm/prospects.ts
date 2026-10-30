import { useQuery } from '@tanstack/react-query';
import { api } from '../../shared/api/client';
import type { Base } from './model';

export type ProspectSource = {
  file: string;
  sheet: string;
  row: number;
  values: Record<string, string>;
};
export const prospectFields = [
  ['legalName', '판매사·법인명'],
  ['shopName', '샵명'],
  ['category', '카테고리'],
  ['country', '소재국'],
  ['email', '이메일'],
  ['emailType', '이메일 유형'],
  ['phone', '연락처'],
  ['contactName', '담당자명'],
  ['shopUrl', '샵 URL'],
  ['sellerInfoUrl', '판매자 정보 URL'],
  ['address', '주소'],
  ['shippingOrigin', '발송국·발송지'],
  ['carrier', '국제배송사'],
  ['carrierGroup', '배송사 그룹'],
  ['lastMile', '일본 라스트마일'],
  ['dashCarrier', '韓ダッシュ 배송사'],
  ['seaShipping', '해상 배송'],
  ['operatingType', '운영 형태'],
  ['shopGrade', '샵 등급'],
  ['rankingSources', '랭킹 출처'],
  ['productUrl', '대표 상품 URL'],
  ['insight', '원문 영업 인사이트'],
] as const;
export type Prospect = Base &
  Partial<Record<(typeof prospectFields)[number][0], string>> & {
    name: string;
    aliases: string[];
    importKey: string;
    identityKeys?: string[];
    shops?: (Partial<Record<(typeof prospectFields)[number][0], string>> & {
      name: string;
      aliases: string[];
      followers?: number;
      satisfaction?: number;
      productCount?: number;
      rankingCount?: number;
    })[];
    group: 'primary' | 'additional';
    priority?: 'A' | 'B' | 'C';
    followers?: number;
    satisfaction?: number;
    productCount?: number;
    rankingCount?: number;
    status: 'pending' | 'contacting' | 'hold' | 'converted';
    ownerId?: string;
    memo?: string;
    sources: ProspectSource[];
    companyId?: string;
    contactedAt?: string;
    contactNote?: string;
  };
export const prospectStatusLabels: Record<Prospect['status'], string> = {
  pending: '컨택 전',
  contacting: '컨택 중',
  hold: '보류',
  converted: '이관 완료',
};
/** 컨택 상태 배지 색: 컨택 전 회색 · 컨택 중 파랑 · 보류 노랑 · 이관 완료 초록. */
export const prospectStatusTone: Record<
  Prospect['status'],
  'neutral' | 'info' | 'warning' | 'success'
> = { pending: 'neutral', contacting: 'info', hold: 'warning', converted: 'success' };
export const prospectGroupLabels = { primary: '주요 타겟', additional: '추가 후보' };
export const useProspects = () =>
  useQuery({
    queryKey: ['crm', 'prospects'],
    queryFn: () => api<{ items: Prospect[] }>('GET', '/prospects'),
    select: (data) => data.items,
  });
export const prospectNameKey = (value: string) =>
  value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export const legalNameKey = (value: string) =>
  prospectNameKey(
    value
      .normalize('NFKC')
      .toLowerCase()
      .replace(/\((?:주|株)\)|주식회사|株式会社|有限会社|合同会社/gu, '')
      .replace(/\([^)]*\)|（[^）]*）/gu, '')
      .replace(/\b(?:co|ltd|inc|limited|corporation|corp|company)\b\.?/gu, ''),
  );
