import type { CaseView } from '../../entities/crm/model';
import { useSave } from '../../entities/crm/queries';
import { api, errorMessage } from '../../shared/api/client';

// 업체 점검의 안건 목록(웹 표·모바일 카드)이 함께 쓰는 조건·순서·동작임.

export const emptyCheckFilters = { business: '', owner: '', from: '', to: '' };
export type CheckFilters = typeof emptyCheckFilters;

/** 미해결 안건을 업체명 → 업체 → 종료일 순으로 둠. 빈 종료일은 뒤로 감. */
export const openCaseRows = (cases: readonly CaseView[]) =>
  cases
    .filter((row) => row.status === 'open')
    .sort(
      (a, b) =>
        (a.companyName ?? '').localeCompare(b.companyName ?? '', 'ko') ||
        a.companyId.localeCompare(b.companyId) ||
        (a.nextActionAt ?? '9999').localeCompare(b.nextActionAt ?? '9999'),
    );

export const filterCheckRows = (rows: readonly CaseView[], filters: CheckFilters) =>
  rows.filter(
    (row) =>
      (!filters.business || row.business === filters.business) &&
      (!filters.owner || row.ownerId === filters.owner) &&
      (!filters.from || (!!row.nextActionAt && row.nextActionAt >= filters.from)) &&
      (!filters.to || (!!row.nextActionAt && row.nextActionAt <= filters.to)),
  );

/** 목록에 있는 사업 선택지임. */
export const businessOptions = (rows: readonly CaseView[]) =>
  [...new Set(rows.map((row) => row.business).filter((value): value is string => !!value))]
    .sort()
    .map((value) => ({ value, label: value }));

/** 안건 삭제·주간 점검 표시/해제임. updatedAt을 보내 다른 사람이 먼저 바꿨으면 409로 거절됨. */
export function useCaseActions(onNotice: (message: string) => void) {
  const remove = useSave((item: CaseView) =>
    api('DELETE', `/cases/${encodeURIComponent(item.id)}`, { updatedAt: item.updatedAt }),
  );
  const weeklyCheck = useSave(({ item, enabled }: { item: CaseView; enabled: boolean }) =>
    api('PUT', `/cases/${encodeURIComponent(item.id)}/weekly-check`, {
      weeklyCheck: enabled,
      updatedAt: item.updatedAt,
    }),
  );
  const saving = remove.isPending || weeklyCheck.isPending;

  /** 확인 뒤 삭제함. 지웠으면 onDeleted를 부름. */
  function destroy(item: CaseView, onDeleted?: () => void) {
    if (
      saving ||
      !window.confirm(`'${item.title}' 안건을 삭제할까요? 삭제한 안건은 되돌릴 수 없습니다.`)
    )
      return;
    remove.mutate(item, {
      onSuccess: () => {
        onDeleted?.();
        onNotice('안건을 삭제했습니다.');
      },
      onError: (error) => onNotice(errorMessage(error)),
    });
  }

  async function toggleWeeklyCheck(item: CaseView) {
    if (saving) return;
    const enabled = !item.weeklyCheck;
    try {
      await weeklyCheck.mutateAsync({ item, enabled });
      onNotice(enabled ? '주간 점검 마크를 표시했습니다.' : '주간 점검 마크를 해제했습니다.');
    } catch (error) {
      onNotice(errorMessage(error));
    }
  }

  return { saving, destroy, toggleWeeklyCheck };
}
