import { Button, InlineMessage, StatusBadge, Tabs } from '../../design-system';
import {
  pipelineStageLabel,
  pipelineStageTone,
  statusLabels,
  type CaseView,
  type CompanyView,
} from '../../entities/crm/model';
import { useSettings } from '../../entities/crm/queries';
import { PipelineFields } from '../../features/pipeline/PipelineFields';
import { useDirtyGuard } from '../../shared/lib/dirty-guard';
import {
  PipelineCaseList,
  pipelineInfoItems,
  useOpenCase,
  usePipelineEdit,
} from './pipeline-detail';
import { ProfileFields, SidePanel, SidePanelState } from '../../shared/panel/SidePanel';

/** 카드 탭임. 행을 바꿔도 같은 탭을 보도록 목록 화면(PipelinePage)이 소유함. */
export type PipelineTab = 'info' | 'cases';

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
  const { activeCase, showCase, closeCase, caseDirty, setCaseDirty } = useOpenCase(
    caseId,
    cases,
    onSelectCase,
  );
  const edit = usePipelineEdit(company, business, service, onNotice);
  useDirtyGuard(edit.dirty || caseDirty, onDirtyChange);

  const label = '파이프라인 정보';
  const canAct = !!company && !loading && !error;

  const actions =
    tab === 'cases' && company ? (
      <Button variant="primary" disabled={!canAct || !!activeCase} onClick={() => showCase('new')}>
        활동 등록
      </Button>
    ) : edit.editing ? (
      <>
        <Button onClick={edit.cancel}>취소</Button>
        <Button
          variant="primary"
          disabled={!edit.dirty || edit.saving}
          onClick={() => void edit.submit()}
        >
          {edit.saving ? '저장 중' : '저장'}
        </Button>
      </>
    ) : (
      <Button variant="primary" disabled={!canAct} onClick={edit.start}>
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
        description="행을 누르면 고객화 정보와 활동을 이곳에 보여줍니다. 관리 업체 정보에서 등록한 업체는 New Lead로 목록에 올라옵니다."
      />
    );

  const openCount = cases.filter((item) => item.status === 'open').length;

  return (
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
            관리 업체 정보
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
              disabledReason: caseDirty ? '활동을 저장하거나 취소한 뒤 볼 수 있습니다.' : undefined,
            },
            {
              id: 'cases',
              label: `활동 ${openCount}/${cases.length}`,
              disabledReason: edit.editing
                ? '수정을 저장하거나 취소한 뒤 볼 수 있습니다.'
                : undefined,
            },
          ]}
        />
      }
    >
      {tab === 'info' &&
        (edit.editing ? (
          <>
            {edit.formError && <InlineMessage>{edit.formError}</InlineMessage>}
            <PipelineFields
              business={business}
              service={service}
              draft={edit.editing.draft}
              onChange={edit.change}
              settings={settings.data}
            />
          </>
        ) : (
          <ProfileFields
            columns={3}
            multilineRows={6}
            items={pipelineInfoItems(company, settings.data)}
          />
        ))}
      {tab === 'cases' && (
        <PipelineCaseList
          company={company}
          business={business}
          service={service}
          businesses={businesses}
          cases={cases}
          activeCase={activeCase}
          onShowCase={showCase}
          onCloseCase={closeCase}
          onNotice={onNotice}
          onDirtyChange={setCaseDirty}
        />
      )}
    </SidePanel>
  );
}
