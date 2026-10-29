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
import { sheetColumns, sheetRow } from '../../entities/crm/pipeline-sheet';
import {
  caseLine,
  lineBusinesses,
  pipelineRowId,
  pipelineRows,
  type PipelineView,
} from '../../entities/crm/pipelines';
import { useCases, useCompanies, useSave, useSettings } from '../../entities/crm/queries';
import { PipelineLineDialog } from '../../features/pipeline/PipelineLineDialog';
import { useClientTable } from '../../entities/crm/table';
import { api, errorMessage } from '../../shared/api/client';
import { FilterDate } from '../../shared/form/FilterDate';
import { downloadExcel, today } from '../../shared/lib/files';
import { useMobile } from '../../shared/lib/media';
import { PipelineMobile } from './PipelineMobile';
import { PipelinePanel, type PipelineTab } from './PipelinePanel';
import {
  emptyPipelineFilters as empty,
  filterPipelines,
  companyFilterOptions,
  pipelineFilterOptions,
  withCategory,
} from './pipeline-list';
import { pipelineColumns } from './record-columns';
import { ListToolbar } from './SidePanel';
import './crm.css';

/**
 * 파이프라인임(기획 5.3 v0.7). 한 줄 = 업체 × 사업이며 기본 페이지는 200건임. 열 순서는 파이프라인 시트와 같음.
 * 기본 정렬은 분기(최신 먼저) → 담당자(Michael → Colin → 그 밖) → Creation Date(최신 먼저) → 확률(높은 순) → 업체명이며, 표 머리를 누르면 그 열로 다시 정렬함.
 * 행을 누르면 오른쪽 카드에 고객화 정보와 안건(이슈)을 보여줌. 선택 업체·안건은 URL이 소유함.
 * 휴대폰(600px 이하)에서는 같은 조건·순서를 분기별 카드 목록으로 보여주고 카드를 제자리에서 펼침(PipelineMobile).
 */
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
  const mobile = useMobile();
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
  const rows = useMemo(
    () => filterPipelines(pipelines, filters, now, settings.data),
    [pipelines, filters, now, settings.data],
  );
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

  const filterOptions = pipelineFilterOptions(settings.data, quarters, pipelines);
  const selectedCases = (cases.data ?? []).filter(
    (row) =>
      row.companyId === selectedId &&
      selectedCompany &&
      caseLine(row, selectedCompany).business === selected?.business &&
      caseLine(row, selectedCompany).service === selected?.service,
  );
  const selectCase = (id?: string) =>
    onSelect(selectedId, id, selected?.business, selected?.service || undefined);
  const openCompany = (id: string) => {
    if (panelDirty && !window.confirm('저장하지 않은 변경이 있습니다. 변경을 버리고 이동할까요?'))
      return;
    onOpenCompany(id);
  };

  // 휴대폰 안건 폼은 카드 안에 있으므로 선택 줄을 숨기는 조회만 확인함. 승인하면 선택도 닫아 반복 확인을 막음.
  function applyMobileFilters(next: typeof empty) {
    const keepsSelection = filterPipelines(pipelines, next, now, settings.data).some(
      (row) => row.rowId === selected?.rowId,
    );
    if (panelDirty && !keepsSelection) {
      if (!window.confirm('저장하지 않은 변경이 있습니다. 변경을 버리고 조회할까요?')) return;
      setPanelDirty(false);
      onSelect(undefined);
    }
    setFilters(next);
  }

  // 등록 창은 업체·설정을 불러온 뒤에만 엶(실패를 '업체 없음'으로 보이지 않게 함). 저장하면 새 줄로 옮기므로 수정 중이면 먼저 확인함.
  function openRegister() {
    if (!companies.data || !settings.data)
      return setNotice('업체·설정 정보를 불러오지 못해 등록할 수 없습니다. 다시 시도해주세요.');
    if (
      panelDirty &&
      !window.confirm('저장하지 않은 변경이 있습니다. 변경을 버리고 새 줄을 등록할까요?')
    )
      return;
    setRegistering(true);
  }

  function deleteLine(row: PipelineView) {
    const label = [row.name, row.business, row.service].filter(Boolean).join(' · ');
    if (
      !window.confirm(
        `'${label}' 파이프라인 줄을 삭제할까요? 같은 업체의 다른 줄은 그대로 남습니다.`,
      )
    )
      return;
    removeLine.mutate(row, {
      onSuccess: () => {
        onSelect(undefined);
        setNotice('파이프라인 줄을 삭제했습니다.');
      },
      onError: (failure) => setNotice(errorMessage(failure)),
    });
  }

  const overlays = (
    <>
      {registering && (
        <PipelineLineDialog
          companies={companies.data ?? []}
          settings={settings.data}
          initialCompanyId={selectedId}
          onClose={() => setRegistering(false)}
          onSaved={(company, business, service) => {
            setPanelDirty(false);
            onSelect(company.id, undefined, business, service);
            setNotice('파이프라인에 등록했습니다.');
          }}
        />
      )}
      {notice && <Toast message={notice} onClose={() => setNotice('')} />}
    </>
  );

  if (mobile)
    return (
      <>
        <PipelineMobile
          pipelines={pipelines}
          rows={rows}
          filters={filters}
          onFiltersChange={applyMobileFilters}
          filterOptions={filterOptions}
          settings={settings.data}
          loading={companies.isPending}
          error={companies.isError ? errorMessage(companies.error) : undefined}
          onRetry={() => void companies.refetch()}
          selected={selected}
          businesses={lineBusinesses(selectedCompany)}
          cases={selectedCases}
          casesLoading={!!selectedId && cases.isPending}
          casesError={selectedId && cases.isError ? errorMessage(cases.error) : undefined}
          onRetryCases={() => void cases.refetch()}
          caseId={caseId}
          tab={panelTab}
          onTabChange={setPanelTab}
          onToggle={(row) => {
            if (
              panelDirty &&
              !window.confirm('저장하지 않은 변경이 있습니다. 변경을 버리고 이동할까요?')
            )
              return;
            if (row.rowId === selected?.rowId) onSelect(undefined);
            else onSelect(row.id, undefined, row.business, row.service || undefined);
          }}
          onSelectCase={selectCase}
          onOpenCompany={openCompany}
          onRegister={openRegister}
          onDelete={deleteLine}
          deleting={removeLine.isPending}
          onNotice={setNotice}
          onDirtyChange={setPanelDirty}
        />
        {overlays}
      </>
    );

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
          options={filterOptions.status}
          onValueChange={(status) => setDraft({ ...draft, status })}
        />
        <Select
          label="분기"
          width="standard"
          value={draft.quarter}
          options={filterOptions.quarter}
          onValueChange={(quarter) => setDraft({ ...draft, quarter })}
        />
        <Select
          label="분류"
          width="standard"
          value={draft.category}
          options={filterOptions.category}
          onValueChange={(category) => setDraft(withCategory(draft, category, pipelines))}
        />
        <Select
          label="업체"
          width="standard"
          searchable
          value={draft.company}
          options={companyFilterOptions(pipelines, draft.category)}
          onValueChange={(company) => setDraft({ ...draft, company })}
        />
        <Select
          label="단계"
          width="standard"
          value={draft.stage}
          options={filterOptions.stage}
          onValueChange={(stage) => setDraft({ ...draft, stage })}
        />
        <FilterBreak />
        <Select
          label="사업"
          width="large"
          desktopWidth="standard"
          value={draft.service}
          options={filterOptions.service}
          onValueChange={(service) => setDraft({ ...draft, service })}
        />
        <Select
          label="담당자"
          width="standard"
          value={draft.owner}
          options={filterOptions.owner}
          onValueChange={(owner) => setDraft({ ...draft, owner })}
        />
        <Select
          label="미업데이트 기간"
          width="standard"
          value={draft.unchecked}
          options={filterOptions.unchecked}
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
              <Button variant="primary" onClick={openRegister}>
                등록
              </Button>
              <Button
                variant="danger"
                disabled={!selected?.business || removeLine.isPending}
                onClick={() => selected && deleteLine(selected)}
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
          businesses={lineBusinesses(selectedCompany)}
          cases={selectedCases}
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
          onSelectCase={selectCase}
          onOpenCompany={openCompany}
          onNotice={setNotice}
          onDirtyChange={setPanelDirty}
        />
      </div>
      {overlays}
    </div>
  );
}
