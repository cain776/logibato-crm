import { compareCellText } from './table-model';
import { useState } from 'react';
import {
  Button,
  DataTable,
  Select,
  TextInput,
  type DataColumn,
  type RowSelectionState,
  type SortingState,
} from '..';
export type RecordListRow = {
  id: string;
  cells: string[];
  attention: boolean;
  description: string;
};
export type RecordListDefinition = {
  id: string;
  title: string;
  group: string;
  purpose: string;
  headers: string[];
  action: string;
  detail: string;
};

export function RecordListView({
  menu,
  data,
}: {
  menu: RecordListDefinition;
  data: readonly RecordListRow[];
}) {
  const [keyword, setKeyword] = useState('');
  const [attention, setAttention] = useState('all');
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [sorting, setSorting] = useState<SortingState>([]);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  // This view owns the complete local dataset, unlike a server-paged DataTable.
  const [previousData, setPreviousData] = useState(data);
  if (data !== previousData) {
    setPreviousData(data);
    const ids = new Set(data.map((row) => row.id));
    setSelection((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([id, selected]) => selected && ids.has(id)),
      ),
    );
  }
  const columns: DataColumn<RecordListRow>[] = menu.headers.map((title, index) => ({
    id: String(index),
    title,
    width: index === 0 ? 240 : 175,
    getText: (row) => row.cells[index] ?? '',
  }));
  const rows = data.filter(
    (row) =>
      row.cells.join(' ').toLowerCase().includes(keyword.trim().toLowerCase()) &&
      (attention !== 'attention' || row.attention),
  );
  const order = sorting[0];
  if (order)
    rows.sort(
      (a, b) =>
        compareCellText(a.cells[Number(order.id)] ?? '', b.cells[Number(order.id)] ?? '') *
        (order.desc ? -1 : 1),
    );
  const currentPage = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1));
  if (page !== currentPage) setPage(currentPage);
  function resetQuery() {
    setPage(0);
    setSelection({});
  }
  return (
    <div className="lb-order-view">
      <div className="workspace-filters">
        <TextInput
          label={`${menu.title} 검색`}
          placeholder="번호·상품·이름 검색"
          value={keyword}
          onChange={(event) => {
            setKeyword(event.target.value);
            resetQuery();
          }}
        />
        <Select
          label="검토 조건"
          value={attention}
          onValueChange={(value) => {
            setAttention(value);
            resetQuery();
          }}
          options={[
            { value: 'all', label: '전체 항목' },
            { value: 'attention', label: '검토 필요' },
          ]}
        />
        <Button
          onClick={() => {
            setKeyword('');
            setAttention('all');
            setSorting([]);
            resetQuery();
          }}
        >
          초기화
        </Button>
        <span className="workspace-filter-note">현재 센터·셀러 기준</span>
      </div>
      <DataTable
        label={`${menu.title} 목록`}
        rows={rows.slice(currentPage * pageSize, (currentPage + 1) * pageSize)}
        columns={columns}
        getRowId={(row) => row.id}
        selection={selection}
        onSelectionChange={setSelection}
        sorting={sorting}
        onSortingChange={(update) => {
          setSorting(update);
          resetQuery();
        }}
        pagination={{
          pageIndex: currentPage,
          pageSize,
          total: rows.length,
          onPageChange: setPage,
          onPageSizeChange: (size) => {
            setPageSize(size);
            resetQuery();
          },
        }}
        toolbar={
          <div className="workspace-toolbar">
            <strong>
              {menu.title} 목록 <span>{rows.length}건</span>
            </strong>
            {menu.action && (
              <Button variant="primary" disabled title="현재 사용할 수 없습니다.">
                {menu.action}
              </Button>
            )}
          </div>
        }
      />
    </div>
  );
}
