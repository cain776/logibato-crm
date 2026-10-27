import { useMemo, useState } from 'react';
import type { DataColumn, DataTableProps, SortingState } from '../../design-system';

/**
 * 서버가 전체 목록을 돌려주므로 정렬·페이지는 화면에서 처리함.
 * 숫자로 읽히는 값(쉼표·끝의 % 포함)은 숫자로, 나머지는 한국어 문자열 순서로 비교함. 빈 값은 항상 뒤에 둠.
 */
function compare(a: string, b: string): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  const x = Number(a.replace(/,/g, '').replace(/%$/, ''));
  const y = Number(b.replace(/,/g, '').replace(/%$/, ''));
  if (!Number.isNaN(x) && !Number.isNaN(y) && /\d/.test(a) && /\d/.test(b) && !/-\d{2}-/.test(a))
    return x - y;
  return a.localeCompare(b, 'ko');
}

/** numbered는 맨 앞에 정렬 결과 순번(NO) 열을 붙임. 내려받기 열은 호출부의 columns를 그대로 씀. */
export function useClientTable<T>(
  rows: readonly T[] | undefined,
  columns: readonly DataColumn<T>[],
  defaultSorting: SortingState = [],
  {
    numbered = false,
    groupBy,
    initialPageSize = 200,
  }: {
    numbered?: boolean;
    groupBy?: (row: T) => string;
    initialPageSize?: number;
  } = {},
) {
  const [sorting, setSorting] = useState<SortingState>(defaultSorting);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const sorted = useMemo(() => {
    const list = [...(rows ?? [])];
    const [rule] = sorting;
    const column = rule && columns.find((item) => item.id === rule.id);
    if (column)
      list.sort((a, b) => {
        const result = compare(column.getText(a), column.getText(b));
        const blank = !column.getText(a) || !column.getText(b);
        return rule.desc && !blank ? -result : result;
      });
    // 정렬한 결과에서 같은 ID의 행을 연속으로 모음. 페이지를 자르기 전에 묶어 안건 행과 순번을 유지함.
    if (!groupBy) return list;
    const groups = new Map<string, T[]>();
    for (const row of list) {
      const key = groupBy(row);
      const group = groups.get(key);
      if (group) group.push(row);
      else groups.set(key, [row]);
    }
    return [...groups.values()].flat();
  }, [rows, columns, sorting, groupBy]);
  const shown = useMemo(() => {
    if (!numbered) return columns;
    const order = new Map(sorted.map((row, index) => [row, index + 1]));
    const no: DataColumn<T> = {
      id: 'no',
      title: 'NO',
      width: 56,
      getText: (row) => String(order.get(row) ?? ''),
      sortable: false,
      contentAlign: 'center',
      headerAlign: 'center',
    };
    return [no, ...columns];
  }, [numbered, columns, sorted]);
  const lastPage = Math.max(0, Math.ceil(sorted.length / pageSize) - 1);
  const page = Math.min(pageIndex, lastPage);
  const table: Pick<
    DataTableProps<T>,
    | 'rows'
    | 'columns'
    | 'sorting'
    | 'onSortingChange'
    | 'pagination'
    | 'selection'
    | 'onSelectionChange'
  > = {
    rows: sorted.slice(page * pageSize, (page + 1) * pageSize),
    columns: shown,
    sorting,
    onSortingChange: (update) => {
      setSorting(update);
      setPageIndex(0);
    },
    pagination: {
      pageIndex: page,
      pageSize,
      total: sorted.length,
      onPageChange: setPageIndex,
      onPageSizeChange: (size) => {
        setPageSize(size);
        setPageIndex(0);
      },
    },
    selection: {},
    onSelectionChange: () => {},
  };
  /** 현재 정렬 결과에서 원하는 행의 페이지를 엶. 표시할 수 없는 행은 기존 페이지를 유지함. */
  function revealRow(matches: (row: T) => boolean): boolean {
    const index = sorted.findIndex(matches);
    if (index < 0) return false;
    setPageIndex(Math.floor(index / pageSize));
    return true;
  }
  return { table, sorted, resetPage: () => setPageIndex(0), revealRow };
}

/** 글자 칸 정의를 짧게 씀. 표시 순번(no)은 호출부가 정렬 결과로 매김. */
export function column<T>(
  id: string,
  title: string,
  width: number,
  getText: (row: T) => string,
  extra: Partial<DataColumn<T>> = {},
): DataColumn<T> {
  // 빈 값의 표시만 바꿈. 원본 getText는 비워 둬 정렬·내려받기에서 '-'를 데이터로 쓰지 않음.
  // 색 라벨(tone) 칸은 제외함. 공통 표는 여러 줄 칸(getLines)을 배지 없이 글자로만 그림.
  return {
    id,
    title,
    width,
    getText,
    ...(extra.tone ? {} : { getLines: (row: T) => [getText(row).trim() ? getText(row) : '-'] }),
    sortable: true,
    ...extra,
  };
}

/** 키워드 여러 개(쉼표 구분) 중 하나라도 포함하면 통과함. */
export function matchesKeyword(keyword: string, values: (string | undefined)[]): boolean {
  const words = keyword
    .split(/[,\n]/)
    .map((word) => word.trim().toLowerCase())
    .filter(Boolean);
  if (!words.length) return true;
  const source = values.filter(Boolean).join(' ').toLowerCase();
  return words.some((word) => source.includes(word));
}
