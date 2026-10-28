import { companies, quotes } from './db.ts';
import {
  businessPipelines,
  quoteStatuses,
  sameLine,
  type Quote,
  type QuoteContract,
  type QuoteHandoverItem,
  type QuoteVersion,
} from './domain.ts';
import { amount, badRequest, date, oneOf, text, type Request, type Router } from './http.ts';
import { HttpError } from './store.ts';

// 견적·계약(기획 12장)임. 견적 1건은 파이프라인 한 줄에 붙는 제안이며 안에 버전이 쌓임. 파일은 링크로만 남김.

type Body = Record<string, unknown>;

/** 계약을 처음 넣을 때 시작하는 인계 항목임(기획 12.2). */
export const defaultHandover = [
  '운영팀 킥오프',
  'WMS 셀러 코드 발급',
  'SKU 마스터·입고 일정 수령',
  'SLA·과금 기준 운영팀 공유',
  '첫 입고 입회',
];

const link = (value: unknown, field: string) => {
  const url = text(value, field, false, 1000);
  if (url && !/^https?:\/\//i.test(url))
    throw badRequest(`${field}는 http(s)로 시작하는 주소여야 합니다.`);
  return url;
};

function versionInput(body: Body, number: number): QuoteVersion {
  const sentAt = date(body.sentAt, '발송일');
  const validUntil = date(body.validUntil, '유효기간');
  if (sentAt && validUntil && validUntil < sentAt)
    throw badRequest('유효기간은 발송일보다 빠를 수 없습니다.');
  return {
    version: number,
    sentAt,
    validUntil,
    volume: amount(body.volume, '예상 월 물량'),
    unit: text(body.unit, '과금 단위', false, 30),
    unitPrice: amount(body.unitPrice, '단가'),
    currency: text(body.currency, '통화', false, 10) ?? 'KRW',
    monthlyRevenue: amount(body.monthlyRevenue, '예상 월 매출'),
    monthlyProfit: amount(body.monthlyProfit, '예상 월 이익'),
    link: link(body.link, '견적서 링크'),
    note: text(body.note, '변경 메모', false, 500),
  };
}

function contractInput(value: unknown): QuoteContract | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'object') throw badRequest('계약 형식이 올바르지 않습니다.');
  const body = value as Body;
  const startsAt = date(body.startsAt, '계약 시작일');
  const endsAt = date(body.endsAt, '계약 종료일');
  if (startsAt && endsAt && endsAt < startsAt)
    throw badRequest('계약 종료일은 시작일보다 빠를 수 없습니다.');
  return {
    signedAt: date(body.signedAt, '체결일'),
    startsAt,
    endsAt,
    renewAt: date(body.renewAt, '갱신일'),
    link: link(body.link, '계약서 링크'),
    memo: text(body.memo, '계약 메모', false, 2000),
  };
}

function handoverInput(value: unknown): QuoteHandoverItem[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 30)
    throw badRequest('인계 체크리스트 형식이 올바르지 않습니다.');
  return value.map((item: Body) => ({
    label: text(item?.label, '인계 항목', true, 100)!,
    done: item?.done === true || undefined,
    doneAt: item?.done === true ? date(item.doneAt, '완료일') : undefined,
  }));
}

/** 견적 머리 값(업체·사업·서비스·담당자·구간·상태·개시 예정·메모)임. */
function headerInput(body: Body) {
  return {
    companyId: text(body.companyId, '업체', true, 50)!,
    business: text(body.business, '사업', true, 50)!,
    service: text(body.service, '서비스', false, 100),
    ownerId: text(body.ownerId, '담당자', true, 50)!,
    origin: text(body.origin, '출발 국가', false, 10),
    dest: text(body.dest, '도착 국가', false, 10),
    status: oneOf(body.status ?? 'draft', quoteStatuses, '상태', true)!,
    startAt: date(body.startAt, '운영 개시 예정일'),
    memo: text(body.memo, '메모', false, 2000),
  };
}

/** 견적이 붙을 파이프라인 줄(업체 × 사업 × 서비스)이 실제로 있는지 확인함(기획 12.1). */
async function assertLine(header: { companyId: string; business: string; service?: string }) {
  const company = await companies.get(header.companyId).catch(() => {
    throw badRequest('선택한 업체를 찾을 수 없습니다.');
  });
  if (!businessPipelines(company).some((line) => sameLine(line, header)))
    throw badRequest(
      '선택한 업체에 그 사업·서비스의 파이프라인 줄이 없습니다. 파이프라인에서 줄을 먼저 등록해주세요.',
    );
}

async function quoteList() {
  const [items, allCompanies] = await Promise.all([quotes.all(), companies.all()]);
  const names = new Map(allCompanies.map((item) => [item.id, item.name]));
  return items.map((item) => ({
    ...item,
    companyName: names.get(item.companyId) ?? '',
  }));
}

export function registerQuoteRoutes(router: Router) {
  router
    .get('/api/quotes', async () => ({ items: await quoteList() }))
    // 등록은 첫 버전(v1)을 함께 만듦.
    .post('/api/quotes', async (request: Request) => {
      const body = await request.json<Body>();
      const header = headerInput(body);
      await assertLine(header);
      return quotes.transact((draft) =>
        draft.insert(
          {
            ...header,
            versions: [versionInput((body.version ?? {}) as Body, 1)],
            handover: [],
          },
          request.user,
        ),
      );
    })
    // 머리 값과 현재 버전·계약·인계를 함께 고침. 계약을 처음 넣고 인계가 비어 있으면 기본 항목으로 시작함.
    .put('/api/quotes/:id', async (request: Request) => {
      const body = await request.json<Body>();
      const header = headerInput(body);
      const expectedUpdatedAt = text(body.updatedAt, '수정 기준', true)!;
      // 붙은 줄을 바꿀 때만 줄을 다시 확인함. 그대로면 예전 견적도 머리 값만 고칠 수 있음.
      const before = await quotes.get(request.params.id);
      if (before.companyId !== header.companyId || !sameLine(before, header))
        await assertLine(header);
      return quotes.transact((draft) => {
        const current = draft.find(request.params.id, expectedUpdatedAt);
        const versions = [...current.versions];
        if ('version' in body)
          versions[versions.length - 1] = versionInput(body.version as Body, versions.length);
        const contract = 'contract' in body ? contractInput(body.contract) : current.contract;
        let handover = 'handover' in body ? handoverInput(body.handover) : current.handover;
        if (contract && !current.contract && !handover.length)
          handover = defaultHandover.map((label) => ({ label }));
        return draft.update(
          current.id,
          { ...header, versions, contract, handover },
          expectedUpdatedAt,
        );
      });
    })
    // 새 버전: 값을 받아 다음 번호로 더함. 이전 버전은 이력으로 남김.
    .post('/api/quotes/:id/versions', async (request: Request) => {
      const body = await request.json<Body>();
      const expectedUpdatedAt = text(body.updatedAt, '수정 기준', true)!;
      return quotes.transact((draft) => {
        const current = draft.find(request.params.id, expectedUpdatedAt);
        const version = versionInput(body, current.versions.length + 1);
        return draft.update(
          current.id,
          { versions: [...current.versions, version] },
          expectedUpdatedAt,
        );
      });
    })
    // 인계 체크리스트만 고침(바로 체크). 먼저 변경은 409.
    .put('/api/quotes/:id/handover', async (request: Request) => {
      const body = await request.json<Body>();
      return quotes.transact((draft) =>
        draft.update(
          request.params.id,
          { handover: handoverInput(body.handover) },
          text(body.updatedAt, '수정 기준', true),
        ),
      );
    })
    // 초안만 지움. 발송 이후는 상태로 관리함.
    .delete('/api/quotes/:id', async (request: Request) => {
      const body = await request.json<Body>();
      const expectedUpdatedAt = text(body.updatedAt, '수정 기준', true)!;
      return quotes.transact((draft) => {
        const current = draft.find(request.params.id, expectedUpdatedAt);
        if (current.status !== 'draft')
          throw new HttpError(
            409,
            'IN_USE',
            '초안 견적만 삭제할 수 있습니다. 발송한 견적은 상태로 관리해주세요.',
          );
        return draft.remove(current.id);
      });
    });
}

export type { Quote };
