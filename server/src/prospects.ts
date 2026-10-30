import { companies, prospects, settings } from "./db.ts";
import { normalizeName, type Company, type Contact } from "./domain.ts";
import { badRequest, date, list, oneOf, text } from "./http.ts";
import { HttpError } from "#crm-store";
import {
  prospectTextFields,
  type Prospect,
  type ProspectShop,
  type ProspectSource,
} from "./prospect-model.ts";

type Body = Record<string, unknown>;
type Input = Omit<Prospect, "id" | "createdAt" | "createdBy" | "updatedAt">;
const optionalText = (value: unknown, label: string, max = 3000) =>
  text(value, label, false, max);

export function webUrl(value: unknown, label: string): string | undefined {
  const result = optionalText(value, label, 2000);
  if (!result) return;
  try {
    const url = new URL(result);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      throw Error();
    return result;
  } catch {
    throw badRequest(`${label}은(는) http 또는 https 주소로 입력해주세요.`);
  }
}

/** 법인 표기의 법적 접미어·괄호 설명만 정규화함. 한국·일본 법인 구분은 유지함. */
export function legalNameKey(value: string) {
  return normalizeName(
    value
      .normalize("NFKC")
      .toLowerCase()
      .replace(/\((?:주|株)\)|주식회사|株式会社|有限会社|合同会社/gu, "")
      .replace(/\([^)]*\)|（[^）]*）/gu, "")
      .replace(/\b(?:co|ltd|inc|limited|corporation|corp|company)\b\.?/gu, ""),
  );
}

/** 법인별 타겟 키임. 여러 브랜드·샵은 타겟 안에 함께 보존함. */
export function prospectKey(
  input: Pick<Prospect, "name" | "legalName" | "shopUrl" | "sellerInfoUrl">,
) {
  return `company:${legalNameKey(input.legalName || input.name)}`;
}

function shopSources(value: unknown): ProspectShop[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 300)
    throw badRequest("브랜드·샵 정보 형식이 올바르지 않습니다.");
  return value.map((shop: Body) => {
    if (!shop || typeof shop !== "object" || Array.isArray(shop))
      throw badRequest("브랜드·샵 정보 형식이 올바르지 않습니다.");
    return {
      ...Object.fromEntries(
        prospectTextFields.map((key) => [key, optionalText(shop[key], key)]),
      ),
      name: text(shop.name, "브랜드", true, 200)!,
      aliases: list(shop.aliases, "브랜드 별칭"),
      shopUrl: webUrl(shop.shopUrl, "샵 URL"),
      sellerInfoUrl: webUrl(shop.sellerInfoUrl, "판매자 정보 URL"),
      productUrl: webUrl(shop.productUrl, "대표 상품 URL"),
      followers: numeric(shop.followers, "팔로워"),
      satisfaction: numeric(shop.satisfaction, "만족도", true),
      productCount: numeric(shop.productCount, "등록 상품 수"),
      rankingCount: numeric(shop.rankingCount, "랭킹 상품 수"),
    };
  });
}

function numeric(value: unknown, label: string, fractional = false) {
  if (value === undefined || value === null || value === "") return;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    (!fractional && !Number.isInteger(value)) ||
    (fractional && value > 1)
  )
    throw badRequest(`${label} 값이 올바르지 않습니다.`);
  return value;
}

function sources(value: unknown): ProspectSource[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20)
    throw badRequest("원문 출처 형식이 올바르지 않습니다.");
  return value.map((entry: Body) => {
    if (
      !entry ||
      typeof entry !== "object" ||
      !Number.isInteger(entry.row) ||
      Number(entry.row) < 1 ||
      !entry.values ||
      typeof entry.values !== "object" ||
      Array.isArray(entry.values)
    )
      throw badRequest("원문 출처 형식이 올바르지 않습니다.");
    const cells = Object.entries(entry.values);
    if (cells.length > 100) throw badRequest("원문 항목이 너무 많습니다.");
    return {
      file: text(entry.file, "원문 파일", true, 300)!,
      sheet: text(entry.sheet, "원문 시트", true, 100)!,
      row: Number(entry.row),
      values: Object.fromEntries(
        cells.map(([key, value]) => [
          text(key, "원문 항목", true, 300)!,
          text(value, "원문 값", false, 10000) ?? "",
        ]),
      ),
    };
  });
}

export function prospectInput(body: Body, importing = false): Input {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw badRequest("타겟 업체 입력 형식을 확인해주세요.");
  const details = Object.fromEntries(
    prospectTextFields.map((key) => [key, optionalText(body[key], key)]),
  );
  const input: Input = {
    ...details,
    name: text(body.name, "법인·업체명", true, 200)!,
    aliases: list(body.aliases, "브랜드 별칭"),
    shopUrl: webUrl(body.shopUrl, "샵 URL"),
    sellerInfoUrl: webUrl(body.sellerInfoUrl, "판매자 정보 URL"),
    productUrl: webUrl(body.productUrl, "대표 상품 URL"),
    importKey: "",
    identityKeys: [],
    shops: importing ? shopSources(body.shops) : [],
    group: oneOf(
      body.group ?? "primary",
      ["primary", "additional"] as const,
      "대상 구분",
      true,
    )!,
    priority: oneOf(body.priority, ["A", "B", "C"] as const, "우선순위"),
    followers: numeric(body.followers, "팔로워"),
    satisfaction: numeric(body.satisfaction, "만족도", true),
    productCount: numeric(body.productCount, "등록 상품 수"),
    rankingCount: numeric(body.rankingCount, "랭킹 상품 수"),
    status: "pending",
    ownerId: optionalText(body.ownerId, "담당자", 50),
    memo: optionalText(body.memo, "영업 메모", 5000),
    sources: importing ? sources(body.sources) : [],
  };
  input.legalName = input.name;
  input.importKey = prospectKey(input);
  input.identityKeys = [
    ...new Set([
      legalNameKey(input.name),
      ...(importing ? list(body.identityKeys, "법인 식별 표기") : []),
    ]),
  ];
  return input;
}

export async function importProspects(rows: unknown, user: string) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 5000)
    throw badRequest("가져올 업체 목록을 확인해주세요.");
  const inputs = rows.map((row) => prospectInput(row, true));
  return prospects.transact((draft) => {
    let added = 0;
    for (const input of inputs) {
      if (
        draft.items.some(
          (row) =>
            row.importKey === input.importKey ||
            row.identityKeys.some((key) => input.identityKeys.includes(key)) ||
            row.sources.some((source) =>
              input.sources.some(
                (candidate) =>
                  candidate.file === source.file &&
                  candidate.sheet === source.sheet &&
                  candidate.row === source.row,
              ),
            ),
        )
      )
        continue;
      draft.insert(input, user);
      added++;
    }
    return { added, skipped: inputs.length - added, total: draft.items.length };
  });
}

export function duplicateCompanies(
  items: readonly Company[],
  name: string,
  aliases: readonly string[],
) {
  const keys = [name, ...aliases].map(normalizeName).filter(Boolean);
  return items.filter(
    (item) =>
      legalNameKey(item.name) === legalNameKey(name) ||
      [item.name, ...item.aliases].some((value) =>
        keys.includes(normalizeName(value)),
      ),
  );
}

/** 업체에 출처 ID를 먼저 남겨 파일 쓰기가 중단돼도 재시도 시 중복 업체를 만들지 않음. */
export async function convertProspect(id: string, body: Body, user: string) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw badRequest("이관 입력 형식을 확인해주세요.");
  const updatedAt = text(body.updatedAt, "수정 기준", true)!;
  const contactedAt = date(body.contactedAt, "컨택일", true)!;
  const contactNote = text(body.contactNote, "컨택 내용", true, 2000)!;
  const existingId = optionalText(body.companyId, "관리 업체", 100);
  return prospects.transact(async (draft) => {
    const item = draft.find(id, updatedAt);
    if (item.status === "converted")
      throw new HttpError(
        409,
        "ALREADY_CONVERTED",
        "이미 관리 업체로 이관했습니다.",
      );
    const company = await companies.transact(async (companyDraft) => {
      const recovered = companyDraft.items.find((row) =>
        row.prospectIds?.includes(id),
      );
      if (recovered) return recovered;
      if (existingId) {
        const existing = companyDraft.find(
          existingId,
          text(body.companyUpdatedAt, "관리 업체 수정 기준", true)!,
        );
        const brands =
          body.aliases === undefined
            ? item.aliases
            : list(body.aliases, "브랜드");
        if (brands.some((value) => value.length > 100))
          throw badRequest("브랜드는 100자 이하로 입력해주세요.");
        const aliases = [...new Set([...existing.aliases, ...brands])];
        const duplicate = duplicateCompanies(
          companyDraft.items.filter((row) => row.id !== existing.id),
          existing.name,
          aliases,
        );
        if (duplicate.length)
          throw new HttpError(
            409,
            "DUPLICATE",
            `다른 관리 업체에 등록된 브랜드가 있습니다: ${duplicate.map((row) => row.name).join(", ")}. 추가할 브랜드를 확인해주세요.`,
          );
        return companyDraft.update(
          existing.id,
          { aliases, prospectIds: [...(existing.prospectIds ?? []), id] },
          existing.updatedAt,
        );
      }
      const name = text(body.name, "관리 업체명", true, 100)!;
      const aliases = list(body.aliases, "브랜드");
      if (aliases.some((value) => value.length > 100))
        throw badRequest("브랜드는 100자 이하로 입력해주세요.");
      const duplicates = duplicateCompanies(companyDraft.items, name, aliases);
      if (duplicates.length)
        throw new HttpError(
          409,
          "DUPLICATE",
          `이미 등록된 업체와 이름이 겹칩니다: ${duplicates.map((row) => row.name).join(", ")}. 기존 관리 업체 연결을 선택해주세요.`,
        );
      const ownerId = text(body.ownerId, "담당자", true, 50)!;
      if (
        !(await settings.read()).users.some(
          (row) => row.id === ownerId && row.active,
        )
      )
        throw badRequest("사용 중인 담당자를 선택해주세요.");
      const contacts: Contact[] = [];
      for (const origin of item.shops.length ? item.shops : [item]) {
        const name =
          origin.contactName &&
          !/미공개|미표기|페이지|Qpost/i.test(origin.contactName)
            ? origin.contactName.slice(0, 100)
            : "대표 연락처";
        const email = origin.email
          ?.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)
          ?.join(" / ")
          .slice(0, 200);
        const phone =
          origin.phone && /\d{3}/.test(origin.phone)
            ? origin.phone.slice(0, 100)
            : undefined;
        if (
          (email || phone) &&
          !contacts.some(
            (contact) => contact.email === email && contact.phone === phone,
          )
        )
          contacts.push({ name, email, phone, memo: origin.emailType });
      }
      return companyDraft.insert(
        {
          name,
          aliases,
          category: "화주",
          country: item.country,
          industry: item.category,
          website: item.shopUrl,
          address: item.address,
          services: [],
          businessPipelines: [],
          status: "active",
          ownerId,
          source: "아웃바운드",
          competitors: [],
          contacts,
          memo: [
            `영업 타겟: ${item.name}`,
            item.legalName && `판매사: ${item.legalName}`,
            item.sellerInfoUrl,
            item.carrier && `배송사: ${item.carrier}`,
            item.insight,
            item.memo,
            `컨택일: ${contactedAt}`,
            contactNote,
          ]
            .filter(Boolean)
            .join("\n")
            .slice(0, 5000),
          prospectIds: [id],
        },
        user,
      );
    });
    const prospect = draft.update(
      id,
      {
        status: "converted",
        companyId: company.id,
        contactedAt,
        contactNote,
        ownerId: item.ownerId ?? company.ownerId,
      },
      updatedAt,
    );
    return { prospect, company };
  });
}
