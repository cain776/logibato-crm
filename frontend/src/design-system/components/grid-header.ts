import { getMiddleCenterBias, type DataEditorProps } from '@glideapps/glide-data-grid';
import { cssTokens } from '../styles/css-tokens';
import type { DataColumn, SortingState } from './table-model';

export const SORT_HIT_WIDTH = 26;

/** Header coordinates are local to each column, including after horizontal scrolling/resizing. */
export function headerSortDirection(x: number, y: number, width: number, height: number) {
  if (x < width - SORT_HIT_WIDTH || x > width - 5) return undefined;
  return y >= height / 2;
}

export function drawSortHeader<T>(
  columns: readonly DataColumn<T>[],
  sorting: SortingState,
): NonNullable<DataEditorProps['drawHeader']> {
  return ({ ctx, rect, columnIndex, theme }, drawContent) => {
    const column = columns[columnIndex];
    if (!column) {
      drawContent();
      return;
    }
    if (column.headerAlign === 'center') {
      ctx.save();
      ctx.beginPath();
      ctx.rect(rect.x, rect.y, rect.width, rect.height);
      ctx.clip();
      ctx.fillStyle = theme.textHeader;
      ctx.font = `${theme.headerFontStyle} ${theme.fontFamily}`;
      ctx.textAlign = 'center';
      // Glide 기본 제목과 같은 기준선이어야 getMiddleCenterBias 보정이 맞아 체크박스·정렬 표시와 수평이 됨.
      ctx.textBaseline = 'middle';
      ctx.fillText(
        column.title,
        rect.x + rect.width / 2,
        rect.y + rect.height / 2 + getMiddleCenterBias(ctx, ctx.font),
      );
      ctx.restore();
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.rect(rect.x, rect.y, Math.max(0, rect.width - SORT_HIT_WIDTH), rect.height);
      ctx.clip();
      drawContent();
      ctx.restore();
    }
    if (column.sortable === false) return;
    const x = rect.x + rect.width - 14;
    const middle = rect.y + rect.height / 2;
    const active = sorting[0]?.id === column.id ? sorting[0].desc : undefined;
    ctx.save();
    for (const desc of [false, true]) {
      const y = middle + (desc ? 4 : -4);
      ctx.fillStyle = active === desc ? theme.accentColor : cssTokens['lb-color-text-disabled'];
      ctx.beginPath();
      ctx.moveTo(x - 3.5, y + (desc ? -2 : 2));
      ctx.lineTo(x + 3.5, y + (desc ? -2 : 2));
      ctx.lineTo(x, y + (desc ? 2 : -2));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };
}
