import {
  companyStatuses,
  companyViews,
  type Company,
  type Contact,
} from "./domain.ts";
import { activities, cases, companies, prospects, quotes } from "./db.ts";
import {
  list,
  oneOf,
  text,
  badRequest,
  type Request,
  type Router,
} from "./http.ts";
import { removeCompanyNews } from "./news.ts";
import { HttpError } from "#crm-store";
import { duplicateCompanies } from "./prospects.ts";

// 업체 정보(기준 정보) 경로임. 업체 기본 정보 등록·수정·삭제와 업체 목록·상세 조회를 맡음. 파이프라인 줄은 routes-pipelines.ts임.

type Body = Record<string, unknown>;

function contacts(value: unknown): Contact[] {
  if (value === undefined) return [];
  if (!Array.isArray(value))
    throw badRequest("상대 담당자 형식이 올바르지 않습니다.");
  return value
    .map((item: Body) => ({
      name: text(item?.name, "담당자 이름", false, 100) ?? "",
      title: text(item?.title, "직급", false, 100),
      email: text(item?.email, "이메일", false, 200),
      phone: text(item?.phone, "연락처", false, 100),
      messenger: text(item?.messenger, "메신저", false, 200),
      primary: item?.primary === true || undefined,
      memo: text(item?.memo, "담당자 메모", false, 500),
    }))
    .filter((item) => item.name);
}

function companyInput(
  body: Body,
): Omit<Company, "id" | "createdAt" | "updatedAt" | "createdBy"> {
  return {
    name: text(body.name, "업체명", true, 100)!,
    aliases: list(body.aliases, "브랜드"),
    category: text(body.category, "분류", true, 50)!,
    country: text(body.country, "국가", false, 20),
    industry: text(body.industry, "업종", false, 100),
    website: text(body.website, "홈페이지", false, 300),
    postalCode: text(body.postalCode, "우편번호", false, 20),
    address: text(body.address, "기본주소", false, 500),
    addressDetail: text(body.addressDetail, "상세주소", false, 300),
    services: list(body.services, "사업"),
    status: oneOf(body.status ?? "active", companyStatuses, "상태", true)!,
    ownerId: text(body.ownerId, "내부 담당자", true, 50)!,
    source: text(body.source, "유입 경로", false, 50),
    referrer: text(body.referrer, "소개자", false, 100),
    competitors: list(body.competitors, "경쟁사"),
    contacts: contacts(body.contacts),
    wmsSellerCode: text(body.wmsSellerCode, "셀러 코드", false, 50),
    memo: text(body.memo, "비고", false, 5000),
  };
}

/** 같은 이름·브랜드의 업체가 이미 있으면 중복 등록을 막음. */
function assertUniqueName(
  items: readonly Company[],
  input: { name: string; aliases: string[] },
  id?: string,
) {
  const duplicate = duplicateCompanies(
    items.filter((item) => item.id !== id),
    input.name,
    input.aliases,
  )[0];
  if (duplicate)
    throw new HttpError(
      409,
      "DUPLICATE",
      `이미 등록된 업체와 이름이 겹칩니다: ${duplicate.name}`,
    );
}

export function registerCompanyRoutes(router: Router) {
  router
    .get("/api/companies", async () => {
      const [items, allCases] = await Promise.all([
        companies.all(),
        cases.all(),
      ]);
      return { items: companyViews(items, allCases) };
    })
    .get("/api/companies/:id", async ({ params }) => {
      const [company, allCases, allProspects] = await Promise.all([
        companies.get(params.id),
        cases.all(),
        prospects.all(),
      ]);
      const own = allCases.filter((item) => item.companyId === company.id);
      return {
        company: companyViews([company], own)[0],
        cases: own,
        prospects: allProspects.filter((row) => row.companyId === company.id),
      };
    })
    .post("/api/companies", async (request: Request) => {
      const input = companyInput(await request.json<Body>());
      return companies.transact((draft) => {
        assertUniqueName(draft.items, input);
        // 파이프라인 줄은 만들지 않음. 줄은 파이프라인 '등록'으로만 만듦.
        return draft.insert({ ...input, businessPipelines: [] }, request.user);
      });
    })
    .put("/api/companies/:id", async (request: Request) => {
      const body = await request.json<Body>();
      const input = companyInput(body);
      return companies.transact((draft) => {
        assertUniqueName(draft.items, input, request.params.id);
        return draft.update(
          request.params.id,
          input,
          text(body.updatedAt, "수정 기준", true),
        );
      });
    })
    // 종료한 업체는 상태로 구분함. 활동·견적이 없는(잘못 등록한) 업체만 지움. 먼저 변경된 업체는 409로 거절함.
    .delete("/api/companies/:id", async (request: Request) => {
      const body = await request.json<Body>();
      const expectedUpdatedAt = text(body.updatedAt, "수정 기준", true)!;
      if (
        (await prospects.all()).some(
          (row) => row.companyId === request.params.id,
        )
      )
        throw new HttpError(
          409,
          "IN_USE",
          "타겟 이관 기록이 연결된 업체는 삭제할 수 없습니다. 상태를 종료로 바꿔 관리해주세요.",
        );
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
          "IN_USE",
          "활동·견적이 있는 업체는 삭제할 수 없습니다. 상태를 종료로 바꿔 관리해주세요.",
        );
      const removed = await companies.transact((draft) => {
        if (
          draft.find(request.params.id, expectedUpdatedAt).prospectIds?.length
        )
          throw new HttpError(
            409,
            "IN_USE",
            "타겟 이관 기록이 연결된 업체는 삭제할 수 없습니다. 상태를 종료로 바꿔 관리해주세요.",
          );
        return draft.remove(request.params.id, expectedUpdatedAt);
      });
      await removeCompanyNews(removed.id);
      return removed;
    });
}
