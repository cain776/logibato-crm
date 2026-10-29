import {
  activityTypeTone,
  caseStatusLabels,
  caseStatusTone,
  ownerName,
  type CaseView,
  type Settings,
} from '../../entities/crm/model';
import { column } from '../../entities/crm/table';

/** 활동·일정 › 활동 기록 표 컬럼임(기획 11.3). 지난 다음 연락일(끝내지 않은 할 일)은 danger임. */
export function activityColumns(settings: Settings | undefined, now: string) {
  const open = (row: CaseView) => row.status === 'open';
  return [
    column<CaseView>('startedAt', '시작일', 100, (row) => row.startedAt ?? ''),
    column<CaseView>('type', '유형', 72, (row) => row.type ?? '', {
      tone: (row) => activityTypeTone(row.type),
      contentAlign: 'center',
    }),
    column<CaseView>('companyName', '업체', 120, (row) => row.companyName ?? ''),
    column<CaseView>('business', '사업', 110, (row) => row.business ?? ''),
    column<CaseView>('owner', '담당자', 72, (row) => ownerName(settings, row.ownerId)),
    column<CaseView>('title', '제목', 200, (row) => row.title, { grow: 2 }),
    column<CaseView>('status', '상태', 64, (row) => caseStatusLabels[row.status], {
      tone: (row) => caseStatusTone(row.status),
      contentAlign: 'center',
    }),
    column<CaseView>('content', '내용', 300, (row) => row.content ?? '', { grow: 3 }),
    column<CaseView>('nextContactAt', '다음 연락일', 100, (row) => row.nextContactAt ?? '', {
      getLines: (row) => [row.nextContactAt || '-'],
      tone: (row) =>
        open(row) && !row.nextActionDone && row.nextContactAt && row.nextContactAt < now
          ? 'danger'
          : undefined,
    }),
    column<CaseView>(
      'nextAction',
      '다음 할 일',
      160,
      (row) => (row.nextAction ? `${row.nextAction}${row.nextActionDone ? ' (완료)' : ''}` : ''),
      { grow: 1 },
    ),
  ];
}
