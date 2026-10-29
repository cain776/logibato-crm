// CRM 저장 자료의 형태와 파생 값 계산임. 화면 표시 문구는 프런트 entities가 소유함.

export type Base = {
  id: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
};

/** 네이버 뉴스 검색에서 받은 기사 하나임. id는 원문 링크로 만든 짧은 해시이고 source는 원문 도메인임. */
export type NewsArticle = {
  id: string;
  title: string;
  summary: string;
  source: string;
  publishedAt: string;
  link: string;
  /** 주요 기사(기획 5.9). 수집 정리(유사 제목·달별 5건)에서 지우지 않음. */
  important?: boolean;
  /** 원문 주소로 직접 등록한 기사. */
  manual?: boolean;
};

/** 업체와 관계없이 등록한 기사를 모아 두는 업체 뉴스 건의 ID임. */
export const GENERAL_NEWS_ID = 'GENERAL';

/** 삭제한 기사임. 지난 기간도 다시 수집할 수 있어 기한 없이 남기며, 같은 링크·같은 제목은 다시 넣지 않음. */
export type ExcludedArticle = Pick<NewsArticle, 'title' | 'link' | 'publishedAt'>;

/** 업체별 수집 뉴스임. id는 업체 ID이며 기사는 지우기 전까지 쌓고 한국 기준 달마다 최신 5건만 남김. excluded는 삭제한 기사임. */
export type CompanyNews = Base & {
  collectedAt: string;
  articles: NewsArticle[];
  excluded?: ExcludedArticle[];
};

export type Contact = {
  name: string;
  title?: string;
  email?: string;
  phone?: string;
  messenger?: string;
  primary?: boolean;
  memo?: string;
};

export const companyStatuses = ['active', 'operating', 'dormant', 'closed'] as const;
export type CompanyStatus = (typeof companyStatuses)[number];

/**
 * 파이프라인 단계임(v0.6). 파이프라인은 업체를 고객으로 만드는 과정이며 단계는 업체에 하나만 둠.
 * New Lead → Qualified → Proposal Presented → In Negotiation → 마감(수주 Won / 실주 Lost).
 */
export const pipelineStages = ['lead', 'contact', 'proposal', 'negotiation', 'closed'] as const;
export type PipelineStage = (typeof pipelineStages)[number];
export const closeOutcomes = ['won', 'lost'] as const;
export type CloseOutcome = (typeof closeOutcomes)[number];

/** 업체의 고객화(파이프라인) 값임. stage가 있으면 파이프라인에 올라온 업체임. 업체 정보 수정은 이 값을 건드리지 않음. */
export type Pipeline = {
  stage?: PipelineStage;
  /** 관리 분기 `2026-Q4`. */
  quarter?: string;
  /** 수주 확률(%). 단계와 별개로 입력함. */
  probability?: number;
  /** 서비스(시트 Service). 사업(Business)은 업체의 services를 씀. */
  routes?: string[];
  /** 예상 물량. 50/day, 10PLT/CNTR처럼 형식이 제각각이라 글자로 둠. */
  expectedVolume?: string;
  /** 예상 매출. 통화가 다른 금액은 합산하지 않음. */
  expectedRevenue?: number;
  revenueCurrency?: string;
  expectedStartAt?: string;
  /** 고객화 시작일(시트 Creation Date). */
  openedAt?: string;
  /** 파이프라인 비고(시트 Remark). 업체 정보의 비고(memo)와 다름. */
  remark?: string;
  closeOutcome?: CloseOutcome;
  closedAt?: string;
};
export const pipelineKeys = [
  'stage',
  'quarter',
  'probability',
  'routes',
  'expectedVolume',
  'expectedRevenue',
  'revenueCurrency',
  'expectedStartAt',
  'openedAt',
  'remark',
  'closeOutcome',
  'closedAt',
] as const satisfies readonly (keyof Pipeline)[];

/** 한 업체 안에서 사업별로 독립 저장하는 고객화 값임. 원문 진행 정보는 연결 안건이 없을 때 표시함. */
export type BusinessPipeline = Pipeline & {
  business: string;
  /** 서비스(시트 Service)별로 나눈 줄이면 그 서비스임. 없으면 사업 전체 한 줄임. 같은 사업·서비스는 한 줄만 둠. */
  service?: string;
  ownerId?: string;
  summary?: string;
  sourceDate?: string;
  nextAction?: string;
  nextActionAt?: string;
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
    /** 주소는 관리자·WMS와 같이 우편번호·기본주소(address)·상세주소로 나눠 저장함. */
    postalCode?: string;
    address?: string;
    addressDetail?: string;
    /** 사업(시트 Business). */
    services: string[];
    status: CompanyStatus;
    /** 내부 담당자. 파이프라인 담당자(Sales REP)이기도 함. */
    ownerId: string;
    source?: string;
    referrer?: string;
    competitors: string[];
    contacts: Contact[];
    wmsSellerCode?: string;
    memo?: string;
  };

/** 활동 상태임(v0.12 화면 이름 진행 중·종료). 활동은 고객화를 위한 영업 행위·이슈 하나임. 저장 이름은 예전 안건 그대로 둠. */
export const caseStatuses = ['open', 'resolved'] as const;
export type CaseStatus = (typeof caseStatuses)[number];

export type Case = Base & {
  business?: string;
  /** 사업 안의 서비스 줄. 없거나 맞는 줄이 없으면 그 사업의 첫 줄에 붙음. */
  service?: string;
  companyId: string;
  title: string;
  /** 활동 내용. */
  content?: string;
  /** 활동 유형(v0.12). 설정의 활동 유형 선택값(미팅·통화·메일 등)이며 예전 기록은 비어 있음. */
  type?: string;
  status: CaseStatus;
  ownerId: string;
  /** 다음 할 일. 활동마다 하나만 둠(v0.12). */
  nextAction?: string;
  /** 다음 연락일(v0.12). 종료일과 다른 날짜이며 후속 연락·일정의 기준임. */
  nextContactAt?: string;
  /** 다음 할 일 완료 여부(v0.12). 할 일이나 다음 연락일을 바꾸면 서버가 풂. */
  nextActionDone?: boolean;
  /** 시작일. 정확한 날이 아니라 처음 등록된 날(주간 보고로 들어왔으면 그 보고의 첫 주)임. */
  startedAt?: string;
  /** 종료일(예전 이름 기한). 시작일보다 빠를 수 없음. */
  nextActionAt?: string;
  resolvedAt?: string;
  /** 주간 점검 대상. 주간 점검에서 업체를 고른 뒤 체크하며 주간 점검·주간 보고는 이 안건만 다룸. */
  weeklyCheck?: boolean;
};

export type Activity = Base & {
  companyId: string;
  caseId?: string;
  occurredAt: string;
  week: string;
  type: string;
  /** 안건 진행 내용(Progress). */
  summary: string;
  /** Next Action과 그 일자. 일자가 없으면 화면에 '미정'으로 보임. */
  authorId: string;
  section?: 'lastWeek' | 'thisWeek';
  sourceReportId?: string;
};

/** 견적 상태임(기획 12.2). 만료는 저장하지 않고 유효기간으로 화면에서 계산함. */
export const quoteStatuses = ['draft', 'sent', 'negotiating', 'accepted'] as const;
export type QuoteStatus = (typeof quoteStatuses)[number];
export type QuoteVersion = {
  version: number;
  sentAt?: string;
  validUntil?: string;
  volume?: number;
  unit?: string;
  unitPrice?: number;
  currency: string;
  monthlyRevenue?: number;
  monthlyProfit?: number;
  /** 견적서 링크(공유 드라이브 등). 파일은 서버에 올리지 않음. */
  link?: string;
  note?: string;
};
export type QuoteContract = {
  signedAt?: string;
  startsAt?: string;
  endsAt?: string;
  renewAt?: string;
  /** 계약서 링크. */
  link?: string;
  memo?: string;
};
export type QuoteHandoverItem = { label: string; done?: boolean; doneAt?: string };
/** 견적·계약(기획 12장)임. 파이프라인 한 줄(업체 × 사업 × 서비스)에 붙는 제안 하나이며 버전이 쌓임. */
export type Quote = Base & {
  companyId: string;
  business: string;
  service?: string;
  ownerId: string;
  origin?: string;
  dest?: string;
  status: QuoteStatus;
  startAt?: string;
  memo?: string;
  versions: QuoteVersion[];
  contract?: QuoteContract;
  handover: QuoteHandoverItem[];
};

/** 분기 수주 건수 목표(기획 13.2)임. 분기 하나에 한 건만 둠. */
export type Target = Base & {
  /** 분기 `2026-Q4`. */
  quarter: string;
  wonCount: number;
};

export type WeeklyReport = Base & {
  week: string;
  department: string;
  rawText: string;
  activityIds: string[];
  status: 'draft' | 'confirmed';
};

export type SelectionGroup = 'category' | 'serviceType' | 'route' | 'activityType' | 'source';
export type User = { id: string; name: string; email?: string; active: boolean };
export type Settings = {
  updatedAt: string;
  users: User[];
};
export type SettingsView = Settings & { options: Record<SelectionGroup, string[]> };

export const isOpenCase = (item: Case) => item.status === 'open';

/** 업체명·브랜드 비교 키임. 대소문자·공백·문장부호를 무시함(업체 중복 확인·주간 보고 업체 찾기). */
export const normalizeName = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function today(now = new Date()): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

const toUtc = (date: string) => new Date(`${date}T00:00:00Z`);
const toDate = (value: Date) => value.toISOString().slice(0, 10);

export function addDays(date: string, days: number): string {
  const value = toUtc(date);
  value.setUTCDate(value.getUTCDate() + days);
  return toDate(value);
}

/** 해당 날짜가 속한 주의 월요일임. */
export function weekStart(date: string): string {
  const day = toUtc(date).getUTCDay() || 7;
  return addDays(date, 1 - day);
}

/** ISO 8601 주차 `2026-W44`임. */
export function isoWeek(date: string): string {
  const thursday = addDays(weekStart(date), 3);
  const year = thursday.slice(0, 4);
  const firstThursday = addDays(weekStart(`${year}-01-04`), 3);
  const week =
    Math.round((toUtc(thursday).getTime() - toUtc(firstThursday).getTime()) / 604_800_000) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** 주차의 월요일임. 형식이 맞지 않으면 undefined임. */
export function weekMonday(week: string): string | undefined {
  const match = /^(\d{4})-W(\d{2})$/.exec(week);
  if (!match) return undefined;
  const firstMonday = weekStart(`${match[1]}-01-04`);
  return addDays(firstMonday, (Number(match[2]) - 1) * 7);
}

export function shiftWeek(week: string, delta: number): string {
  const monday = weekMonday(week);
  return monday ? isoWeek(addDays(monday, delta * 7)) : week;
}

// ── 파생 값 ───────────────────────────────────────────────

/**
 * 업체 + 안건에서 계산한 값임(안건은 한 장으로 관리하며 하위 진행 기록이 없음).
 * 진행 상황은 시작일이 가장 최근인 안건의 내용(없으면 안건명), 최근 업데이트는 그 안건의 수정일(한국 날짜)임.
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

export type BusinessPipelineView = BusinessPipeline & {
  openCaseCount: number;
  lastSummary?: string;
  lastUpdatedAt?: string;
};

/**
 * 업체의 파이프라인 줄(사업·서비스별)임. 줄은 파이프라인 '등록'으로만 만들며(2026-10-26) 저장된 줄만 돌려줌.
 * 줄을 저장한 적 없는 예전 업체는 업체 공통 값으로 사업별 줄을 읽음(서버 시작 때 한 번 저장해 둠, migrate.ts).
 */
export function businessPipelines(company: Company): BusinessPipeline[] {
  if (company.businessPipelines) return company.businessPipelines;
  return company.stage ? legacyBusinessPipelines(company) : [];
}

/** 예전 방식: 업체 공통 값을 사업별 기본값으로 읽고, 저장된 사업은 저장 값을 씀. */
export function legacyBusinessPipelines(company: Company): BusinessPipeline[] {
  const defaults = Object.fromEntries(pipelineKeys.map((key) => [key, company[key]]));
  const businesses = [...new Set(company.services.length ? company.services : [''])];
  return businesses.flatMap((business) => {
    const saved = company.businessPipelines?.filter((item) => item.business === business) ?? [];
    return saved.length ? saved : [{ ...defaults, business, ownerId: company.ownerId }];
  });
}

/** 같은 사업·서비스 줄인지 비교함. 서비스가 없으면 빈 값으로 봄. */
export const sameLine = (
  a: { business: string; service?: string },
  b: { business: string; service?: string },
) => a.business === b.business && (a.service ?? '') === (b.service ?? '');

/** 사업이 하나인 예전 안건만 자동 연결함. 사업이 여러 개면 임의로 추측하지 않음. */
export function caseBusiness(item: Case, company: Company): string {
  return item.business ?? (company.services.length === 1 ? company.services[0] : '');
}

/** 안건이 붙는 파이프라인 줄(사업·서비스)임. 서비스가 없거나 맞는 줄이 없으면 그 사업의 첫 줄에 붙음. */
export function caseLine(item: Case, company: Company): { business: string; service?: string } {
  const business = caseBusiness(item, company);
  const lines = businessPipelines(company).filter((pipeline) => pipeline.business === business);
  const service = lines.some((line) => (line.service ?? '') === (item.service ?? ''))
    ? item.service
    : lines[0]?.service;
  return { business, service: service || undefined };
}

function groupBy<T>(items: T[], key: (item: T) => string | undefined) {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const value = key(item);
    if (!value) continue;
    map.set(value, [...(map.get(value) ?? []), item]);
  }
  return map;
}

/** 진행 상황은 안건 입력 화면의 시작일이 가장 최근인 안건임. 같은 시작일일 때만 수정일로 비교함. */
function latestStartedCase(items: readonly Case[]): Case | undefined {
  return [...items].sort(
    (a, b) =>
      (b.startedAt ?? '').localeCompare(a.startedAt ?? '') ||
      b.updatedAt.localeCompare(a.updatedAt) ||
      b.id.localeCompare(a.id),
  )[0];
}

export function companyViews(companies: Company[], cases: Case[]): CompanyView[] {
  const casesByCompany = groupBy(cases, (item) => item.companyId);
  return companies.map((company) => {
    const own = casesByCompany.get(company.id) ?? [];
    const open = own.filter(isOpenCase);
    const next = open
      .filter((item) => item.nextActionAt)
      .sort((a, b) => a.nextActionAt!.localeCompare(b.nextActionAt!))[0];
    const last = latestStartedCase(own);
    return {
      ...company,
      businessPipelines: businessPipelines(company).map((pipeline) => {
        const related = own.filter((item) => sameLine(caseLine(item, company), pipeline));
        const active = related.filter(isOpenCase);
        const recent = latestStartedCase(related);
        const action = [...active]
          .sort((a, b) => (a.nextActionAt ?? '9999').localeCompare(b.nextActionAt ?? '9999'))
          .find((item) => item.nextAction || item.nextActionAt);
        return {
          ...pipeline,
          openCaseCount: active.length,
          lastSummary: recent ? recent.content || recent.title : pipeline.summary,
          lastUpdatedAt: recent ? today(new Date(recent.updatedAt)) : pipeline.sourceDate,
          nextAction: action?.nextAction ?? pipeline.nextAction,
          nextActionAt: action?.nextActionAt ?? pipeline.nextActionAt,
        };
      }),
      lastUpdatedAt: last ? today(new Date(last.updatedAt)) : undefined,
      lastSummary: last ? last.content || last.title : undefined,
      openCaseCount: open.length,
      nextAction: next?.nextAction ?? open.find((item) => item.nextAction)?.nextAction,
      nextActionAt: next?.nextActionAt,
    };
  });
}
