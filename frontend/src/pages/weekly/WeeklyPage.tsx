import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  DataTable,
  FilterPanel,
  Select,
  SegmentedControl,
  Tabs,
  Toast,
  type RowSelectionState,
} from '../../design-system';
import { isoWeek, ownerOptions, type CaseView } from '../../entities/crm/model';
import { useCases, useCompanies, useSettings } from '../../entities/crm/queries';
import { useClientTable } from '../../entities/crm/table';
import { CaseDialog } from '../../features/activities/CaseDialog';
import { ReportGenerate } from '../../features/weekly/ReportGenerate';
import { ReportImport } from '../../features/weekly/ReportImport';
import { errorMessage } from '../../shared/api/client';
import { today } from '../../shared/lib/files';
import { useMobile } from '../../shared/lib/media';
import { FilterDate } from '../../shared/form/FilterDate';
import { weeklyColumns } from './weekly-columns';
import { ListToolbar } from '../../shared/panel/SidePanel';
import {
  businessOptions,
  emptyCheckFilters,
  filterCheckRows,
  openCaseRows,
  useCaseActions,
} from './weekly-cases';
import { WeeklyMobile } from './WeeklyMobile';
import './weekly.css';

type Tab = 'today' | 'report';
type CheckView = 'company' | 'date';
type OpenCase = (companyId: string, caseId: string) => void;
const companyGroup = (row: CaseView) => JSON.stringify([row.companyId, row.business ?? '']);
const dateGroup = (row: CaseView) => row.nextActionAt ?? '';
const groupings = {
  company: { getKey: companyGroup, columnIds: ['companyName', 'business', 'companyStage'] },
  date: { getKey: dateGroup, columnIds: ['nextActionAt'] },
};
const checkViews = [
  { id: 'company', label: '업체별' },
  { id: 'date', label: '일자별' },
] as const;

/** 업체 점검임. 휴대폰(600px 이하)에서는 같은 조건·묶음을 카드 목록으로 보여줌(WeeklyMobile). */
export function WeeklyPage({
  tab,
  checkView,
  onCheckViewChange,
  week,
  onWeekChange,
  onOpenCase,
}: {
  tab: Tab;
  checkView: CheckView;
  onCheckViewChange: (view: CheckView) => void;
  week?: string;
  onWeekChange: (week: string) => void;
  onOpenCase: OpenCase;
}) {
  const mobile = useMobile();
  const current = week ?? isoWeek(today());
  const [notice, setNotice] = useState('');
  const toast = notice && <Toast message={notice} onClose={() => setNotice('')} />;
  if (mobile)
    return (
      <>
        <WeeklyMobile
          tab={tab}
          checkView={checkView}
          onCheckViewChange={onCheckViewChange}
          week={current}
          onWeekChange={onWeekChange}
          onOpenCase={onOpenCase}
          onNotice={setNotice}
        />
        {toast}
      </>
    );
  return (
    <div className="crm-page">
      {tab === 'today' && (
        <>
          <Tabs
            label="활동 점검 보기"
            idPrefix="check-view"
            panelId="check-view-panel"
            size="sm"
            items={checkViews}
            value={checkView}
            onChange={onCheckViewChange}
          />
          <ThisWeek key={checkView} view={checkView} onOpenCase={onOpenCase} onNotice={setNotice} />
        </>
      )}
      {tab === 'report' && (
        <Reports week={current} onWeekChange={onWeekChange} onNotice={setNotice} />
      )}
      {toast}
    </div>
  );
}

/**
 * 업체 점검의 안건 목록임(기획 5.5). 모든 미해결 안건을 업체 또는 다음 할 일의 기한으로 묶음.
 * 선택한 안건은 툴바에서 수정·삭제하며, 행을 두 번 누르면 파이프라인의 해당 안건을 엶.
 */
function ThisWeek({
  view,
  onOpenCase,
  onNotice,
}: {
  view: CheckView;
  onOpenCase: OpenCase;
  onNotice: (message: string) => void;
}) {
  const settings = useSettings();
  const companies = useCompanies();
  const cases = useCases();
  const [draft, setDraft] = useState(emptyCheckFilters);
  const [filters, setFilters] = useState(emptyCheckFilters);
  const [selection, setSelection] = useState<RowSelectionState>({});
  const tableRoot = useRef<HTMLDivElement>(null);
  const [revealRequest, setRevealRequest] = useState<{ id: string }>();
  const [dialog, setDialog] = useState<{ item?: CaseView; initialCompanyId?: string }>();
  const actions = useCaseActions(onNotice);
  const saving = actions.saving;
  const now = today();
  const columns = useMemo(() => {
    const byId = new Map((companies.data ?? []).map((company) => [company.id, company]));
    return weeklyColumns(settings.data, now, (id) => byId.get(id), view);
  }, [settings.data, now, companies.data, view]);
  const rows = useMemo(() => openCaseRows(cases.data ?? []), [cases.data]);
  const filtered = useMemo(() => filterCheckRows(rows, filters), [rows, filters]);
  const { table, sorted, revealRow } = useClientTable(
    filtered,
    columns,
    [{ id: view === 'date' ? 'nextActionAt' : 'companyName', desc: false }],
    {
      numbered: true,
      groupBy: groupings[view].getKey,
    },
  );
  const selected = rows.filter((row) => selection[row.id]);
  const item = selected.length === 1 ? selected[0] : undefined;
  const failure = cases.isError
    ? cases.error
    : companies.isError
      ? companies.error
      : settings.isError
        ? settings.error
        : undefined;
  const pending = cases.isPending || companies.isPending || settings.isPending;

  useEffect(() => {
    if (!revealRequest) return;
    if (!revealRow((row) => row.id === revealRequest.id)) return;
    const frame = requestAnimationFrame(() => {
      tableRoot.current
        ?.querySelector<HTMLTableRowElement>('tr[aria-selected="true"]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [revealRequest, sorted]);

  function loadExisting(existing: CaseView) {
    if (!rows.some((row) => row.id === existing.id)) {
      onNotice('이 활동은 현재 진행 중 목록에 없습니다. 최신 목록을 확인해주세요.');
      return;
    }
    setDraft(emptyCheckFilters);
    setFilters(emptyCheckFilters);
    setSelection({ [existing.id]: true });
    setRevealRequest({ id: existing.id });
    onNotice('기존 활동을 불러왔습니다.');
  }

  return (
    <>
      <FilterPanel
        onReset={() => {
          setDraft(emptyCheckFilters);
          setFilters(emptyCheckFilters);
          setSelection({});
          table.pagination && table.pagination.onPageChange(0);
        }}
        onSearch={(event) => {
          event.preventDefault();
          if (draft.from && draft.to && draft.from > draft.to)
            return onNotice('시작일은 종료일보다 늦을 수 없습니다.');
          setFilters(draft);
          setSelection({});
          setRevealRequest(undefined);
          table.pagination && table.pagination.onPageChange(0);
        }}
      >
        {view === 'date' && (
          <>
            <FilterDate
              label="조회 시작일"
              leadingLabel="시작일"
              value={draft.from}
              onValueChange={(from) => setDraft({ ...draft, from })}
            />
            <FilterDate
              label="조회 종료일"
              leadingLabel="종료일"
              value={draft.to}
              onValueChange={(to) => setDraft({ ...draft, to })}
            />
          </>
        )}
        <Select
          label="사업"
          width="large"
          desktopWidth="standard"
          value={draft.business}
          options={[{ value: '', label: '전체 사업' }, ...businessOptions(rows)]}
          onValueChange={(business) => setDraft({ ...draft, business })}
        />
        <Select
          label="담당자"
          width="standard"
          value={draft.owner}
          options={[{ value: '', label: '전체 담당자' }, ...ownerOptions(settings.data)]}
          onValueChange={(owner) => setDraft({ ...draft, owner })}
        />
      </FilterPanel>
      <div
        ref={tableRoot}
        id="check-view-panel"
        className="crm-weekly-table"
        role="tabpanel"
        aria-labelledby={`check-view-${view}`}
      >
        <DataTable
          label="활동 점검"
          {...table}
          getRowId={(row) => row.id}
          rowGrouping={groupings[view]}
          selection={selection}
          onSelectionChange={setSelection}
          isHighlightedRow={(row) => !!selection[row.id]}
          loading={pending}
          error={failure ? errorMessage(failure) : undefined}
          onRetry={() => {
            void cases.refetch();
            void companies.refetch();
            void settings.refetch();
          }}
          onRowActivate={(row) => onOpenCase(row.companyId, row.id)}
          emptyDescription="진행 중 활동이 없습니다. 등록 버튼으로 업체의 새 활동을 추가할 수 있습니다."
          toolbar={
            <ListToolbar title="진행 중 활동" count={sorted.length}>
              {selected.length > 0 && (
                <span className="crm-muted">
                  {`${selected.length}건 선택${selected.length > 1 ? ' · 수정·삭제·주간 점검은 1건만 선택해주세요.' : ''}`}
                </span>
              )}
              <Button
                variant="primary"
                disabled={pending || !!failure || saving}
                onClick={() => setDialog({ initialCompanyId: item?.companyId })}
              >
                등록
              </Button>
              <Button
                disabled={!item || pending || !!failure || saving}
                onClick={() => setDialog({ item })}
              >
                수정
              </Button>
              <Button
                variant="danger"
                disabled={!item || pending || !!failure || saving}
                onClick={() => item && actions.destroy(item, () => setSelection({}))}
              >
                삭제
              </Button>
              <Button
                disabled={!item || pending || !!failure || saving}
                aria-pressed={!!item?.weeklyCheck}
                onClick={() => item && void actions.toggleWeeklyCheck(item)}
              >
                {item?.weeklyCheck ? '주간 점검 해제' : '주간 점검 표시'}
              </Button>
            </ListToolbar>
          }
        />
      </div>
      {dialog && (
        <CaseDialog
          companies={companies.data ?? []}
          item={dialog.item}
          initialCompanyId={dialog.initialCompanyId}
          existingCases={rows}
          onLoadExisting={loadExisting}
          onClose={() => setDialog(undefined)}
          onNotice={onNotice}
        />
      )}
    </>
  );
}

function Reports({
  week,
  onWeekChange,
  onNotice,
}: {
  week: string;
  onWeekChange: (week: string) => void;
  onNotice: (message: string) => void;
}) {
  const [mode, setMode] = useState<'import' | 'generate'>('import');
  return (
    <div className="crm-week">
      <SegmentedControl
        label="주간 보고 작업"
        value={mode}
        options={[
          { value: 'import', label: '가져오기' },
          { value: 'generate', label: '보고서 생성' },
        ]}
        onValueChange={(value) => setMode(value as 'import' | 'generate')}
      />
      {mode === 'import' ? (
        <ReportImport
          week={week}
          onImported={(message, importedWeek) => {
            onNotice(message);
            onWeekChange(importedWeek);
            setMode('generate');
          }}
        />
      ) : (
        <ReportGenerate week={week} onWeekChange={onWeekChange} onNotice={onNotice} />
      )}
    </div>
  );
}
