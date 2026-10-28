import type { CellTone } from '../../design-system';

// 서버 server/src/domain.ts와 같은 형태임. 표시 문구·배지 색은 이 파일이 소유함.

export type Contact = {
  name: string;
  title?: string;
  email?: string;
  phone?: string;
  messenger?: string;
  primary?: boolean;
  memo?: string;
};

type Base = { id: string; createdAt: string; updatedAt: string; createdBy: string };

export type CompanyStatus = 'active' | 'operating' | 'dormant' | 'closed';
export type PipelineStage = 'lead' | 'contact' | 'proposal' | 'negotiation' | 'closed';
export type CloseOutcome = 'won' | 'lost';

/** 사업별 고객화 값임(기획 5.3). 업체 최상위 값은 예전 자료와의 호환·업체 요약에 씀. */
export type Pipeline = {
  stage?: PipelineStage;
  quarter?: string;
  probability?: number;
  /** 서비스(KR-JP, KR WH 등)임. 사업은 업체의 services임. */
  routes?: string[];
  expectedVolume?: string;
  expectedRevenue?: number;
  revenueCurrency?: string;
  expectedStartAt?: string;
  openedAt?: string;
  remark?: string;
  closeOutcome?: CloseOutcome;
  closedAt?: string;
};

export type BusinessPipeline = Pipeline & {
  business: string;
  /** 서비스(시트 Service)별로 나눈 줄이면 그 서비스임. 없으면 사업 전체 한 줄임. */
  service?: string;
  ownerId?: string;
  summary?: string;
  sourceDate?: string;
  nextAction?: string;
  nextActionAt?: string;
};
export type BusinessPipelineView = BusinessPipeline & {
  openCaseCount: number;
  lastSummary?: string;
  lastUpdatedAt?: string;
};

export type Company = Base &
  Pipeline & {
    businessPipelines?: BusinessPipeline[];
    name: string;
    aliases: string[];
    category: string;
    country?: string;
    industry?: string;
    website?: string;
    /** 주소는 우편번호·기본주소(address)·상세주소로 나눠 저장함. */
    postalCode?: string;
    address?: string;
    addressDetail?: string;
    services: string[];
    status: CompanyStatus;
    ownerId: string;
    source?: string;
    referrer?: string;
    competitors: string[];
    contacts: Contact[];
    wmsSellerCode?: string;
    memo?: string;
  };
/**
 * 진행 상황·다음 할 일·최근 업데이트는 안건에서 계산함. 진행 상황은 시작일이 가장 최근인 안건의 내용, 최근 업데이트는 그 안건의 수정일,
 * 다음 할 일은 진행 중 안건 중 기한이 가장 빠른 것임.
 */
export type CompanyView = Omit<Company, 'businessPipelines'> & {
  businessPipelines?: BusinessPipelineView[];
  lastUpdatedAt?: string;
  lastSummary?: string;
  openCaseCount: number;
  nextAction?: string;
  nextActionAt?: string;
};

/** 업체 뉴스 목록의 기사 한 줄임. source는 원문 도메인이며 요약은 네이버 뉴스 검색이 준 내용임. */
export type NewsArticle = {
  id: string;
  companyId: string;
  companyName: string;
  title: string;
  summary: string;
  source: string;
  publishedAt: string;
  link: string;
};
/** 뉴스 수집 결과임. added는 새로 넣은 기사, removed는 유사 제목·달별 5건 정리로 빠진 기존 기사 수임. */
export type NewsCollectResult = {
  from: string;
  to: string;
  companies: number;
  collected: number;
  added: number;
  removed: number;
  failed: { name: string; message: string }[];
};

export type CaseStatus = 'open' | 'resolved';
/**
 * 활동 기록(v0.12, 예전 안건)임. 고객화를 위한 영업 행위·이슈 하나이며 단계·확률 같은 고객화 값은 업체에 둠.
 * 저장 이름(case)은 예전 그대로 두고 화면 문구만 '활동'으로 씀. 다음 할 일은 활동마다 하나임.
 */
export type Case = Base & {
  business?: string;
  /** 사업 안의 서비스 줄. 없거나 맞는 줄이 없으면 그 사업의 첫 줄에 붙음. */
  service?: string;
  companyId: string;
  title: string;
  content?: string;
  /** 활동 유형(미팅·통화·메일 등). 예전 기록은 비어 있음. */
  type?: string;
  status: CaseStatus;
  ownerId: string;
  nextAction?: string;
  /** 다음 연락일. 종료일과 다른 날짜이며 후속 연락의 기준임. */
  nextContactAt?: string;
  /** 다음 할 일 완료. 할 일이나 다음 연락일을 바꾸면 서버가 풂. */
  nextActionDone?: boolean;
  /** 시작일. 정확한 날이 아니라 처음 등록된 날(주간 보고로 들어왔으면 그 보고의 첫 주)임. */
  startedAt?: string;
  /** 종료일(예전 이름 기한). 시작일보다 빠를 수 없음. */
  nextActionAt?: string;
  resolvedAt?: string;
  /** 주간 점검 대상. 주간 점검에서 업체를 고른 뒤 체크하며 주간 보고는 이 안건만 다룸. */
  weeklyCheck?: boolean;
};
export type CaseView = Case & { companyName?: string };

export type DocumentRecord = Base & {
  companyId?: string;
  caseId?: string;
  title: string;
  type: string;
  version?: string;
  storage: 'file' | 'link';
  fileName?: string;
  size?: number;
  mimeType?: string;
  url?: string;
  sentAt?: string;
  sentTo?: string;
  memo?: string;
};
export type DocumentView = DocumentRecord & { companyName?: string; caseTitle?: string };

export type SelectionGroup =
  'category' | 'serviceType' | 'route' | 'activityType' | 'documentType' | 'source';
export type User = { id: string; name: string; email?: string; active: boolean };
export type Settings = {
  updatedAt: string;
  users: User[];
  options: Readonly<Record<SelectionGroup, readonly string[]>>;
};

export type Section = 'lastWeek' | 'thisWeek';
export type ParsedRow = {
  index: number;
  section: Section;
  name: string;
  summary: string;
  companyId?: string;
  matchedBy?: 'name' | 'alias';
  caseId?: string;
  caseOptions: { id: string; title: string }[];
  type: string;
  /** 'Case closed' 같은 마감 표현임. 안내만 하고 마감은 파이프라인에서 함. */
  closingHint?: boolean;
  duplicate: boolean;
};
export type ParseResult = {
  department: string;
  lastWeek: string;
  thisWeek: string;
  rows: ParsedRow[];
  skipped: string[];
};
export type GeneratedReport = {
  week: string;
  lastWeek: string;
  department: string;
  ranges: { lastWeek: [string, string]; thisWeek: [string, string] };
  rows: { companyId: string; companyName: string; lastWeek: string; thisWeek: string }[];
  text: string;
};
export type WeeklyReportSummary = Base & {
  week: string;
  department: string;
  activityCount: number;
  status: 'draft' | 'confirmed';
};

// ── 표시 문구 ─────────────────────────────────────────────

/** 고객화 단계는 파이프라인 시트 이름을 씀. 마감은 결과에 따라 수주(Won)/실주(Lost)로 보여줌(pipelineStageLabel). */
export const pipelineStages: PipelineStage[] = [
  'lead',
  'contact',
  'proposal',
  'negotiation',
  'closed',
];
/** 고를 수 있는 열린 단계임. 마감은 단계 목록이 아니라 마감 팝업에서만 함. */
export const openPipelineStages = pipelineStages.filter((stage) => stage !== 'closed');
export const stageLabels: Record<PipelineStage, string> = {
  lead: 'New Lead',
  contact: 'Qualified',
  proposal: 'Proposal Presented',
  negotiation: 'In Negotiation',
  closed: '마감',
};
export const outcomeLabels: Record<CloseOutcome, string> = { won: '수주(Won)', lost: '실주(Lost)' };

type StageOf = Pick<Pipeline, 'stage' | 'closeOutcome'>;
/** 업체 단계 표시명임. 마감이면 수주(Won)/실주(Lost)임. 단계가 없으면 빈 글자임. */
export const pipelineStageLabel = (item: StageOf) =>
  !item.stage
    ? ''
    : item.stage === 'closed'
      ? outcomeLabels[item.closeOutcome ?? 'lost']
      : stageLabels[item.stage];
/**
 * 색 라벨은 파이프라인 시트의 색을 공통 표 4색(초록·빨강·파랑·회색)으로 옮긴 것임.
 * 단계: New Lead 빨강, Qualified·Proposal Presented 파랑, In Negotiation·수주 초록, 실주 회색.
 */
export const pipelineStageTone = (item: StageOf): CellTone | undefined => {
  if (!item.stage) return undefined;
  if (item.stage === 'closed') return item.closeOutcome === 'won' ? 'success' : 'neutral';
  if (item.stage === 'lead') return 'danger';
  return item.stage === 'negotiation' ? 'success' : 'info';
};
/** 확률: 100% 초록, 70% 이상 파랑, 30~50% 회색, 15% 이하 빨강. */
export const probabilityTone = (value?: number): CellTone | undefined => {
  if (value === undefined) return undefined;
  if (value >= 100) return 'success';
  if (value >= 70) return 'info';
  return value >= 30 ? 'neutral' : 'danger';
};
const businessTones: Record<string, CellTone> = {
  Express: 'info',
  Fulfillment: 'success',
  'Freight Forwarding': 'danger',
  B2B: 'info',
  ETC: 'neutral',
};
/**
 * 사업: Express 파랑, Fulfillment 초록, Freight Forwarding 빨강, B2B(해상 B2B 포함) 파랑, ETC 회색.
 * 사업이 여러 개면 글자는 모두 보이고 색은 첫 번째 사업 기준임. 모르는 값은 회색임.
 */
export const businessTone = (services: readonly string[]): CellTone | undefined =>
  services.length ? (businessTones[services[0]] ?? 'neutral') : undefined;

export const caseStatusLabels: Record<CaseStatus, string> = { open: '진행 중', resolved: '종료' };
/**
 * 활동 목록 한 줄의 '다음 할 일 · 다음 연락일 · 종료일' 문구임(기획 11.2). 날짜는 줄이지 않고 '종료일'로 씀.
 * 진행 중 활동의 종료일이 지났거나, 끝내지 않은 할 일의 다음 연락일이 지났으면 danger임.
 */
export function activityNextLine(item: Case, now: string) {
  const open = item.status === 'open';
  const contactLate =
    open && !item.nextActionDone && !!item.nextContactAt && item.nextContactAt < now;
  const dueLate = open && !!item.nextActionAt && item.nextActionAt < now;
  const text = [
    item.nextAction && `다음 할 일 ${item.nextAction}${item.nextActionDone ? ' (완료)' : ''}`,
    item.nextContactAt && `다음 연락일 ${item.nextContactAt}${contactLate ? ' 지남' : ''}`,
    item.nextActionAt && `종료일 ${item.nextActionAt}${dueLate ? ' 지남' : ''}`,
  ]
    .filter(Boolean)
    .join(' · ');
  return { text, danger: contactLate || dueLate };
}
/** 활동 유형 색: 통화 파랑, 미팅 초록, 견적·제안·계약 노랑, 그 밖(메일·메모 등) 회색. */
export const activityTypeTone = (type?: string): CellTone | undefined => {
  if (!type) return undefined;
  if (type === '통화') return 'info';
  if (type === '미팅') return 'success';
  return ['견적', '제안', '계약'].includes(type) ? 'warning' : 'neutral';
};
/** 후속 연락 대상(기획 11.2)임. 진행 중 활동 중 다음 할 일이 있고 끝내지 않은 것. 날짜 없는 할 일도 포함함. */
export const isFollowUp = (item: Case) =>
  item.status === 'open' && !!item.nextAction && !item.nextActionDone;
export const caseStatusTone = (status: CaseStatus): CellTone =>
  status === 'open' ? 'info' : 'success';

/** 수주 확률 선택값(%)임. 파이프라인 시트의 Won Probability 값과 같음. */
export const probabilities = [5, 15, 30, 50, 70, 100] as const;

/** 관리 분기 선택값임. 올해 앞뒤 1년의 분기를 `2026-Q4` 형식으로 돌려줌. */
export function quarterOptions(today: string): string[] {
  const year = Number(today.slice(0, 4));
  return [year - 1, year, year + 1].flatMap((value) => [1, 2, 3, 4].map((q) => `${value}-Q${q}`));
}

/** 금액을 통화와 함께 보여줌. 통화가 다른 금액은 합산하지 않음. */
export const money = (value?: number, currency?: string) =>
  value === undefined ? '' : `${value.toLocaleString('ko-KR')} ${currency ?? ''}`.trim();
export const statusLabels: Record<CompanyStatus, string> = {
  active: '진행',
  operating: '운영 중',
  dormant: '휴면',
  closed: '종료',
};
/** 업체 상태 색: 진행 파랑, 운영 중 초록, 휴면·종료 회색. */
export const companyStatusTone = (status: CompanyStatus): CellTone =>
  status === 'active' ? 'info' : status === 'operating' ? 'success' : 'neutral';
export const sectionLabels: Record<Section, string> = { lastWeek: '지난주', thisWeek: '이번 주' };

export const options = <T extends string>(labels: Record<T, string>, keys?: readonly T[]) =>
  (keys ?? (Object.keys(labels) as T[])).map((value) => ({ value, label: labels[value] }));

export function selectionOptions(
  settings: Settings | undefined,
  group: SelectionGroup,
  current?: string,
) {
  const values = [...(settings?.options[group] ?? [])];
  if (current && !values.includes(current)) values.push(current);
  return values.map((value) => ({ value, label: value }));
}

export function userName(settings: Settings | undefined, id?: string) {
  if (!id) return '';
  return settings?.users.find((user) => user.id === id)?.name ?? id;
}

/** 업무 담당자는 사용 중인 담당자만 선택·표시함. 과거 작성자 이름은 userName으로 보존함. */
export function ownerOptions(settings: Settings | undefined) {
  return (settings?.users ?? [])
    .filter((user) => user.active)
    .map((user) => ({ value: user.id, label: user.name }));
}

export function ownerName(settings: Settings | undefined, id?: string) {
  return settings?.users.find((user) => user.id === id && user.active)?.name ?? '';
}

// ── 날짜·주차 ─────────────────────────────────────────────

const utc = (date: string) => new Date(`${date}T00:00:00Z`);
function addDays(date: string, days: number) {
  const value = utc(date);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
function monday(date: string) {
  return addDays(date, 1 - (utc(date).getUTCDay() || 7));
}

export function isoWeek(date: string): string {
  const thursday = addDays(monday(date), 3);
  const year = thursday.slice(0, 4);
  const first = addDays(monday(`${year}-01-04`), 3);
  const week = Math.round((utc(thursday).getTime() - utc(first).getTime()) / 604_800_000) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

export function weekMonday(week: string): string {
  const [year, number] = week.split('-W');
  return addDays(monday(`${year}-01-04`), (Number(number) - 1) * 7);
}

export const shiftWeek = (week: string, delta: number) =>
  isoWeek(addDays(weekMonday(week), delta * 7));

export function weekLabel(week: string): string {
  const start = weekMonday(week);
  return `${week} (${start.slice(5).replace('-', '/')}~${addDays(start, 4).slice(5).replace('-', '/')})`;
}

/** 오늘 기준 경과일임. 날짜가 없으면 undefined임. */
export function daysSince(date: string | undefined, today: string): number | undefined {
  if (!date) return undefined;
  return Math.round((utc(today).getTime() - utc(date).getTime()) / 86_400_000);
}
