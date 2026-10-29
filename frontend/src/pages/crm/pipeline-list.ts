import {
  openPipelineStages,
  options,
  ownerOptions,
  selectionOptions,
  stageLabels,
  userName,
  type CompanyView,
  type Settings,
} from '../../entities/crm/model';
import { staleDays, type PipelineView } from '../../entities/crm/pipelines';
import { matchesKeyword } from '../../entities/crm/table';

// 파이프라인 웹 표와 모바일 카드 목록이 함께 쓰는 검색 조건·기본 순서임.

// 기본은 진행 중 업체만 보임. 진행 중은 마감 전 업체와, 마감됐어도 진행 중 안건이 남은 업체(업체 점검과 같은 안건)임.
// 수주·실주로 마감된 업체 전체는 진행 상태 '마감'·'전체'로 봄.
export const emptyPipelineFilters = {
  status: 'open',
  keyword: '',
  quarter: '',
  category: '',
  company: '',
  stage: '',
  service: '',
  owner: '',
  unchecked: '',
  from: '',
  to: '',
};
export type PipelineFilters = typeof emptyPipelineFilters;

const allOption = (label: string) => ({ value: '', label });

/** 검색 조건 Select의 선택지임. 웹 검색 조건과 모바일 필터 시트가 같은 값을 씀. 업체는 파이프라인에 줄이 있는 업체임. */
export function pipelineFilterOptions(
  settings: Settings | undefined,
  quarters: readonly string[],
  pipelines: readonly PipelineView[],
) {
  return {
    status: [
      { value: 'open', label: '진행 중' },
      { value: 'closed', label: '마감' },
      allOption('전체 상태'),
    ],
    quarter: [allOption('전체 분기'), ...quarters.map((value) => ({ value, label: value }))],
    category: [allOption('전체 분류'), ...selectionOptions(settings, 'category')],
    company: companyFilterOptions(pipelines, ''),
    stage: [allOption('전체 단계'), ...options(stageLabels, openPipelineStages)],
    service: [allOption('전체 사업'), ...selectionOptions(settings, 'serviceType')],
    owner: [allOption('전체 담당자'), ...ownerOptions(settings)],
    unchecked: [
      allOption('기간 전체'),
      { value: '7', label: '7일 이상' },
      { value: '14', label: '14일 이상' },
      { value: '30', label: '30일 이상' },
    ],
  };
}

/** 업체 선택지임. 분류를 고르면 그 분류의 업체만 보임(파이프라인에 줄이 있는 업체, 이름순). */
export function companyFilterOptions(pipelines: readonly PipelineView[], category: string) {
  const companies = new Map(
    pipelines
      .filter((row) => !category || row.category === category)
      .map((row) => [row.id, row.name]),
  );
  return [
    allOption('전체 업체'),
    ...[...companies]
      .sort((a, b) => a[1].localeCompare(b[1], 'ko'))
      .map(([value, label]) => ({ value, label })),
  ];
}

/** 분류를 바꿀 때 고른 업체가 새 분류에 없으면 업체 선택을 비움. */
export function withCategory(
  filters: PipelineFilters,
  category: string,
  pipelines: readonly PipelineView[],
): PipelineFilters {
  const keeps =
    !filters.company ||
    pipelines.some((row) => row.id === filters.company && (!category || row.category === category));
  return { ...filters, category, company: keeps ? filters.company : '' };
}

/** 담당자 기본 순서임. 목록에 없는 담당자는 이름순으로 그 뒤에 둠. */
const ownerOrder = ['Michael', 'Colin'];
const desc = (a?: string, b?: string) =>
  (b ?? '').localeCompare(a ?? '') || Number(!a) - Number(!b);
/** 파이프라인 기본 순서: 분기 최신 → 담당자 → Creation Date 최신 → 확률 높은 순 → 업체명. 빈 값은 뒤로 감. */
function pipelineOrder(a: CompanyView, b: CompanyView, owner: (id: string) => string) {
  const rank = (row: CompanyView) => {
    const index = ownerOrder.indexOf(owner(row.ownerId));
    return index < 0 ? ownerOrder.length : index;
  };
  return (
    desc(a.quarter, b.quarter) ||
    rank(a) - rank(b) ||
    owner(a.ownerId).localeCompare(owner(b.ownerId), 'ko') ||
    // 화면의 'Creation Date' 칸(파이프라인 줄 생성일)과 같은 값임.
    desc(a.openedAt, b.openedAt) ||
    (b.probability ?? -1) - (a.probability ?? -1) ||
    a.name.localeCompare(b.name, 'ko')
  );
}

/** 검색 조건에 맞는 줄을 기본 순서로 돌려줌. */
export function filterPipelines(
  pipelines: readonly PipelineView[],
  filters: PipelineFilters,
  now: string,
  settings: Settings | undefined,
) {
  const unchecked = Number(filters.unchecked);
  return pipelines
    .filter(
      (row) =>
        matchesKeyword(filters.keyword, [
          row.name,
          row.business,
          ...row.aliases,
          ...(row.routes ?? []),
          row.lastSummary,
          row.nextAction,
          row.remark,
        ]) &&
        (!filters.status ||
          (filters.status === 'closed'
            ? row.stage === 'closed'
            : row.stage !== 'closed' || row.companyOpenCaseCount > 0)) &&
        (!filters.quarter || row.quarter === filters.quarter) &&
        (!filters.category || row.category === filters.category) &&
        (!filters.company || row.id === filters.company) &&
        (!filters.stage || row.stage === filters.stage) &&
        (!filters.service || row.services.includes(filters.service)) &&
        (!filters.owner || row.ownerId === filters.owner) &&
        (!filters.from || (!!row.lastUpdatedAt && row.lastUpdatedAt >= filters.from)) &&
        (!filters.to || (!!row.lastUpdatedAt && row.lastUpdatedAt <= filters.to)) &&
        (!unchecked || (row.stage !== 'closed' && staleDays(row, now) >= unchecked)),
    )
    .sort((a, b) => pipelineOrder(a, b, (id) => userName(settings, id)));
}

/** 기본값과 다른 검색 조건 수임. 검색어는 검색칸에 보이므로 세지 않음. */
export const changedFilterCount = (filters: PipelineFilters) =>
  (Object.keys(emptyPipelineFilters) as (keyof PipelineFilters)[]).filter(
    (key) => key !== 'keyword' && filters[key] !== emptyPipelineFilters[key],
  ).length;

/** 날짜가 속한 분기임(`2026-Q4`). */
export const quarterOf = (date: string) =>
  `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`;
