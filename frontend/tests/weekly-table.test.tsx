import { act, renderHook } from '@testing-library/react';
import { expect, test } from 'vitest';
import { column, useClientTable } from '../src/entities/crm/table';

type Row = { id: string; company: string; name: string; due: string };
const rows: Row[] = [
  { id: 'a1', company: 'A', name: '같은 이름', due: '2026-10-29' },
  { id: 'a2', company: 'A', name: '같은 이름', due: '2026-10-27' },
  { id: 'b1', company: 'B', name: '같은 이름', due: '2026-10-28' },
];
const columns = [column<Row>('due', '기한', 100, (row) => row.due)];
const groupBy = (row: Row) => row.company;

test('기한으로 정렬해도 업체의 안건들을 모으고 안건별 순번·페이지를 유지함', () => {
  const { result } = renderHook(() =>
    useClientTable(rows, columns, [{ id: 'due', desc: false }], {
      numbered: true,
      groupBy,
    }),
  );
  expect(result.current.sorted.map((row) => row.id)).toEqual(['a2', 'a1', 'b1']);
  expect(result.current.table.columns[0].getText(result.current.sorted[1])).toBe('2');
  act(() => result.current.table.onSortingChange([{ id: 'due', desc: true }]));
  expect(result.current.sorted.map((row) => row.id)).toEqual(['a1', 'a2', 'b1']);
  act(() => {
    const pagination = result.current.table.pagination;
    if (pagination) pagination.onPageSizeChange(1);
  });
  act(() => {
    const pagination = result.current.table.pagination;
    if (pagination) pagination.onPageChange(1);
  });
  expect(result.current.table.rows.map((row) => row.id)).toEqual(['a2']);
  expect(result.current.table.columns[0].getText(result.current.table.rows[0])).toBe('2');
});

test('기존 안건을 불러오면 현재 정렬에 맞는 페이지로 이동하며 중복 행을 추가하지 않음', () => {
  const { result } = renderHook(() =>
    useClientTable(rows, columns, [{ id: 'due', desc: true }], { numbered: true, groupBy }),
  );
  act(() => {
    const pagination = result.current.table.pagination;
    if (pagination) pagination.onPageSizeChange(1);
  });
  act(() => {
    expect(result.current.revealRow((row) => row.id === 'b1')).toBe(true);
  });
  expect(result.current.table.rows.map((row) => row.id)).toEqual(['b1']);
  expect(result.current.sorted).toHaveLength(3);
  act(() => {
    expect(result.current.revealRow((row) => row.id === 'missing')).toBe(false);
  });
  expect(result.current.table.rows.map((row) => row.id)).toEqual(['b1']);
});
