import { useMemo, useState } from 'react';
import { Button, DataTable, FilterPanel, KeywordSearch, Select, Toast } from '../../design-system';
import {
  caseStatusLabels,
  options,
  ownerOptions,
  selectionOptions,
} from '../../entities/crm/model';
import { lineBusinesses } from '../../entities/crm/pipelines';
import { useCases, useCompanies, useSettings } from '../../entities/crm/queries';
import { matchesKeyword, useClientTable } from '../../entities/crm/table';
import { CaseDialog } from '../../features/activities/CaseDialog';
import { CaseForm } from '../../features/activities/CaseForm';
import { errorMessage } from '../../shared/api/client';
import { FilterDate } from '../../shared/form/FilterDate';
import { downloadExcel, today } from '../../shared/lib/files';
import { useMobile } from '../../shared/lib/media';
import { ActivitiesMobile } from './ActivitiesMobile';
import { ActivitySchedule } from './ActivitySchedule';
import { activityColumns } from './activity-columns';
import { ListToolbar, SidePanel, SidePanelState } from '../../shared/panel/SidePanel';
import './activities.css';

type OpenCase = (companyId: string, caseId: string) => void;
const empty = { from: '', to: '', type: '', status: '', owner: '', keyword: '' };
const allOption = (label: string) => ({ value: '', label });

/**
 * 활동·일정 메뉴임(기획 11.3 2-B). 헤더 탭은 활동 기록(전체 활동 목록·등록) · 업무 일정(다음 연락일 달력)임.
 * 휴대폰(600px 이하)에서는 카드 목록·날짜별 목록으로 보여줌(ActivitiesMobile).
 */
export function ActivitiesPage({
  tab,
  onOpenCase,
}: {
  tab: 'log' | 'schedule';
  onOpenCase: OpenCase;
}) {
  const mobile = useMobile();
  const [notice, setNotice] = useState('');
  const toast = notice && <Toast message={notice} onClose={() => setNotice('')} />;
  if (mobile)
    return (
      <>
        <ActivitiesMobile tab={tab} onOpenCase={onOpenCase} onNotice={setNotice} />
        {toast}
      </>
    );
  return (
    <div className="crm-page">
      {tab === 'schedule' ? (
        <ActivitySchedule onOpenCase={onOpenCase} onNotice={setNotice} />
      ) : (
        <ActivityLog onOpenCase={onOpenCase} onNotice={setNotice} />
      )}
      {toast}
    </div>
  );
}

/**
 * 활동 기록 탭임. 모든 업체의 활동을 시작일 최신순으로 보고, 행을 누르면 오른쪽 카드에서 바로 고침(CaseForm).
 * 등록은 업체를 고르는 기존 활동 등록 창(CaseDialog)을 씀. 저장은 updatedAt으로 먼저 변경을 409로 막음.
 */
function ActivityLog({
  onOpenCase,
  onNotice,
}: {
  onOpenCase: OpenCase;
  onNotice: (message: string) => void;
}) {
  const settings = useSettings();
  const companies = useCompanies();
  const cases = useCases();
  const [draft, setDraft] = useState(empty);
  const [filters, setFilters] = useState(empty);
  const [selectedId, setSelectedId] = useState<string>();
  const [dirty, setDirty] = useState(false);
  const [registering, setRegistering] = useState(false);
  const now = today();

  const columns = useMemo(() => activityColumns(settings.data, now), [settings.data, now]);
  const rows = useMemo(
    () =>
      (cases.data ?? [])
        .filter(
          (row) =>
            matchesKeyword(filters.keyword, [
              row.companyName,
              row.title,
              row.content,
              row.nextAction,
            ]) &&
            (!filters.type || row.type === filters.type) &&
            (!filters.status || row.status === filters.status) &&
            (!filters.owner || row.ownerId === filters.owner) &&
            (!filters.from || (!!row.startedAt && row.startedAt >= filters.from)) &&
            (!filters.to || (!!row.startedAt && row.startedAt <= filters.to)),
        )
        .sort(
          (a, b) =>
            (b.startedAt ?? '').localeCompare(a.startedAt ?? '') ||
            b.updatedAt.localeCompare(a.updatedAt),
        ),
    [cases.data, filters],
  );
  const { table, sorted, resetPage } = useClientTable(rows, columns, [], { numbered: true });
  const selected = cases.data?.find((row) => row.id === selectedId);
  const company = companies.data?.find((row) => row.id === selected?.companyId);
  const failure = cases.error ?? companies.error ?? undefined;

  /** 고치던 활동이 있으면 다른 행으로 옮기기 전에 확인함. */
  function choose(id?: string) {
    if (id === selectedId) return;
    if (dirty && !window.confirm('저장하지 않은 변경이 있습니다. 변경을 버리고 이동할까요?'))
      return;
    setDirty(false);
    setSelectedId(id);
  }

  function exportRows() {
    void downloadExcel(
      '활동기록',
      columns.map((col) => ({ title: col.title, width: col.width })),
      sorted.map((row) => columns.map((col) => col.getText(row))),
    ).catch((error) => onNotice(errorMessage(error)));
  }

  return (
    <>
      <FilterPanel
        onReset={() => {
          setDraft(empty);
          setFilters(empty);
          resetPage();
        }}
        onSearch={(event) => {
          event.preventDefault();
          if (draft.from && draft.to && draft.from > draft.to)
            return onNotice('시작일은 종료일보다 늦을 수 없습니다.');
          setFilters(draft);
          resetPage();
        }}
      >
        <FilterDate
          label="기간 시작일"
          leadingLabel="시작일"
          value={draft.from}
          onValueChange={(from) => setDraft({ ...draft, from })}
        />
        <FilterDate
          label="기간 종료일"
          leadingLabel="종료일"
          value={draft.to}
          onValueChange={(to) => setDraft({ ...draft, to })}
        />
        <Select
          label="유형"
          width="standard"
          value={draft.type}
          options={[allOption('전체 유형'), ...selectionOptions(settings.data, 'activityType')]}
          onValueChange={(type) => setDraft({ ...draft, type })}
        />
        <Select
          label="상태"
          width="standard"
          value={draft.status}
          options={[allOption('전체 상태'), ...options(caseStatusLabels)]}
          onValueChange={(status) => setDraft({ ...draft, status })}
        />
        <Select
          label="담당자"
          width="standard"
          value={draft.owner}
          options={[allOption('전체 담당자'), ...ownerOptions(settings.data)]}
          onValueChange={(owner) => setDraft({ ...draft, owner })}
        />
        <KeywordSearch
          label="업체명·제목·내용"
          value={draft.keyword}
          onChange={(keyword) => setDraft({ ...draft, keyword })}
        />
      </FilterPanel>
      <div className="crm-split">
        <DataTable
          label="활동 기록"
          {...table}
          getRowId={(row) => row.id}
          selectionMode="none"
          activateOnClick
          onRowActivate={(row) => choose(row.id)}
          isHighlightedRow={(row) => row.id === selectedId}
          loading={cases.isPending || companies.isPending}
          error={failure ? errorMessage(failure) : undefined}
          onRetry={() => {
            void cases.refetch();
            void companies.refetch();
          }}
          emptyDescription="조건에 맞는 활동이 없습니다."
          toolbar={
            <ListToolbar title="활동 기록" count={sorted.length}>
              <Button
                variant="primary"
                disabled={!companies.data}
                onClick={() => setRegistering(true)}
              >
                등록
              </Button>
              <Button onClick={exportRows} disabled={!sorted.length}>
                XLSX 내려받기
              </Button>
            </ListToolbar>
          }
        />
        {selected && company ? (
          <SidePanel
            label="활동 수정"
            title="활동 수정"
            heading={[selected.companyName, selected.business].filter(Boolean).join(' · ')}
            actions={
              <Button variant="link" onClick={() => onOpenCase(selected.companyId, selected.id)}>
                파이프라인에서 보기
              </Button>
            }
          >
            {/* 활동이 바뀔 때만 칸을 새로 엶. 다시 조회로 updatedAt이 바뀌어도 입력 중인 내용과 409 안내를 지킴. */}
            <CaseForm
              key={selected.id}
              companyId={selected.companyId}
              businesses={lineBusinesses(company)}
              owners={company.businessPipelines}
              item={selected}
              viewFirst
              onDone={() => {
                setDirty(false);
                setSelectedId(undefined);
              }}
              onNotice={onNotice}
              onDirtyChange={setDirty}
            />
          </SidePanel>
        ) : (
          <SidePanelState
            label="활동 수정"
            message="목록에서 활동을 선택해주세요."
            description="행을 누르면 이곳에서 바로 고칩니다. 새 활동은 표의 등록 버튼으로 남깁니다."
          />
        )}
      </div>
      {registering && (
        <CaseDialog
          companies={companies.data ?? []}
          onClose={() => setRegistering(false)}
          onNotice={onNotice}
        />
      )}
    </>
  );
}
