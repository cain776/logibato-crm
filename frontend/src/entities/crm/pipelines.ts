import type { CaseView, CompanyView } from './model';

/** id는 실제 업체 ID이며 rowId만 업체·사업 조합임. */
export type PipelineView = CompanyView & {
  rowId: string;
  business: string;
  /** 서비스별로 나눈 줄이면 그 서비스, 아니면 빈 값임. */
  service: string;
  companyOpenCaseCount: number;
};

/** 사업별로 따로 저장하는 고객화 값 키임(server/src/domain.ts의 pipelineKeys와 같음). */
const emptyPipeline = Object.fromEntries(
  [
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
    'lastSummary',
    'lastUpdatedAt',
    'nextAction',
    'nextActionAt',
  ].map((key) => [key, undefined]),
);

export const pipelineRowId = (companyId: string, business: string, service = '') =>
  JSON.stringify(service ? [companyId, business, service] : [companyId, business]);

export const caseBusiness = (item: CaseView, company: CompanyView) =>
  item.business ?? (company.services.length === 1 ? company.services[0] : '');

/** 안건이 붙는 줄(사업·서비스)임. 서버 caseLine과 같음: 서비스가 없거나 맞는 줄이 없으면 그 사업의 첫 줄. */
export function caseLine(
  item: CaseView,
  company: CompanyView,
): { business: string; service: string } {
  const business = caseBusiness(item, company);
  const lines = (company.businessPipelines ?? []).filter((line) => line.business === business);
  const service = lines.some((line) => (line.service ?? '') === (item.service ?? ''))
    ? (item.service ?? '')
    : (lines[0]?.service ?? '');
  return { business, service };
}

export function pipelineRows(companies: readonly CompanyView[]): PipelineView[] {
  return companies.flatMap((company) => {
    const profiles =
      company.businessPipelines ??
      [...new Set(company.services.length ? company.services : [''])].map((business) => ({
        ...company,
        business,
        service: undefined as string | undefined,
      }));
    return profiles.map((profile) => ({
      ...company,
      // 안건이 없는 사업·서비스에 업체 전체의 진행 상황이 섞여 보이지 않게 함.
      ...(company.businessPipelines ? { ...emptyPipeline, openCaseCount: 0 } : {}),
      ...profile,
      ownerId: profile.ownerId ?? company.ownerId,
      services: profile.business ? [profile.business] : [],
      rowId: pipelineRowId(company.id, profile.business, profile.service),
      business: profile.business,
      service: profile.service ?? '',
      companyOpenCaseCount: company.openCaseCount,
    }));
  });
}

export function pipelineForCase(
  company: CompanyView | undefined,
  item: CaseView,
): CompanyView | undefined {
  if (!company) return undefined;
  const line = caseLine(item, company);
  return pipelineRows([company]).find(
    (row) => row.business === line.business && row.service === line.service,
  );
}
