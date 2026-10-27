import type { ReactNode } from "react";
import { Button } from "./controls";
import { Select } from "./Select";
import { Icon } from "./Icon";
import type { ContextMenuItem } from "./ContextMenu";
import type {
  DataColumn,
  OnChangeFn,
  RowSelectionState,
  SortingState,
} from "./table-model";

// DataTable은 그리드 본체(DataGrid)를 지연 로딩하고, DataGrid는 이 페이지 이동 영역과
// props 타입을 다시 사용함. 두 파일이 서로를 참조하면 순환이 생기므로 공용 부분을 여기에 둠.

export type TablePagination = {
  pageIndex: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  pageSizes?: readonly number[];
  disabled?: boolean;
};

export type DataTableProps<T> = {
  label: string;
  rows: T[];
  columns: readonly DataColumn<T>[];
  getRowId: (row: T) => string;
  /** 현재 페이지의 연속된 같은 키 행에서 지정한 열만 세로로 합침. 정렬·페이지는 호출부가 소유함. */
  rowGrouping?: { getKey: (row: T) => string; columnIds: readonly string[] };
  selection: RowSelectionState;
  onSelectionChange: OnChangeFn<RowSelectionState>;
  /** none은 행 선택 칸과 전체 선택을 숨김. 기본은 multiple임. */
  selectionMode?: "none" | "multiple";
  canSelectRow?: (row: T) => boolean;
  sorting: SortingState;
  onSortingChange: OnChangeFn<SortingState>;
  /** 전체 건수를 제공하지 않는 cursor 목록은 false로 두고 호출부의 이전·다음 명령을 사용함. */
  pagination: TablePagination | false;
  /** 데스크톱의 한 줄 표에서 페이지당 20행을 가용 높이에 맞춤. 기본은 기존 32px임. */
  fitPageRows?: boolean;
  /** 데스크톱에서 모든 열을 가용 폭에 비례 축소함. 기본은 false이며 수동 폭 조절을 유지함. */
  fitColumns?: boolean;
  toolbar?: ReactNode;
  expandable?: boolean;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  onRowActivate?: (row: T) => void;
  /** 데스크톱 행 우클릭·Shift+F10 메뉴임. 명령과 실행 가능 여부는 호출부가 전달함. */
  contextMenu?: (row: T) => readonly ContextMenuItem[];
  /** 편집을 허용한 셀의 입력 완료값을 도메인 화면에 전달함. */
  onCellEdit?: (row: T, columnId: string, value: string) => void;
  /**
   * true면 행을 한 번 눌러 onRowActivate를 부름. 기본은 더블클릭·Enter이며 상세 창을 여는 목록은
   * 기본값을 유지함. 재고조정처럼 행을 골라 옆 양식을 채우는 화면에서만 켬.
   */
  activateOnClick?: boolean;
  /** 합계처럼 데이터 선택·행 동작에서 제외하고 강조해서 보여 줄 행임. */
  isSummaryRow?: (row: T) => boolean;
  /** 데스크톱에서 옅은 초록 배경으로 표시함. 행 선택·동작은 유지함. */
  isHighlightedRow?: (row: T) => boolean;
  emptyDescription?: string;
};

export function Pagination({
  pageIndex,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizes = [20, 50, 100, 200],
  disabled = false,
}: TablePagination) {
  const pages = Math.ceil(total / pageSize);
  return (
    <div className="lb-pagination">
      <span>
        {total === 0
          ? "총 0건"
          : `총 ${total.toLocaleString("ko-KR")}건 중 ${(pageIndex * pageSize + 1).toLocaleString("ko-KR")}–${Math.min(total, (pageIndex + 1) * pageSize).toLocaleString("ko-KR")}`}
      </span>
      <div className="lb-page-buttons">
        <Button
          className="lb-icon-button"
          aria-label="이전 페이지"
          disabled={disabled || pageIndex <= 0 || total === 0}
          onClick={() => onPageChange(pageIndex - 1)}
        >
          <Icon name="left" size="sm" />
        </Button>
        <span aria-live="polite">
          {pages === 0 ? 0 : pageIndex + 1} / {pages}
        </span>
        <Button
          className="lb-icon-button"
          aria-label="다음 페이지"
          disabled={disabled || pageIndex + 1 >= pages}
          onClick={() => onPageChange(pageIndex + 1)}
        >
          <Icon name="right" size="sm" />
        </Button>
      </div>
      <div className="lb-page-size">
        <span>페이지당</span>
        <Select
          label="페이지당 행 수"
          disabled={disabled}
          value={String(pageSize)}
          options={[...new Set([...pageSizes, pageSize])]
            .sort((a, b) => a - b)
            .map((size) => ({ value: String(size), label: String(size) }))}
          onValueChange={(value) => onPageSizeChange(Number(value))}
        />
      </div>
    </div>
  );
}
