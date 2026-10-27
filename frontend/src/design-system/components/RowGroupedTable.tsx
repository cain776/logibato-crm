import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { Button, EmptyState, StatusBadge } from './controls';
import { Card } from './Card';
import { ContextMenu } from './ContextMenu';
import { Icon } from './Icon';
import { Pagination, type DataTableProps } from './Pagination';
import { useExpandedPanelIsolation, usePanelExpanded } from './panel-state';
import { nextSorting, type DataColumn } from './table-model';
import { SORT_HIT_WIDTH } from './grid-header';
import { GRID_ROW_HEIGHT } from './useGridRowHeight';
import './row-grouped-table.css';

/** 페이지에 실제로 전달된 연속 행만 묶음. 같은 이름이어도 키가 다르면 별도 그룹임. */
function groupSpans<T>(rows: readonly T[], getKey: (row: T) => string): number[] {
  const spans = rows.map(() => 0);
  for (let start = 0; start < rows.length;) {
    const key = getKey(rows[start]);
    let end = start + 1;
    while (end < rows.length && getKey(rows[end]) === key) end++;
    spans[start] = end - start;
    start = end;
  }
  return spans;
}

/** 세로 병합이 필요한 목록의 opt-in DOM 표임. 각 데이터 행의 식별자·선택·열기는 그대로 유지함. */
export default function RowGroupedTable<T>({
  label, rows, columns, getRowId, rowGrouping, selection, onSelectionChange,
  selectionMode = 'multiple', canSelectRow, sorting, onSortingChange, pagination,
  toolbar, expandable = true, loading = false, error, onRetry, onRowActivate,
  contextMenu, activateOnClick = false, isSummaryRow, isHighlightedRow,
  emptyDescription = '조건을 변경해 다시 조회하세요.',
}: DataTableProps<T>) {
  const [storedExpanded, setExpanded] = usePanelExpanded(false);
  const expanded = expandable && storedExpanded;
  const tableRef = useRef<HTMLElement>(null);
  const allRef = useRef<HTMLInputElement>(null);
  const contentId = useId();
  const blocked = loading || !!error;
  const [rowMenu, setRowMenu] = useState<{
    row: T; anchor: { x: number; y: number }; returnFocus: HTMLElement | null;
  }>();
  useExpandedPanelIsolation(tableRef, expanded);
  const spans = useMemo(() => rowGrouping ? groupSpans(rows, rowGrouping.getKey) : rows.map(() => 1), [rows, rowGrouping]);
  const merged = new Set(rowGrouping?.columnIds ?? []);
  const canChoose = (row: T) => !isSummaryRow?.(row) && (canSelectRow?.(row) ?? true);
  const selectable = rows.filter(canChoose);
  const checked = selectable.filter((row) => selection[getRowId(row)]).length;
  const allChecked = selectable.length > 0 && checked === selectable.length;
  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = checked > 0 && !allChecked;
  }, [checked, allChecked]);
  useEffect(() => setRowMenu(undefined), [rows, columns, sorting, loading, error, expanded]);

  function selectRows(items: readonly T[], value: boolean) {
    onSelectionChange((previous) => {
      const next = { ...previous };
      for (const row of items) {
        const id = getRowId(row);
        if (value && canChoose(row)) next[id] = true;
        else delete next[id];
      }
      return next;
    });
  }
  function activate(row: T) {
    if (!blocked && !isSummaryRow?.(row)) onRowActivate?.(row);
  }
  function sort(column: DataColumn<T>, descending?: boolean) {
    if (blocked || column.sortable === false) return;
    const next = descending === undefined ? nextSorting(sorting, column.id) : [{ id: column.id, desc: descending }];
    if (JSON.stringify(next) === JSON.stringify(sorting)) return;
    onSortingChange(next);
  }
  function keyDown(event: KeyboardEvent<HTMLTableRowElement>, row: T) {
    if (event.target !== event.currentTarget || blocked) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      activate(row);
    } else if (contextMenu && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
      event.preventDefault();
      const bounds = event.currentTarget.getBoundingClientRect();
      setRowMenu({ row, anchor: { x: bounds.left, y: bounds.bottom }, returnFocus: event.currentTarget });
    }
  }
  function cellContent(column: DataColumn<T>, row: T): ReactNode {
    const text = column.getText(row);
    const tone = column.tone?.(row);
    if (column.onActivate && text) return (
      <Button
        size="sm"
        variant={column.actionDisplay === 'text' ? 'link' : 'default'}
        className={column.actionUnderline === 'always' ? 'lb-grouped-action--underlined' : undefined}
        disabled={blocked}
        onClick={(event) => { event.stopPropagation(); column.onActivate?.(row); }}
        onDoubleClick={(event) => event.stopPropagation()}
      >{text}</Button>
    );
    if (tone && text) return <StatusBadge tone={tone}>{text}</StatusBadge>;
    if (column.cellDisplay === 'image' && text) return <img className="lb-grouped-image" src={text} alt="" />;
    const lines = column.getLines?.(row);
    return lines ? lines.join('\n') : text;
  }
  const columnCount = columns.length + (selectionMode === 'none' ? 0 : 1);
  const widths = columns.reduce((total, column) => total + column.width, selectionMode === 'none' ? 0 : 32);

  return (
    <Card ref={tableRef} className={`lb-table-card${expanded ? ' lb-table-expanded' : ''}`} aria-label={label} aria-busy={loading}>
      <div className="lb-table-heading">
        {toolbar ? <div className="lb-table-toolbar">{toolbar}</div> : <span className="lb-table-title">{label}</span>}
        {expandable && <Button variant="ghost" className="lb-table-toggle" aria-label={`데이터 테이블 ${expanded ? '접기' : '펼치기'}`} aria-pressed={expanded} aria-controls={contentId} onClick={() => setExpanded(!expanded)}>
          {expanded ? '접기' : '펼치기'}<Icon name="chevron" size="sm" className={expanded ? '' : 'rotate-180'} />
        </Button>}
      </div>
      <div id={contentId} className="lb-table-body">
        <div className="lb-grouped-viewport" onScroll={() => setRowMenu(undefined)}>
          <table className="lb-simple-table lb-row-grouped-table" aria-label={`${label} 데이터`} style={{
            minWidth: widths,
            '--lb-grouped-header-height': `${GRID_ROW_HEIGHT}px`,
            '--lb-grouped-sort-hit-width': `${SORT_HIT_WIDTH}px`,
          } as CSSProperties}>
            <colgroup>
              {selectionMode !== 'none' && <col className="lb-grouped-marker" />}
              {columns.map((column) => <col key={column.id} style={{ width: column.width }} />)}
            </colgroup>
            <thead><tr>
              {selectionMode !== 'none' && <th scope="col"><input ref={allRef} type="checkbox" aria-label="현재 페이지 전체 선택" checked={allChecked} disabled={blocked || !selectable.length} onClick={(event) => event.stopPropagation()} onChange={() => selectRows(rows, !allChecked)} /></th>}
              {columns.map((column) => {
                const active = sorting[0]?.id === column.id;
                return <th key={column.id} scope="col" className={[column.headerAlign === 'center' ? 'is-center' : '', column.sortable !== false ? 'lb-grouped-sortable-heading' : ''].filter(Boolean).join(' ')} aria-sort={active ? (sorting[0].desc ? 'descending' : 'ascending') : undefined}>
                  {column.sortable === false ? column.title : <div className="lb-grouped-column-heading" onKeyDown={(event) => {
                    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) { event.preventDefault(); sort(column, event.key === 'ArrowDown'); }
                  }}>
                    <button type="button" className="lb-grouped-sort-title" disabled={blocked} onClick={() => sort(column)}>{column.title}</button>
                    <span className="lb-grouped-sort-directions">
                      {[false, true].map((descending) => {
                        const name = `${column.title} ${descending ? '내림차순' : '오름차순'}`;
                        return <button key={String(descending)} type="button" className={`lb-grouped-sort-direction ${descending ? 'is-descending' : 'is-ascending'}`}
                          disabled={blocked} title={name} aria-label={name} aria-pressed={active && sorting[0].desc === descending}
                          onClick={() => sort(column, descending)}>
                          <svg width="7" height="4" viewBox="0 0 7 4" aria-hidden="true" focusable="false">
                            <path d={descending ? 'M 0 0 H 7 L 3.5 4 Z' : 'M 0 4 H 7 L 3.5 0 Z'} />
                          </svg>
                        </button>;
                      })}
                    </span>
                  </div>}
                </th>;
              })}
            </tr></thead>
            <tbody>
              {blocked || !rows.length ? <tr><td colSpan={columnCount} className="lb-grouped-state">
                {error ? <div role="alert"><EmptyState title="목록을 불러오지 못했음." description={error} action={onRetry && <Button onClick={onRetry}>다시 시도</Button>} /></div>
                  : loading ? <div role="status">목록을 불러오는 중…</div>
                    : <EmptyState description={emptyDescription} />}
              </td></tr> : rows.map((row, index) => {
                const id = getRowId(row);
                const summary = !!isSummaryRow?.(row);
                return <tr key={id} tabIndex={onRowActivate && !summary ? 0 : undefined} aria-selected={selectionMode === 'none' ? undefined : !!selection[id]}
                  data-highlighted={!!isHighlightedRow?.(row)} data-summary={summary} data-disabled={!summary && !canChoose(row)}
                  onClick={(event) => { if (!(event.target as HTMLElement).closest('button, input, a') && activateOnClick) activate(row); }}
                  onDoubleClick={(event) => { if (!(event.target as HTMLElement).closest('button, input, a') && !activateOnClick) activate(row); }}
                  onKeyDown={(event) => keyDown(event, row)}
                  onContextMenu={contextMenu ? (event) => { event.preventDefault(); if (!summary) setRowMenu({ row, anchor: { x: event.clientX, y: event.clientY }, returnFocus: event.currentTarget }); } : undefined}>
                  {selectionMode !== 'none' && <td><input type="checkbox" aria-label={`${label} ${id} 선택`} checked={!!selection[id]} disabled={!canChoose(row)} onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()} onChange={(event) => selectRows([row], event.target.checked)} /></td>}
                  {columns.map((column) => {
                    if (merged.has(column.id) && spans[index] === 0) return null;
                    return <td key={column.id} rowSpan={merged.has(column.id) ? spans[index] : undefined}
                      onClick={merged.has(column.id) ? (event) => event.stopPropagation() : undefined}
                      onDoubleClick={merged.has(column.id) ? (event) => event.stopPropagation() : undefined}
                      className={column.contentAlign === 'right' ? 'is-number' : column.contentAlign === 'center' ? 'is-center' : undefined}>
                      {cellContent(column, row)}
                    </td>;
                  })}
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        {pagination && <Pagination {...pagination} disabled={pagination.disabled || blocked} />}
      </div>
      {rowMenu && contextMenu && !blocked && <ContextMenu label={`${label} 작업`} anchor={rowMenu.anchor} items={contextMenu(rowMenu.row)} returnFocus={rowMenu.returnFocus} onClose={() => setRowMenu(undefined)} />}
    </Card>
  );
}
