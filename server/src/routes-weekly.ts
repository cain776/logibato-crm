import { isoWeek, shiftWeek, weekMonday } from './dates.ts';
import { companyStatuses, normalizeName, type Activity } from './domain.ts';
import { activities, cases, companies, selectionDefaults, weeklyReports } from './db.ts';
import { badRequest, date, text, type Request, type Router } from './http.ts';
import { generateReport, parseReport, type Section } from './weekly-report.ts';
import { atomic } from '#crm-store';

// 업체 점검(주간 보고) 경로임. 주간 보고 원문 미리보기·가져오기, 보고 줄(activities) 저장, 주간 보고 생성·확정을 맡음.

type Body = Record<string, unknown>;

function validWeek(value: unknown, field = '주차'): string {
  const week = text(value, field, true, 8)!;
  if (!weekMonday(week)) throw badRequest(`${field} 형식이 올바르지 않습니다. 예: 2026-W44`);
  return week;
}

// ── 보고 줄 저장 ──────────────────────────────────────────

/** 주간 보고 가져오기의 한 줄임. 활동에 연결되며 주간 보고 생성에 쓰임. */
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
    caseId: text(body.caseId, '활동', false, 50),
    occurredAt: date(body.occurredAt, '일자', true)!,
    type: text(body.type, '유형', true, 50)!,
    summary: text(body.summary, '내용', true, 2000)!,
  };
}

/** 주간 보고 줄을 저장함. 연결 활동이 같은 업체의 활동인지 먼저 확인함. */
export async function recordActivities(inputs: ActivityInput[], user: string): Promise<Activity[]> {
  const allCases = await cases.all();
  for (const input of inputs) {
    if (!input.caseId) continue;
    const target = allCases.find((item) => item.id === input.caseId);
    if (!target || target.companyId !== input.companyId)
      throw badRequest('선택한 활동이 업체에 속하지 않습니다.');
  }
  return activities.transact((draft) =>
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
}

// ── 가져오기 ──────────────────────────────────────────────

type ImportRow = {
  include?: boolean;
  section?: Section;
  name?: string;
  summary?: string;
  type?: string;
  companyId?: string;
  newCompanyCategory?: string;
  caseId?: string;
};

/**
 * 가져올 행을 저장 전에 모두 검사함. 저장은 여러 파일에 나눠 하므로, 중간에 실패해 새 업체·빈 활동만 남지 않게
 * 내용·유형·업체·연결 활동(같은 업체의 활동인지)을 여기서 먼저 확인함.
 */
async function importRows(value: unknown) {
  if (!Array.isArray(value)) throw badRequest('가져올 행이 없습니다.');
  const picked = (value as ImportRow[]).filter((row) => row?.include !== false);
  if (!picked.length) throw badRequest('가져올 행을 하나 이상 선택해주세요.');
  const allCases = await cases.all();
  return picked.map((row, index) => {
    const label = `${index + 1}번째 행(${typeof row.name === 'string' ? row.name : ''})`;
    const companyId = text(row.companyId, `${label}의 업체`, false, 50);
    const newCompanyCategory = companyId
      ? undefined
      : text(row.newCompanyCategory, `${label}의 신규 업체 분류`, false, 50);
    if (!companyId && !newCompanyCategory)
      throw badRequest(`${label}의 업체를 선택하거나 신규 등록을 지정해주세요.`);
    const caseId = text(row.caseId, `${label}의 활동`, false, 50);
    if (caseId && allCases.find((item) => item.id === caseId)?.companyId !== companyId)
      throw badRequest(`${label}에서 선택한 활동이 업체에 속하지 않습니다.`);
    return {
      section: (row.section === 'lastWeek' ? 'lastWeek' : 'thisWeek') as Section,
      name: text(row.name, `${label}의 업체명`, !companyId, 100),
      summary: text(row.summary, `${label}의 내용`, true, 2000)!,
      type: text(row.type, `${label}의 유형`, false, 50) ?? '메모',
      companyId,
      newCompanyCategory,
      caseId,
    };
  });
}

/** 미리보기에서 확정한 행을 저장함. 모든 행을 먼저 검사한 뒤 새 업체 → 활동 → 보고서 → 보고 줄 순서로 저장함. */
async function importReport(body: Body, user: string) {
  const thisWeek = validWeek(body.thisWeek, '이번 주차');
  const lastWeek = shiftWeek(thisWeek, -1);
  const rawText = text(body.rawText, '원문', true, 100_000)!;
  const department = text(body.department, '부서', false, 50) ?? 'Sales';
  const rows = await importRows(body.rows);

  const created = await companies.transact((draft) => {
    const byName = new Map<string, string>();
    for (const row of rows) {
      if (row.companyId) {
        draft.find(row.companyId);
        continue;
      }
      const name = row.name!;
      const key = normalizeName(name);
      const existing =
        byName.get(key) ??
        draft.items.find((item) =>
          [item.name, ...item.aliases].some((value) => normalizeName(value) === key),
        )?.id;
      row.companyId =
        existing ??
        draft.insert(
          {
            name,
            aliases: [],
            category: row.newCompanyCategory!,
            services: [],
            status: companyStatuses[0],
            ownerId: user,
            competitors: [],
            contacts: [],
          },
          user,
        ).id;
      byName.set(key, row.companyId);
    }
    return byName.size;
  });

  // 모든 줄을 활동에 연결된 보고 줄로 남김. 활동을 고르지 않은 업체는 업체명으로 새 활동을 한 번 만듦.
  // 'Case closed' 같은 마감 표현은 미리보기에 안내만 하고, 마감은 파이프라인의 업체 마감에서 함.
  const names = new Map((await companies.all()).map((item) => [item.id, item.name]));
  await cases.transact((draft) => {
    const made = new Map<string, string>();
    for (const row of rows) {
      if (row.caseId) {
        draft.find(row.caseId);
        continue;
      }
      row.caseId =
        made.get(row.companyId!) ??
        draft.insert(
          {
            companyId: row.companyId!,
            title: names.get(row.companyId!) ?? row.name ?? '새 활동',
            status: 'open',
            // 시작일은 이 보고에서 처음 나온 주(지난주 줄이면 지난주 월요일)임.
            startedAt: weekMonday(row.section === 'lastWeek' ? lastWeek : thisWeek),
            ownerId: user,
          },
          user,
        ).id;
      made.set(row.companyId!, row.caseId);
    }
  });
  const report = await weeklyReports.transact((draft) =>
    draft.insert({ week: thisWeek, department, rawText, activityIds: [], status: 'draft' }, user),
  );
  const inputs: ActivityInput[] = rows.map((row) => ({
    ...activityInput({
      companyId: row.companyId,
      caseId: row.caseId,
      occurredAt: weekMonday(row.section === 'lastWeek' ? lastWeek : thisWeek),
      type: row.type,
      summary: row.summary,
    }),
    section: row.section,
    sourceReportId: report.id,
  }));
  const saved = await recordActivities(inputs, user);
  await weeklyReports.transact((draft) =>
    draft.update(report.id, { activityIds: saved.map((item) => item.id) }),
  );
  return { reportId: report.id, activityCount: saved.length, companyCount: created };
}

// ── 경로 ─────────────────────────────────────────────────

export function registerWeeklyRoutes(router: Router) {
  router
    .post('/api/weekly/parse', async (request: Request) => {
      const body = await request.json<Body>();
      const rawText = text(body.rawText, '원문', true, 100_000)!;
      const week = body.week ? validWeek(body.week) : undefined;
      const [allCompanies, allCases, allActivities] = await Promise.all([
        companies.all(),
        cases.all(),
        activities.all(),
      ]);
      return parseReport(rawText, {
        week,
        companies: allCompanies,
        cases: allCases,
        activities: allActivities,
        activityTypes: selectionDefaults.activityType,
      });
    })
    .post('/api/weekly/import', async (request: Request) => {
      const body = await request.json<Body>();
      return atomic(() => importReport(body, request.user));
    })
    .get('/api/weekly/reports', async () => ({
      items: (await weeklyReports.all())
        .map(({ rawText: _raw, ...item }) => ({ ...item, activityCount: item.activityIds.length }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    }))
    // 주간 보고는 관리자가 주간 점검 대상으로 체크한 활동에 연결된 보고 줄만 모음.
    .get('/api/weekly/reports/:week', async ({ params, query }) => {
      const week = validWeek(params.week);
      const [allCompanies, allCases, allActivities] = await Promise.all([
        companies.all(),
        cases.all(),
        activities.all(),
      ]);
      const checked = new Set(allCases.filter((item) => item.weeklyCheck).map((item) => item.id));
      const progress = allActivities.filter((item) => item.caseId && checked.has(item.caseId));
      return generateReport(week, allCompanies, progress, query.get('department') || 'Sales');
    })
    .put('/api/weekly/reports/:id/confirm', async (request: Request) => {
      const body = await request.json<Body>();
      return weeklyReports.transact((draft) =>
        draft.update(
          request.params.id,
          { status: 'confirmed' },
          text(body.updatedAt, '수정 기준', true),
        ),
      );
    });
}
