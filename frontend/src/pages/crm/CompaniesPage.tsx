import { useMemo, useState } from 'react';
import { Button, DataTable, FilterPanel, KeywordSearch, Select, Toast } from '../../design-system';
import { selectionOptions, options, ownerOptions, statusLabels } from '../../entities/crm/model';
import { useCompanies, useCompanyDetail, useSave, useSettings } from '../../entities/crm/queries';
import { matchesKeyword, useClientTable } from '../../entities/crm/table';
import { CompanyDialog } from '../../features/companies/CompanyForm';
import { api, errorMessage } from '../../shared/api/client';
import { downloadExcel } from '../../shared/lib/files';
import { CompanyPanel } from './CompanyPanel';
import { companyColumns } from './record-columns';
import { ListToolbar } from './SidePanel';
import './crm.css';

const empty = { keyword: '', category: '', status: '', service: '', owner: '' };
const allOption = (label: string) => ({ value: '', label });

/**
 * 업체 정보(기준 정보)임. 업체 기본 정보를 등록·수정·삭제하고 보는 화면임.
 * 등록·삭제는 목록 툴바, 수정은 오른쪽 카드 제목줄에서 함. 안건·자료는 영업 관리 메뉴에서 다룸.
 */
export function CompaniesPage({
  selectedId,
  onSelect,
}: {
  selectedId?: string;
  onSelect: (id?: string) => void;
}) {
  const settings = useSettings();
  const companies = useCompanies();
  const selected = useCompanyDetail(selectedId);
  const [draft, setDraft] = useState(empty);
  const [filters, setFilters] = useState(empty);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');
  const [panelDirty, setPanelDirty] = useState(false);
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

  // 종료한 업체는 상태로 관리함. 안건·자료가 없는(잘못 등록한) 업체만 지우며 최종 판정은 서버가 함.
  function destroy() {
    if (!selected.data) return;
    const { company, cases, documents } = selected.data;
    if (cases.length || documents.length)
      return setNotice(
        '안건·자료가 있는 업체는 삭제할 수 없습니다. 상태를 종료로 바꿔 관리해주세요.',
      );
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
  const rows = useMemo(
    () =>
      (companies.data ?? []).filter(
        (row) =>
          matchesKeyword(filters.keyword, [
            row.name,
            ...row.aliases,
            row.referrer,
            ...row.contacts.map((c) => c.name),
          ]) &&
          (!filters.category || row.category === filters.category) &&
          (!filters.status || row.status === filters.status) &&
          (!filters.service || row.services.includes(filters.service)) &&
          (!filters.owner || row.ownerId === filters.owner),
      ),
    [companies.data, filters],
  );
  const { table, sorted, resetPage } = useClientTable(
    rows,
    columns,
    [{ id: 'name', desc: false }],
    {
      numbered: true,
    },
  );

  function exportRows() {
    void downloadExcel(
      '업체정보',
      columns.map((col) => ({ title: col.title, width: col.width })),
      sorted.map((row) => columns.map((col) => col.getText(row))),
    ).catch((failure) => setNotice(errorMessage(failure)));
  }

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
          options={[allOption('전체 분류'), ...selectionOptions(settings.data, 'category')]}
          onValueChange={(category) => setDraft({ ...draft, category })}
        />
        <Select
          label="상태"
          width="standard"
          value={draft.status}
          options={[allOption('전체 상태'), ...options(statusLabels)]}
          onValueChange={(status) => setDraft({ ...draft, status })}
        />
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
        <KeywordSearch
          label="업체명·별칭·상대 담당자"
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
          error={companies.isError ? errorMessage(companies.error) : undefined}
          onRetry={() => void companies.refetch()}
          emptyDescription="조건에 맞는 업체가 없습니다."
          toolbar={
            <ListToolbar title="조회 결과" count={sorted.length}>
              <Button variant="primary" onClick={() => setCreating(true)}>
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
      {creating && (
        <CompanyDialog
          onClose={() => setCreating(false)}
          onSaved={(id) => {
            setCreating(false);
            choose(id);
            setNotice('업체를 등록했습니다.');
          }}
        />
      )}
      {notice && <Toast message={notice} onClose={() => setNotice('')} />}
    </div>
  );
}
