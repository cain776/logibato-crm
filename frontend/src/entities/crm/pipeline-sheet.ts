import { money, ownerName, pipelineStageLabel, type CompanyView, type Settings } from './model';

/**
 * 영업 파이프라인 시트의 열 제목·순서임(기획 3.2). 파이프라인 XLSX 내려받기가 씀.
 * 화면 목록은 같은 순서에 한국어 제목을 쓰고, 내려받은 파일은 시트와 같은 영문 제목을 씀.
 */
export const sheetColumns = [
  { title: 'Quarter', width: 80 },
  { title: 'Creation Date', width: 100 },
  { title: 'Sales REP', width: 90 },
  { title: 'Company Name', width: 160 },
  { title: 'Won Probability', width: 100 },
  { title: 'Stage', width: 140 },
  { title: 'Business', width: 120 },
  { title: 'Service', width: 120 },
  { title: 'Est. Volume', width: 110 },
  { title: 'Est. Revenue', width: 120 },
  { title: 'Est. Start Date', width: 100 },
  { title: 'Progress', width: 320 },
  { title: 'Next Action', width: 260 },
  { title: 'Last Update', width: 100 },
  { title: 'Remark', width: 160 },
] as const;

/** 업체 × 사업별 파이프라인 행을 시트 한 줄로 바꿈. 같은 사업의 여러 서비스는 ` · `로 이음. */
export function sheetRow(row: CompanyView, settings?: Settings): string[] {
  return [
    row.quarter ?? '',
    row.openedAt ?? '',
    ownerName(settings, row.ownerId),
    row.name,
    row.probability === undefined ? '' : `${row.probability}%`,
    pipelineStageLabel(row),
    row.services.join(' · '),
    (row.routes ?? []).join(' · '),
    row.expectedVolume ?? '',
    money(row.expectedRevenue, row.revenueCurrency),
    row.expectedStartAt ?? '',
    row.lastSummary ?? '',
    row.nextAction ?? '',
    row.lastUpdatedAt ?? '',
    row.remark ?? '',
  ];
}
