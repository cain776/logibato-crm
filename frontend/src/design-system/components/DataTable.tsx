import { Suspense, lazy, type ReactNode } from 'react';
import type { DataTableProps } from './Pagination';
import { LoadingPopup } from './LoadingPopup';

export { Pagination } from './Pagination';
export type { TablePagination, DataTableProps } from './Pagination';

// 목록 그리드는 glide-data-grid에 의존해 번들이 큼. 로그인·대시보드처럼 목록이 없는 화면이
// 이를 내려받지 않도록 실제로 그릴 때 불러옴.
const LazyGrid = lazy(() => import('./DataGrid'));
const LazyGroupedTable = lazy(() => import('./RowGroupedTable'));

export function DataTable<T>(props: DataTableProps<T>) {
  // React.lazy는 제네릭을 보존하지 못하므로 호출부 타입을 유지하려면 여기서 한 번 좁혀야 함.
  const Grid = (props.rowGrouping ? LazyGroupedTable : LazyGrid) as unknown as (props: DataTableProps<T>) => ReactNode;
  return (
    <Suspense fallback={<LoadingPopup message="이동 중입니다." />}>
      <Grid {...props} />
    </Suspense>
  );
}
