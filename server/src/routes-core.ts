import {
  caseStatuses,
  caseLine,
  businessPipelines,
  sameLine,
  closeOutcomes,
  companyStatuses,
  companyViews,
  isoWeek,
  pipelineKeys,
  pipelineStages,
  today,
  type Activity,
  type BusinessPipeline,
  type Case,
  type Company,
  type Contact,
  type Pipeline,
} from './domain.ts';
import { activities, cases, companies, quotes } from './db.ts';
import { amount, badRequest, date, list, oneOf, text, type Request, type Router } from './http.ts';
import { removeCompanyNews } from './news.ts';
import { normalizeName } from './report.ts';
import { HttpError } from './store.ts';

// ── 입력 정리 ─────────────────────────────────────────────

type Body = Record<string, unknown>;

function contacts(value: unknown): Contact[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw badRequest('상대 담당자 형식이 올바르지 않습니다.');
  return value
    .map((item: Body) => ({
      name: text(item?.name, '담당자 이름', false, 100) ?? '',
      title: text(item?.title, '직급', false, 100),
      email: text(item?.email, '이메일', false, 200),
      phone: text(item?.phone, '연락처', false, 100),
      messenger: text(item?.messenger, '메신저', false, 200),
      primary: item?.primary === true || undefined,
      memo: text(item?.memo, '담당자 메모', false, 500),
    }))
    .filter((item) => item.name);
}

function companyInput(body: Body): Omit<Company, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'> {
  return {
    name: text(body.name, '업체명', true, 100)!,
    aliases: list(body.aliases, '브랜드'),
    category: text(body.category, '분류', true, 50)!,
    country: text(body.country, '국가', false, 20),
    industry: text(body.industry, '업종', false, 100),
    website: text(body.website, '홈페이지', false, 300),
    postalCode: text(body.postalCode, '우편번호', false, 20),
    address: text(body.address, '기본주소', false, 500),
    addressDetail: text(body.addressDetail, '상세주소', false, 300),
    services: list(body.services, '사업'),
    status: oneOf(body.status ?? 'active', companyStatuses, '상태', true)!,
    ownerId: text(body.ownerId, '내부 담당자', true, 50)!,
    source: text(body.source, '유입 경로', false, 50),
    referrer: text(body.referrer, '소개자', false, 100),
    competitors: list(body.competitors, '경쟁사'),
    contacts: contacts(body.contacts),
    wmsSellerCode: text(body.wmsSellerCode, '셀러 코드', false, 50),
    memo: text(body.memo, '비고', false, 5000),
  };
}

/** 같은 이름·별칭의 업체가 이미 있으면 중복 등록을 막음. */
function assertUniqueName(items: readonly Company[], input: { name: string; aliases: string[] }, id?: string) {
  const keys = [input.name, ...input.aliases].map(normalizeName);
  const duplicate = items.find(
    (item) =>
      item.id !== id && [item.name, ...item.aliases].some((value) => keys.includes(normalizeName(value))),
  );
  if (duplicate)
    throw new HttpError(409, 'DUPLICATE', `이미 등록된 업체와 이름이 겹칩니다: ${duplicate.name}`);
}

/** 관리 분기 `2026-Q4`임. */
function quarter(value: unknown): string | undefined {
  const result = text(value, '분기', false, 7);
  if (result && !/^\d{4}-Q[1-4]$/.test(result)) throw badRequest('분기는 2026-Q4 형식이어야 합니다.');
  return result;
}

/** 수주 확률(%)임. 0~100 정수만 받음. */
function probability(value: unknown): number | undefined {
  const result = amount(value, '확률');
  if (result !== undefined && (result > 100 || !Number.isInteger(result)))
    throw badRequest('확률은 0~100 사이 정수여야 합니다.');
  return result;
}

/** 업체의 고객화(파이프라인) 값임. 담당자는 업체의 내부 담당자, 사업은 업체의 services를 함께 받음. */
function pipelineInput(body: Body): Pipeline & { ownerId?: string; services: string[] } {
  return {
    stage: oneOf(body.stage ?? 'lead', pipelineStages, '단계', true)!,
    quarter: quarter(body.quarter),
    probability: probability(body.probability),
    routes: list(body.routes, '서비스'),
    expectedVolume: text(body.expectedVolume, '예상 물량', false, 100),
    expectedRevenue: amount(body.expectedRevenue, '예상 매출'),
    revenueCurrency: text(body.revenueCurrency, '예상 매출 통화', false, 10),
    expectedStartAt: date(body.expectedStartAt, '개시 예정'),
    openedAt: date(body.openedAt, '시작일'),
    remark: text(body.remark, '비고', false, 5000),
    closeOutcome: oneOf(body.closeOutcome, closeOutcomes, '마감 결과'),
    closedAt: date(body.closedAt, '마감일'),
    ownerId: text(body.ownerId, '담당자', false, 50),
    services: list(body.services, '사업'),
  };
}

/**
 * 마감은 수주(Won)/실주(Lost)·마감일이 필수임.
 * 열린 단계로 저장하면(다시 열기) 마감 값을 지움. 수주면 업체를 고객(운영 중)으로 바꾸도록 알려줌.
 */
function applyPipelineClosing(input: ReturnType<typeof pipelineInput>) {
  if (input.stage !== 'closed') {
    input.closeOutcome = undefined;
    input.closedAt = undefined;
    return { input, won: false };
  }
  if (!input.closeOutcome) throw badRequest('마감 결과(수주/실주)를 선택해주세요.');
  if (!input.closedAt) throw badRequest('마감일을 입력해주세요.');
  return { input, won: input.closeOutcome === 'won' };
}

/**
 * 활동 입력임(v0.12, 예전 안건). 종료하면 종료일(해결일)을 남기고 다시 열면 지움.
 * 등록 때 시작일·종료일(해결일)을 비우면 오늘로 둠. 수정 때 비우면 저장된 값을 지키도록 비워 두고 경로에서 채움.
 * 종료일은 시작일보다 빠를 수 없음. 다음 할 일은 하나이며 완료 여부(nextActionDone)는 할 일이 있을 때만 둠.
 */
function caseInput(
  body: Body,
  mode: 'create' | 'update' = 'create',
): Omit<Case, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'> {
  const status = oneOf(body.status ?? 'open', caseStatuses, '상태', true)!;
  const fallback = mode === 'create' ? today() : undefined;
  const startedAt = date(body.startedAt, '시작일') ?? fallback;
  const nextActionAt = date(body.nextActionAt, '종료일');
  assertCaseDates(startedAt, nextActionAt);
  const nextAction = text(body.nextAction, '다음 할 일', false, 500);
  return {
    business: text(body.business, '사업', false, 50),
    service: text(body.service, '서비스', false, 100),
    companyId: text(body.companyId, '업체', true, 50)!,
    title: text(body.title, '제목', true, 200)!,
    content: text(body.content, '내용', false, 5000),
    type: text(body.type, '유형', false, 20),
    status,
    ownerId: text(body.ownerId, '담당자', true, 50)!,
    nextAction,
    nextContactAt: date(body.nextContactAt, '다음 연락일'),
    nextActionDone: (!!nextAction && body.nextActionDone === true) || undefined,
    startedAt,
    nextActionAt,
    resolvedAt: status === 'resolved' ? (date(body.resolvedAt, '해결일') ?? fallback) : undefined,
    weeklyCheck: body.weeklyCheck === true || undefined,
  };
}

function assertCaseDates(startedAt?: string, nextActionAt?: string) {
  if (startedAt && nextActionAt && nextActionAt < startedAt)
    throw badRequest('종료일은 시작일보다 빠를 수 없습니다.');
}

/**
 * 줄 목록으로 업체 공통 값을 맞춤. 대표 줄(진행 중 → 수주 순)의 고객화 값을 업체 값으로 두고,
 * 업체 전체 서비스는 모든 줄의 서비스를 모은 값임. 줄이 없으면 업체 고객화 값을 비움.
 */
function linesPatch(current: Company, lines: BusinessPipeline[]): Partial<Company> {
  const representative = lines.find((item) => item.stage !== 'closed') ?? lines.find((item) => item.closeOutcome === 'won') ?? lines[0];
  const patch: Partial<Company> = { businessPipelines: lines };
  for (const key of pipelineKeys) Object.assign(patch, { [key]: representative?.[key] });
  patch.routes = [...new Set(lines.flatMap((item) => item.routes ?? []))];
  if (representative?.ownerId) patch.ownerId = representative.ownerId;
  patch.services = [...new Set([...current.services, ...lines.map((item) => item.business).filter(Boolean)])];
  return patch;
}

/**
 * 사업·서비스 줄 하나를 저장함. update는 있는 줄만 고치고(없으면 404, 줄은 등록으로만 만듦), create는 같은 줄이 있으면 409로 거절함.
 * 서비스별 줄을 처음 만들면 그 사업의 서비스 없는 한 줄은 없앰. 먼저 바뀐 업체는 409로 거절함.
 */
async function saveLine(id: string, body: Body, user: string, mode: 'create' | 'update') {
  const { input, won } = applyPipelineClosing(pipelineInput(body));
  const { ownerId, services: _services, ...pipeline } = input;
  const business = text(body.business, '사업', true, 50)!;
  const service = text(body.service, '서비스', mode === 'create', 100);
  return companies.transact((draft) => {
    const current = draft.find(id);
    const lines = businessPipelines(current);
    const previous = lines.find((item) => sameLine(item, { business, service }));
    if (mode === 'create' && previous)
      throw new HttpError(409, 'DUPLICATE', `이미 등록된 파이프라인입니다: ${current.name} · ${business} · ${service}`);
    if (mode === 'update' && !previous)
      throw new HttpError(404, 'NOT_FOUND', '수정할 파이프라인 줄을 찾을 수 없습니다. 파이프라인 등록으로 줄을 먼저 만들어주세요.');
    const source = {
      summary: Object.hasOwn(body, 'summary') ? text(body.summary, '사업 진행 내용', false, 5000) : previous?.summary,
      sourceDate: Object.hasOwn(body, 'sourceDate') ? date(body.sourceDate, '원문 기준일') : previous?.sourceDate,
      nextAction: Object.hasOwn(body, 'nextAction') ? text(body.nextAction, '다음 할 일', false, 500) : previous?.nextAction,
      nextActionAt: Object.hasOwn(body, 'nextActionAt') ? date(body.nextActionAt, '종료일') : previous?.nextActionAt,
    };
    const next: BusinessPipeline = {
      ...pipeline, ...source, business, service,
      routes: service ? [service] : pipeline.routes,
      ownerId: ownerId ?? previous?.ownerId ?? current.ownerId ?? user,
    };
    const kept = lines.filter((item) => !sameLine(item, next) && !(service && item.business === business && !item.service));
    const patch = linesPatch(current, [...kept, next]);
    // 처음 수주로 마감할 때만 업체를 고객(운영 중)으로 바꿈. 이미 수주인 줄을 고칠 때는 업체 상태를 건드리지 않음.
    const wasWon = previous?.stage === 'closed' && previous.closeOutcome === 'won';
    if (won && !wasWon) patch.status = 'operating';
    return draft.update(id, patch, text(body.updatedAt, '수정 기준', true));
  });
}

async function assertCompany(id: string) {
  await companies.get(id).catch(() => {
    throw badRequest('선택한 업체를 찾을 수 없습니다.');
  });
}

// ── 조회 조합 ─────────────────────────────────────────────

/**
 * 안건 목록임. 사업·서비스·담당자는 저장된 원본 그대로 돌려줌(2026-10-26).
 * 보정 값을 내려주면 화면에서 저장할 때 원본을 덮어쓰므로, 줄 연결 보정은 화면(caseLine)에서만 함.
 */
async function caseList() {
  const [allCases, allCompanies] = await Promise.all([cases.all(), companies.all()]);
  const names = new Map(allCompanies.map((item) => [item.id, item.name]));
  return allCases.map((item) => ({ ...item, companyName: names.get(item.companyId) ?? '' }));
}

/** 주간 보고 가져오기의 한 줄임. 안건에 연결되며 주간 보고 생성에 쓰임. */
export type ActivityInput = {
  companyId: string;
  caseId?: string;
  occurredAt: string;
  type: string;
  summary: string;
  section?: Activity['section'];
  sourceReportId?: string;
};

export function activityInput(body: Body): ActivityInput {
  return {
    companyId: text(body.companyId, '업체', true, 50)!,
    caseId: text(body.caseId, '안건', false, 50),
    occurredAt: date(body.occurredAt, '일자', true)!,
    type: text(body.type, '유형', true, 50)!,
    summary: text(body.summary, '내용', true, 2000)!,
  };
}

/** 주간 보고 줄을 저장함. 연결 안건이 같은 업체의 안건인지 먼저 확인함. */
export async function recordActivities(inputs: ActivityInput[], user: string): Promise<Activity[]> {
  const allCases = await cases.all();
  for (const input of inputs) {
    if (!input.caseId) continue;
    const target = allCases.find((item) => item.id === input.caseId);
    if (!target || target.companyId !== input.companyId)
      throw badRequest('선택한 안건이 업체에 속하지 않습니다.');
  }
  const saved = await activities.transact((draft) =>
    inputs.map((input) =>
      draft.insert(
        {
          companyId: input.companyId,
          caseId: input.caseId,
          occurredAt: input.occurredAt,
          week: isoWeek(input.occurredAt),
          type: input.type,
          summary: input.summary,
          authorId: user,
          section: input.section,
          sourceReportId: input.sourceReportId,
        },
        user,
      ),
    ),
  );
  return saved;
}

// ── 경로 ─────────────────────────────────────────────────

export function registerCoreRoutes(router: Router) {
  router
    .get('/api/companies', async () => {
      const [items, allCases] = await Promise.all([companies.all(), cases.all()]);
      return { items: companyViews(items, allCases) };
    })
    .get('/api/companies/:id', async ({ params }) => {
      const [company, allCases] = await Promise.all([companies.get(params.id), cases.all()]);
      const own = allCases.filter((item) => item.companyId === company.id);
      return { company: companyViews([company], own)[0], cases: own };
    })
    .post('/api/companies', async (request: Request) => {
      const input = companyInput(await request.json<Body>());
      return companies.transact((draft) => {
        assertUniqueName(draft.items, input);
        // 파이프라인 줄은 만들지 않음. 줄은 파이프라인 '등록'으로만 만듦.
        return draft.insert({ ...input, businessPipelines: [] }, request.user);
      });
    })
    .put('/api/companies/:id', async (request: Request) => {
      const body = await request.json<Body>();
      const input = companyInput(body);
      return companies.transact((draft) => {
        assertUniqueName(draft.items, input, request.params.id);
        return draft.update(request.params.id, input, text(body.updatedAt, '수정 기준', true));
      });
    })
    // 파이프라인 줄(업체·사업·서비스) 하나의 값을 고침. 수정·마감·다시 열기가 모두 이 경로이며 사업은 필수임.
    // 수주(Won)로 마감하면 업체를 고객(운영 중)으로 바꿈. 먼저 바뀐 업체는 409로 거절함.
    .put('/api/companies/:id/pipeline', async (request: Request) =>
      saveLine(request.params.id, await request.json<Body>(), request.user, 'update'),
    )
    // 파이프라인 줄 등록: 업체·사업·서비스가 같은 줄이 있으면 거절함.
    .post('/api/companies/:id/pipelines', async (request: Request) =>
      saveLine(request.params.id, await request.json<Body>(), request.user, 'create'),
    )
    // 파이프라인 줄 삭제: 활동·견적이 붙은 줄은 지우지 않음(실주 마감 또는 활동·견적 정리 안내).
    .delete('/api/companies/:id/pipelines', async (request: Request) => {
      const body = await request.json<Body>();
      const business = text(body.business, '사업', true, 50)!;
      const service = text(body.service, '서비스', false, 100);
      const [allCases, allQuotes] = await Promise.all([cases.all(), quotes.all()]);
      return companies.transact((draft) => {
        const current = draft.find(request.params.id);
        const lines = businessPipelines(current);
        const target = lines.find((item) => sameLine(item, { business, service }));
        if (!target) throw new HttpError(404, 'NOT_FOUND', '삭제할 파이프라인 줄을 찾을 수 없습니다.');
        const linked = allCases.filter(
          (item) => item.companyId === current.id && sameLine(caseLine(item, current), target),
        ).length;
        const quoted = allQuotes.filter(
          (item) => item.companyId === current.id && sameLine(item, target),
        ).length;
        if (linked || quoted)
          throw new HttpError(
            409,
            'IN_USE',
            `${[linked && `활동 ${linked}건`, quoted && `견적 ${quoted}건`].filter(Boolean).join('·')}이 있는 줄은 삭제할 수 없습니다. 실주로 마감하거나 활동·견적을 먼저 정리해주세요.`,
          );
        return draft.update(
          current.id,
          linesPatch(current, lines.filter((item) => item !== target)),
          text(body.updatedAt, '수정 기준', true),
        );
      });
    })
    // 종료한 업체는 상태로 구분함. 활동·견적이 없는(잘못 등록한) 업체만 지움. 먼저 변경된 업체는 409로 거절함.
    .delete('/api/companies/:id', async (request: Request) => {
      const body = await request.json<Body>();
      const expectedUpdatedAt = text(body.updatedAt, '수정 기준', true)!;
      const [allCases, allActivities, allQuotes] = await Promise.all([
        cases.all(),
        activities.all(),
        quotes.all(),
      ]);
      if (
        [...allCases, ...allActivities, ...allQuotes].some(
          (item) => item.companyId === request.params.id,
        )
      )
        throw new HttpError(
          409,
          'IN_USE',
          '활동·견적이 있는 업체는 삭제할 수 없습니다. 상태를 종료로 바꿔 관리해주세요.',
        );
      const removed = await companies.transact((draft) =>
        draft.remove(request.params.id, expectedUpdatedAt),
      );
      await removeCompanyNews(removed.id);
      return removed;
    })
    .get('/api/cases', async () => ({ items: await caseList() }))
    .post('/api/cases', async (request: Request) => {
      const input = caseInput(await request.json<Body>());
      await assertCompany(input.companyId);
      return cases.transact((draft) => draft.insert(input, request.user));
    })
    .put('/api/cases/:id', async (request: Request) => {
      const body = await request.json<Body>();
      const input = caseInput(body, 'update');
      await assertCompany(input.companyId);
      const expectedUpdatedAt = text(body.updatedAt, '수정 기준', true)!;
      return cases.transact(async (draft) => {
        const current = draft.find(request.params.id, expectedUpdatedAt);
        // 시작일·종료일(해결일)을 보내지 않으면 저장된 날짜를 지킴(오늘로 덮지 않음).
        input.startedAt ??= current.startedAt;
        if (input.status === 'resolved') input.resolvedAt ??= current.resolvedAt ?? today();
        assertCaseDates(input.startedAt, input.nextActionAt);
        // 주간 보고 기록은 업체·활동을 함께 가리키므로, 기록이 붙은 활동은 다른 업체로 옮기지 않음.
        if (
          input.companyId !== current.companyId &&
          (await activities.all()).some((item) => item.caseId === current.id)
        )
          throw new HttpError(
            409,
            'IN_USE',
            '주간 보고에서 가져온 기록이 연결된 활동은 다른 업체로 옮길 수 없습니다.',
          );
        // 할 일이나 다음 연락일이 바뀌면 새 할 일로 보고 완료를 풂.
        if (current.nextAction !== input.nextAction || current.nextContactAt !== input.nextContactAt)
          input.nextActionDone = undefined;
        return draft.update(current.id, input, expectedUpdatedAt);
      });
    })
    // 주간 보고 줄이 연결되지 않은(잘못 등록한) 활동만 지움. 먼저 변경된 활동은 다시 확인해야 함.
    .delete('/api/cases/:id', async (request: Request) => {
      const body = await request.json<Body>();
      const expectedUpdatedAt = text(body.updatedAt, '수정 기준', true)!;
      return cases.transact(async (draft) => {
        const current = draft.find(request.params.id, expectedUpdatedAt);
        const allActivities = await activities.all();
        if (allActivities.some((item) => item.caseId === current.id))
          throw new HttpError(
            409,
            'IN_USE',
            '주간 보고에서 가져온 기록이 연결된 활동은 삭제할 수 없습니다. 상태를 종료로 바꿔 관리해주세요.',
          );
        return draft.remove(current.id);
      });
    })
    // 다음 할 일 완료만 켜고 끔(대시보드 후속 연락 체크). 할 일이 없으면 400, 먼저 바뀐 활동은 409로 거절함.
    .put('/api/cases/:id/next-action', async (request: Request) => {
      const body = await request.json<Body>();
      const expectedUpdatedAt = text(body.updatedAt, '수정 기준', true)!;
      return cases.transact((draft) => {
        const current = draft.find(request.params.id, expectedUpdatedAt);
        if (!current.nextAction) throw badRequest('다음 할 일이 없는 활동입니다.');
        const patch: Partial<Case> = {};
        if (typeof body.done === 'boolean') patch.nextActionDone = body.done || undefined;
        // 후속 일정 달력에서 카드를 끌면 다음 연락일만 옮김. 완료 여부는 그대로 둠.
        if ('nextContactAt' in body) patch.nextContactAt = date(body.nextContactAt, '다음 연락일');
        if (!Object.keys(patch).length) throw badRequest('바꿀 값(완료 또는 다음 연락일)이 없습니다.');
        return draft.update(current.id, patch, expectedUpdatedAt);
      });
    })
    // 주간 점검 대상만 켜고 끔. 다른 값을 함께 보내지 않아도 되며 먼저 바뀐 활동은 409로 거절함.
    .put('/api/cases/:id/weekly-check', async (request: Request) => {
      const body = await request.json<Body>();
      return cases.transact((draft) =>
        draft.update(
          request.params.id,
          { weeklyCheck: body.weeklyCheck === true || undefined },
          text(body.updatedAt, '수정 기준', true),
        ),
      );
    });
}
