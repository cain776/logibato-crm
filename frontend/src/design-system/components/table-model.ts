import {
  CompactSelection,
  GridCellKind,
  type GridCell,
  type Theme,
} from '@glideapps/glide-data-grid';
import { cssTokens } from '../styles/css-tokens';

export type RowSelectionState = Record<string, boolean>;
export type SortingState = { id: string; desc: boolean }[];
export type OnChangeFn<T> = (update: T | ((previous: T) => T)) => void;
export type CellTone = 'success' | 'danger' | 'info' | 'warning' | 'neutral';

/** Canvas cells receive display values, never React elements or server DTOs. */
export type DataColumn<T> = {
  id: string;
  title: string;
  width: number;
  /** Distribute unused table width proportionally; omitted keeps a fixed width. */
  grow?: number;
  getText: (row: T) => string;
  /** 편집 가능한 셀의 원본 입력값. 표시용 쉼표·대시와 구분함. */
  getEditText?: (row: T) => string;
  editable?: (row: T) => boolean;
  /** 한 셀 안에서 같은 높이의 하위 줄을 표시함. 행 높이는 가장 많은 하위 줄에 맞춤. */
  getLines?: (row: T) => readonly string[];
  contentAlign?: 'left' | 'center' | 'right';
  headerAlign?: 'left' | 'center';
  /** 값이 없는 줄에서 undefined를 돌려주면 배지 없이 일반 글자로 그림. */
  tone?: (row: T) => CellTone | undefined;
  cellDisplay?: 'text' | 'image';
  sortable?: boolean;
  onActivate?: (row: T) => void;
  actionDisplay?: 'button' | 'text';
  /** 글자 동작 칸의 밑줄 표시임. 기본 hover이며 always는 항상 표시함. */
  actionUnderline?: 'hover' | 'always';
};

/** 표 안에서 눌러 상세를 여는 글자 동작 칸은 --lb-color-info 링크 색을 씀. */
export const TEXT_ACTION_COLOR = cssTokens['lb-color-info'];

/** 상태 배지는 CSS 배지(.lb-badge--*)와 같은 --lb-color-success·danger·info·warning 계열 색임. */
const tones: Record<CellTone, Partial<Theme>> = {
  success: {
    bgBubble: cssTokens['lb-color-success-bg'],
    textBubble: cssTokens['lb-color-success'],
  },
  danger: { bgBubble: cssTokens['lb-color-danger-bg'], textBubble: cssTokens['lb-color-danger'] },
  info: { bgBubble: cssTokens['lb-color-info-bg'], textBubble: cssTokens['lb-color-info'] },
  warning: {
    bgBubble: cssTokens['lb-color-warning-bg'],
    textBubble: cssTokens['lb-color-warning'],
  },
  neutral: {
    bgBubble: cssTokens['lb-color-bg-hover'],
    textBubble: cssTokens['lb-color-text-secondary'],
  },
};

export function toGridCell<T>(column: DataColumn<T>, row: T): GridCell {
  const value = column.getLines?.(row).join('\n') ?? column.getText(row);
  const editable = column.editable?.(row) ?? false;
  if (column.cellDisplay === 'image' && value) {
    return {
      kind: GridCellKind.Image,
      data: [value],
      displayData: [value],
      readonly: true,
      rounding: 4,
      contentAlign: 'center',
      cursor: 'zoom-in',
      copyData: value,
      allowOverlay: false,
    };
  }
  const tone = column.tone?.(row);
  if (tone) {
    return {
      kind: GridCellKind.Bubble,
      data: [value],
      allowOverlay: false,
      themeOverride: tones[tone],
      contentAlign: column.contentAlign,
    };
  }
  return {
    kind: GridCellKind.Text,
    data: editable ? (column.getEditText?.(row) ?? value) : value,
    displayData: value,
    contentAlign: column.contentAlign,
    readonly: true,
    cursor: editable ? 'text' : column.onActivate ? 'pointer' : undefined,
    hoverEffect: !!column.onActivate,
    // 글자 동작 칸은 링크처럼 파란 글자로 두고, 호버 배경 대신 DataGrid가 글자 아래 밑줄을 그림.
    ...(column.onActivate && column.actionDisplay === 'text'
      ? {
          themeOverride: { textDark: TEXT_ACTION_COLOR },
          hoverEffectTheme: { bgColor: 'transparent', fullSize: false },
        }
      : {}),
    allowOverlay: false,
  };
}

export function selectedIndices<T>(
  rows: readonly T[],
  getRowId: (row: T) => string,
  selection: RowSelectionState,
  canSelectRow?: (row: T) => boolean,
): CompactSelection {
  let indices = CompactSelection.empty();
  rows.forEach((row, index) => {
    if (selection[getRowId(row)] && (canSelectRow?.(row) ?? true)) indices = indices.add(index);
  });
  return indices;
}

/** Only the visible page is reconciled. Off-page selection remains the caller's choice. */
export function reconcileSelection<T>(
  previous: RowSelectionState,
  indices: CompactSelection,
  rows: readonly T[],
  getRowId: (row: T) => string,
  canSelectRow?: (row: T) => boolean,
): RowSelectionState {
  const next = { ...previous };
  rows.forEach((row, index) => {
    const id = getRowId(row);
    if (indices.hasIndex(index) && (canSelectRow?.(row) ?? true)) next[id] = true;
    else delete next[id];
  });
  return next;
}

export function nextSorting(current: SortingState, id: string): SortingState {
  const sort = current[0];
  return sort?.id !== id ? [{ id, desc: false }] : sort.desc ? [] : [{ id, desc: true }];
}

// 표시용 숫자는 toLocaleString으로 1,000처럼 쉼표가 붙음. 글자 비교는 numeric 옵션을 줘도 쉼표에서 끊겨
// 1,000이 200보다 앞에 오므로, 양쪽이 모두 숫자 모양이면 숫자로 비교함.
const NUMBER_TEXT = /^-?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/;

function decimalParts(value: string) {
  const [whole, fraction = ''] = value.replaceAll(',', '').replace(/^-/, '').split('.');
  const integer = whole.replace(/^0+/, '') || '0';
  const decimal = fraction.replace(/0+$/, '');
  return {
    integer,
    decimal,
    sign: integer === '0' && !decimal ? 0 : value.startsWith('-') ? -1 : 1,
  };
}

/** 표 정렬용 비교임. 숫자 모양 문자열은 값으로, 나머지는 한국어 자연 정렬로 비교함. */
export function compareCellText(left: string, right: string) {
  if (NUMBER_TEXT.test(left) && NUMBER_TEXT.test(right)) {
    const a = decimalParts(left);
    const b = decimalParts(right);
    if (a.sign !== b.sign) return a.sign - b.sign;
    // 부호·앞자리/끝자리 0을 정리한 뒤 비교해 큰 정수와 소수의 정밀도를 유지함.
    const magnitude =
      a.integer.length - b.integer.length ||
      (a.integer > b.integer ? 1 : a.integer < b.integer ? -1 : 0) ||
      (a.decimal > b.decimal ? 1 : a.decimal < b.decimal ? -1 : 0);
    return magnitude ? magnitude * a.sign : 0;
  }
  return left.localeCompare(right, 'ko', { numeric: true });
}
