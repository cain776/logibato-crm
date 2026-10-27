import { useEffect, useState } from 'react';
import { Button, Icon, InlineMessage, StatusBadge, Tabs } from '../../design-system';
import {
  caseStatusLabels,
  caseStatusTone,
  money,
  pipelineStageLabel,
  pipelineStageTone,
  statusLabels,
  ownerName,
  type CaseView,
  type CompanyView,
} from '../../entities/crm/model';
import { useSave, useSettings } from '../../entities/crm/queries';
import { CaseForm } from '../../features/cases/CaseForm';
import {
  PipelineFields,
  toPipelineDraft,
  toPipelinePayload,
  validatePipeline,
  type PipelineDraft,
} from '../../features/pipeline/PipelineFields';
import { api, errorMessage } from '../../shared/api/client';
import { today } from '../../shared/lib/files';
import { ProfileFields, SidePanel, SidePanelState } from './SidePanel';

type Editing = { base: CompanyView; draft: PipelineDraft };
/** 카드 탭임. 행을 바꿔도 같은 탭을 보도록 목록 화면(PipelinePage)이 소유함. */
export type PipelineTab = 'info' | 'cases';

/** 진행 중 안건을 위에, 같은 상태면 시작일이 최근인 안건을 위에 둠(줄 오른쪽 날짜와 같은 기준). */
const caseOrder = (a: CaseView, b: CaseView) =>
  Number(a.status !== 'open') - Number(b.status !== 'open') ||
  (b.startedAt ?? '').localeCompare(a.startedAt ?? '') ||
  b.updatedAt.localeCompare(a.updatedAt);
/** 펼쳐 고치는 중인 안건임. 'new'는 새 안건 등록 칸임. */
type OpenCase = string | 'new' | undefined;

/**
 * 파이프라인 오른쪽 카드임(기획 5.3). 업체의 고객화 값과 그 업체의 안건 목록을 보여줌.
 * 수정은 팝업 없이 같은 자리의 칸을 입력 상태로 바꾸며(취소 · 저장), 마감도 단계에서 수주(Won)/실주(Lost)를 골라 함.
 * 저장은 수정을 시작할 때의 updatedAt을 보내 그사이 다른 사람이 바꿨으면 409로 거절됨. 저장하지 않은 변경은 onDirtyChange로 알림.
 * 안건은 하위 기록 없이 한 장으로 관리함. 안건 탭 목록에서 줄을 누르면 화면을 바꾸지 않고 그 줄 아래가 열려 바로 고치고(CaseForm),
 * 다시 누르면 닫힘. 제목줄 '안건 등록'은 목록 맨 위에 빈 칸을 열며, 안건 하나가 열려 있는 동안은 비활성임.
 * 열린 안건은 URL(case)에도 남겨 주간 점검에서 바로 열 수 있음.
 */
export function PipelinePanel({
  company,
  business,
  service,
  businesses,
  cases,
  caseId,
  tab,
  onTabChange,
  loading,
  error,
  onRetry,
  onSelectCase,
  onOpenCompany,
  onNotice,
  onDirtyChange,
}: {
  company?: CompanyView;
  business?: string;
  /** 서비스별로 나눈 줄이면 그 서비스임. */
  service?: string;
  businesses: readonly string[];
  cases: CaseView[];
  caseId?: string;
  tab: PipelineTab;
  onTabChange: (tab: PipelineTab) => void;
  loading: boolean;
  error?: string;
  onRetry: () => void;
  onSelectCase: (id?: string) => void;
  onOpenCompany: (id: string) => void;
  onNotice: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const settings = useSettings();
  const [openCase, setOpenCase] = useState<OpenCase>(caseId);
  const [caseDirty, setCaseDirty] = useState(false);
  const [editing, setEditing] = useState<Editing>();
  const [formError, setFormError] = useState('');
  const save = useSave((payload: object) =>
    api('PUT', `/companies/${encodeURIComponent(company!.id)}/pipeline`, payload),
  );
  const dirty =
    !!editing && JSON.stringify(editing.draft) !== JSON.stringify(toPipelineDraft(editing.base));
  const anyDirty = dirty || caseDirty;
  useEffect(() => onDirtyChange(anyDirty), [anyDirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  useEffect(() => {
    if (!anyDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyDirty]);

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

  const label = '파이프라인 정보';
  const closed = company?.stage === 'closed';
  const canAct = !!company && !loading && !error;
  const change = (patch: Partial<PipelineDraft>) =>
    setEditing((previous) => previous && { ...previous, draft: { ...previous.draft, ...patch } });

  function cancel() {
    if (dirty && !window.confirm('저장하지 않은 변경을 버릴까요?')) return;
    setEditing(undefined);
    setFormError('');
  }

  async function submit() {
    if (!editing) return;
    const problem = validatePipeline(editing.draft);
    if (problem) return setFormError(problem);
    try {
      await save.mutateAsync({
        ...toPipelinePayload(editing.draft),
        business: business || undefined,
        service: service || undefined,
        updatedAt: editing.base.updatedAt,
      });
      setEditing(undefined);
      setFormError('');
      onNotice(
        editing.draft.stage === 'won'
          ? '수주(Won)로 마감했습니다. 업체가 운영 중(고객)으로 바뀌었습니다.'
          : '파이프라인 정보를 저장했습니다.',
      );
    } catch (failure) {
      setFormError(errorMessage(failure));
    }
  }

  const actions =
    tab === 'cases' && company ? (
      <Button variant="primary" disabled={!canAct || !!activeCase} onClick={() => showCase('new')}>
        안건 등록
      </Button>
    ) : editing ? (
      <>
        <Button onClick={cancel}>취소</Button>
        <Button variant="primary" disabled={!dirty || save.isPending} onClick={() => void submit()}>
          {save.isPending ? '저장 중' : '저장'}
        </Button>
      </>
    ) : (
      <Button
        variant="primary"
        disabled={!canAct}
        onClick={() => {
          setFormError('');
          if (company) setEditing({ base: company, draft: toPipelineDraft(company) });
        }}
      >
        수정
      </Button>
    );

  if (loading)
    return (
      <SidePanelState
        label={label}
        actions={actions}
        message="파이프라인 정보를 불러오고 있습니다."
      />
    );
  if (error)
    return (
      <SidePanelState
        label={label}
        actions={actions}
        message="파이프라인 정보를 불러오지 못했습니다."
        description={error}
        onRetry={onRetry}
      />
    );
  if (!company)
    return (
      <SidePanelState
        label={label}
        actions={actions}
        message="목록에서 업체를 선택해주세요."
        description="행을 누르면 고객화 정보와 안건(이슈)을 이곳에 보여줍니다. 업체 정보에서 등록한 업체는 New Lead로 목록에 올라옵니다."
      />
    );

  const now = today();
  const ordered = [...cases].sort(caseOrder);
  const openCount = cases.filter((item) => item.status === 'open').length;

  return (
    <>
      <SidePanel
        label={label}
        title={label}
        heading={[company.name, business, service].filter(Boolean).join(' · ')}
        badges={
          <>
            {company.stage && (
              <StatusBadge tone={pipelineStageTone(company)}>
                <span className="crm-side-badge-text">{pipelineStageLabel(company)}</span>
              </StatusBadge>
            )}
            {company.probability !== undefined && (
              <StatusBadge tone="info">
                <span className="crm-side-badge-text">{`${company.probability}%`}</span>
              </StatusBadge>
            )}
            {company.status === 'operating' && (
              <StatusBadge tone="success">{statusLabels.operating}</StatusBadge>
            )}
            <Button variant="link" onClick={() => onOpenCompany(company.id)}>
              업체 정보
            </Button>
          </>
        }
        actions={actions}
        bodyId="pipeline-panel-body"
        tabs={
          <Tabs<PipelineTab>
            label="파이프라인 정보"
            idPrefix="pipeline-tab"
            panelId="pipeline-panel-body"
            size="sm"
            value={tab}
            onChange={onTabChange}
            items={[
              {
                id: 'info',
                label: '기본 정보',
                disabledReason: caseDirty
                  ? '안건을 저장하거나 취소한 뒤 볼 수 있습니다.'
                  : undefined,
              },
              {
                id: 'cases',
                label: `안건 ${openCount}/${cases.length}`,
                disabledReason: editing ? '수정을 저장하거나 취소한 뒤 볼 수 있습니다.' : undefined,
              },
            ]}
          />
        }
      >
        {tab === 'info' &&
          (editing ? (
            <>
              {formError && <InlineMessage>{formError}</InlineMessage>}
              <PipelineFields
                business={business}
                service={service}
                draft={editing.draft}
                onChange={change}
                settings={settings.data}
              />
            </>
          ) : (
            <ProfileFields
              columns={3}
              multilineRows={6}
              items={[
                ['단계', pipelineStageLabel(company)],
                ['확률', company.probability === undefined ? undefined : `${company.probability}%`],
                ...(closed ? ([['마감일', company.closedAt]] as const) : []),
                ['분기', company.quarter],
                ['담당자', ownerName(settings.data, company.ownerId)],
                ['사업', company.services.join(' · ')],
                ['서비스', (company.routes ?? []).join(' · ')],
                ['예상 물량', company.expectedVolume],
                ['예상 매출', money(company.expectedRevenue, company.revenueCurrency)],
                ['개시 예정', company.expectedStartAt],
                ['Creation Date', company.openedAt],
                ['비고', company.remark, 'multiline'],
              ]}
            />
          ))}
        {tab === 'cases' && (
          <>
            {activeCase === 'new' && (
              <div className="crm-case-list-panel crm-case-list-panel--new">
                <CaseForm
                  companyId={company.id}
                  businesses={businesses}
                  initialBusiness={business}
                  initialService={service}
                  initialOwnerId={company.ownerId}
                  owners={company.businessPipelines}
                  onDone={closeCase}
                  onNotice={onNotice}
                  onDirtyChange={setCaseDirty}
                />
              </div>
            )}
            {ordered.length ? (
              <ul className="crm-case-list" aria-label="안건 목록">
                {ordered.map((item) => {
                  const overdue =
                    item.status === 'open' && !!item.nextActionAt && item.nextActionAt < now;
                  const expanded = activeCase === item.id;
                  return (
                    <li key={item.id} className={expanded ? 'is-open' : undefined}>
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={`case-panel-${item.id}`}
                        onClick={() => showCase(expanded ? undefined : item.id)}
                      >
                        <span className="crm-case-list-head">
                          <StatusBadge tone={caseStatusTone(item.status)}>
                            {caseStatusLabels[item.status]}
                          </StatusBadge>
                          <strong>{item.title}</strong>
                          {item.weeklyCheck && <StatusBadge tone="info">주간 점검</StatusBadge>}
                          <span className="crm-case-list-date">{item.startedAt ?? '-'}</span>
                          <Icon
                            name="chevron"
                            size="sm"
                            className="crm-case-list-chevron"
                            aria-hidden
                          />
                        </span>
                        {!expanded && item.content && (
                          <span className="crm-case-list-summary">{item.content}</span>
                        )}
                        {!expanded && item.nextAction && (
                          <span
                            className={`crm-case-list-next${overdue ? ' crm-text-danger' : ''}`}
                          >
                            {`다음 할 일 ${item.nextAction} · 종료 ${item.nextActionAt || '-'}${overdue ? ' 지남' : ''}`}
                          </span>
                        )}
                      </button>
                      {expanded && (
                        <div id={`case-panel-${item.id}`} className="crm-case-list-panel">
                          <CaseForm
                            companyId={company.id}
                            businesses={businesses}
                            owners={company.businessPipelines}
                            item={item}
                            onDone={closeCase}
                            onNotice={onNotice}
                            onDirtyChange={setCaseDirty}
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
                  안건이 없습니다. 영업하다 생긴 이슈를 &lsquo;안건 등록&rsquo;으로 남깁니다.
                </p>
              )
            )}
          </>
        )}
      </SidePanel>
    </>
  );
}
