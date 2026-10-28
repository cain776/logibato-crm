import type { ReactNode } from 'react';
import { Select, TextInput } from '../../design-system';
import { ownerOptions, type Settings } from '../../entities/crm/model';
import {
  currencies,
  latestVersion,
  quoteStatusOptions,
  type Quote,
  type QuoteContract,
  type QuoteStatus,
  type QuoteVersion,
} from '../../entities/crm/quotes';
import { TextArea } from '../../shared/form/TextArea';
import './quotes.css';

// 견적 입력 칸 묶음(기획 12.2)임. 등록 창·새 버전 창·카드 제자리 수정이 함께 씀. 값은 모두 글자로 다루고 저장할 때 숫자로 바꿈.

export type VersionDraft = {
  sentAt: string;
  validUntil: string;
  volume: string;
  unit: string;
  unitPrice: string;
  currency: string;
  monthlyRevenue: string;
  monthlyProfit: string;
  link: string;
  note: string;
};
export type HeaderDraft = {
  status: QuoteStatus;
  ownerId: string;
  origin: string;
  dest: string;
  startAt: string;
  memo: string;
};
export type ContractDraft = Required<{ [K in keyof QuoteContract]: string }>;

const text = (value?: string | number) => (value === undefined ? '' : String(value));
const numberOrUndefined = (value: string) => {
  const trimmed = value.replace(/,/g, '').trim();
  return trimmed === '' ? undefined : Number(trimmed);
};
const textOrUndefined = (value: string) => value.trim() || undefined;

export const toVersionDraft = (version?: QuoteVersion, keepNote = true): VersionDraft => ({
  sentAt: text(version?.sentAt),
  validUntil: text(version?.validUntil),
  volume: text(version?.volume),
  unit: text(version?.unit),
  unitPrice: text(version?.unitPrice),
  currency: version?.currency ?? 'KRW',
  monthlyRevenue: text(version?.monthlyRevenue),
  monthlyProfit: text(version?.monthlyProfit),
  link: text(version?.link),
  note: keepNote ? text(version?.note) : '',
});
export const versionPayload = (draft: VersionDraft) => ({
  sentAt: textOrUndefined(draft.sentAt),
  validUntil: textOrUndefined(draft.validUntil),
  volume: numberOrUndefined(draft.volume),
  unit: textOrUndefined(draft.unit),
  unitPrice: numberOrUndefined(draft.unitPrice),
  currency: draft.currency || 'KRW',
  monthlyRevenue: numberOrUndefined(draft.monthlyRevenue),
  monthlyProfit: numberOrUndefined(draft.monthlyProfit),
  link: textOrUndefined(draft.link),
  note: textOrUndefined(draft.note),
});
export const toHeaderDraft = (quote?: Quote, ownerId = ''): HeaderDraft => ({
  status: quote?.status ?? 'draft',
  ownerId: quote?.ownerId ?? ownerId,
  origin: text(quote?.origin),
  dest: text(quote?.dest),
  startAt: text(quote?.startAt),
  memo: text(quote?.memo),
});
export const headerPayload = (draft: HeaderDraft) => ({
  status: draft.status,
  ownerId: draft.ownerId,
  origin: textOrUndefined(draft.origin.toUpperCase()),
  dest: textOrUndefined(draft.dest.toUpperCase()),
  startAt: textOrUndefined(draft.startAt),
  memo: textOrUndefined(draft.memo),
});
export const toContractDraft = (contract?: QuoteContract): ContractDraft => ({
  signedAt: text(contract?.signedAt),
  startsAt: text(contract?.startsAt),
  endsAt: text(contract?.endsAt),
  renewAt: text(contract?.renewAt),
  link: text(contract?.link),
  memo: text(contract?.memo),
});
export const contractPayload = (draft: ContractDraft) =>
  Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, textOrUndefined(value)]));

/** 필수 칸·날짜 순서·링크 형식을 화면에서 먼저 확인함(최종 판정은 서버). */
export function validateVersion(draft: VersionDraft) {
  if (draft.sentAt && draft.validUntil && draft.validUntil < draft.sentAt)
    return '유효기간은 발송일보다 빠를 수 없습니다.';
  for (const [label, value] of [
    ['예상 월 물량', draft.volume],
    ['단가', draft.unitPrice],
    ['예상 월 매출', draft.monthlyRevenue],
    ['예상 월 이익', draft.monthlyProfit],
  ] as const) {
    const number = numberOrUndefined(value);
    if (number !== undefined && (!Number.isFinite(number) || number < 0))
      return `${label}은(는) 0 이상의 숫자로 입력해주세요.`;
  }
  if (draft.link && !/^https?:\/\//i.test(draft.link))
    return '견적서 링크는 http(s)로 시작하는 주소여야 합니다.';
  return '';
}
export function validateContract(draft: ContractDraft) {
  if (draft.startsAt && draft.endsAt && draft.endsAt < draft.startsAt)
    return '계약 종료일은 시작일보다 빠를 수 없습니다.';
  if (draft.link && !/^https?:\/\//i.test(draft.link))
    return '계약서 링크는 http(s)로 시작하는 주소여야 합니다.';
  return '';
}

/** 항목명을 칸 위에 두는 한 칸임. */
export function Field({
  label,
  wide,
  required,
  children,
}: {
  label: string;
  wide?: boolean;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`crm-profile-field${wide ? ' crm-profile-field--wide' : ''}`}>
      <span data-required={required || undefined}>{label}</span>
      {children}
    </div>
  );
}

const input = (
  label: string,
  value: string,
  onChange: (value: string) => void,
  extra: { type?: string; placeholder?: string; inputMode?: 'decimal' } = {},
) => (
  <TextInput
    label={label}
    value={value}
    type={extra.type}
    placeholder={extra.placeholder}
    inputMode={extra.inputMode}
    onChange={(event) => onChange(event.target.value)}
  />
);

/** 버전 칸: 발송일 · 유효기간 · 통화 / 월 물량 · 과금 단위 · 단가 / 월 매출 · 월 이익 / 견적서 링크 · 변경 메모. */
export function VersionFields({
  draft,
  onChange,
}: {
  draft: VersionDraft;
  onChange: (patch: Partial<VersionDraft>) => void;
}) {
  return (
    <div className="crm-profile-fields crm-profile-fields--three-columns crm-quote-grid">
      <Field label="발송일">
        {input('발송일', draft.sentAt, (sentAt) => onChange({ sentAt }), { type: 'date' })}
      </Field>
      <Field label="유효기간">
        {input('유효기간', draft.validUntil, (validUntil) => onChange({ validUntil }), {
          type: 'date',
        })}
      </Field>
      <Field label="통화">
        <Select
          label="통화"
          value={draft.currency}
          options={currencies.map((value) => ({ value, label: value }))}
          onValueChange={(currency) => onChange({ currency })}
        />
      </Field>
      <Field label="예상 월 물량">
        {input('예상 월 물량', draft.volume, (volume) => onChange({ volume }), {
          inputMode: 'decimal',
        })}
      </Field>
      <Field label="과금 단위">
        {input('과금 단위', draft.unit, (unit) => onChange({ unit }), {
          placeholder: '예: 건/월, CBM/월',
        })}
      </Field>
      <Field label="단가">
        {input('단가', draft.unitPrice, (unitPrice) => onChange({ unitPrice }), {
          inputMode: 'decimal',
        })}
      </Field>
      <Field label="예상 월 매출">
        {input(
          '예상 월 매출',
          draft.monthlyRevenue,
          (monthlyRevenue) => onChange({ monthlyRevenue }),
          {
            inputMode: 'decimal',
          },
        )}
      </Field>
      <Field label="예상 월 이익">
        {input(
          '예상 월 이익',
          draft.monthlyProfit,
          (monthlyProfit) => onChange({ monthlyProfit }),
          {
            inputMode: 'decimal',
          },
        )}
      </Field>
      <Field label="견적서 링크" wide>
        {input('견적서 링크', draft.link, (link) => onChange({ link }), {
          placeholder: 'https:// 공유 드라이브 주소',
        })}
      </Field>
      <Field label="변경 메모" wide>
        {input('변경 메모', draft.note, (note) => onChange({ note }), {
          placeholder: '예: 단가·조건 수정',
        })}
      </Field>
    </div>
  );
}

/** 머리 칸: 상태 · 담당자 · 운영 개시 예정 / 출발 국가 · 도착 국가 / 메모. */
export function HeaderFields({
  draft,
  onChange,
  settings,
}: {
  draft: HeaderDraft;
  onChange: (patch: Partial<HeaderDraft>) => void;
  settings?: Settings;
}) {
  return (
    <div className="crm-profile-fields crm-profile-fields--three-columns crm-quote-grid">
      <Field label="상태">
        <Select
          label="상태"
          value={draft.status}
          options={quoteStatusOptions}
          onValueChange={(status) => onChange({ status: status as QuoteStatus })}
        />
      </Field>
      <Field label="담당자" required>
        <Select
          label="담당자"
          value={draft.ownerId}
          placeholder="-"
          options={ownerOptions(settings)}
          onValueChange={(ownerId) => onChange({ ownerId })}
        />
      </Field>
      <Field label="운영 개시 예정일">
        {input('운영 개시 예정일', draft.startAt, (startAt) => onChange({ startAt }), {
          type: 'date',
        })}
      </Field>
      <Field label="출발 국가">
        {input('출발 국가', draft.origin, (origin) => onChange({ origin }), {
          placeholder: '예: KR',
        })}
      </Field>
      <Field label="도착 국가">
        {input('도착 국가', draft.dest, (dest) => onChange({ dest }), { placeholder: '예: US' })}
      </Field>
      <Field label="메모" wide>
        <TextArea
          label="메모"
          showLabel={false}
          rows={2}
          value={draft.memo}
          onChange={(event) => onChange({ memo: event.target.value })}
        />
      </Field>
    </div>
  );
}

/** 계약 칸: 체결일 · 계약 시작일 · 계약 종료일 / 갱신일 / 계약서 링크 / 메모. */
export function ContractFields({
  draft,
  onChange,
}: {
  draft: ContractDraft;
  onChange: (patch: Partial<ContractDraft>) => void;
}) {
  return (
    <div className="crm-profile-fields crm-profile-fields--three-columns crm-quote-grid">
      <Field label="체결일">
        {input('체결일', draft.signedAt, (signedAt) => onChange({ signedAt }), { type: 'date' })}
      </Field>
      <Field label="계약 시작일">
        {input('계약 시작일', draft.startsAt, (startsAt) => onChange({ startsAt }), {
          type: 'date',
        })}
      </Field>
      <Field label="계약 종료일">
        {input('계약 종료일', draft.endsAt, (endsAt) => onChange({ endsAt }), { type: 'date' })}
      </Field>
      <Field label="갱신일">
        {input('갱신일', draft.renewAt, (renewAt) => onChange({ renewAt }), { type: 'date' })}
      </Field>
      <Field label="계약서 링크" wide>
        {input('계약서 링크', draft.link, (link) => onChange({ link }), {
          placeholder: 'https:// 공유 드라이브 주소',
        })}
      </Field>
      <Field label="계약 메모" wide>
        <TextArea
          label="계약 메모"
          showLabel={false}
          rows={2}
          value={draft.memo}
          onChange={(event) => onChange({ memo: event.target.value })}
        />
      </Field>
    </div>
  );
}

/** 새 버전의 처음 값: 현재 버전을 복사하되 발송일·유효기간·링크·메모는 비움. */
export const nextVersionDraft = (quote: Quote): VersionDraft => ({
  ...toVersionDraft(latestVersion(quote), false),
  sentAt: '',
  validUntil: '',
  link: '',
});
