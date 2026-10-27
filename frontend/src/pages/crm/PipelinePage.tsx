import { useMemo, useState } from 'react';
import {
  Button,
  DataTable,
  FilterBreak,
  FilterPanel,
  KeywordSearch,
  Select,
  Toast,
} from '../../design-system';
import {
  selectionOptions,
  daysSince,
  openPipelineStages,
  options,
  ownerOptions,
  stageLabels,
  userName,
  type CompanyView,
} from '../../entities/crm/model';
import { sheetColumns, sheetRow } from '../../entities/crm/pipeline-sheet';
import {
  caseLine,
  pipelineRowId,
  pipelineRows,
  type PipelineView,
} from '../../entities/crm/pipelines';
import { useCases, useCompanies, useSave, useSettings } from '../../entities/crm/queries';
import { PipelineLineDialog } from '../../features/pipeline/PipelineLineDialog';
import { matchesKeyword, useClientTable } from '../../entities/crm/table';
import { api, errorMessage } from '../../shared/api/client';
import { FilterDate } from '../../shared/form/FilterDate';
import { downloadExcel, today } from '../../shared/lib/files';
import { PipelinePanel, type PipelineTab } from './PipelinePanel';
import { pipelineColumns } from './record-columns';
import { ListToolbar } from './SidePanel';
import './crm.css';

// 기본은 진행 중 업체만 보임. 진행 중은 마감 전 업체와, 마감됐어도 진행 중 안건이 남은 업체(업체 점검과 같은 안건)임.
// 수주·실주로 마감된 업체 전체는 진행 상태 '마감'·'전체'로 봄.
const empty = {
  status: 'open',
  keyword: '',
  quarter: '',
  category: '',
  stage: '',
  service: '',
  owner: '',
  unchecked: '',
  from: '',
  to: '',
};
const allOption = (label: string) => ({ value: '', label });

/**
 * 파이프라인임(기획 5.3 v0.7). 한 줄 = 업체 × 사업이며 기본 페이지는 200건임. 열 순서는 파이프라인 시트와 같음.
 * 기본 정렬은 분기(최신 먼저) → 담당자(Michael → Colin → 그 밖) → Creation Date(최신 먼저) → 확률(높은 순) → 업체명이며, 표 머리를 누르면 그 열로 다시 정렬함.
 * 행을 누르면 오른쪽 카드에 고객화 정보와 안건(이슈)을 보여줌. 선택 업체·안건은 URL이 소유함.
 */
/** 담당자 기본 순서임. 목록에 없는 담당자는 이름순으로 그 뒤에 둠. */
const ownerOrder = ['Michael', 'Colin'];
const desc = (a?: string, b?: string) =>
  (b ?? '').localeCompare(a ?? '') || Number(!a) - Number(!b);
/** 파이프라인 기본 순서: 분기 최신 → 담당자 → Creation Date 최신 → 확률 높은 순 → 업체명. 빈 값은 뒤로 감. */
function pipelineOrder(a: CompanyView, b: CompanyView, owner: (id: string) => string) {
  const rank = (row: CompanyView) => {
    const index = ownerOrder.indexOf(owner(row.ownerId));
    return index < 0 ? ownerOrder.length : index;
  };
  return (
    desc(a.quarter, b.quarter) ||
    rank(a) - rank(b) ||
    owner(a.ownerId).localeCompare(owner(b.ownerId), 'ko') ||
    // 화면의 'Creation Date' 칸(파이프라인 줄 생성일)과 같은 값임.
    desc(a.openedAt, b.openedAt) ||
    (b.probability ?? -1) - (a.probability ?? -1) ||
    a.name.localeCompare(b.name, 'ko')
  );
}

export function PipelinePage({
  selectedId,
  business,
  service,
  caseId,
  onSelect,
  onOpenCompany,
}: {
  selectedId?: string;
  business?: string;
  service?: string;
  caseId?: string;
  onSelect: (companyId?: string, caseId?: string, business?: string, service?: string) => void;
  onOpenCompany: (id: string) => void;
}) {
  const settings = useSettings();
  const companies = useCompanies();
  const cases = useCases();
  const [draft, setDraft] = useState(empty);
  const [filters, setFilters] = useState(empty);
  const [notice, setNotice] = useState('');
  const [panelDirty, setPanelDirty] = useState(false);
  const [registering, setRegistering] = useState(false);
  // 줄 삭제: 고른 업체·사업·서비스 한 줄만 지움. 안건이 붙은 줄은 서버가 409로 거절함.
  const removeLine = useSave((row: PipelineView) =>
    api('DELETE', `/companies/${encodeURIComponent(row.id)}/pipelines`, {
      business: row.business,
      service: row.service || undefined,
      updatedAt: companies.data?.find((item) => item.id === row.id)?.updatedAt,
    }),
  );
  // 오른쪽 카드의 탭(기본 정보·안건)은 행을 바꿔도 유지함. 주간 점검에서 안건을 열고 들어오면 안건 탭으로 시작함.
  const [panelTab, setPanelTab] = useState<PipelineTab>(caseId ? 'cases' : 'info');
  // 오른쪽 카드에서 고치던 내용이 있으면 다른 업체로 옮기기 전에 확인함.
  const choose = (row: PipelineView) => {
    if (row.rowId === selected?.rowId) return;
    if (panelDirty && !window.confirm('저장하지 않은 변경이 있습니다. 변경을 버리고 이동할까요?'))
      return;
    onSelect(row.id, undefined, row.business, row.service || undefined);
  };
  const now = today();

  const columns = useMemo(() => pipelineColumns(settings.data, now), [settings.data, now]);
  const pipelines = useMemo(
    () => pipelineRows(companies.data ?? []).filter((row) => row.stage),
    [companies.data],
  );
  const quarters = useMemo(
    () =>
      [...new Set(pipelines.map((row) => row.quarter).filter(Boolean) as string[])]
        .sort()
        .reverse(),
    [pipelines],
  );
  // 기본 순서로 먼저 줄 세움. 표 머리로 정렬해도 안정 정렬이라 같은 값 안에서는 이 순서가 유지됨.
  const rows = useMemo(() => {
    const unchecked = Number(filters.unchecked);
    return pipelines
      .filter(
        (row) =>
          matchesKeyword(filters.keyword, [
            row.name,
            row.business,
            ...row.aliases,
            ...(row.routes ?? []),
            row.lastSummary,
            row.nextAction,
            row.remark,
          ]) &&
          (!filters.status ||
            (filters.status === 'closed'
              ? row.stage === 'closed'
              : row.stage !== 'closed' || row.companyOpenCaseCount > 0)) &&
          (!filters.quarter || row.quarter === filters.quarter) &&
          (!filters.category || row.category === filters.category) &&
          (!filters.stage || row.stage === filters.stage) &&
          (!filters.service || row.services.includes(filters.service)) &&
          (!filters.owner || row.ownerId === filters.owner) &&
          (!filters.from || (!!row.lastUpdatedAt && row.lastUpdatedAt >= filters.from)) &&
          (!filters.to || (!!row.lastUpdatedAt && row.lastUpdatedAt <= filters.to)) &&
          (!unchecked ||
            (row.stage !== 'closed' && (daysSince(row.lastUpdatedAt, now) ?? 9999) >= unchecked)),
      )
      .sort((a, b) => pipelineOrder(a, b, (id) => userName(settings.data, id)));
  }, [pipelines, filters, now, settings.data]);
  const { table, sorted, resetPage } = useClientTable(rows, columns, [], {
    numbered: true,
  });

  // 내려받은 파일은 파이프라인 시트와 같은 열 순서·영문 제목임.
  function exportRows() {
    void downloadExcel(
      '파이프라인',
      sheetColumns.map((col) => ({ title: col.title, width: col.width })),
      sorted.map((row) => sheetRow(row, settings.data)),
    ).catch((failure) => setNotice(errorMessage(failure)));
  }
  const selectedCompany = companies.data?.find((row) => row.id === selectedId);
  const linkedCase = cases.data?.find((row) => row.id === caseId && row.companyId === selectedId);
  const linkedLine =
    linkedCase && selectedCompany ? caseLine(linkedCase, selectedCompany) : undefined;
  const requestedBusiness = business ?? linkedLine?.business;
  const requestedService = business !== undefined ? (service ?? '') : linkedLine?.service;
  const selected =
    pipelines.find(
      (row) =>
        row.id === selectedId &&
        (requestedBusiness === undefined ||
          (row.business === requestedBusiness &&
            (requestedService === undefined || row.service === requestedService))),
    ) ??
    pipelines.find(
      (row) =>
        row.id === selectedId &&
        requestedBusiness !== undefined &&
        row.business === requestedBusiness,
    ) ??
    (selectedCompany && requestedBusiness === ''
      ? {
          ...selectedCompany,
          services: [],
          business: '',
          service: '',
          rowId: pipelineRowId(selectedCompany.id, ''),
          companyOpenCaseCount: selectedCompany.openCaseCount,
        }
      : undefined);

  return (
    <div className="crm-page">
      <FilterPanel
        onReset={() => {
          setDraft(empty);
          setFilters(empty);
          resetPage();
        }}
        onSearch={(event) => {
          event.preventDefault();
          if (draft.from && draft.to && draft.from > draft.to)
            return setNotice('최근 업데이트 시작일은 종료일보다 늦을 수 없습니다.');
          setFilters(draft);
          resetPage();
        }}
      >
        <Select
          label="진행 상태"
          width="standard"
          value={draft.status}
          options={[
            { value: 'open', label: '진행 중' },
            { value: 'closed', label: '마감' },
            allOption('전체 상태'),
          ]}
          onValueChange={(status) => setDraft({ ...draft, status })}
        />
        <Select
          label="분기"
          width="standard"
          value={draft.quarter}
          options={[allOption('전체 분기'), ...quarters.map((value) => ({ value, label: value }))]}
          onValueChange={(quarter) => setDraft({ ...draft, quarter })}
        />
        <Select
          label="분류"
          width="standard"
          value={draft.category}
          options={[allOption('전체 분류'), ...selectionOptions(settings.data, 'category')]}
          onValueChange={(category) => setDraft({ ...draft, category })}
        />
        <Select
          label="단계"
          width="standard"
          value={draft.stage}
          options={[allOption('전체 단계'), ...options(stageLabels, openPipelineStages)]}
          onValueChange={(stage) => setDraft({ ...draft, stage })}
        />
        <FilterBreak />
        <Select
          label="사업"
          width="large"
          desktopWidth="standard"
          value={draft.service}
          options={[allOption('전체 사업'), ...selectionOptions(settings.data, 'serviceType')]}
          onValueChange={(service) => setDraft({ ...draft, service })}
        />
        <Select
          label="담당자"
          width="standard"
          value={draft.owner}
          options={[allOption('전체 담당자'), ...ownerOptions(settings.data)]}
          onValueChange={(owner) => setDraft({ ...draft, owner })}
        />
        <Select
          label="미업데이트 기간"
          width="standard"
          value={draft.unchecked}
          options={[
            allOption('기간 전체'),
            { value: '7', label: '7일 이상' },
            { value: '14', label: '14일 이상' },
            { value: '30', label: '30일 이상' },
          ]}
          onValueChange={(unchecked) => setDraft({ ...draft, unchecked })}
        />
        <FilterDate
          label="최근 업데이트 시작일"
          leadingLabel="시작일"
          value={draft.from}
          onValueChange={(from) => setDraft({ ...draft, from })}
        />
        <FilterDate
          label="최근 업데이트 종료일"
          leadingLabel="종료일"
          value={draft.to}
          onValueChange={(to) => setDraft({ ...draft, to })}
        />
        <KeywordSearch
          label="업체명·서비스·내용"
          value={draft.keyword}
          onChange={(keyword) => setDraft({ ...draft, keyword })}
        />
      </FilterPanel>
      <div className="crm-split">
        <DataTable
          label="파이프라인"
          {...table}
          getRowId={(row) => row.rowId}
          selectionMode="none"
          activateOnClick
          onRowActivate={choose}
          isHighlightedRow={(row) => row.rowId === selected?.rowId}
          loading={companies.isPending}
          error={companies.isError ? errorMessage(companies.error) : undefined}
          onRetry={() => void companies.refetch()}
          emptyDescription="조건에 맞는 업체가 없습니다."
          toolbar={
            <ListToolbar title="조회 결과" count={sorted.length}>
              <Button variant="primary" onClick={() => setRegistering(true)}>
                등록
              </Button>
              <Button
                variant="danger"
                disabled={!selected?.business || removeLine.isPending}
                onClick={() => {
                  if (!selected) return;
                  const label = [selected.name, selected.business, selected.service]
                    .filter(Boolean)
                    .join(' · ');
                  if (
                    !window.confirm(
                      `'${label}' 파이프라인 줄을 삭제할까요? 같은 업체의 다른 줄은 그대로 남습니다.`,
                    )
                  )
                    return;
                  removeLine.mutate(selected, {
                    onSuccess: () => {
                      onSelect(undefined);
                      setNotice('파이프라인 줄을 삭제했습니다.');
                    },
                    onError: (failure) => setNotice(errorMessage(failure)),
                  });
                }}
              >
                삭제
              </Button>
              <Button onClick={exportRows} disabled={!sorted.length}>
                XLSX 내려받기
              </Button>
            </ListToolbar>
          }
        />
        <PipelinePanel
          key={selected?.rowId}
          company={selected}
          business={selected?.business}
          service={selected?.service}
          businesses={selectedCompany?.services ?? []}
          cases={(cases.data ?? []).filter(
            (row) =>
              row.companyId === selectedId &&
              selectedCompany &&
              caseLine(row, selectedCompany).business === selected?.business &&
              caseLine(row, selectedCompany).service === selected?.service,
          )}
          caseId={caseId}
          tab={panelTab}
          onTabChange={setPanelTab}
          loading={companies.isPending || (!!selectedId && cases.isPending)}
          error={
            companies.isError
              ? errorMessage(companies.error)
              : selectedId && cases.isError
                ? errorMessage(cases.error)
                : undefined
          }
          onRetry={() => {
            void companies.refetch();
            void cases.refetch();
          }}
          onSelectCase={(id) =>
            onSelect(selectedId, id, selected?.business, selected?.service || undefined)
          }
          onOpenCompany={(id) => {
            if (
              panelDirty &&
              !window.confirm('저장하지 않은 변경이 있습니다. 변경을 버리고 이동할까요?')
            )
              return;
            onOpenCompany(id);
          }}
          onNotice={setNotice}
          onDirtyChange={setPanelDirty}
        />
      </div>
      {registering && (
        <PipelineLineDialog
          companies={companies.data ?? []}
          settings={settings.data}
          initialCompanyId={selectedId}
          onClose={() => setRegistering(false)}
          onSaved={(company, business, service) => {
            onSelect(company.id, undefined, business, service);
            setNotice('파이프라인에 등록했습니다.');
          }}
        />
      )}
      {notice && <Toast message={notice} onClose={() => setNotice('')} />}
    </div>
  );
}
