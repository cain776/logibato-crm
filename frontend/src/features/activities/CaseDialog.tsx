import { useState } from 'react';
import {
  Button,
  InlineMessage,
  Modal,
  SegmentedControl,
  Select,
  TextInput,
} from '../../design-system';
import type { CaseView, CompanyView } from '../../entities/crm/model';
import { lineBusinesses } from '../../entities/crm/pipelines';
import { useSettings } from '../../entities/crm/queries';
import { errorMessage } from '../../shared/api/client';
import { TextArea } from '../../shared/form/TextArea';
import { CaseForm } from './CaseForm';

/** 업체 점검에서 안건을 등록·수정하는 팝업임. 입력과 저장은 기존 안건 폼을 재사용함. */
export function CaseDialog({
  companies,
  item,
  viewFirst = false,
  initialCompanyId,
  existingCases,
  onLoadExisting,
  onClose,
  onNotice,
}: {
  companies: readonly CompanyView[];
  item?: CaseView;
  /** 있는 활동을 보기(잠긴 칸)로 열고 '수정'으로 입력을 시작함. */
  viewFirst?: boolean;
  initialCompanyId?: string;
  existingCases?: readonly CaseView[];
  onLoadExisting?: (item: CaseView) => void;
  onClose: () => void;
  onNotice: (message: string) => void;
}) {
  const settings = useSettings();
  const [companyId, setCompanyId] = useState(item?.companyId ?? initialCompanyId ?? '');
  const [dirty, setDirty] = useState(false);
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [existingId, setExistingId] = useState('');
  const company = companies.find((entry) => entry.id === companyId);
  const canLoadExisting = !item && existingCases !== undefined && !!onLoadExisting;
  const loadingExisting = canLoadExisting && mode === 'existing';
  const matchingCases = (existingCases ?? []).filter(
    (entry) => entry.title.trim() && (!companyId || entry.companyId === companyId),
  );
  const selectedExisting = matchingCases.find((entry) => entry.id === existingId);

  function requestClose() {
    if (dirty && !window.confirm('저장하지 않은 변경을 버릴까요?')) return;
    onClose();
  }

  function changeCompany(next: string) {
    if (next === companyId) return;
    if (dirty && !window.confirm('업체를 바꾸면 저장하지 않은 변경을 버립니다. 계속할까요?'))
      return;
    setDirty(false);
    setCompanyId(next);
    setExistingId('');
  }

  function changeMode(next: string) {
    if (next === mode) return;
    if (dirty && !window.confirm('등록 방식을 바꾸면 저장하지 않은 변경을 버립니다. 계속할까요?'))
      return;
    setDirty(false);
    setExistingId('');
    setMode(next === 'existing' ? 'existing' : 'new');
  }

  function loadExisting() {
    if (!selectedExisting || !onLoadExisting) return;
    onLoadExisting(selectedExisting);
    onClose();
  }

  return (
    <Modal title={item ? '활동 수정' : '활동 등록'} size="lg" onClose={requestClose}>
      <div className="crm-profile-fields">
        {canLoadExisting && (
          <SegmentedControl
            label="등록 방식"
            showLabel
            value={mode}
            options={[
              { value: 'new', label: '새 활동 등록' },
              { value: 'existing', label: '기존 활동 불러오기' },
            ]}
            onValueChange={changeMode}
          />
        )}
        {item ? (
          <TextInput label="업체" readOnly value={item.companyName ?? company?.name ?? companyId} />
        ) : (
          <Select
            label="업체"
            showLabel
            showRequired={!loadingExisting}
            searchable
            value={companyId}
            placeholder={loadingExisting ? '전체 업체' : '업체 선택'}
            options={[
              ...(loadingExisting ? [{ value: '', label: '전체 업체' }] : []),
              ...companies.map((entry) => ({ value: entry.id, label: entry.name })),
            ]}
            onValueChange={changeCompany}
          />
        )}
        {settings.isError ? (
          <InlineMessage>
            {errorMessage(settings.error)}{' '}
            <Button variant="link" onClick={() => void settings.refetch()}>
              다시 시도
            </Button>
          </InlineMessage>
        ) : settings.isPending ? (
          <p className="lb-help-text lb-help-text--plain">담당자 정보를 불러오고 있습니다.</p>
        ) : loadingExisting ? (
          <>
            <Select
              label="기존 활동"
              showLabel
              searchable
              value={selectedExisting?.id ?? ''}
              placeholder="불러올 활동 선택"
              options={matchingCases.map((entry) => ({
                value: entry.id,
                label: `${entry.companyName || companies.find((value) => value.id === entry.companyId)?.name || entry.companyId} · ${entry.business ? `${entry.business} · ` : ''}${entry.title}`,
              }))}
              onValueChange={setExistingId}
              disabled={!matchingCases.length}
            />
            {!matchingCases.length && (
              <InlineMessage>
                {companyId
                  ? '선택한 업체에 불러올 진행 중 활동이 없습니다.'
                  : '불러올 진행 중 활동이 없습니다.'}
              </InlineMessage>
            )}
            {selectedExisting && (
              <>
                <TextInput label="제목" showLabel readOnly value={selectedExisting.title} />
                <TextInput
                  label="사업"
                  showLabel
                  readOnly
                  value={selectedExisting.business || '-'}
                />
                <TextArea
                  label="내용"
                  readOnly
                  placeholder="-"
                  value={selectedExisting.content ?? ''}
                />
                <TextInput
                  label="다음 할 일"
                  showLabel
                  readOnly
                  placeholder="-"
                  value={selectedExisting.nextAction ?? ''}
                />
              </>
            )}
            <Button variant="primary" disabled={!selectedExisting} onClick={loadExisting}>
              불러오기
            </Button>
          </>
        ) : !item && !companies.length ? (
          <InlineMessage>
            등록된 업체가 없습니다. 관리 업체 정보에서 업체를 먼저 등록해주세요.
          </InlineMessage>
        ) : companyId && (item || company) ? (
          <CaseForm
            businesses={lineBusinesses(company)}
            initialOwnerId={company?.ownerId}
            owners={company?.businessPipelines}
            key={companyId}
            companyId={companyId}
            item={item}
            viewFirst={viewFirst}
            onDone={onClose}
            onNotice={onNotice}
            onDirtyChange={setDirty}
          />
        ) : (
          <p className="lb-help-text lb-help-text--plain">활동을 등록할 업체를 선택해주세요.</p>
        )}
      </div>
    </Modal>
  );
}
