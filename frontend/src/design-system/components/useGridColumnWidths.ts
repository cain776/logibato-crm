import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";

/** 가용 폭을 넘는 열만 같은 비율로 줄임. 선택 칸과 마지막 경계선은 기존 폭을 유지함. */
export function useGridColumnWidths({
  tableRef,
  enabled,
  desktop,
  widths,
  markerWidth,
}: {
  tableRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  desktop: boolean;
  widths: readonly number[];
  markerWidth: number;
}) {
  const active = enabled && desktop;
  const [availableWidth, setAvailableWidth] = useState(0);
  const observer = useRef<ResizeObserver | undefined>(undefined);
  const observedScroller = useRef<HTMLElement | undefined>(undefined);
  const updateColumnWidths = useCallback(() => {
    if (!active) return;
    const viewport =
      tableRef.current?.querySelector<HTMLElement>(".lb-grid-viewport");
    const scroller = viewport?.querySelector<HTMLElement>(".dvn-scroller");
    // 폰트 대기·재조회 뒤 생성된 스크롤 영역도 관찰해 세로 스크롤바 폭을 반영함.
    if (scroller && observer.current && scroller !== observedScroller.current) {
      if (observedScroller.current)
        observer.current?.unobserve(observedScroller.current);
      observer.current?.observe(scroller);
      observedScroller.current = scroller;
    }
    const measuredWidth = (scroller ?? viewport)?.clientWidth ?? 0;
    if (measuredWidth <= markerWidth + 1) return;
    const next = measuredWidth - markerWidth - 1;
    setAvailableWidth((previous) => (previous === next ? previous : next));
  }, [active, markerWidth, tableRef]);

  useLayoutEffect(() => {
    if (!active) return;
    const viewport =
      tableRef.current?.querySelector<HTMLElement>(".lb-grid-viewport");
    if (!viewport) return;
    observer.current = new ResizeObserver(updateColumnWidths);
    observer.current.observe(viewport);
    updateColumnWidths();
    window.addEventListener("resize", updateColumnWidths);
    return () => {
      observer.current?.disconnect();
      observer.current = undefined;
      observedScroller.current = undefined;
      window.removeEventListener("resize", updateColumnWidths);
    };
  }, [active, tableRef, updateColumnWidths]);

  const fittedWidths = useMemo(() => {
    const totalWidth = widths.reduce((total, width) => total + width, 0);
    if (!active || !availableWidth || totalWidth <= availableWidth)
      return widths;
    // 정수 내림으로 마지막 열이 반올림 오차 때문에 표 밖으로 밀리지 않게 함.
    return widths.map((width) =>
      Math.floor((width * availableWidth) / totalWidth),
    );
  }, [active, availableWidth, widths]);

  return { fittedWidths, fitColumnsActive: active, updateColumnWidths };
}
