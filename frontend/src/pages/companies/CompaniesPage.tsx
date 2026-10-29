import { useMemo, useState } from 'react';
import { Button, DataTable, FilterPanel, KeywordSearch, Select, Toast } from '../../design-system';
import {
  selectionOptions,
  options,
  ownerOptions,
  statusLabels,
  type CompanyView,
} from '../../entities/crm/model';
import { useCompanies, useCompanyDetail, useSave, useSettings } from '../../entities/crm/queries';
import { matchesKeyword, useClientTable } from '../../entities/crm/table';
import { CompanyDialog } from '../../features/companies/CompanyForm';
import { api, errorMessage } from '../../shared/api/client';
import { downloadExcel } from '../../shared/lib/files';
import { useMobile } from '../../shared/lib/media';
import { CompaniesMobile } from './CompaniesMobile';
import { CompanyPanel } from './CompanyPanel';
import { companyColumns } from './company-columns';
import { ListToolbar } from '../../shared/panel/SidePanel';

const empty = { keyword: '', category: '', status: '', service: '', owner: '' };
const allOption = (label: string) => ({ value: '', label });
const matchesFilters = (row: CompanyView, filters: typeof empty) =>
  matchesKeyword(filters.keyword, [
    row.name,
    ...row.aliases,
    row.referrer,
    ...row.contacts.map((contact) => contact.name),
  ]) &&
  (!filters.category || row.category === filters.category) &&
  (!filters.status || row.status === filters.status) &&
  (!filters.service || row.services.includes(filters.service)) &&
  (!filters.owner || row.ownerId === filters.owner);

/**
 * 업체 정보(기준 정보)임. 업체 기본 정보를 등록·수정·삭제하고 보는 화면임.
 * 등록·삭제는 목록 툴바, 수정은 오른쪽 카드 제목줄에서 함. 안건·자료는 영업 관리 메뉴에서 다룸.
 * 휴대폰(600px 이하)에서는 업체명순 카드 목록으로 보여주고 카드를 제자리에서 펼침(CompaniesMobile).
 */
export function CompaniesPage({
  selectedId,
  onSelect,
  onOpenPipeline,
}: {
  selectedId?: string;
  onSelect: (id?: string) => void;
  onOpenPipeline: (id: string) => void;
}) {
  const mobile = useMobile();
  const settings = useSettings();
  const companies = useCompanies();
  const selected = useCompanyDetail(selectedId);
  const [draft, setDraft] = useState(empty);
  const [filters, setFilters] = useState(empty);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');
  const [panelDirty, setPanelDirty] = useState(false);
  // 설정(분류·사업·담당자)을 못 불러오면 선택지가 빈 칸이 되므로 목록과 함께 오류로 보이고 등록을 막음.
  const listFailure = companies.error ?? settings.error ?? undefined;
  const openCreate = () =>
    settings.data
      ? setCreating(true)
      : setNotice('설정 정보를 불러오지 못해 등록할 수 없습니다. 다시 시도해주세요.');
  const remove = useSave((company: { id: string; updatedAt: string }) =>
    api('DELETE', `/companies/${encodeURIComponent(company.id)}`, { updatedAt: company.updatedAt }),
  );

  // 오른쪽 카드에서 고치던 내용이 있으면 다른 업체로 옮기기 전에 확인함.
  function choose(id?: string) {
    if (id === selectedId) return;
    if (panelDirty && !window.confirm('저장하지 않은 변경이 있습니다. 변경을 버리고 이동할까요?'))
      return;
    onSelect(id);
  }

  // 종료한 업체는 상태로 관리함. 활동이 없는(잘못 등록한) 업체만 지우며 최종 판정은 서버가 함.
  function destroy() {
    if (!selected.data) return;
    const { company, cases } = selected.data;
    if (cases.length)
      return setNotice('활동이 있는 업체는 삭제할 수 없습니다. 상태를 종료로 바꿔 관리해주세요.');
    if (!window.confirm(`'${company.name}' 업체를 삭제할까요? 삭제한 업체는 되돌릴 수 없습니다.`))
      return;
    remove.mutate(company, {
      onSuccess: () => {
        setPanelDirty(false);
        onSelect(undefined);
        setNotice('업체를 삭제했습니다.');
      },
      onError: (failure) => setNotice(errorMessage(failure)),
    });
  }

  const columns = useMemo(() => companyColumns(settings.data), [settings.data]);
  // 기본 순서: 등록일 최신순, 같은 날은 업체명 가나다순. 업체명으로 먼저 늘어놓고 등록일(날짜)로 안정 정렬함.
  const rows = useMemo(
    () =>
      (companies.data ?? [])
        .filter((row) => matchesFilters(row, filters))
        .sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    [companies.data, filters],
  );
  const { table, sorted, resetPage } = useClientTable(
    rows,
    columns,
    [{ id: 'createdAt', desc: true }],
    {
      numbered: true,
    },
  );

  function exportRows() {
    void downloadExcel(
      '관리 업체 정보',
      columns.map((col) => ({ title: col.title, width: col.width })),
      sorted.map((row) => columns.map((col) => col.getText(row))),
    ).catch((failure) => setNotice(errorMessage(failure)));
  }

  const filterOptions = {
    category: [allOption('전체 분류'), ...selectionOptions(settings.data, 'category')],
    status: [allOption('전체 상태'), ...options(statusLabels)],
    service: [allOption('전체 사업'), ...selectionOptions(settings.data, 'serviceType')],
    owner: [allOption('전체 담당자'), ...ownerOptions(settings.data)],
  };
  const dialog = creating && (
    <CompanyDialog
      onClose={() => setCreating(false)}
      onSaved={(id) => {
        setCreating(false);
        choose(id);
        setNotice('업체를 등록했습니다.');
      }}
    />
  );
  const toast = notice && <Toast message={notice} onClose={() => setNotice('')} />;

  // 휴대폰은 필터에서 빠진 카드가 해제됨. 편집 카드가 사라질 때만 확인하고 승인한 변경은 한 번에 버림.
  function applyMobileFilters(next: typeof empty) {
    const company = companies.data?.find((row) => row.id === selectedId);
    if (panelDirty && (!company || !matchesFilters(company, next))) {
      if (!window.confirm('저장하지 않은 변경이 있습니다. 변경을 버리고 조회할까요?')) return;
      setPanelDirty(false);
      onSelect(undefined);
    }
    setFilters(next);
  }

  if (mobile)
    return (
      <>
        <CompaniesMobile
          rows={sorted}
          filters={filters}
          onFiltersChange={applyMobileFilters}
          filterOptions={filterOptions}
          settings={settings.data}
          loading={companies.isPending}
          error={listFailure ? errorMessage(listFailure) : undefined}
          onRetry={() => {
            void companies.refetch();
            void settings.refetch();
          }}
          selectedId={selectedId}
          onToggle={(id) => {
            if (
              panelDirty &&
              !window.confirm('저장하지 않은 변경이 있습니다. 변경을 버리고 이동할까요?')
            )
              return;
            onSelect(id === selectedId ? undefined : id);
          }}
          onCreate={openCreate}
          onOpenPipeline={(id) => {
            if (
              panelDirty &&
              !window.confirm('저장하지 않은 변경이 있습니다. 변경을 버리고 이동할까요?')
            )
              return;
            onOpenPipeline(id);
          }}
          onDelete={destroy}
          deleting={remove.isPending}
          onNotice={setNotice}
          onDirtyChange={setPanelDirty}
        />
        {dialog}
        {toast}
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
          setFilters(draft);
          resetPage();
        }}
      >
        <Select
          label="분류"
          width="standard"
          value={draft.category}
          options={filterOptions.category}
          onValueChange={(category) => setDraft({ ...draft, category })}
        />
        <Select
          label="상태"
          width="standard"
          value={draft.status}
          options={filterOptions.status}
          onValueChange={(status) => setDraft({ ...draft, status })}
        />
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
        <KeywordSearch
          label="업체명·브랜드·상대 담당자"
          value={draft.keyword}
          onChange={(keyword) => setDraft({ ...draft, keyword })}
        />
      </FilterPanel>
      <div className="crm-split crm-split--wide-panel">
        <DataTable
          label="업체 목록"
          {...table}
          getRowId={(row) => row.id}
          selectionMode="none"
          activateOnClick
          onRowActivate={(row) => choose(row.id)}
          isHighlightedRow={(row) => row.id === selectedId}
          loading={companies.isPending}
          error={listFailure ? errorMessage(listFailure) : undefined}
          onRetry={() => {
            void companies.refetch();
            void settings.refetch();
          }}
          emptyDescription="조건에 맞는 업체가 없습니다."
          toolbar={
            <ListToolbar title="조회 결과" count={sorted.length}>
              <Button variant="primary" onClick={openCreate}>
                업체 등록
              </Button>
              <Button
                variant="danger"
                disabled={!selected.data || remove.isPending}
                onClick={destroy}
              >
                삭제
              </Button>
              <Button onClick={exportRows} disabled={!sorted.length}>
                XLSX 내려받기
              </Button>
            </ListToolbar>
          }
        />
        <CompanyPanel
          key={selectedId}
          companyId={selectedId}
          onNotice={setNotice}
          onDirtyChange={setPanelDirty}
        />
      </div>
      {dialog}
      {toast}
    </div>
  );
}
