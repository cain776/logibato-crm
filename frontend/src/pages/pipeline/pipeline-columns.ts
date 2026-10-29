import {
  businessTone,
  money,
  ownerName,
  pipelineStageLabel,
  pipelineStageTone,
  probabilityTone,
  type CompanyView,
  type Settings,
} from '../../entities/crm/model';
import { STALE_DAYS, staleDays } from '../../entities/crm/pipelines';
import { column } from '../../entities/crm/table';

/**
 * 파이프라인 목록 컬럼임(기획 5.3). 한 줄 = 업체 하나이며 앞 15개는 파이프라인 시트와 같은 순서임.
 * 진행 상황·다음 할 일·최근 업데이트는 안건에서 계산한 값임. 지난 종료일·14일 넘게 움직이지 않은 업체는 danger로 표시함.
 */
export function pipelineColumns(settings: Settings | undefined, now: string) {
  const open = (row: CompanyView) => row.stage !== 'closed';
  return [
    column<CompanyView>('quarter', '분기', 80, (row) => row.quarter ?? '', {
      contentAlign: 'center',
    }),
    // 시트 Creation Date(파이프라인 줄 생성일)임. 안건 시작일과 헷갈리지 않게 시트 이름을 그대로 씀.
    column<CompanyView>('openedAt', 'Creation Date', 110, (row) => row.openedAt ?? ''),
    column<CompanyView>('owner', '담당자', 90, (row) => ownerName(settings, row.ownerId)),
    column<CompanyView>('name', '업체명', 160, (row) => row.name),
    column<CompanyView>(
      'probability',
      '확률',
      64,
      (row) => (row.probability === undefined ? '' : `${row.probability}%`),
      {
        contentAlign: 'center',
        tone: (row) => probabilityTone(row.probability),
      },
    ),
    column<CompanyView>('stage', '단계', 140, (row) => pipelineStageLabel(row), {
      tone: (row) => pipelineStageTone(row),
    }),
    column<CompanyView>('services', '사업', 140, (row) => row.services.join(' · '), {
      tone: (row) => businessTone(row.services),
    }),
    column<CompanyView>('routes', '서비스', 140, (row) => (row.routes ?? []).join(' · ')),
    column<CompanyView>('expectedVolume', '예상 물량', 110, (row) => row.expectedVolume ?? ''),
    column<CompanyView>(
      'expectedRevenue',
      '예상 매출',
      130,
      (row) => money(row.expectedRevenue, row.revenueCurrency),
      {
        contentAlign: 'right',
      },
    ),
    column<CompanyView>('expectedStartAt', '개시 예정', 100, (row) => row.expectedStartAt ?? ''),
    column<CompanyView>('lastSummary', '진행 상황', 260, (row) => row.lastSummary ?? '', {
      grow: 1,
    }),
    column<CompanyView>('nextAction', '다음 할 일', 200, (row) => row.nextAction ?? ''),
    column<CompanyView>('lastUpdatedAt', '최근 업데이트', 110, (row) => row.lastUpdatedAt ?? '', {
      tone: (row) => (open(row) && staleDays(row, now) >= STALE_DAYS ? 'danger' : undefined),
    }),
    column<CompanyView>('remark', '비고', 160, (row) => row.remark ?? ''),
    column<CompanyView>('openCaseCount', '진행 활동', 84, (row) => String(row.openCaseCount), {
      contentAlign: 'right',
    }),
    column<CompanyView>('nextActionAt', '종료일', 104, (row) => row.nextActionAt ?? '', {
      tone: (row) =>
        open(row) && row.nextActionAt && row.nextActionAt < now ? 'danger' : undefined,
    }),
    column<CompanyView>('category', '분류', 96, (row) => row.category),
  ];
}
