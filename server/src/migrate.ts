import { activities, businessCodes, cases, companies, routeCodes, settings } from './db.ts';
import {
  legacyBusinessPipelines,
  pipelineStages,
  today,
  type Activity,
  type Case,
  type CodeItem,
  type Pipeline,
  type PipelineStage,
} from './domain.ts';

/**
 * 저장 형식 변경을 서버 시작 때 맞춤. 이미 맞춘 자료는 건드리지 않음.
 * 저장할 때마다 직전 파일이 data/backups에 남으므로 옮기기 전 자료로 되돌릴 수 있음.
 *
 * v0.6(2026-10-26): 고객화 값(단계·확률·물량 등)을 안건에서 업체로 옮기고 안건은 이슈(안건명·상태·다음 할 일)만 남김.
 * 업체에 안건이 여럿이면 가장 최근에 움직인 안건의 값을 씀(열린 영업 안건 우선). 서비스는 모든 안건 값을 모음.
 */

/** v0.6 전 안건 형태임. 안건마다 단계·확률 같은 고객화 값을 가졌음. 옮길 때만 씀. */
export type LegacyCase = Omit<Case, 'status'> & {
  status?: Case['status'];
  kind?: 'sales' | 'issue';
  stage?: string;
  quarter?: string;
  openedAt?: string;
  serviceType?: string;
  issueType?: string;
  route?: string;
  probability?: number;
  expectedVolume?: string;
  expectedRevenue?: number;
  revenueCurrency?: string;
  expectedStartAt?: string;
  closeOutcome?: string;
  closeReason?: string;
  closedAt?: string;
  memo?: string;
  priority?: string;
  contactNames?: string[];
  quoteAmount?: number;
  currency?: string;
};

const legacyKeys = [
  'kind',
  'stage',
  'quarter',
  'openedAt',
  'serviceType',
  'issueType',
  'route',
  'probability',
  'expectedVolume',
  'expectedRevenue',
  'revenueCurrency',
  'expectedStartAt',
  'closeOutcome',
  'closeReason',
  'closedAt',
  'memo',
  'priority',
  'contactNames',
  'quoteAmount',
  'currency',
] as const;

export const isLegacyCase = (item: LegacyCase) => !item.status;

/** 예전 단계 이름을 v0.6 단계로 바꿈. 계약은 In Negotiation, 운영은 마감(수주)임. */
function legacyStage(item: LegacyCase): PipelineStage {
  if (item.stage === 'contract') return 'negotiation';
  if (item.stage === 'operating') return 'closed';
  return pipelineStages.includes(item.stage as PipelineStage) ? (item.stage as PipelineStage) : 'lead';
}
const unique = (values: (string | undefined)[]) => [...new Set(values.filter((value): value is string => !!value))];

/**
 * 업체의 예전 영업 안건들로 고객화 값을 만듦. 열린 안건 중 가장 최근에 움직인 것, 없으면 가장 최근 안건의 값을 씀.
 * 안건이 모두 닫혔으면 업체를 마감함(운영·수주 → 수주, 그 밖은 실주).
 */
export function pipelineFromCases(items: LegacyCase[], moved: (item: LegacyCase) => string, now: string) {
  const sales = items.filter((item) => (item.kind ?? 'sales') === 'sales');
  if (!sales.length) return undefined;
  const latest = [...sales].sort((a, b) => moved(b).localeCompare(moved(a)));
  const pick = latest.find((item) => legacyStage(item) !== 'closed') ?? latest[0];
  const stage = legacyStage(pick);
  const won = stage === 'closed' && (pick.stage === 'operating' || pick.closeOutcome === 'won');
  const pipeline: Pipeline = {
    stage,
    quarter: pick.quarter,
    probability: pick.probability ?? (pick.stage === 'contract' ? 100 : undefined),
    routes: unique(sales.map((item) => item.route)),
    expectedVolume: pick.expectedVolume,
    expectedRevenue: pick.expectedRevenue,
    revenueCurrency: pick.revenueCurrency,
    expectedStartAt: pick.expectedStartAt,
    openedAt: pick.openedAt ?? today(new Date(pick.createdAt)),
    ...(stage === 'closed'
      ? {
          closeOutcome: won ? 'won' : 'lost',
          closedAt: pick.closedAt ?? now,
        }
      : {}),
  };
  return { pipeline, services: unique(sales.map((item) => item.serviceType)), won };
}

/** 예전 안건을 이슈 안건으로 줄임. 닫힌 안건은 해결, 비고는 내용이 됨. 고객화 값은 업체로 옮긴 뒤 지움. */
export function caseFromLegacy(item: LegacyCase): Partial<LegacyCase> {
  const resolved = ['closed', 'operating', 'resolved'].includes(item.stage ?? '');
  const patch: Partial<LegacyCase> = {
    status: resolved ? 'resolved' : 'open',
    content: item.content ?? item.memo,
    resolvedAt: resolved ? (item.closedAt ?? today(new Date(item.updatedAt))) : undefined,
  };
  for (const key of legacyKeys) Object.assign(patch, { [key]: undefined });
  return patch;
}

/**
 * 안건을 한 장으로 관리하면서(2026-10-26) 예전 진행 기록을 안건 내용으로 옮길 때의 글자임.
 * 최신이 위로 오도록 `일자 내용`을 줄마다 둠. 기록이 없으면 undefined임.
 */
export function progressText(items: readonly Activity[]): string | undefined {
  const lines = [...items]
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.createdAt.localeCompare(a.createdAt))
    .map((item) => `${item.occurredAt} ${item.summary}`);
  return lines.length ? lines.join('\n') : undefined;
}

/** 사업 코드(Express·Fulfillment·Freight Forwarding)를 추가하고 이전 서비스 유형 값은 사용 중지로 남김. */

export function migrateServiceTypes(items: readonly CodeItem[]): CodeItem[] | undefined {
  if (items.some((item) => businessCodes.includes(item.label))) return undefined;
  return [
    ...businessCodes.map((label) => ({ label, active: true })),
    ...items.map((item) => ({ ...item, active: false })),
  ];
}

export async function runMigrations() {
  const now = today();
  const [allCases, allActivities] = await Promise.all([cases.all(), activities.all()]);
  const legacy = (allCases as LegacyCase[]).filter(isLegacyCase);
  if (legacy.length) {
    const lastActivity = new Map<string, string>();
    for (const item of allActivities)
      if (item.caseId && item.occurredAt > (lastActivity.get(item.caseId) ?? ''))
        lastActivity.set(item.caseId, item.occurredAt);
    const moved = (item: LegacyCase) => {
      const updated = item.updatedAt.slice(0, 10);
      const activity = lastActivity.get(item.id) ?? '';
      return activity > updated ? activity : updated;
    };
    await companies.transact((draft) => {
      for (const company of draft.items) {
        if (company.stage) continue;
        const own = legacy.filter((item) => item.companyId === company.id);
        const result = pipelineFromCases(own, moved, now);
        if (!result) continue;
        draft.update(company.id, {
          ...result.pipeline,
          services: unique([...company.services, ...result.services]),
          ...(result.won && company.status !== 'closed' ? { status: 'operating' as const } : {}),
        });
      }
    });
    await cases.transact((draft) => {
      for (const item of draft.items as LegacyCase[])
        if (isLegacyCase(item)) draft.update(item.id, caseFromLegacy(item) as Partial<Case>);
    });
  }
  // 파이프라인 줄은 파이프라인 '등록'으로만 만듦(2026-10-26). 줄을 저장한 적 없는 예전 업체는 지금 보이는 줄을 한 번 저장해 둠.
  const loose = (await companies.all()).filter((item) => !item.businessPipelines);
  if (loose.length)
    await companies.transact((draft) => {
      for (const item of loose)
        draft.update(item.id, { businessPipelines: item.stage ? legacyBusinessPipelines(item) : [] });
    });
  // 예전 점검 기록의 단계 변경 값은 안건이 단계를 갖지 않으므로 지움.
  const staged = allActivities.filter((item) => (item as Activity & { stageAfter?: string }).stageAfter);
  if (staged.length)
    await activities.transact((draft) => {
      for (const item of staged) draft.update(item.id, { stageAfter: undefined } as Partial<Activity>);
    });
  const current = await settings.read();
  const serviceType = migrateServiceTypes(current.codes.serviceType ?? []);
  if (serviceType && current.updatedAt)
    await settings.replace({ users: current.users, codes: { ...current.codes, serviceType } }, current.updatedAt);
  // 서비스 코드 묶음이 없으면 기본 코드에 기존 자료의 서비스 값을 덧붙여 만듦.
  const latest = await settings.read();
  if (!latest.codes.route && latest.updatedAt) {
    const used = (await companies.all()).flatMap((item) => [
      ...(item.routes ?? []),
      ...(item.businessPipelines ?? []).flatMap((line) => [...(line.routes ?? []), ...(line.service ? [line.service] : [])]),
    ]);
    const labels = [...new Set([...routeCodes, ...used.map((value) => value.trim()).filter(Boolean)])];
    await settings.replace(
      { users: latest.users, codes: { ...latest.codes, route: labels.map((label) => ({ label, active: true })) } },
      latest.updatedAt,
    );
  }
  // 2026-10-26 폐기한 마감 사유 필드를 정리함. 백업은 저장소의 기본 백업에 남음.
  await companies.transact((draft) => {
    for (const company of draft.items) {
      const hasField = Object.hasOwn(company, 'closeReason');
      const hasLineField = company.businessPipelines?.some((line) => Object.hasOwn(line, 'closeReason'));
      if (!hasField && !hasLineField) continue;
      const patch = {
        closeReason: undefined,
        ...(hasLineField ? { businessPipelines: company.businessPipelines!.map((line) => {
          const { closeReason: _retired, ...rest } = line as typeof line & { closeReason?: unknown };
          return rest;
        }) } : {}),
      };
      draft.update(company.id, patch, company.updatedAt);
    }
  });
  await cases.transact((draft) => {
    for (const item of draft.items)
      if (Object.hasOwn(item, 'closeReason'))
        draft.update(item.id, { closeReason: undefined } as Partial<Case>, item.updatedAt);
  });
  const retiredSettings = await settings.read();
  if (Object.hasOwn(retiredSettings.codes, 'closeReason')) {
    const { closeReason: _retired, ...codes } = retiredSettings.codes as typeof retiredSettings.codes & { closeReason?: unknown };
    await settings.replace({ users: retiredSettings.users, codes }, retiredSettings.updatedAt);
  }
}
