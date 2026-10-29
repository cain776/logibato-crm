import { useState } from 'react';
import { Button, InlineMessage, Modal, Select, TextInput } from '../../design-system';
import {
  selectionOptions,
  openPipelineStages,
  options,
  ownerOptions,
  probabilities,
  quarterOptions,
  stageLabels,
  type Company,
  type CompanyView,
  type PipelineStage,
  type Settings,
} from '../../entities/crm/model';
import { useSave } from '../../entities/crm/queries';
import { api, errorMessage, getCurrentUserId } from '../../shared/api/client';
import { today } from '../../shared/lib/files';
import { useMobile } from '../../shared/lib/media';
import { BottomSheet } from '../../shared/sheet/BottomSheet';
import './pipeline.css';

const thisQuarter = (date: string) =>
  `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`;

/**
 * 파이프라인 줄 등록 팝업임(2026-10-26). 업체는 업체 정보(기준 정보)에 등록된 업체 중 고르고,
 * 사업·서비스로 한 줄을 만듦. 같은 업체·사업·서비스 줄이 있으면 서버가 409로 거절함.
 * 단계는 기본 New Lead이며 확률·담당자·분기·예상 물량·개시 예정은 선택값임. 휴대폰에서는 바텀시트로 엶.
 */
export function PipelineLineDialog({
  companies,
  settings,
  initialCompanyId,
  onClose,
  onSaved,
}: {
  companies: readonly CompanyView[];
  settings?: Settings;
  initialCompanyId?: string;
  onClose: () => void;
  onSaved: (company: Company, business: string, service: string) => void;
}) {
  const now = today();
  const mobile = useMobile();
  const [draft, setDraft] = useState({
    companyId: initialCompanyId ?? '',
    business: '',
    service: '',
    stage: 'lead' as PipelineStage,
    probability: '',
    ownerId: getCurrentUserId(),
    quarter: thisQuarter(now),
    expectedVolume: '',
    expectedStartAt: '',
  });
  const [error, setError] = useState('');
  const change = (patch: Partial<typeof draft>) =>
    setDraft((previous) => ({ ...previous, ...patch }));
  const company = companies.find((item) => item.id === draft.companyId);
  const save = useSave((payload: { companyId: string } & Record<string, unknown>) =>
    api<Company>('POST', `/companies/${encodeURIComponent(payload.companyId)}/pipelines`, payload),
  );
  // 이미 있는 줄은 고를 때 바로 알려줌(최종 판정은 서버).
  const exists = company?.businessPipelines?.some(
    (line) => line.business === draft.business && (line.service ?? '') === draft.service,
  );

  async function submit() {
    if (!company) return setError('업체를 선택해주세요.');
    if (!draft.business) return setError('사업을 선택해주세요.');
    if (!draft.service) return setError('서비스를 선택해주세요.');
    if (exists) return setError('이미 등록된 업체·사업·서비스 줄입니다.');
    try {
      const saved = await save.mutateAsync({
        companyId: company.id,
        business: draft.business,
        service: draft.service,
        stage: draft.stage,
        probability: draft.probability === '' ? undefined : Number(draft.probability),
        ownerId: draft.ownerId || undefined,
        quarter: draft.quarter || undefined,
        expectedVolume: draft.expectedVolume || undefined,
        expectedStartAt: draft.expectedStartAt || undefined,
        openedAt: now,
        updatedAt: company.updatedAt,
      });
      onSaved(saved, draft.business, draft.service);
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  const quarters = quarterOptions(now);
  const footer = (
    <>
      <Button onClick={onClose}>취소</Button>
      <Button variant="primary" disabled={save.isPending} onClick={() => void submit()}>
        {save.isPending ? '저장 중' : '등록'}
      </Button>
    </>
  );
  const fields = (
    <div className="crm-pipeline-editor">
      <div className="crm-pipeline-grid crm-pipeline-grid--two">
        <Select
          label="업체"
          showLabel
          showRequired
          searchable
          className="crm-pipeline-wide"
          value={draft.companyId}
          placeholder={
            companies.length ? '업체 선택' : '관리 업체 정보에서 업체를 먼저 등록해주세요.'
          }
          options={companies.map((item) => ({ value: item.id, label: item.name }))}
          onValueChange={(companyId) => {
            const picked = companies.find((item) => item.id === companyId);
            change({ companyId, ownerId: picked?.ownerId || draft.ownerId });
          }}
        />
        <Select
          label="사업"
          showLabel
          showRequired
          value={draft.business}
          placeholder="사업 선택"
          options={selectionOptions(settings, 'serviceType')}
          onValueChange={(business) => change({ business })}
        />
        <Select
          label="서비스"
          showLabel
          showRequired
          value={draft.service}
          placeholder="서비스 선택"
          options={selectionOptions(settings, 'route')}
          onValueChange={(service) => change({ service })}
        />
        <Select
          label="단계"
          showLabel
          value={draft.stage}
          options={options(stageLabels, openPipelineStages)}
          onValueChange={(stage) => change({ stage: stage as PipelineStage })}
        />
        <Select
          label="확률"
          showLabel
          value={draft.probability}
          options={[
            { value: '', label: '미입력' },
            ...probabilities.map((value) => ({ value: String(value), label: `${value}%` })),
          ]}
          onValueChange={(probability) => change({ probability })}
        />
        <Select
          label="담당자"
          showLabel
          value={
            ownerOptions(settings).some((user) => user.value === draft.ownerId) ? draft.ownerId : ''
          }
          placeholder="-"
          options={ownerOptions(settings)}
          onValueChange={(ownerId) => change({ ownerId })}
        />
        <Select
          label="분기"
          showLabel
          value={draft.quarter}
          options={[
            { value: '', label: '미지정' },
            ...quarters.map((value) => ({ value, label: value })),
          ]}
          onValueChange={(quarter) => change({ quarter })}
        />
        <TextInput
          label="예상 물량"
          showLabel
          placeholder="예: 300/month"
          value={draft.expectedVolume}
          onChange={(event) => change({ expectedVolume: event.target.value })}
        />
        <TextInput
          label="개시 예정"
          showLabel
          type="date"
          value={draft.expectedStartAt}
          onChange={(event) => change({ expectedStartAt: event.target.value })}
        />
      </div>
      {exists && <InlineMessage>이미 등록된 업체·사업·서비스 줄입니다.</InlineMessage>}
      {error && !exists && <InlineMessage>{error}</InlineMessage>}
    </div>
  );
  return mobile ? (
    <BottomSheet
      title="파이프라인 등록"
      intro="관리 업체 정보에 등록된 업체를 골라 사업·서비스 한 줄을 만듭니다. 같은 업체·사업·서비스 줄이 있으면 등록할 수 없습니다."
      footer={footer}
      onClose={onClose}
    >
      {fields}
    </BottomSheet>
  ) : (
    <Modal title="파이프라인 등록" size="md" onClose={onClose} footer={footer}>
      {fields}
    </Modal>
  );
}
