import type { ReactNode } from 'react';
import { Button, EmptyState, Icon, InlineMessage, StatusBadge, Tabs } from '../../design-system';
import {
  businessTone,
  ownerName,
  pipelineStageLabel,
  pipelineStageTone,
  probabilityTone,
  type CaseView,
  type Settings,
} from '../../entities/crm/model';
import { STALE_DAYS, staleDays, type PipelineView } from '../../entities/crm/pipelines';
import { PipelineFields } from '../../features/pipeline/PipelineFields';
import { Expand } from '../../shared/expand/Expand';
import { useDirtyGuard } from '../../shared/lib/dirty-guard';
import {
  PipelineCaseList,
  pipelineInfoItems,
  useOpenCase,
  usePipelineEdit,
} from './pipeline-detail';
import type { PipelineTab } from './PipelinePanel';
import { ProfileFields } from '../../shared/panel/SidePanel';

/** 카드 머리의 확률·단계·사업 배지임. 서비스별로 나눈 줄은 서비스도 보여 같은 업체·사업 줄을 구분함. */
function CardBadges({ row }: { row: PipelineView }) {
  return (
    <span className="crm-m-badges">
      {row.stage && (
        <StatusBadge tone={pipelineStageTone(row)}>{pipelineStageLabel(row)}</StatusBadge>
      )}
      {row.business && <StatusBadge tone={businessTone(row.services)}>{row.business}</StatusBadge>}
      {row.service && <StatusBadge>{row.service}</StatusBadge>}
    </span>
  );
}

function ProbabilityBadge({ value }: { value?: number }) {
  if (value === undefined) return null;
  return (
    <StatusBadge tone={probabilityTone(value)}>
      <span className="crm-m-badge-strong">{`${value}%`}</span>
    </StatusBadge>
  );
}

/**
 * 파이프라인 카드임. 업체명·확률·단계·사업, 진행 상황·다음 할 일, 담당자·분기·업데이트를 보여줌.
 * 14일 넘게 업데이트가 없거나 종료일이 지난 진행 중 줄은 빨간색임. 펼치면 진행 상황 줄 대신 children(상세)을 보여줌.
 */
export function PipelineMobileCard({
  row,
  open,
  now,
  settings,
  onToggle,
  children,
}: {
  row: PipelineView;
  open: boolean;
  now: string;
  settings?: Settings;
  onToggle: () => void;
  children?: ReactNode;
}) {
  const active = row.stage !== 'closed';
  const stale = active && staleDays(row, now) >= STALE_DAYS;
  const overdue = active && !!row.nextActionAt && row.nextActionAt < now;
  const due = row.nextActionAt ? `종료일 ${row.nextActionAt}${overdue ? ' 지남' : ''}` : '';
  const next = row.nextAction ? `다음 할 일 ${row.nextAction} · ${due || '종료일 -'}` : due;
  const meta = [
    ownerName(settings, row.ownerId) || '-',
    row.quarter || '분기 미지정',
    `업데이트 ${row.lastUpdatedAt || '-'}${stale ? ' (14일 경과)' : ''}`,
  ].join(' · ');
  return (
    <article className="crm-m-card" data-open={open}>
      <button type="button" className="crm-m-card-head" aria-expanded={open} onClick={onToggle}>
        {/* 제목 줄: 업체명 · 단계·사업(·서비스) 배지 · 확률 · 펼침 표시. 배지가 길면 업체명이 말줄임됨. */}
        <span className="crm-m-card-title">
          <strong>{row.name}</strong>
          <CardBadges row={row} />
          <ProbabilityBadge value={row.probability} />
          <Icon name="chevron" size="sm" className="crm-m-chevron" aria-hidden />
        </span>
        {!open && (
          <span className={`crm-m-summary${row.lastSummary ? '' : ' is-empty'}`}>
            {row.lastSummary || '진행 상황 없음'}
          </span>
        )}
        {!open && next && (
          <span className={`crm-m-meta${overdue ? ' crm-text-danger' : ''}`}>{next}</span>
        )}
        <span className={`crm-m-meta${stale ? ' crm-text-danger' : ''}`}>{meta}</span>
      </button>
      <Expand open={open}>{children}</Expand>
    </article>
  );
}

/**
 * 펼친 카드의 상세임. 웹 오른쪽 카드와 같은 기본 정보·안건 탭이며, 안건은 아코디언으로 제자리에서 고침(CaseForm).
 * 안건 하나가 열려 있으면 안건 등록은 비활성, 안건이 붙은 줄은 삭제를 잠금(서버도 409로 거절함).
 */
export function PipelineMobileDetail({
  row,
  settings,
  businesses,
  cases,
  loading,
  error,
  onRetry,
  caseId,
  tab,
  onTabChange,
  onSelectCase,
  onEdit,
  onOpenCompany,
  onDelete,
  deleting,
  onNotice,
  onDirtyChange,
}: {
  row: PipelineView;
  settings?: Settings;
  businesses: readonly string[];
  cases: CaseView[];
  loading: boolean;
  error?: string;
  onRetry: () => void;
  caseId?: string;
  tab: PipelineTab;
  onTabChange: (tab: PipelineTab) => void;
  onSelectCase: (id?: string) => void;
  onEdit: () => void;
  onOpenCompany: (id: string) => void;
  onDelete: () => void;
  deleting: boolean;
  onNotice: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { activeCase, showCase, closeCase, caseDirty, setCaseDirty } = useOpenCase(
    caseId,
    cases,
    onSelectCase,
  );
  useDirtyGuard(caseDirty, onDirtyChange);
  const ready = !loading && !error;
  const openCount = cases.filter((item) => item.status === 'open').length;
  const bodyId = `pipeline-card-body-${row.id}`;
  const locked = caseDirty ? '활동을 저장하거나 취소한 뒤 사용할 수 있습니다.' : undefined;

  return (
    <div className="crm-m-detail">
      <div className="crm-m-detail-tabs">
        <Tabs<PipelineTab>
          label="파이프라인 정보"
          idPrefix={`pipeline-card-tab-${row.id}`}
          panelId={bodyId}
          size="sm"
          value={tab}
          onChange={onTabChange}
          items={[
            { id: 'info', label: '기본 정보', disabledReason: locked },
            {
              id: 'cases',
              label: ready ? `활동 ${openCount}/${cases.length}` : '활동',
            },
          ]}
        />
        {tab === 'cases' && (
          <Button
            variant="primary"
            disabled={!ready || !!activeCase}
            title={activeCase ? '활동 하나가 열려 있는 동안은 등록할 수 없습니다.' : undefined}
            onClick={() => showCase('new')}
          >
            활동 등록
          </Button>
        )}
      </div>
      <div id={bodyId} role="tabpanel" className="crm-m-detail-body">
        {tab === 'info' ? (
          <ProfileFields columns={3} multilineRows={4} items={pipelineInfoItems(row, settings)} />
        ) : loading ? (
          <EmptyState title="활동을 불러오고 있습니다." />
        ) : error ? (
          <EmptyState
            title="활동을 불러오지 못했습니다."
            description={error}
            action={<Button onClick={onRetry}>다시 시도</Button>}
          />
        ) : (
          <PipelineCaseList
            company={row}
            business={row.business}
            service={row.service}
            businesses={businesses}
            cases={cases}
            activeCase={activeCase}
            onShowCase={showCase}
            onCloseCase={closeCase}
            onNotice={onNotice}
            onDirtyChange={setCaseDirty}
          />
        )}
      </div>
      <div className="crm-m-detail-actions">
        <Button className="crm-m-grow" disabled={!!locked} title={locked} onClick={onEdit}>
          파이프라인 수정
        </Button>
        <Button variant="link" onClick={() => onOpenCompany(row.id)}>
          관리 업체 정보
        </Button>
        <Button
          variant="ghost"
          className="lb-icon-button"
          aria-label="파이프라인 줄 삭제"
          title={
            cases.length
              ? '활동이 붙은 줄은 지울 수 없습니다. 실주 마감 또는 활동 정리 후 삭제합니다.'
              : '이 줄만 삭제합니다.'
          }
          disabled={!ready || !row.business || !!cases.length || deleting}
          onClick={onDelete}
        >
          <Icon name="trash" className="crm-m-danger-icon" aria-hidden />
        </Button>
      </div>
    </div>
  );
}

/**
 * 파이프라인 수정 화면임. 목록을 가리고 열리며 수정 중에는 안건 탭을 잠금. 단계에서 수주/실주를 고르면 마감일 칸이 나타남.
 * 취소·저장은 하단에 고정함.
 */
export function PipelineMobileEdit({
  row,
  cases,
  settings,
  onClose,
  onNotice,
  onDirtyChange,
}: {
  row: PipelineView;
  cases: readonly CaseView[];
  settings?: Settings;
  onClose: () => void;
  onNotice: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const edit = usePipelineEdit(row, row.business, row.service, onNotice, true);
  useDirtyGuard(edit.dirty, onDirtyChange);
  const openCount = cases.filter((item) => item.status === 'open').length;
  const draft = edit.editing?.draft;

  return (
    <div className="crm-m-edit" data-mobile-fullscreen>
      <div className="crm-m-edit-scroll">
        <article className="crm-m-card">
          <div className="crm-m-edit-head">
            <span className="crm-m-card-title">
              <strong>{[row.name, row.business, row.service].filter(Boolean).join(' · ')}</strong>
              <ProbabilityBadge value={row.probability} />
            </span>
            <span className="crm-m-meta">
              파이프라인 정보 수정 · 저장하지 않은 변경이 있으면 다른 카드로 옮길 때 확인합니다.
            </span>
          </div>
          <div className="crm-m-detail-tabs">
            <Tabs<PipelineTab>
              label="파이프라인 정보"
              idPrefix="pipeline-edit-tab"
              panelId="pipeline-edit-body"
              size="sm"
              value="info"
              onChange={() => undefined}
              items={[
                { id: 'info', label: '기본 정보' },
                {
                  id: 'cases',
                  label: `활동 ${openCount}/${cases.length}`,
                  disabledReason: '수정을 저장하거나 취소한 뒤 볼 수 있습니다.',
                },
              ]}
            />
          </div>
          <div id="pipeline-edit-body" role="tabpanel" className="crm-m-detail-body">
            {edit.formError && <InlineMessage>{edit.formError}</InlineMessage>}
            {draft && (
              <PipelineFields
                business={row.business}
                service={row.service}
                draft={draft}
                onChange={edit.change}
                settings={settings}
              />
            )}
            {draft?.stage === 'won' && !edit.wasWon && (
              <p className="crm-m-note">
                수주로 저장하면 업체가 운영 중(고객)으로 바뀌고 기본 목록(진행 중)에서 빠집니다.
                진행 중 활동이 남아 있으면 계속 보입니다.
              </p>
            )}
          </div>
        </article>
      </div>
      <footer className="crm-m-edit-footer">
        <Button onClick={() => edit.cancel() && onClose()}>취소</Button>
        <Button
          variant="primary"
          disabled={!edit.dirty || edit.saving}
          onClick={() => void edit.submit().then((saved) => saved && onClose())}
        >
          {edit.saving ? '저장 중' : '저장'}
        </Button>
      </footer>
    </div>
  );
}
