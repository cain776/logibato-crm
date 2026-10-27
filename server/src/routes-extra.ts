import { createReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  codeGroups,
  companyStatuses,
  shiftWeek,
  weekMonday,
  type CodeGroup,
  type CodeItem,
  type DocumentRecord,
  type User,
} from './domain.ts';
import {
  activeCodes,
  activities,
  cases,
  companies,
  documents,
  settings,
  weeklyReports,
} from './db.ts';
import { badRequest, date, text, type Request, type Router } from './http.ts';
import { generateReport, normalizeName, parseReport, type Section } from './report.ts';
import { activityInput, recordActivities, type ActivityInput } from './routes-core.ts';
import { HttpError, filesRoot, listBackups } from './store.ts';

type Body = Record<string, unknown>;
const FILE_LIMIT = 20 * 1024 * 1024;
const fileTypes = /\.(pdf|xlsx|xls|csv|docx|doc|pptx|ppt|png|jpe?g|txt|zip)$/i;

function validWeek(value: unknown, field = '주차'): string {
  const week = text(value, field, true, 8)!;
  if (!weekMonday(week)) throw badRequest(`${field} 형식이 올바르지 않습니다. 예: 2026-W44`);
  return week;
}

// ── 주간 보고 ─────────────────────────────────────────────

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

/** 미리보기에서 확정한 행을 저장함. 새 업체 → 안건 → 보고서 → 보고 줄 순서임. */
async function importReport(body: Body, user: string) {
  const thisWeek = validWeek(body.thisWeek, '이번 주차');
  const lastWeek = shiftWeek(thisWeek, -1);
  const rawText = text(body.rawText, '원문', true, 100_000)!;
  const department = text(body.department, '부서', false, 50) ?? 'Sales';
  if (!Array.isArray(body.rows)) throw badRequest('가져올 행이 없습니다.');
  const rows = (body.rows as ImportRow[]).filter((row) => row.include !== false);
  if (!rows.length) throw badRequest('가져올 행을 하나 이상 선택해주세요.');
  rows.forEach((row, index) => {
    if (!row.companyId && !row.newCompanyCategory)
      throw badRequest(`${index + 1}번째 행(${row.name ?? ''})의 업체를 선택하거나 신규 등록을 지정해주세요.`);
  });

  const created = await companies.transact((draft) => {
    const byName = new Map<string, string>();
    for (const row of rows) {
      if (row.companyId) {
        draft.find(row.companyId);
        continue;
      }
      const name = text(row.name, '업체명', true, 100)!;
      const key = normalizeName(name);
      const existing =
        byName.get(key) ??
        draft.items.find((item) => [item.name, ...item.aliases].some((value) => normalizeName(value) === key))?.id;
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

  // 모든 줄을 안건에 연결된 보고 줄로 남김. 안건을 고르지 않은 업체는 업체명으로 새 안건을 한 번 만듦.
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
            title: names.get(row.companyId!) ?? row.name ?? '새 안건',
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
  const inputs: ActivityInput[] = rows.map((row) => {
    const section = row.section === 'lastWeek' ? 'lastWeek' : 'thisWeek';
    return {
      ...activityInput({
        companyId: row.companyId,
        caseId: row.caseId,
        occurredAt: weekMonday(section === 'lastWeek' ? lastWeek : thisWeek),
        type: row.type || '메모',
        summary: row.summary,
      }),
      section,
      sourceReportId: report.id,
    };
  });
  const saved = await recordActivities(inputs, user);
  await weeklyReports.transact((draft) =>
    draft.update(report.id, { activityIds: saved.map((item) => item.id) }),
  );
  return { reportId: report.id, activityCount: saved.length, companyCount: created };
}

// ── 자료 ─────────────────────────────────────────────────

function documentInput(body: Body) {
  return {
    companyId: text(body.companyId, '업체', false, 50),
    caseId: text(body.caseId, '안건', false, 50),
    title: text(body.title, '제목', true, 200)!,
    type: text(body.type, '자료 유형', true, 50)!,
    version: text(body.version, '버전', false, 50),
    url: text(body.url, '링크', false, 1000),
    sentAt: date(body.sentAt, '전달일'),
    sentTo: text(body.sentTo, '전달 대상', false, 200),
    memo: text(body.memo, '메모', false, 2000),
  };
}

const safeFileName = (name: string) =>
  path.basename(name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 180) || 'file';

async function documentList() {
  const [items, allCompanies, allCases] = await Promise.all([
    documents.all(),
    companies.all(),
    cases.all(),
  ]);
  const names = new Map(allCompanies.map((item) => [item.id, item.name]));
  const titles = new Map(allCases.map((item) => [item.id, item.title]));
  return items
    .map((item) => ({
      ...item,
      companyName: item.companyId ? (names.get(item.companyId) ?? '') : '',
      caseTitle: item.caseId ? (titles.get(item.caseId) ?? '') : '',
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ── 설정 ─────────────────────────────────────────────────

function settingsInput(body: Body) {
  if (!Array.isArray(body.users) || !body.users.length) throw badRequest('담당자를 한 명 이상 등록해주세요.');
  const users: User[] = (body.users as Body[]).map((item, index) => ({
    id: text(item.id, '담당자 ID', true, 20) ?? `US-${index + 1}`,
    name: text(item.name, '담당자 이름', true, 50)!,
    email: text(item.email, '이메일', false, 200),
    active: item.active !== false,
  }));
  if (new Set(users.map((item) => item.id)).size !== users.length) throw badRequest('담당자 ID가 중복되었습니다.');
  const source = (body.codes ?? {}) as Record<string, unknown>;
  const codes = Object.fromEntries(
    codeGroups.map((group) => {
      const items = source[group];
      if (!Array.isArray(items)) throw badRequest(`${group} 코드 형식이 올바르지 않습니다.`);
      const values: CodeItem[] = (items as Body[]).map((item) => ({
        label: text(item.label, '코드 이름', true, 50)!,
        active: item.active !== false,
      }));
      if (new Set(values.map((item) => item.label)).size !== values.length)
        throw badRequest('같은 그룹에 같은 코드 이름이 있습니다.');
      return [group, values];
    }),
  ) as Record<CodeGroup, CodeItem[]>;
  return { users, codes };
}

// ── 경로 ─────────────────────────────────────────────────

export function registerExtraRoutes(router: Router) {
  router
    .post('/api/weekly/parse', async (request: Request) => {
      const body = await request.json<Body>();
      const rawText = text(body.rawText, '원문', true, 100_000)!;
      const week = body.week ? validWeek(body.week) : undefined;
      const [allCompanies, allCases, allActivities, activityTypes] = await Promise.all([
        companies.all(),
        cases.all(),
        activities.all(),
        activeCodes('activityType'),
      ]);
      return parseReport(rawText, {
        week,
        companies: allCompanies,
        cases: allCases,
        activities: allActivities,
        activityTypes,
      });
    })
    .post('/api/weekly/import', async (request: Request) =>
      importReport(await request.json<Body>(), request.user),
    )
    .get('/api/weekly/reports', async () => ({
      items: (await weeklyReports.all())
        .map(({ rawText: _raw, ...item }) => ({ ...item, activityCount: item.activityIds.length }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    }))
    // 주간 보고는 관리자가 주간 점검 대상으로 체크한 안건에 연결된 보고 줄만 모음.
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
        draft.update(request.params.id, { status: 'confirmed' }, text(body.updatedAt, '수정 기준', true)),
      );
    })
    .get('/api/documents', async () => ({ items: await documentList() }))
    .post('/api/documents', async (request: Request) => {
      const input = documentInput(await request.json<Body>());
      if (!input.url) throw badRequest('링크를 입력해주세요.');
      return documents.transact((draft) =>
        draft.insert({ ...input, storage: 'link' } as Omit<DocumentRecord, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>, request.user),
      );
    })
    .post('/api/documents/file', async (request: Request) => {
      let meta: Body;
      try {
        meta = JSON.parse(request.query.get('meta') ?? '{}') as Body;
      } catch {
        throw badRequest('자료 정보 형식이 올바르지 않습니다.');
      }
      const fileName = safeFileName(text(meta.fileName, '파일 이름', true, 255)!);
      if (!fileTypes.test(fileName)) throw badRequest('허용하지 않는 파일 형식입니다.');
      const input = documentInput(meta);
      const bytes = await request.bytes(FILE_LIMIT);
      if (!bytes.length) throw badRequest('빈 파일은 등록할 수 없습니다.');
      const record = await documents.transact((draft) =>
        draft.insert(
          {
            ...input,
            url: undefined,
            storage: 'file',
            fileName,
            size: bytes.length,
            mimeType: String(request.raw.headers['content-type'] ?? 'application/octet-stream'),
          },
          request.user,
        ),
      );
      try {
        await mkdir(path.join(filesRoot, record.id), { recursive: true });
        await writeFile(path.join(filesRoot, record.id, fileName), bytes);
      } catch (error) {
        await documents.transact((draft) => draft.remove(record.id));
        throw error;
      }
      return record;
    })
    .put('/api/documents/:id', async (request: Request) => {
      const body = await request.json<Body>();
      const input = documentInput(body);
      return documents.transact((draft) => {
        const current = draft.find(request.params.id);
        if (current.storage === 'link' && !input.url) throw badRequest('링크를 입력해주세요.');
        return draft.update(
          request.params.id,
          { ...input, url: current.storage === 'link' ? input.url : undefined },
          text(body.updatedAt, '수정 기준', true),
        );
      });
    })
    .get('/api/documents/:id/file', async ({ params }, response) => {
      const record = await documents.get(params.id);
      if (record.storage !== 'file' || !record.fileName)
        throw new HttpError(404, 'NOT_FOUND', '내려받을 파일이 없습니다.');
      const file = path.join(filesRoot, record.id, record.fileName);
      const info = await stat(file).catch(() => {
        throw new HttpError(404, 'NOT_FOUND', '저장된 파일을 찾을 수 없습니다.');
      });
      response.writeHead(200, {
        'content-type': record.mimeType || 'application/octet-stream',
        'content-length': info.size,
        'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(record.fileName)}`,
      });
      await new Promise<void>((resolve, reject) =>
        createReadStream(file).on('error', reject).on('end', resolve).pipe(response),
      );
    })
    .delete('/api/documents/:id', async (request: Request) => {
      const body = await request.json<Body>();
      const expectedUpdatedAt = text(body.updatedAt, '수정 기준', true)!;
      const removed = await documents.transact((draft) => draft.remove(request.params.id, expectedUpdatedAt));
      await rm(path.join(filesRoot, removed.id), { recursive: true, force: true });
      return removed;
    })
    .get('/api/settings', () => settings.read())
    .put('/api/settings', async (request: Request) => {
      const body = await request.json<Body>();
      return settings.replace(settingsInput(body), text(body.updatedAt, '수정 기준', false));
    })
    .get('/api/backups', async () => ({ items: await listBackups() }))
    .get('/api/export', async (_request, response) => {
      const [a, b, c, d, e, f] = await Promise.all([
        companies.all(),
        cases.all(),
        activities.all(),
        documents.all(),
        weeklyReports.all(),
        settings.read(),
      ]);
      const body = JSON.stringify(
        { exportedAt: new Date().toISOString(), companies: a, cases: b, activities: c, documents: d, weeklyReports: e, settings: f },
        null,
        2,
      );
      response.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': `attachment; filename="logibato-crm-${new Date().toISOString().slice(0, 10)}.json"`,
      });
      response.end(body);
    })
    .get('/api/health', () => ({ ok: true }));
}
