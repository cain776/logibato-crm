import { useState } from 'react';
import { Icon, StatusBadge } from '../../design-system';
import {
  activityNextLine,
  caseStatusLabels,
  caseStatusTone,
  money,
  ownerName,
  pipelineStageLabel,
  type CaseView,
  type CompanyView,
  type Settings,
} from '../../entities/crm/model';
import { useSave, useSettings } from '../../entities/crm/queries';
import { CaseForm } from '../../features/activities/CaseForm';
import {
  toPipelineDraft,
  toPipelinePayload,
  validatePipeline,
  type PipelineDraft,
} from '../../features/pipeline/PipelineFields';
import { api, errorMessage } from '../../shared/api/client';
import { today } from '../../shared/lib/files';
import './pipeline.css';

// 파이프라인 오른쪽 카드(웹)와 카드 펼침(모바일)이 함께 쓰는 수정 상태·안건 목록임.

/** 진행 중 안건을 위에, 같은 상태면 시작일이 최근인 안건을 위에 둠(줄 오른쪽 날짜와 같은 기준). */
const caseOrder = (a: CaseView, b: CaseView) =>
  Number(a.status !== 'open') - Number(b.status !== 'open') ||
  (b.startedAt ?? '').localeCompare(a.startedAt ?? '') ||
  b.updatedAt.localeCompare(a.updatedAt);
/** 펼쳐 고치는 중인 안건임. 'new'는 새 안건 등록 칸임. */
export type OpenCase = string | 'new' | undefined;

/** 안건 아코디언의 열린 안건임. 열린 안건은 URL(case)에도 남겨 주간 점검에서 바로 열 수 있음. */
export function useOpenCase(
  caseId: string | undefined,
  cases: readonly CaseView[],
  onSelectCase: (id?: string) => void,
) {
  const [openCase, setOpenCase] = useState<OpenCase>(caseId);
  const [caseDirty, setCaseDirty] = useState(false);
  // 목록에 없는 안건(다른 사람이 지웠거나 주소에 남은 예전 값)은 열린 것으로 보지 않음.
  const activeCase: OpenCase =
    openCase === 'new' || cases.some((item) => item.id === openCase) ? openCase : undefined;

  /** 다른 안건을 열거나 닫음. 고치던 안건이 있으면 먼저 확인함. */
  function showCase(next: OpenCase) {
    if (next === activeCase) return;
    if (caseDirty && !window.confirm('저장하지 않은 변경을 버릴까요?')) return;
    setCaseDirty(false);
    setOpenCase(next);
    onSelectCase(next && next !== 'new' ? next : undefined);
  }

  /** 저장·삭제·취소 확인을 마친 안건 칸을 닫음. 이미 확인했으므로 다시 묻지 않음. */
  function closeCase() {
    setCaseDirty(false);
    setOpenCase(undefined);
    onSelectCase(undefined);
  }

  return { activeCase, showCase, closeCase, caseDirty, setCaseDirty };
}

type Editing = { base: CompanyView; draft: PipelineDraft };

/**
 * 파이프라인 정보 제자리 수정임. 저장은 수정을 시작할 때의 updatedAt을 보내 그사이 다른 사람이 바꿨으면 409로 거절됨.
 * startEditing이면 처음부터 수정 상태로 엶(모바일 수정 화면).
 */
export function usePipelineEdit(
  company: CompanyView | undefined,
  business: string | undefined,
  service: string | undefined,
  onNotice: (message: string) => void,
  startEditing = false,
) {
  const [editing, setEditing] = useState<Editing | undefined>(() =>
    startEditing && company ? { base: company, draft: toPipelineDraft(company) } : undefined,
  );
  const [formError, setFormError] = useState('');
  const save = useSave((payload: object) =>
    api('PUT', `/companies/${encodeURIComponent(company!.id)}/pipeline`, payload),
  );
  const dirty =
    !!editing && JSON.stringify(editing.draft) !== JSON.stringify(toPipelineDraft(editing.base));
  const change = (patch: Partial<PipelineDraft>) =>
    setEditing((previous) => previous && { ...previous, draft: { ...previous.draft, ...patch } });

  function start() {
    setFormError('');
    if (company) setEditing({ base: company, draft: toPipelineDraft(company) });
  }

  /** 수정을 그만둠. 버리지 않기로 하면 false임. */
  function cancel() {
    if (dirty && !window.confirm('저장하지 않은 변경을 버릴까요?')) return false;
    setEditing(undefined);
    setFormError('');
    return true;
  }

  /** 저장에 성공하면 true임. 실패 문구는 formError로 보여줌. */
  async function submit() {
    if (!editing) return false;
    const problem = validatePipeline(editing.draft);
    if (problem) {
      setFormError(problem);
      return false;
    }
    try {
      await save.mutateAsync({
        ...toPipelinePayload(editing.draft),
        business: business || undefined,
        service: service || undefined,
        updatedAt: editing.base.updatedAt,
      });
      setEditing(undefined);
      setFormError('');
      // 이미 수주인 줄을 고칠 때는 서버가 업체 상태를 바꾸지 않으므로 운영 중 안내를 하지 않음.
      onNotice(
        editing.draft.stage === 'won' && toPipelineDraft(editing.base).stage !== 'won'
          ? '수주(Won)로 마감했습니다. 업체가 운영 중(고객)으로 바뀌었습니다.'
          : '파이프라인 정보를 저장했습니다.',
      );
      return true;
    } catch (failure) {
      setFormError(errorMessage(failure));
      return false;
    }
  }

  const wasWon = !!editing && toPipelineDraft(editing.base).stage === 'won';
  return {
    editing,
    dirty,
    wasWon,
    formError,
    saving: save.isPending,
    change,
    start,
    cancel,
    submit,
  };
}

/** 기본 정보 탭의 읽기 전용 항목임. */
export function pipelineInfoItems(company: CompanyView, settings: Settings | undefined) {
  return [
    ['단계', pipelineStageLabel(company)],
    ['확률', company.probability === undefined ? undefined : `${company.probability}%`],
    ...(company.stage === 'closed' ? ([['마감일', company.closedAt]] as const) : []),
    ['분기', company.quarter],
    ['담당자', ownerName(settings, company.ownerId)],
    ['사업', company.services.join(' · ')],
    ['서비스', (company.routes ?? []).join(' · ')],
    ['예상 물량', company.expectedVolume],
    ['예상 매출', money(company.expectedRevenue, company.revenueCurrency)],
    ['개시 예정', company.expectedStartAt],
    ['Creation Date', company.openedAt],
    ['비고', company.remark, 'multiline'],
  ] as const;
}

/**
 * 안건 탭 목록임. 줄을 누르면 화면을 바꾸지 않고 그 줄 아래가 열려 바로 고치고(CaseForm), 다시 누르면 닫힘.
 * activeCase가 'new'면 목록 맨 위에 빈 등록 칸을 엶.
 */
export function PipelineCaseList({
  company,
  business,
  service,
  businesses,
  cases,
  activeCase,
  onShowCase,
  onCloseCase,
  onNotice,
  onDirtyChange,
}: {
  company: CompanyView;
  business?: string;
  service?: string;
  businesses: readonly string[];
  cases: readonly CaseView[];
  activeCase: OpenCase;
  onShowCase: (next: OpenCase) => void;
  onCloseCase: () => void;
  onNotice: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const settings = useSettings();
  const now = today();
  const ordered = [...cases].sort(caseOrder);
  // 맨 위 '다음 연락' 요약: 끝내지 않은 할 일이 있는 진행 중 활동 중 다음 연락일이 가장 빠른 것(날짜 없는 할 일은 뒤).
  const upcoming = cases
    .filter((item) => item.status === 'open' && item.nextAction && !item.nextActionDone)
    .sort((a, b) => (a.nextContactAt ?? '9999').localeCompare(b.nextContactAt ?? '9999'))[0];
  const upcomingLate = !!upcoming?.nextContactAt && upcoming.nextContactAt < now;
  return (
    <>
      {upcoming && (
        <p className={`crm-case-upcoming${upcomingLate ? ' crm-text-danger' : ''}`}>
          <span>다음 연락</span>
          {[
            upcoming.nextContactAt
              ? `${upcoming.nextContactAt}${upcomingLate ? ' 지남' : ''}`
              : '날짜 미정',
            upcoming.nextAction,
            ownerName(settings.data, upcoming.ownerId),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {activeCase === 'new' && (
        <div className="crm-case-list-panel crm-case-list-panel--new">
          <CaseForm
            companyId={company.id}
            businesses={businesses}
            initialBusiness={business}
            initialService={service}
            initialOwnerId={company.ownerId}
            owners={company.businessPipelines}
            onDone={onCloseCase}
            onNotice={onNotice}
            onDirtyChange={onDirtyChange}
          />
        </div>
      )}
      {ordered.length ? (
        <ul className="crm-case-list" aria-label="활동 목록">
          {ordered.map((item) => {
            const next = activityNextLine(item, now);
            const expanded = activeCase === item.id;
            // 타임라인 점: 진행 중 초록, 종료 회색, 다음 연락일·종료일이 지났으면 빨강.
            const dot = next.danger ? 'late' : item.status === 'open' ? 'open' : 'done';
            return (
              <li key={item.id} className={expanded ? 'is-open' : undefined}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={`case-panel-${item.id}`}
                  onClick={() => onShowCase(expanded ? undefined : item.id)}
                >
                  <span className="crm-case-rail" data-dot={dot} aria-hidden />
                  <span className="crm-case-list-body">
                    <span className="crm-case-list-head">
                      {item.type && <StatusBadge>{item.type}</StatusBadge>}
                      {item.status !== 'open' && (
                        <StatusBadge tone={caseStatusTone(item.status)}>
                          {caseStatusLabels[item.status]}
                        </StatusBadge>
                      )}
                      <span className="crm-case-list-date">
                        {[item.startedAt ?? '-', ownerName(settings.data, item.ownerId)]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {item.weeklyCheck && <StatusBadge tone="info">주간 점검</StatusBadge>}
                      <Icon
                        name="chevron"
                        size="sm"
                        className="crm-case-list-chevron"
                        aria-hidden
                      />
                    </span>
                    <strong className="crm-case-list-title">{item.title}</strong>
                    {!expanded && item.content && (
                      <span className="crm-case-list-summary">{item.content}</span>
                    )}
                    {!expanded && next.text && (
                      <span
                        className={`crm-case-list-next${next.danger ? ' crm-text-danger' : ''}`}
                      >
                        {next.text}
                      </span>
                    )}
                  </span>
                </button>
                {expanded && (
                  <div id={`case-panel-${item.id}`} className="crm-case-list-panel">
                    <CaseForm
                      companyId={company.id}
                      businesses={businesses}
                      owners={company.businessPipelines}
                      item={item}
                      viewFirst
                      onDone={onCloseCase}
                      onNotice={onNotice}
                      onDirtyChange={onDirtyChange}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        activeCase !== 'new' && (
          <p className="lb-help-text lb-help-text--plain">
            활동이 없습니다. 통화·미팅 같은 영업 활동을 &lsquo;활동 등록&rsquo;으로 남깁니다.
          </p>
        )
      )}
    </>
  );
}
