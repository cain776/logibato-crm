import type { ReactNode } from 'react';
import { MultiSelect, NumberInput, Select, TextInput } from '../../design-system';
import {
  selectionOptions,
  openPipelineStages,
  outcomeLabels,
  ownerOptions,
  probabilities,
  quarterOptions,
  stageLabels,
  type CloseOutcome,
  type CompanyView,
  type PipelineStage,
  type Settings,
} from '../../entities/crm/model';
import { getCurrentUserId } from '../../shared/api/client';
import { TextArea } from '../../shared/form/TextArea';
import { today } from '../../shared/lib/files';
import './pipeline.css';

/** 단계 선택값임. 마감은 따로 버튼을 두지 않고 단계에서 수주(Won)/실주(Lost)를 고름. */
type StageChoice = Exclude<PipelineStage, 'closed'> | CloseOutcome;

export type PipelineDraft = {
  stage: StageChoice;
  closedAt: string;
  probability: string;
  quarter: string;
  ownerId: string;
  services: string[];
  routes: string;
  expectedVolume: string;
  expectedRevenue: string;
  revenueCurrency: string;
  expectedStartAt: string;
  openedAt: string;
  remark: string;
};

const currencies = ['KRW', 'USD', 'JPY', 'CNY', 'EUR'].map((value) => ({ value, label: value }));
const stageChoices: { value: StageChoice; label: string }[] = [
  ...openPipelineStages.map((value) => ({
    value: value as StageChoice,
    label: stageLabels[value],
  })),
  { value: 'won', label: outcomeLabels.won },
  { value: 'lost', label: outcomeLabels.lost },
];
const isClosing = (stage: StageChoice): stage is CloseOutcome =>
  stage === 'won' || stage === 'lost';

export function toPipelineDraft(company: CompanyView): PipelineDraft {
  const stage = company.stage ?? 'lead';
  return {
    stage: stage === 'closed' ? (company.closeOutcome ?? 'lost') : stage,
    closedAt: company.closedAt ?? '',
    probability: company.probability === undefined ? '' : String(company.probability),
    quarter: company.quarter ?? '',
    ownerId: company.ownerId || getCurrentUserId(),
    services: company.services,
    routes: (company.routes ?? []).join(', '),
    expectedVolume: company.expectedVolume ?? '',
    expectedRevenue: company.expectedRevenue === undefined ? '' : String(company.expectedRevenue),
    revenueCurrency: company.revenueCurrency ?? 'KRW',
    expectedStartAt: company.expectedStartAt ?? '',
    openedAt: company.openedAt ?? '',
    remark: company.remark ?? '',
  };
}

/** 화면 확인용 마감 규칙임(마감일 필수). 최종 판정은 서버가 함. */
export function validatePipeline(draft: PipelineDraft): string {
  if (isClosing(draft.stage) && !draft.closedAt) return '마감일을 입력해주세요.';
  return '';
}

/** 서버 PUT /companies/:id/pipeline 본문임. 수주(Won)면 서버가 업체 상태를 운영 중(고객)으로 바꿈. */
export function toPipelinePayload(draft: PipelineDraft) {
  const closing = isClosing(draft.stage);
  return {
    stage: closing ? 'closed' : draft.stage,
    closeOutcome: closing ? draft.stage : undefined,
    closedAt: closing ? draft.closedAt : undefined,
    probability: draft.probability === '' ? undefined : Number(draft.probability),
    quarter: draft.quarter || undefined,
    ownerId: draft.ownerId,
    services: draft.services,
    routes: draft.routes
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
    expectedVolume: draft.expectedVolume || undefined,
    expectedRevenue: draft.expectedRevenue === '' ? undefined : Number(draft.expectedRevenue),
    revenueCurrency: draft.expectedRevenue === '' ? undefined : draft.revenueCurrency,
    expectedStartAt: draft.expectedStartAt || undefined,
    openedAt: draft.openedAt || undefined,
    remark: draft.remark || undefined,
  };
}

/** 보기 화면과 같은 3열 배치(항목명은 칸 위)임. 예상 매출은 금액·통화를 함께 두므로 두 칸을 씀. */
function Row({
  label,
  required,
  wide,
  span2,
  children,
}: {
  label: string;
  required?: boolean;
  wide?: boolean;
  span2?: boolean;
  children: ReactNode;
}) {
  const extra = wide ? ' crm-profile-field--wide' : span2 ? ' crm-profile-field--span-2' : '';
  return (
    <div className={`crm-profile-field${extra}`}>
      <span data-required={required || undefined}>{label}</span>
      {children}
    </div>
  );
}

/**
 * 파이프라인 정보 카드의 제자리 수정 칸임(기획 5.3). 보기와 같은 순서·항목명이며 단계에서 수주(Won)/실주(Lost)를 고르면
 * 마감일(기본 오늘) 칸이 나타남. 열린 단계로 바꾸면 마감 값을 지움(다시 열기).
 */
export function PipelineFields({
  business,
  service,
  draft,
  onChange,
  settings,
}: {
  business?: string;
  /** 서비스별로 나눈 줄이면 그 서비스. 줄을 가르는 값이라 여기서 고치지 않음. */
  service?: string;
  draft: PipelineDraft;
  onChange: (patch: Partial<PipelineDraft>) => void;
  settings?: Settings;
}) {
  const closing = isClosing(draft.stage);
  const quarters = quarterOptions(today());
  if (draft.quarter && !quarters.includes(draft.quarter)) quarters.unshift(draft.quarter);
  const serviceOptions = selectionOptions(settings, 'serviceType');
  for (const value of draft.services)
    if (!serviceOptions.some((option) => option.value === value))
      serviceOptions.push({ value, label: value });

  return (
    <div className="crm-profile-fields crm-profile-fields--three-columns">
      <Row label="단계">
        <Select
          label="단계"
          value={draft.stage}
          options={stageChoices}
          onValueChange={(value) => {
            const stage = value as StageChoice;
            onChange(
              isClosing(stage)
                ? { stage, closedAt: draft.closedAt || today() }
                : { stage, closedAt: '' },
            );
          }}
        />
      </Row>
      <Row label="확률">
        <Select
          label="확률"
          value={draft.probability}
          options={[
            { value: '', label: '미입력' },
            ...probabilities.map((value) => ({ value: String(value), label: `${value}%` })),
          ]}
          onValueChange={(probability) => onChange({ probability })}
        />
      </Row>
      {closing && (
        <>
          <Row label="마감일" required>
            <TextInput
              label="마감일"
              type="date"
              value={draft.closedAt}
              onChange={(event) => onChange({ closedAt: event.target.value })}
            />
          </Row>
        </>
      )}
      <Row label="분기">
        <Select
          label="분기"
          value={draft.quarter}
          options={[
            { value: '', label: '미지정' },
            ...quarters.map((value) => ({ value, label: value })),
          ]}
          onValueChange={(quarter) => onChange({ quarter })}
        />
      </Row>
      <Row label="담당자">
        <Select
          label="담당자"
          value={
            ownerOptions(settings).some((user) => user.value === draft.ownerId) ? draft.ownerId : ''
          }
          placeholder="-"
          options={ownerOptions(settings)}
          onValueChange={(ownerId) => onChange({ ownerId })}
        />
      </Row>
      <Row label="사업">
        {business ? (
          <TextInput label="사업" readOnly value={business} />
        ) : (
          <MultiSelect
            label="사업"
            values={draft.services}
            options={serviceOptions}
            onChange={(services) => onChange({ services })}
            allLabel="선택 안 함"
          />
        )}
      </Row>
      <Row label="서비스">
        {service ? (
          <TextInput label="서비스" readOnly value={service} />
        ) : (
          <TextInput
            label="서비스"
            placeholder="쉼표 구분. 예: KR-JP, KR WH"
            value={draft.routes}
            onChange={(event) => onChange({ routes: event.target.value })}
          />
        )}
      </Row>
      <Row label="예상 물량">
        <TextInput
          label="예상 물량"
          placeholder="예: 300/month"
          value={draft.expectedVolume}
          onChange={(event) => onChange({ expectedVolume: event.target.value })}
        />
      </Row>
      <Row label="예상 매출" span2>
        <div className="crm-pipeline-money">
          <NumberInput
            label="예상 매출"
            value={draft.expectedRevenue}
            onValueChange={(expectedRevenue) => onChange({ expectedRevenue })}
          />
          <Select
            label="매출 통화"
            value={draft.revenueCurrency}
            options={currencies}
            onValueChange={(revenueCurrency) => onChange({ revenueCurrency })}
          />
        </div>
      </Row>
      <Row label="개시 예정">
        <TextInput
          label="개시 예정"
          type="date"
          value={draft.expectedStartAt}
          onChange={(event) => onChange({ expectedStartAt: event.target.value })}
        />
      </Row>
      <Row label="Creation Date">
        <TextInput
          label="Creation Date"
          type="date"
          value={draft.openedAt}
          onChange={(event) => onChange({ openedAt: event.target.value })}
        />
      </Row>
      <Row label="비고" wide>
        <TextArea
          label="비고"
          showLabel={false}
          rows={6}
          value={draft.remark}
          onChange={(event) => onChange({ remark: event.target.value })}
        />
      </Row>
    </div>
  );
}
