import { useCallback, useLayoutEffect, useState, type RefObject } from 'react';

export const GRID_ROW_HEIGHT = 32;
const MIN_GRID_ROW_HEIGHT = 24;
const FIT_PAGE_SIZE = 20;

/** 선택한 20행을 실제 스크롤 영역에 맞춤. 좁은 창에서는 최소 높이와 스크롤을 유지함. */
export function useGridRowHeight({
  tableRef,
  enabled,
  desktop,
  pageSize,
  rowCount = 0,
  singleLine,
  headerHeight,
}: {
  tableRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  desktop: boolean;
  pageSize?: number;
  rowCount?: number;
  singleLine: boolean;
  headerHeight: number;
}) {
  const active = enabled && desktop && pageSize === FIT_PAGE_SIZE && singleLine;
  const [measuredHeight, setMeasuredHeight] = useState(GRID_ROW_HEIGHT);
  const updateRowHeight = useCallback(() => {
    if (!active) return;
    const scroller = tableRef.current?.querySelector<HTMLElement>('.dvn-scroller');
    if (!scroller?.clientHeight) return;
    // clientHeight는 가로 스크롤바를 제외함. 마지막 경계선 1px와 소수 반올림 여유를 남김.
    const available = scroller.clientHeight - headerHeight - 1;
    // 합계처럼 추가한 표시 행도 데이터 20행과 함께 가용 높이에 맞춤.
    const displayedRows = Math.max(FIT_PAGE_SIZE, rowCount);
    const next = Math.max(
      MIN_GRID_ROW_HEIGHT,
      Math.min(GRID_ROW_HEIGHT, Math.floor((available / displayedRows) * 100) / 100),
    );
    setMeasuredHeight((previous) => (previous === next ? previous : next));
  }, [active, headerHeight, rowCount, tableRef]);

  useLayoutEffect(() => {
    if (!active) return;
    const viewport = tableRef.current?.querySelector<HTMLElement>('.lb-grid-viewport');
    if (!viewport) return;
    const observer = new ResizeObserver(updateRowHeight);
    observer.observe(viewport);
    updateRowHeight();
    return () => observer.disconnect();
  }, [active, tableRef, updateRowHeight]);

  // 페이지 행 수·화면 폭·여러 줄 표시가 바뀌면 같은 렌더에서 기존 높이로 돌아감.
  return { rowHeight: active ? measuredHeight : GRID_ROW_HEIGHT, updateRowHeight };
}
