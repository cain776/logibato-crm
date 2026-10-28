import type { CellTone } from '../../design-system';
import type { Base } from './model';

// 견적·계약(기획 12장)임. 서버 server/src/domain.ts의 Quote와 같은 형태이며 표시 문구·색은 이 파일이 소유함.

export type QuoteStatus = 'draft' | 'sent' | 'negotiating' | 'accepted';
/** 화면 상태임. 발송·협상 중 견적의 현재 버전 유효기간이 지나면 '만료'로 보임(저장 값은 그대로). */
export type QuoteViewStatus = QuoteStatus | 'expired';
export type QuoteVersion = {
  version: number;
  sentAt?: string;
  validUntil?: string;
  volume?: number;
  unit?: string;
  unitPrice?: number;
  currency: string;
  monthlyRevenue?: number;
  monthlyProfit?: number;
  link?: string;
  note?: string;
};
export type QuoteContract = {
  signedAt?: string;
  startsAt?: string;
  endsAt?: string;
  renewAt?: string;
  link?: string;
  memo?: string;
};
export type QuoteHandoverItem = { label: string; done?: boolean; doneAt?: string };
export type Quote = Base & {
  companyId: string;
  business: string;
  service?: string;
  ownerId: string;
  origin?: string;
  dest?: string;
  status: QuoteStatus;
  startAt?: string;
  memo?: string;
  versions: QuoteVersion[];
  contract?: QuoteContract;
  handover: QuoteHandoverItem[];
};
export type QuoteView = Quote & { companyName?: string };

export const quoteStatusLabels: Record<QuoteViewStatus, string> = {
  draft: '초안',
  sent: '발송',
  negotiating: '협상 중',
  accepted: '수락·계약',
  expired: '만료',
};
export const quoteStatusTone: Record<QuoteViewStatus, CellTone> = {
  draft: 'neutral',
  sent: 'info',
  negotiating: 'warning',
  accepted: 'success',
  expired: 'danger',
};
/** 저장 상태(만료 제외)의 선택지임. */
export const quoteStatusOptions = (['draft', 'sent', 'negotiating', 'accepted'] as const).map(
  (value) => ({ value, label: quoteStatusLabels[value] }),
);
export const currencies = ['KRW', 'USD', 'JPY', 'CNY', 'EUR'];

export const latestVersion = (quote: Quote) => quote.versions[quote.versions.length - 1];
export function quoteViewStatus(quote: Quote, now: string): QuoteViewStatus {
  const validUntil = latestVersion(quote)?.validUntil;
  return (quote.status === 'sent' || quote.status === 'negotiating') &&
    validUntil &&
    validUntil < now
    ? 'expired'
    : quote.status;
}
/** 발송·협상 중이며 유효기간이 오늘부터 7일 안에 끝나는 견적임. */
export function expiringSoon(quote: Quote, now: string, until: string) {
  const validUntil = latestVersion(quote)?.validUntil;
  return (
    (quote.status === 'sent' || quote.status === 'negotiating') &&
    !!validUntil &&
    validUntil >= now &&
    validUntil <= until
  );
}
/** 계약 갱신일이 오늘부터 60일 안인 견적임. */
export const renewingSoon = (quote: Quote, now: string, until: string) =>
  !!quote.contract?.renewAt && quote.contract.renewAt >= now && quote.contract.renewAt <= until;

/** 통화를 붙인 금액임. 통화가 다른 금액은 합치지 않음. */
export const priced = (value: number | undefined, currency: string | undefined) =>
  value === undefined ? '' : `${value.toLocaleString('ko-KR')} ${currency ?? ''}`.trim();
export const route = (quote: Quote) =>
  quote.origin || quote.dest ? `${quote.origin || '-'}→${quote.dest || '-'}` : '';
