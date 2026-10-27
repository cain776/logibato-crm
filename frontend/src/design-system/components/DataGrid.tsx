import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { useExpandedPanelIsolation, usePanelExpanded } from "./panel-state";
import DataEditor, {
  CompactSelection,
  GridCellKind,
  getMiddleCenterBias,
  type GridCell,
  type GridSelection,
  type Item,
  type DataEditorRef,
  type Theme,
} from "@glideapps/glide-data-grid";
import "@glideapps/glide-data-grid/dist/index.css";
import { Button, EmptyState } from "./controls";
import { Card } from "./Card";
import { Icon } from "./Icon";
import { ContextMenu } from "./ContextMenu";
import { drawSortHeader, headerSortDirection } from "./grid-header";
import { useGridSortTransition } from "./grid-sort-transition";
import { GRID_ROW_HEIGHT, useGridRowHeight } from "./useGridRowHeight";
import { useGridColumnWidths } from "./useGridColumnWidths";
import {
  nextSorting,
  reconcileSelection,
  selectedIndices,
  TEXT_ACTION_COLOR,
  toGridCell,
} from "./table-model";

import { Pagination, type DataTableProps } from "./Pagination";
import { cssTokens as token } from "../styles/css-tokens";

/** Canvas는 CSS 변수를 읽지 못하므로 css-tokens.ts의 토큰 사본으로 글자·색을 맞춤. */
const GRID_TEXT_BODY = token["lb-font-size-body"];
const GRID_WEIGHT_REGULAR = token["lb-font-weight-regular"];
const GRID_WEIGHT_SEMIBOLD = token["lb-font-weight-semibold"];
const theme: Partial<Theme> = {
  fontFamily: "Pretendard, sans-serif",
  baseFontStyle: `${GRID_WEIGHT_REGULAR} ${GRID_TEXT_BODY}`,
  headerFontStyle: `${GRID_WEIGHT_SEMIBOLD} ${token["lb-font-size-caption"]}`,
  accentColor: token["lb-color-primary"],
  // 선택한 줄이 한눈에 들어오도록 사이드바 선택색보다 진한 초록을 씀. Canvas 전용 강조색이라 토큰이 없음.
  accentLight: "#cfe6e3",
  accentFg: token["lb-color-text-on-accent"],
  textDark: token["lb-color-text"],
  textMedium: token["lb-color-text-secondary"],
  textLight: token["lb-color-text-muted"],
  textHeader: token["lb-color-text-secondary"],
  bgCell: token["lb-color-bg"],
  bgCellMedium: token["lb-color-bg-subtle"],
  bgHeader: token["lb-color-bg-subtle"],
  bgHeaderHovered: token["lb-color-bg-hover"],
  bgHeaderHasFocus: token["lb-color-primary-soft"],
  borderColor: token["lb-color-border"],
  horizontalBorderColor: token["lb-color-border-subtle"],
  cellHorizontalPadding: 12,
  checkboxMaxSize: 14,
};
/** 자동 맞춤을 사용해도 헤더 높이와 전체 선택 영역은 기존 크기를 유지함. */
const GRID_HEADER_HEIGHT = GRID_ROW_HEIGHT;
const GRID_MARKER_WIDTH = 32;
const IMAGE_PREVIEW_SIZE = 220;
const IMAGE_PREVIEW_GAP = 8;
/** The select-all overlay follows the same geometry so it never covers Glide's boundary lines. */
const gridGeometry = {
  "--lb-grid-header-height": `${GRID_HEADER_HEIGHT}px`,
  "--lb-grid-marker-width": `${GRID_MARKER_WIDTH}px`,
} as CSSProperties;

/** The caller owns the query and business commands. Grid coordinates never become row IDs. */
export default function DataGrid<T>({
  label,
  rows,
  columns,
  getRowId,
  selection,
  onSelectionChange,
  selectionMode = "multiple",
  canSelectRow,
  sorting,
  onSortingChange,
  pagination,
  fitPageRows = false,
  fitColumns = false,
  toolbar,
  expandable = true,
  loading = false,
  error,
  onRetry,
  onRowActivate,
  contextMenu,
  onCellEdit,
  activateOnClick = false,
  isSummaryRow,
  isHighlightedRow,
  emptyDescription = "조건을 변경해 다시 조회하세요.",
}: DataTableProps<T>) {
  const [storedExpanded, setExpanded] = usePanelExpanded(false);
  const expanded = expandable && storedExpanded;
  const tableRef = useRef<HTMLElement>(null);
  const gridRef = useRef<DataEditorRef>(null);
  const contextMenuCell = useRef<Item | undefined>(undefined);
  const scrollOffsetX = useRef(0);
  const { desktop, captureSort, cancelTransition, isTransitioning } =
    useGridSortTransition({
      tableRef,
      sortingKey: JSON.stringify(sorting),
      loading,
      error,
      rowCount: rows.length,
      headerHeight: GRID_HEADER_HEIGHT,
    });
  const refreshing = desktop && loading && rows.length > 0;
  const hasMultipleLines = columns.some((column) => column.getLines);
  const { rowHeight, updateRowHeight } = useGridRowHeight({
    tableRef,
    enabled: fitPageRows,
    desktop,
    pageSize: pagination ? pagination.pageSize : undefined,
    rowCount: rows.length,
    singleLine: !hasMultipleLines,
    headerHeight: GRID_HEADER_HEIGHT,
  });
  const editorRef = useRef<HTMLInputElement>(null);
  const editorClosing = useRef(false);
  const [cellEditor, setCellEditor] = useState<{
    row: T;
    columnId: string;
    value: string;
    left: number;
    top: number;
    width: number;
    height: number;
  }>();
  const contentId = useId();
  useExpandedPanelIsolation(tableRef, expanded);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [current, setCurrent] = useState<GridSelection["current"]>();
  const [rowMenu, setRowMenu] = useState<{
    row: T;
    anchor: { x: number; y: number };
    returnFocus: HTMLElement | null;
  }>();
  const [imagePreview, setImagePreview] = useState<{
    url: string;
    left: number;
    top: number;
    size: number;
  }>();
  const pageIdentity = JSON.stringify(rows.map(getRowId));
  const pageIndex = pagination ? pagination.pageIndex : undefined;
  const pageSize = pagination ? pagination.pageSize : undefined;
  useEffect(() => {
    setRowMenu(undefined);
  }, [
    rows,
    pageIdentity,
    pageIndex,
    pageSize,
    loading,
    error,
    sorting,
    selection,
    desktop,
    expanded,
  ]);
  const openRowMenu = (
    col: number,
    rowIndex: number,
    anchor: { x: number; y: number },
  ) => {
    const row = rows[rowIndex];
    if (
      !desktop ||
      loading ||
      error ||
      isTransitioning() ||
      !contextMenu ||
      !row ||
      isSummaryRow?.(row)
    )
      return;
    if (contextMenu(row).length === 0) return;
    setCurrent({
      cell: [Math.max(0, col), rowIndex],
      range: { x: Math.max(0, col), y: rowIndex, width: 1, height: 1 },
      rangeStack: [],
    });
    setImagePreview(undefined);
    setRowMenu({
      row,
      anchor,
      returnFocus:
        tableRef.current?.querySelector("canvas") ??
        (document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null),
    });
  };
  useEffect(() => {
    setCurrent(undefined);
    setImagePreview(undefined);
    setCellEditor(undefined);
  }, [pageIdentity]);
  useEffect(() => {
    if (loading || error) {
      setCellEditor(undefined);
      setImagePreview(undefined);
    }
  }, [loading, error]);
  useEffect(() => {
    if (!cellEditor) return;
    // Glide가 클릭 마무리에서 Canvas에 포커스를 되돌리므로 다음 프레임에 입력칸을 포커스함.
    const timer = setTimeout(() => editorRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [cellEditor?.row, cellEditor?.columnId]);
  const openCellEditor = (
    col: number,
    row: number,
    bounds: { x: number; y: number; width: number; height: number },
  ) => {
    const column = columns[col];
    const item = rows[row];
    const viewportElement =
      tableRef.current?.querySelector<HTMLElement>(".lb-grid-viewport");
    const viewport = viewportElement?.getBoundingClientRect();
    if (
      !onCellEdit ||
      !column ||
      !item ||
      !column.editable?.(item) ||
      !viewport ||
      !viewportElement
    )
      return;
    editorClosing.current = false;
    setCellEditor({
      row: item,
      columnId: column.id,
      value: column.getEditText?.(item) ?? column.getText(item),
      left: bounds.x - viewport.x,
      // 절대 배치 기준은 뷰포트 테두리 안쪽임. 상단을 올리고 하단 위치는 유지함.
      top: bounds.y - viewport.y - viewportElement.clientTop,
      width: bounds.width,
      height: bounds.height + viewportElement.clientTop,
    });
  };
  const finishCellEditor = (save: boolean) => {
    if (editorClosing.current || !cellEditor) return;
    editorClosing.current = true;
    setCellEditor(undefined);
    if (save && !loading && !isTransitioning())
      onCellEdit?.(cellEditor.row, cellEditor.columnId, cellEditor.value);
  };
  // Canvas font metrics must be measured after the local font has loaded.
  const [fontReady, setFontReady] = useState(!document.fonts);
  useEffect(() => {
    let active = true;
    const fonts = document.fonts;
    if (fonts)
      void fonts
        .load(`${GRID_WEIGHT_REGULAR} ${GRID_TEXT_BODY} Pretendard`)
        .catch(() => undefined)
        .then(() => {
          if (active) setFontReady(true);
        });
    return () => {
      active = false;
    };
  }, []);
  const columnWidths = useMemo(
    () => columns.map((column) => widths[column.id] ?? column.width),
    [columns, widths],
  );
  const { fittedWidths, fitColumnsActive, updateColumnWidths } =
    useGridColumnWidths({
      tableRef,
      enabled: fitColumns,
      desktop,
      widths: columnWidths,
      markerWidth: selectionMode === "none" ? 0 : GRID_MARKER_WIDTH,
    });
  const gridColumns = useMemo(
    () =>
      columns.map((column, index) => ({
        id: column.id,
        title: column.title,
        width: fittedWidths[index],
        grow: fitColumnsActive ? undefined : column.grow,
      })),
    [columns, sorting, fittedWidths, fitColumnsActive],
  );
  const rowHeights = useMemo(
    () =>
      hasMultipleLines
        ? rows.map(
            (row) =>
              rowHeight *
              Math.max(
                1,
                ...columns.map((column) => column.getLines?.(row).length ?? 1),
              ),
          )
        : undefined,
    [columns, rows, hasMultipleLines, rowHeight],
  );
  const getRowHeight = useCallback(
    (index: number) => rowHeights?.[index] ?? rowHeight,
    [rowHeights, rowHeight],
  );
  const canChooseRow = useCallback(
    (row: T) => !isSummaryRow?.(row) && (canSelectRow?.(row) ?? true),
    [canSelectRow, isSummaryRow],
  );
  const gridSelection: GridSelection = useMemo(
    () => ({
      current,
      columns: CompactSelection.empty(),
      rows:
        selectionMode === "none"
          ? CompactSelection.empty()
          : selectedIndices(rows, getRowId, selection, canChooseRow),
    }),
    [current, rows, getRowId, selection, canChooseRow, selectionMode],
  );
  const getCellContent = useCallback(
    ([col, row]: Item): GridCell => {
      if (!columns[col] || !rows[row])
        return { kind: GridCellKind.Loading, allowOverlay: false };
      return toGridCell(columns[col], rows[row]);
    },
    [columns, rows],
  );
  const sortColumn = (id: string, descending?: boolean) => {
    const column = columns.find((item) => item.id === id);
    if (loading || error || !column || column.sortable === false) return;
    const next =
      descending === undefined
        ? nextSorting(sorting, id)
        : [{ id, desc: descending }];
    if (JSON.stringify(next) === JSON.stringify(sorting)) return;
    captureSort();
    onSortingChange(next);
  };
  const selectableCount =
    selectionMode === "none" ? 0 : rows.filter(canChooseRow).length;
  const hasSelectableRows = selectableCount > 0;
  const allSelected =
    hasSelectableRows && gridSelection.rows.length === selectableCount;
  const selectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAllRef.current)
      selectAllRef.current.indeterminate =
        gridSelection.rows.length > 0 && !allSelected;
  }, [gridSelection.rows, allSelected]);
  const drawHeader = useMemo(
    () => drawSortHeader(columns, sorting),
    [columns, sorting],
  );
  const sortedColumn = columns.find(
    (column) => column.id === sorting[0]?.id && column.sortable !== false,
  );
  return (
    <Card
      ref={tableRef}
      className={`lb-table-card${expanded ? " lb-table-expanded" : ""}`}
      aria-label={label}
      aria-busy={loading}
    >
      <div className="lb-table-heading">
        {toolbar ? (
          <div className="lb-table-toolbar">{toolbar}</div>
        ) : (
          <span className="lb-table-title">{label}</span>
        )}
        {expandable && (
          <Button
            variant="ghost"
            className="lb-table-toggle"
            aria-label={`데이터 테이블 ${expanded ? "접기" : "펼치기"}`}
            aria-pressed={expanded}
            aria-controls={contentId}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "접기" : "펼치기"}
            <Icon
              name="chevron"
              size="sm"
              className={expanded ? "" : "rotate-180"}
            />
          </Button>
        )}
      </div>
      <div id={contentId} className="lb-table-body">
        <span className="sr-only" role="status">
          {sortedColumn
            ? `${sortedColumn.title} ${sorting[0].desc ? "내림차순" : "오름차순"}`
            : "정렬 없음"}
        </span>
        <span className="sr-only">
          셀에 포커스한 후 Alt와 위 또는 아래 방향키로 해당 컬럼을 정렬할 수
          있음.
        </span>
        <div className="lb-grid-viewport" style={gridGeometry}>
          {selectionMode === "multiple" && (
            <label
              className="lb-grid-select-all"
              title="현재 페이지 전체 선택 / 해제"
            >
              <input
                ref={selectAllRef}
                type="checkbox"
                aria-label="현재 페이지 전체 선택"
                checked={allSelected}
                disabled={loading || !!error || !hasSelectableRows}
                onChange={() => {
                  if (isTransitioning()) return;
                  onSelectionChange((previous) =>
                    reconcileSelection(
                      previous,
                      allSelected
                        ? CompactSelection.empty()
                        : CompactSelection.fromSingleSelection([
                            0,
                            rows.length,
                          ]),
                      rows,
                      getRowId,
                      canChooseRow,
                    ),
                  );
                }}
              />
            </label>
          )}
          {loading && !refreshing ? (
            <div className="lb-empty" role="status">
              목록을 불러오는 중…
            </div>
          ) : error ? (
            <div role="alert">
              <EmptyState
                title="목록을 불러오지 못했음."
                description={error}
                action={onRetry && <Button onClick={onRetry}>다시 시도</Button>}
              />
            </div>
          ) : !fontReady ? (
            <div className="lb-empty" role="status">
              표를 준비하는 중…
            </div>
          ) : (
            <DataEditor
              ref={gridRef}
              width="100%"
              height="100%"
              columns={gridColumns}
              // 열 경계로 스크롤이 반올림되면 마지막 열 뒤에 빈 칸이 남으므로 실제 픽셀 위치를 유지함.
              smoothScrollX
              // 첫 조회·범위 변경 후에도 보고 있던 열 위치를 복원함. 정렬 중에는 Canvas를 유지함.
              scrollOffsetX={scrollOffsetX.current}
              rows={rows.length}
              getCellContent={getCellContent}
              cellActivationBehavior={
                activateOnClick ? "single-click" : "double-click"
              }
              onCellClicked={([col, row], event) => {
                if (loading || isTransitioning()) return;
                // 행 체크박스 칸은 col이 -1로 들어옴. 선택은 체크박스가 처리하므로 행 동작을 부르지 않음.
                if (col < 0) return;
                if (rows[row] && columns[col]?.editable?.(rows[row])) {
                  openCellEditor(col, row, event.bounds);
                  return;
                }
                if (rows[row] && !isSummaryRow?.(rows[row]))
                  columns[col]?.onActivate?.(rows[row]);
              }}
              onCellContextMenu={([col, row], event) => {
                if (!desktop || !contextMenu || event.isTouch) return;
                event.preventDefault();
                // Glide는 이 콜백 직후 우클릭한 셀로 포커스를 옮기면서 체크 선택을 비움.
                // 같은 이벤트 안의 후속 알림에서는 셀 포커스만 반영해 기존 체크를 보존함.
                const cell: Item = [Math.max(0, col), row];
                contextMenuCell.current = cell;
                queueMicrotask(() => {
                  if (contextMenuCell.current === cell)
                    contextMenuCell.current = undefined;
                });
                openRowMenu(col, row, {
                  x: event.bounds.x + event.localEventX,
                  y: event.bounds.y + event.localEventY,
                });
              }}
              onCellActivated={([col, row], event) => {
                if (loading || isTransitioning()) return;
                if (col < 0) return;
                if (rows[row] && columns[col]?.editable?.(rows[row])) {
                  if (event.inputType === "keyboard") {
                    const bounds = gridRef.current?.getBounds(col, row);
                    if (bounds) openCellEditor(col, row, bounds);
                  }
                  return;
                }
                const action = columns[col]?.onActivate;
                if (action && event.inputType !== "keyboard") return;
                if (rows[row] && !isSummaryRow?.(rows[row]))
                  (action ?? onRowActivate)?.(rows[row]);
              }}
              onMouseMove={(event) => {
                if (event.kind !== "cell") {
                  setImagePreview(undefined);
                  return;
                }
                const [col, row] = event.location;
                const column = columns[col];
                const item = rows[row];
                const url =
                  column?.cellDisplay === "image" && item
                    ? column.getText(item)
                    : "";
                const viewport = tableRef.current
                  ?.querySelector(".lb-grid-viewport")
                  ?.getBoundingClientRect();
                if (!url || !viewport) {
                  setImagePreview(undefined);
                  return;
                }
                const inset = 4;
                const size = Math.max(
                  1,
                  Math.min(
                    IMAGE_PREVIEW_SIZE,
                    viewport.width - inset * 2,
                    viewport.height - inset * 2,
                  ),
                );
                const right =
                  event.bounds.x + event.bounds.width + IMAGE_PREVIEW_GAP;
                const preferredLeft =
                  right + size <= viewport.right - inset
                    ? right
                    : event.bounds.x - size - IMAGE_PREVIEW_GAP;
                const left = Math.min(
                  Math.max(preferredLeft, viewport.left + inset),
                  viewport.right - size - inset,
                );
                const top = Math.min(
                  Math.max(event.bounds.y, viewport.top + inset),
                  viewport.bottom - size - inset,
                );
                setImagePreview((current) =>
                  current?.url === url &&
                  current.left === left &&
                  current.top === top &&
                  current.size === size
                    ? current
                    : { url, left, top, size },
                );
              }}
              onVisibleRegionChanged={(region, tx) => {
                // 폰트 대기·재조회 뒤 늦게 생성된 스크롤 영역도 실제 높이로 다시 측정함.
                updateRowHeight();
                updateColumnWidths();
                scrollOffsetX.current =
                  gridColumns
                    .slice(0, Math.max(0, region.x))
                    .reduce((offset, column) => offset + column.width, 0) - tx;
                setImagePreview(undefined);
              }}
              drawCell={(args, drawContent) => {
                const {
                  ctx,
                  rect,
                  col,
                  row,
                  hoverAmount,
                  theme: cellTheme,
                } = args;
                const column = columns[col];
                const lines = rows[row] && column?.getLines?.(rows[row]);
                if (lines) {
                  ctx.save();
                  ctx.font = `${cellTheme.baseFontStyle} ${cellTheme.fontFamily}`;
                  ctx.textAlign = column.contentAlign ?? "left";
                  // Glide 기본 셀과 같은 기준선이어야 getMiddleCenterBias 보정이 맞아 다른 열과 수평이 됨.
                  ctx.textBaseline = "middle";
                  const textX =
                    column.contentAlign === "center"
                      ? rect.x + rect.width / 2
                      : column.contentAlign === "right"
                        ? rect.x + rect.width - cellTheme.cellHorizontalPadding
                        : rect.x + cellTheme.cellHorizontalPadding;
                  const bias = getMiddleCenterBias(ctx, ctx.font);
                  lines.forEach((text, index) => {
                    const lineRect = {
                      ...rect,
                      y: rect.y + index * rowHeight,
                      height: rowHeight,
                    };
                    ctx.fillStyle = cellTheme.textDark;
                    ctx.fillText(
                      text,
                      textX,
                      lineRect.y + rowHeight / 2 + bias,
                    );
                    if (index < lines.length - 1) {
                      ctx.beginPath();
                      ctx.strokeStyle =
                        cellTheme.horizontalBorderColor ??
                        cellTheme.borderColor;
                      ctx.lineWidth = 1;
                      ctx.moveTo(rect.x, lineRect.y + rowHeight + 0.5);
                      ctx.lineTo(
                        rect.x + rect.width,
                        lineRect.y + rowHeight + 0.5,
                      );
                      ctx.stroke();
                    }
                  });
                  ctx.restore();
                  return;
                }
                // 글자 동작 칸은 파란 글자(table-model)를 그린 뒤, 설정된 표시 시점에 글자 폭만큼 밑줄을 그음.
                if (
                  args.cell.kind === GridCellKind.Text &&
                  column?.onActivate &&
                  column.actionDisplay === "text" &&
                  rows[row]
                ) {
                  drawContent();
                  // Glide 글자 칸의 hover 강조가 커서를 text로 덮으므로, 눌 수 있는 칸은 손가락으로 되돌림.
                  // drawCell 공개 타입에는 빠져 있지만 실제 인자에는 hover 중인 칸에만 들어옴.
                  (
                    args as typeof args & {
                      overrideCursor?: (cursor: string) => void;
                    }
                  ).overrideCursor?.("pointer");
                  const text = column.getText(rows[row]);
                  const underlineAmount =
                    column.actionUnderline === "always" ? 1 : hoverAmount;
                  if (underlineAmount <= 0 || !text) return;
                  ctx.save();
                  ctx.font = `${cellTheme.baseFontStyle} ${cellTheme.fontFamily}`;
                  const metrics = ctx.measureText(text);
                  const padding = cellTheme.cellHorizontalPadding;
                  const width = Math.min(
                    metrics.width,
                    rect.width - padding * 2,
                  );
                  const x =
                    column.contentAlign === "center"
                      ? rect.x + (rect.width - width) / 2
                      : column.contentAlign === "right"
                        ? rect.x + rect.width - padding - width
                        : rect.x + padding;
                  const y =
                    Math.round(
                      rect.y +
                        rect.height / 2 +
                        metrics.actualBoundingBoxAscent / 2,
                    ) + 2.5;
                  ctx.beginPath();
                  ctx.moveTo(x, y);
                  ctx.lineTo(x + width, y);
                  ctx.globalAlpha = underlineAmount;
                  ctx.lineWidth = 1;
                  ctx.strokeStyle = TEXT_ACTION_COLOR;
                  ctx.stroke();
                  ctx.restore();
                  return;
                }
                if (
                  args.cell.kind === GridCellKind.Bubble &&
                  column?.contentAlign === "center"
                ) {
                  const textWidth = ctx.measureText(
                    column.getText(rows[row]),
                  ).width;
                  ctx.save();
                  ctx.translate(
                    Math.max(
                      0,
                      (rect.width - textWidth - cellTheme.bubblePadding * 2) /
                        2 -
                        cellTheme.cellHorizontalPadding,
                    ),
                    0,
                  );
                  drawContent();
                  ctx.restore();
                  return;
                }
                // 글자가 없는 칸은 눌 수 있는 동작이 없으므로 빈 단추 테두리를 그리지 않음.
                if (
                  !column?.onActivate ||
                  column.actionDisplay === "text" ||
                  !rows[row] ||
                  !column.getText(rows[row])
                ) {
                  drawContent();
                  return;
                }
                const buttonHeight = 22;
                const buttonWidth = Math.min(56, rect.width - 16);
                ctx.save();
                ctx.beginPath();
                ctx.roundRect(
                  rect.x + (rect.width - buttonWidth) / 2,
                  rect.y + (rect.height - buttonHeight) / 2,
                  buttonWidth,
                  buttonHeight,
                  4,
                );
                const hovered = hoverAmount > 0;
                ctx.fillStyle = hovered
                  ? cellTheme.accentColor
                  : cellTheme.bgCell;
                ctx.fill();
                ctx.lineWidth = 0.5;
                ctx.strokeStyle = cellTheme.accentColor;
                ctx.stroke();
                ctx.fillStyle = hovered
                  ? cellTheme.accentFg
                  : cellTheme.accentColor;
                ctx.font = `${cellTheme.baseFontStyle} ${cellTheme.fontFamily}`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(
                  column.getText(rows[row]),
                  rect.x + rect.width / 2,
                  rect.y + rect.height / 2,
                );
                ctx.restore();
              }}
              theme={
                rows.length === 0
                  ? {
                      ...theme,
                      borderColor: "transparent",
                      horizontalBorderColor: "transparent",
                      headerBottomBorderColor: theme.borderColor,
                    }
                  : theme
              }
              rowHeight={rowHeights ? getRowHeight : rowHeight}
              headerHeight={GRID_HEADER_HEIGHT}
              rowMarkers={
                selectionMode === "none"
                  ? "none"
                  : {
                      kind: "checkbox-visible",
                      width: GRID_MARKER_WIDTH,
                      checkboxStyle: "square",
                      headerDisabled: true,
                    }
              }
              rowSelect={hasSelectableRows ? "multi" : "none"}
              rowSelectionMode="multi"
              rangeSelect="rect"
              drawFocusRing={
                !current ||
                (current.range.width === 1 && current.range.height === 1)
              }
              columnSelect="none"
              gridSelection={gridSelection}
              rowSelectionBlending="mixed"
              rangeSelectionBlending="mixed"
              onGridSelectionChange={(next) => {
                if (loading || isTransitioning()) return;
                setCurrent(next.current);
                const contextCell = contextMenuCell.current;
                contextMenuCell.current = undefined;
                if (
                  contextCell &&
                  next.current?.cell[0] === contextCell[0] &&
                  next.current.cell[1] === contextCell[1]
                )
                  return;
                // Glide는 우클릭·방향키의 셀 포커스 이동에도 선택을 알림. 행 체크가 같으면
                // 부모의 조회 결과·열린 메뉴를 불필요하게 다시 만들지 않음.
                if (
                  selectionMode === "none" ||
                  next.rows.equals(gridSelection.rows)
                )
                  return;
                onSelectionChange((previous) =>
                  reconcileSelection(
                    previous,
                    next.rows,
                    rows,
                    getRowId,
                    canChooseRow,
                  ),
                );
              }}
              drawHeader={drawHeader}
              onHeaderClicked={(index, event) => {
                if (columns[index] && !event.isEdge)
                  sortColumn(
                    columns[index].id,
                    headerSortDirection(
                      event.localEventX,
                      event.localEventY,
                      event.bounds.width,
                      event.bounds.height,
                    ),
                  );
              }}
              onKeyDown={(event) => {
                if (loading || isTransitioning()) {
                  if (event.key !== "Tab") event.cancel();
                  return;
                }
                if (
                  desktop &&
                  contextMenu &&
                  (event.key === "ContextMenu" ||
                    (event.shiftKey && event.key === "F10"))
                ) {
                  const cell = event.location ?? current?.cell;
                  if (!cell) return;
                  const bounds =
                    event.bounds ??
                    gridRef.current?.getBounds(cell[0], cell[1]);
                  if (!bounds) return;
                  event.cancel();
                  openRowMenu(cell[0], cell[1], {
                    x: bounds.x,
                    y: bounds.y + bounds.height,
                  });
                  return;
                }
                if (
                  event.altKey &&
                  (event.key === "ArrowUp" || event.key === "ArrowDown") &&
                  event.location
                ) {
                  const column = columns[event.location[0]];
                  if (column && column.sortable !== false) {
                    event.cancel();
                    sortColumn(column.id, event.key === "ArrowDown");
                  }
                }
              }}
              onColumnResize={
                fitColumnsActive
                  ? undefined
                  : (column, width) => {
                      cancelTransition();
                      if (column.id)
                        setWidths((current) => ({
                          ...current,
                          [column.id!]: width,
                        }));
                    }
              }
              minColumnWidth={56}
              maxColumnWidth={600}
              getRowThemeOverride={(index) => {
                const row = rows[index];
                if (row && isSummaryRow?.(row))
                  return {
                    bgCell: token["lb-color-bg-card-header"],
                    textDark: token["lb-color-text-strong"],
                    baseFontStyle: `${GRID_WEIGHT_SEMIBOLD} ${GRID_TEXT_BODY}`,
                  };
                if (row && !canChooseRow(row))
                  return {
                    textDark: token["lb-color-text-disabled"],
                    bgCell: token["lb-color-bg-subtle"],
                  };
                return desktop && row && isHighlightedRow?.(row)
                  ? { bgCell: token["lb-color-success-bg"] }
                  : undefined;
              }}
              onDelete={() => false}
              onPaste={false}
              getCellsForSelection={true}
            />
          )}
          {refreshing && (
            <span className="lb-grid-refresh-status" role="status">
              목록을 갱신하는 중…
            </span>
          )}
          {cellEditor && (
            <input
              ref={editorRef}
              className="lb-grid-cell-editor"
              aria-label={`${columns.find((column) => column.id === cellEditor.columnId)?.title ?? cellEditor.columnId} 수정`}
              value={cellEditor.value}
              style={{
                left: cellEditor.left,
                top: cellEditor.top,
                width: cellEditor.width,
                height: cellEditor.height,
              }}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) =>
                setCellEditor((current) =>
                  current ? { ...current, value: event.target.value } : current,
                )
              }
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Enter") {
                  event.preventDefault();
                  finishCellEditor(true);
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  finishCellEditor(false);
                }
              }}
              onBlur={() => finishCellEditor(true)}
            />
          )}
          {!loading && !error && fontReady && rows.length === 0 && (
            <div className="lb-grid-empty-overlay">
              <EmptyState description={emptyDescription} />
            </div>
          )}
        </div>
        {pagination && <Pagination {...pagination} />}
      </div>
      {rowMenu && contextMenu && !loading && !error && desktop && (
        <ContextMenu
          label={`${label} 작업`}
          anchor={rowMenu.anchor}
          items={contextMenu(rowMenu.row)}
          returnFocus={rowMenu.returnFocus}
          onClose={() => setRowMenu(undefined)}
        />
      )}
      {imagePreview &&
        createPortal(
          <div
            className="lb-grid-image-preview"
            style={{
              left: imagePreview.left,
              top: imagePreview.top,
              width: imagePreview.size,
              height: imagePreview.size,
            }}
            aria-hidden="true"
          >
            <img
              src={imagePreview.url}
              alt=""
              onError={() => setImagePreview(undefined)}
            />
          </div>,
          document.body,
        )}
    </Card>
  );
}
