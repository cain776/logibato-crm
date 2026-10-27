import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** 기존 본문과 새 정렬 결과를 짧게 겹쳐 전환함. Canvas 행별 렌더러는 변경하지 않음. */
const SORT_TRANSITION_MS = 180;
const DESKTOP_QUERY = '(min-width: 601px)';

export function useGridSortTransition({
  tableRef,
  sortingKey,
  loading,
  error,
  rowCount,
  headerHeight,
}: {
  tableRef: RefObject<HTMLElement | null>;
  sortingKey: string;
  loading: boolean;
  error?: string;
  rowCount: number;
  headerHeight: number;
}) {
  const [desktop, setDesktop] = useState(() => window.matchMedia(DESKTOP_QUERY).matches);
  const snapshot = useRef<{ canvas: HTMLCanvasElement; sortingKey: string } | undefined>(undefined);
  const animation = useRef<Animation | undefined>(undefined);
  const frame = useRef<number | undefined>(undefined);

  const clearSnapshot = () => {
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = undefined;
    animation.current?.cancel();
    animation.current = undefined;
    snapshot.current?.canvas.remove();
    snapshot.current = undefined;
  };

  useEffect(() => {
    const query = window.matchMedia(DESKTOP_QUERY);
    const change = () => {
      clearSnapshot();
      setDesktop(query.matches);
    };
    query.addEventListener('change', change);
    // 대기·전환 중 스크롤하거나 화면 크기를 바꾸면 이전 좌표의 이미지를 폐기함.
    const table = tableRef.current;
    table?.addEventListener('scroll', clearSnapshot, true);
    window.addEventListener('resize', clearSnapshot);
    return () => {
      clearSnapshot();
      query.removeEventListener?.('change', change);
      table?.removeEventListener('scroll', clearSnapshot, true);
      window.removeEventListener('resize', clearSnapshot);
    };
  }, [tableRef]);

  const captureSort = () => {
    clearSnapshot();
    if (!desktop || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const viewport = tableRef.current?.querySelector<HTMLElement>('.lb-grid-viewport');
    const source = viewport?.querySelector<HTMLCanvasElement>('[data-testid="data-grid-canvas"]');
    if (!viewport || !source || !rowCount) return;
    const bounds = source.getBoundingClientRect();
    const viewportBounds = viewport.getBoundingClientRect();
    if (!bounds.width || bounds.height <= headerHeight) return;
    const canvas = document.createElement('canvas');
    const scaleY = source.height / bounds.height;
    const bodyTop = Math.round(headerHeight * scaleY);
    canvas.width = source.width;
    canvas.height = source.height - bodyTop;
    const context = canvas.getContext('2d');
    if (!context || canvas.height <= 0) return;
    context.drawImage(
      source,
      0,
      bodyTop,
      source.width,
      canvas.height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    canvas.className = 'lb-grid-sort-snapshot';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.left = `${bounds.left - viewportBounds.left - viewport.clientLeft}px`;
    canvas.style.top = `${bounds.top - viewportBounds.top - viewport.clientTop + headerHeight}px`;
    canvas.style.width = `${bounds.width}px`;
    canvas.style.height = `${bounds.height - headerHeight}px`;
    // 요청 중에는 실제 표를 그대로 표시하며 스냅샷은 메모리에만 둠.
    snapshot.current = { canvas, sortingKey };
  };

  useLayoutEffect(() => {
    const captured = snapshot.current;
    if (!captured) return;
    if (
      error ||
      !rowCount ||
      !desktop ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      clearSnapshot();
      return;
    }
    if (loading || captured.sortingKey === sortingKey || captured.canvas.isConnected) return;
    const viewport = tableRef.current?.querySelector('.lb-grid-viewport');
    if (!viewport || !captured.canvas.animate) {
      clearSnapshot();
      return;
    }
    viewport.append(captured.canvas);
    // Glide의 새 Canvas 프레임이 완성된 뒤 이전 본문만 페이드함. 헤더·스크롤은 유지함.
    frame.current = requestAnimationFrame(() => {
      frame.current = requestAnimationFrame(() => {
        frame.current = undefined;
        if (snapshot.current !== captured) return;
        animation.current = captured.canvas.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: SORT_TRANSITION_MS,
          easing: 'ease-out',
          fill: 'forwards',
        });
        animation.current.onfinish = clearSnapshot;
      });
    });
  }, [sortingKey, loading, error, rowCount, desktop, tableRef]);

  return {
    desktop,
    captureSort,
    cancelTransition: clearSnapshot,
    isTransitioning: () => snapshot.current?.canvas.isConnected ?? false,
  };
}
