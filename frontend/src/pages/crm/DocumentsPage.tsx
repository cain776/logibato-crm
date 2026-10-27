import { useMemo, useState } from 'react';
import { Button, DataTable, FilterPanel, KeywordSearch, Select, Toast } from '../../design-system';
import { selectionOptions, type DocumentView } from '../../entities/crm/model';
import { useCompanies, useDocuments, useSave, useSettings } from '../../entities/crm/queries';
import { matchesKeyword, useClientTable } from '../../entities/crm/table';
import { DocumentEditor } from '../../features/documents/DocumentEditor';
import { api, errorMessage } from '../../shared/api/client';
import { documentColumns, documentMenu } from './record-columns';
import { ListToolbar } from './SidePanel';

const COMMON = '__common';
const empty = { type: '', company: '', keyword: '' };

/** 전체 자료 목록임. 업체 상세의 자료 탭은 같은 자료를 업체 조건으로 보여줌. */
export function DocumentsPage({ onOpenCompany }: { onOpenCompany: (id: string) => void }) {
  const settings = useSettings();
  const companies = useCompanies();
  const documents = useDocuments();
  const [draft, setDraft] = useState(empty);
  const [filters, setFilters] = useState(empty);
  const [editing, setEditing] = useState<{ item?: DocumentView }>();
  const [notice, setNotice] = useState('');
  const remove = useSave((row: DocumentView) =>
    api('DELETE', `/documents/${encodeURIComponent(row.id)}`, { updatedAt: row.updatedAt }),
  );
  const columns = useMemo(() => documentColumns(settings.data, true), [settings.data]);
  const rows = useMemo(
    () =>
      (documents.data ?? []).filter(
        (row) =>
          (!filters.type || row.type === filters.type) &&
          (!filters.company ||
            (filters.company === COMMON ? !row.companyId : row.companyId === filters.company)) &&
          matchesKeyword(filters.keyword, [
            row.title,
            row.companyName,
            row.caseTitle,
            row.fileName,
            row.memo,
          ]),
      ),
    [documents.data, filters],
  );
  const { table, sorted, resetPage } = useClientTable(
    rows,
    columns,
    [{ id: 'createdAt', desc: true }],
    {
      numbered: true,
    },
  );

  function destroy(row: DocumentView) {
    if (!window.confirm(`'${row.title}' 자료를 삭제할까요? 업로드한 파일도 함께 삭제됩니다.`))
      return;
    remove.mutate(row, {
      onSuccess: () => setNotice('자료를 삭제했습니다.'),
      onError: (failure) => setNotice(errorMessage(failure)),
    });
  }

  return (
    <div className="crm-page">
      <FilterPanel
        onReset={() => {
          setDraft(empty);
          setFilters(empty);
        }}
        onSearch={(event) => {
          event.preventDefault();
          setFilters(draft);
          resetPage();
        }}
      >
        <Select
          label="자료 유형"
          width="standard"
          value={draft.type}
          options={[
            { value: '', label: '전체 유형' },
            ...selectionOptions(settings.data, 'documentType'),
          ]}
          onValueChange={(type) => setDraft({ ...draft, type })}
        />
        <Select
          label="업체"
          width="large"
          desktopWidth="standard"
          searchable
          value={draft.company}
          options={[
            { value: '', label: '전체 업체' },
            { value: COMMON, label: '공용 자료만' },
            ...(companies.data ?? []).map((company) => ({
              value: company.id,
              label: company.name,
            })),
          ]}
          onValueChange={(company) => setDraft({ ...draft, company })}
        />
        <KeywordSearch
          label="제목·업체·파일명"
          value={draft.keyword}
          onChange={(keyword) => setDraft({ ...draft, keyword })}
        />
      </FilterPanel>
      <DataTable
        label="자료 목록"
        {...table}
        getRowId={(row) => row.id}
        selectionMode="none"
        loading={documents.isPending}
        error={documents.isError ? errorMessage(documents.error) : undefined}
        onRetry={() => void documents.refetch()}
        onRowActivate={(item) => setEditing({ item })}
        contextMenu={(row) => [
          ...documentMenu(row, (item) => setEditing({ item }), destroy),
          ...(row.companyId
            ? [
                {
                  id: 'company',
                  label: '업체 정보 열기',
                  separatorBefore: true,
                  onSelect: () => onOpenCompany(row.companyId!),
                },
              ]
            : []),
        ]}
        emptyDescription="조건에 맞는 자료가 없습니다."
        toolbar={
          <ListToolbar title="자료" count={sorted.length}>
            <span className="crm-muted">두 번 누르면 정보 수정, 오른쪽 클릭으로 내려받기·삭제</span>
            <Button variant="primary" onClick={() => setEditing({})}>
              자료 등록
            </Button>
          </ListToolbar>
        }
      />
      {editing && <DocumentEditor item={editing.item} onClose={() => setEditing(undefined)} />}
      {notice && <Toast message={notice} onClose={() => setNotice('')} />}
    </div>
  );
}
