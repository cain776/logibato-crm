import {
  caseStatusLabels,
  caseStatusTone,
  daysSince,
  ownerName,
  pipelineStageLabel,
  pipelineStageTone,
  type CaseView,
  type CompanyView,
  type Settings,
} from '../../entities/crm/model';
import { pipelineForCase } from '../../entities/crm/pipelines';
import { column } from '../../entities/crm/table';
import { koreanDate } from '../../shared/lib/files';

/**
 * 업체 점검 표 컬럼임(기획 5.5). 미해결 안건을 업체 단계와 함께 봄. 행을 두 번 누르면 파이프라인의 안건 탭에서 고침.
 * 종료일이 지났거나 14일 넘게 고치지 않은 진행 중 안건은 danger로 표시함.
 */
export function weeklyColumns(
  settings: Settings | undefined,
  now: string,
  companyOf: (id: string) => CompanyView | undefined,
  view: 'company' | 'date' = 'company',
) {
  const open = (row: CaseView) => row.status === 'open';
  const pipelineOf = (row: CaseView) => pipelineForCase(companyOf(row.companyId), row);
  const due = column<CaseView>(
    'nextActionAt',
    '종료일',
    100,
    // 빈 종료일은 표시 문구와 분리해 오름차순·내림차순 모두 마지막에 둠.
    (row) => row.nextActionAt ?? '',
    {
      getLines: (row) => [row.nextActionAt || '-'],
      tone: (row) =>
        open(row) && row.nextActionAt && row.nextActionAt < now ? 'danger' : undefined,
    },
  );
  const started = column<CaseView>('startedAt', '시작일', 100, (row) => row.startedAt ?? '');
  // 일자별은 시작일 · 종료일을 맨 앞에 둠(묶음 기준은 종료일).
  // 표가 화면 폭(1920 기준)에 들어오도록 다른 칸은 줄이고 안건명·내용을 넓게 둠.
  return [
    ...(view === 'date' ? [started, due] : []),
    column<CaseView>('companyName', '업체', 112, (row) => row.companyName ?? ''),
    column<CaseView>('business', '사업', 120, (row) => row.business ?? ''),
    column<CaseView>(
      'companyStage',
      '사업 단계',
      130,
      (row) => pipelineStageLabel(pipelineOf(row) ?? {}) || '-',
      {
        tone: (row) => pipelineStageTone(pipelineOf(row) ?? {}),
      },
    ),
    column<CaseView>('title', '제목', 220, (row) => row.title, { grow: 2 }),
    column<CaseView>('type', '유형', 72, (row) => row.type ?? '', { contentAlign: 'center' }),
    column<CaseView>('status', '상태', 64, (row) => caseStatusLabels[row.status], {
      tone: (row) => caseStatusTone(row.status),
      contentAlign: 'center',
    }),
    column<CaseView>(
      'weeklyCheck',
      '주간 점검',
      84,
      (row) => (row.weeklyCheck ? '주간 점검' : '-'),
      {
        tone: (row) => (row.weeklyCheck ? 'info' : undefined),
        contentAlign: 'center',
      },
    ),
    column<CaseView>('owner', '담당자', 72, (row) => ownerName(settings, row.ownerId)),
    ...(view === 'company' ? [started, due] : []),
    column<CaseView>('content', '내용', 310, (row) => row.content ?? '', { grow: 3 }),
    column<CaseView>('nextAction', '다음 할 일', 150, (row) => row.nextAction ?? '', { grow: 1 }),
    column<CaseView>('nextContactAt', '다음 연락일', 100, (row) => row.nextContactAt ?? '', {
      getLines: (row) => [row.nextContactAt || '-'],
      tone: (row) =>
        open(row) && !row.nextActionDone && row.nextContactAt && row.nextContactAt < now
          ? 'danger'
          : undefined,
    }),
    column<CaseView>('updatedAt', '최근 업데이트', 108, (row) => koreanDate(row.updatedAt), {
      tone: (row) =>
        open(row) && (daysSince(koreanDate(row.updatedAt), now) ?? 99) > 14 ? 'danger' : undefined,
    }),
  ];
}
