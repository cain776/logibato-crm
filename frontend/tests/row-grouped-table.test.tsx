import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DataTable } from '../src/design-system/components/DataTable';
import type { DataColumn, RowSelectionState, SortingState } from '../src/design-system/components/table-model';

// 이 검증은 Canvas 대역 대신 실제 opt-in DOM 표와 public 분기를 사용함.
vi.unmock('../src/design-system/components/DataTable');

type Row = { id: string; companyId: string; name: string; title: string };
const rows: Row[] = [
  { id: 'a-1', companyId: 'a', name: '같은 업체명', title: '안건 1' },
  { id: 'a-2', companyId: 'a', name: '같은 업체명', title: '안건 2' },
  { id: 'b-1', companyId: 'b', name: '같은 업체명', title: '안건 3' },
];
const columns: DataColumn<Row>[] = [
  { id: 'name', title: '업체', width: 180, getText: (row) => row.name },
  { id: 'title', title: '안건', width: 240, getText: (row) => row.title },
];

function Harness({ onOpen, onSort = () => {}, pageSize = 3, data = rows }: {
  onOpen: (row: Row) => void;
  onSort?: (value: SortingState) => void;
  pageSize?: number;
  data?: Row[];
}) {
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [sorting, setSorting] = useState<SortingState>([]);
  const [page, setPage] = useState(0);
  // 호출부는 그룹을 유지하며 정렬하고 페이지를 자름. 공통 표는 받은 페이지 안에서만 병합함.
  const ordered = [...data].sort((left, right) => left.companyId.localeCompare(right.companyId) ||
    left.title.localeCompare(right.title) * (sorting[0]?.desc ? -1 : 1));
  return <>
    <DataTable label="점검 목록" rows={ordered.slice(page * pageSize, (page + 1) * pageSize)} columns={columns}
      getRowId={(row) => row.id} rowGrouping={{ getKey: (row) => row.companyId, columnIds: ['name'] }}
      selection={selection} onSelectionChange={setSelection} sorting={sorting}
      onSortingChange={(update) => {
        const next = typeof update === 'function' ? update(sorting) : update;
        setSorting(next); onSort(next);
      }}
      onRowActivate={onOpen} isHighlightedRow={(row) => row.id === 'a-2'}
      pagination={{ pageIndex: page, pageSize, total: ordered.length, onPageChange: setPage, onPageSizeChange: () => {} }} />
    <output aria-label="선택 ID">{Object.keys(selection).filter((id) => selection[id]).join(',')}</output>
  </>;
}

describe('세로 병합 목록', () => {
  it('업체 셀을 합쳐도 두 번째 안건의 열기·체크·강조를 유지함', async () => {
    const onOpen = vi.fn();
    render(<Harness onOpen={onOpen} />);
    const second = (await screen.findByText('안건 2')).closest('tr')!;
    expect(screen.getAllByText('같은 업체명')[0]).toHaveAttribute('rowspan', '2');
    fireEvent.doubleClick(screen.getAllByText('같은 업체명')[0]);
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.doubleClick(second);
    expect(onOpen).toHaveBeenLastCalledWith(rows[1]);
    fireEvent.keyDown(second, { key: 'Enter' });
    expect(onOpen).toHaveBeenCalledTimes(2);
    fireEvent.click(within(second).getByRole('checkbox'));
    expect(screen.getByLabelText('선택 ID')).toHaveTextContent('a-2');
    expect(second).toHaveAttribute('data-highlighted', 'true');
  });

  it('업체 표시명이 같아도 다른 식별자끼리는 합치지 않음', async () => {
    render(<Harness onOpen={() => {}} />);
    const labels = await screen.findAllByText('같은 업체명');
    expect(labels).toHaveLength(2);
    expect(labels[0]).toHaveAttribute('rowspan', '2');
    expect(labels[1]).toHaveAttribute('rowspan', '1');
  });

  it('정렬을 위임하고 다음 페이지에서 연속 그룹의 병합 범위를 다시 계산함', async () => {
    const data = [...rows.slice(0, 2), { id: 'a-3', companyId: 'a', name: '같은 업체명', title: '안건 4' }, rows[2]];
    const onSort = vi.fn();
    render(<Harness onOpen={() => {}} onSort={onSort} pageSize={2} data={data} />);
    await screen.findByText('안건 2');
    fireEvent.click(screen.getByRole('button', { name: '안건' }));
    expect(onSort).toHaveBeenLastCalledWith([{ id: 'title', desc: false }]);
    fireEvent.click(screen.getByRole('button', { name: '안건' }));
    expect(onSort).toHaveBeenLastCalledWith([{ id: 'title', desc: true }]);
    fireEvent.click(screen.getByRole('button', { name: '다음 페이지' }));
    expect(screen.getByText('안건 1')).toBeInTheDocument();
    expect(screen.getAllByText('같은 업체명')).toHaveLength(2);
    for (const cell of screen.getAllByText('같은 업체명')) expect(cell).toHaveAttribute('rowspan', '1');
  });

  it('위아래 정렬 버튼은 방향을 명시하고 반복 클릭해도 같은 방향을 유지함', async () => {
    const onSort = vi.fn();
    render(<Harness onOpen={() => {}} onSort={onSort} />);
    const ascending = await screen.findByRole('button', { name: '안건 오름차순' });
    const descending = screen.getByRole('button', { name: '안건 내림차순' });
    fireEvent.click(descending);
    expect(onSort).toHaveBeenLastCalledWith([{ id: 'title', desc: true }]);
    expect(descending).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('columnheader', { name: /안건/ })).toHaveAttribute('aria-sort', 'descending');
    fireEvent.click(descending);
    expect(onSort).toHaveBeenLastCalledWith([{ id: 'title', desc: true }]);
    expect(onSort).toHaveBeenCalledTimes(1);
    fireEvent.click(ascending);
    expect(onSort).toHaveBeenLastCalledWith([{ id: 'title', desc: false }]);
    expect(ascending).toHaveAttribute('aria-pressed', 'true');
    expect(descending).toHaveAttribute('aria-pressed', 'false');
    fireEvent.keyDown(ascending, { altKey: true, key: 'ArrowDown' });
    expect(onSort).toHaveBeenLastCalledWith([{ id: 'title', desc: true }]);
  });
});
