import {
  businessPipelines,
  caseLine,
  closeOutcomes,
  pipelineKeys,
  pipelineStages,
  sameLine,
  type BusinessPipeline,
  type Company,
  type Pipeline,
} from './domain.ts';
import { cases, companies, quotes } from './db.ts';
import { amount, badRequest, date, list, oneOf, text, type Request, type Router } from './http.ts';
import { HttpError } from './store.ts';

// 파이프라인 경로임. 업체 × 사업 × 서비스 줄의 등록·수정(마감·다시 열기 포함)·삭제를 맡음. 줄은 업체 문서 안에 저장함.

type Body = Record<string, unknown>;

/** 관리 분기 `2026-Q4`임. */
function quarter(value: unknown): string | undefined {
  const result = text(value, '분기', false, 7);
  if (result && !/^\d{4}-Q[1-4]$/.test(result))
    throw badRequest('분기는 2026-Q4 형식이어야 합니다.');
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
 * 줄 목록으로 업체 공통 값을 맞춤. 대표 줄(진행 중 → 수주 순)의 고객화 값을 업체 값으로 두고,
 * 업체 전체 서비스는 모든 줄의 서비스를 모은 값임. 줄이 없으면 업체 고객화 값을 비움.
 */
function linesPatch(current: Company, lines: BusinessPipeline[]): Partial<Company> {
  const representative =
    lines.find((item) => item.stage !== 'closed') ??
    lines.find((item) => item.closeOutcome === 'won') ??
    lines[0];
  const patch: Partial<Company> = { businessPipelines: lines };
  for (const key of pipelineKeys) Object.assign(patch, { [key]: representative?.[key] });
  patch.routes = [...new Set(lines.flatMap((item) => item.routes ?? []))];
  if (representative?.ownerId) patch.ownerId = representative.ownerId;
  patch.services = [
    ...new Set([...current.services, ...lines.map((item) => item.business).filter(Boolean)]),
  ];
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
      throw new HttpError(
        409,
        'DUPLICATE',
        `이미 등록된 파이프라인입니다: ${current.name} · ${business} · ${service}`,
      );
    if (mode === 'update' && !previous)
      throw new HttpError(
        404,
        'NOT_FOUND',
        '수정할 파이프라인 줄을 찾을 수 없습니다. 파이프라인 등록으로 줄을 먼저 만들어주세요.',
      );
    const source = {
      summary: Object.hasOwn(body, 'summary')
        ? text(body.summary, '사업 진행 내용', false, 5000)
        : previous?.summary,
      sourceDate: Object.hasOwn(body, 'sourceDate')
        ? date(body.sourceDate, '원문 기준일')
        : previous?.sourceDate,
      nextAction: Object.hasOwn(body, 'nextAction')
        ? text(body.nextAction, '다음 할 일', false, 500)
        : previous?.nextAction,
      nextActionAt: Object.hasOwn(body, 'nextActionAt')
        ? date(body.nextActionAt, '종료일')
        : previous?.nextActionAt,
    };
    const next: BusinessPipeline = {
      ...pipeline,
      ...source,
      business,
      service,
      routes: service ? [service] : pipeline.routes,
      ownerId: ownerId ?? previous?.ownerId ?? current.ownerId ?? user,
    };
    const kept = lines.filter(
      (item) => !sameLine(item, next) && !(service && item.business === business && !item.service),
    );
    const patch = linesPatch(current, [...kept, next]);
    // 처음 수주로 마감할 때만 업체를 고객(운영 중)으로 바꿈. 이미 수주인 줄을 고칠 때는 업체 상태를 건드리지 않음.
    const wasWon = previous?.stage === 'closed' && previous.closeOutcome === 'won';
    if (won && !wasWon) patch.status = 'operating';
    return draft.update(id, patch, text(body.updatedAt, '수정 기준', true));
  });
}

export function registerPipelineRoutes(router: Router) {
  router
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
        if (!target)
          throw new HttpError(404, 'NOT_FOUND', '삭제할 파이프라인 줄을 찾을 수 없습니다.');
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
          linesPatch(
            current,
            lines.filter((item) => item !== target),
          ),
          text(body.updatedAt, '수정 기준', true),
        );
      });
    });
}
