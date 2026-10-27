import {
  addDays,
  isoWeek,
  isOpenCase,
  shiftWeek,
  today,
  weekMonday,
  type Activity,
  type Case,
  type Company,
} from './domain.ts';

/**
 * 주간 보고 원문(`업체명: 내용` 줄) ↔ 점검 기록 변환임.
 * 원문 형식: 머리글(Dept./Last Week (1019-1023)/This Week (1026-1030)/부서) 뒤에
 * 지난주 줄들이 이어지고 이번 주 줄들이 이어짐. 이번 주 시작은 `---`·`This Week` 줄이나
 * 같은 업체가 다시 나오는 줄로 판단함.
 */

export type Section = 'lastWeek' | 'thisWeek';
export type ParsedRow = {
  index: number;
  section: Section;
  name: string;
  summary: string;
  companyId?: string;
  matchedBy?: 'name' | 'alias';
  caseId?: string;
  caseOptions: { id: string; title: string }[];
  type: string;
  /** 'Case closed' 같은 마감 표현이 있음. 마감은 파이프라인에서 하므로 안내만 함. */
  closingHint?: boolean;
  duplicate: boolean;
};
export type ParseResult = {
  department: string;
  lastWeek: string;
  thisWeek: string;
  rows: ParsedRow[];
  skipped: string[];
};

const ROW = /^(.+?)\s*[:：]\s*(.+)$/;
const HEADER = /^(last|this)\s*week\s*\((\d{4})\s*[-~]\s*(\d{4})\)/i;

export const normalizeName = (value: string) =>
  value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** `기타(네이버/카카오)`는 전체·괄호 안·괄호 앞을 모두 후보로 봄. */
function nameCandidates(name: string): string[] {
  const inner = /\(([^)]+)\)/.exec(name)?.[1];
  const outer = name.replace(/\([^)]*\)/g, '');
  return [name, inner, outer].filter(Boolean).map((value) => normalizeName(value!)).filter(Boolean);
}

export function matchCompany(name: string, companies: Company[]) {
  const candidates = nameCandidates(name);
  for (const candidate of candidates) {
    const byName = companies.find((item) => normalizeName(item.name) === candidate);
    if (byName) return { company: byName, matchedBy: 'name' as const };
    const byAlias = companies.find((item) =>
      item.aliases.some((alias) => normalizeName(alias) === candidate),
    );
    if (byAlias) return { company: byAlias, matchedBy: 'alias' as const };
  }
  return undefined;
}

const typeRules: [RegExp, string][] = [
  [/미팅|대면|meeting/i, '미팅'],
  [/내부\s*(검토|결정|회의)|\btf\b/i, '내부 검토'],
  [/계약|날인|법무/, '계약'],
  [/견적|단가|타겟가|quote/i, '견적'],
  [/제안|소개자료|회사소개서|bidding|입찰/i, '제안'],
  [/입고/, '입고'],
  [/\bcs\b|청구|클레임/i, 'CS'],
  [/회신|문의|연락|송부|전달/, '메일'],
  [/통화|전화|call/i, '통화'],
];
// '할증료 면제 종료'처럼 다른 뜻의 '종료'가 섞이므로 안건 종료 표현만 인정함.
const closedRule = /case\s*closed|(케이스|안건|건)\s*종료/i;

export function suggestType(summary: string, activeTypes: string[]): string {
  const found = typeRules.find(([pattern, type]) => pattern.test(summary) && activeTypes.includes(type));
  return found?.[1] ?? (activeTypes.includes('메모') ? '메모' : (activeTypes[0] ?? '메모'));
}

/** 열린 안건이 여럿이면 안건명의 낱말이 내용에 많이 나오는 안건을 먼저 고름. 미리보기에서 바꿀 수 있는 제안값임. */
function caseScore(item: Case, summary: string): number {
  const source = summary.toLowerCase();
  const words = item.title
    .toLowerCase()
    .split(/[\s·/(),\-]+/)
    .filter((word) => word.length >= 2);
  return words.filter((word) => source.includes(word)).length;
}

/** `1019`를 기준일과 가장 가까운 연도의 날짜로 바꿈. */
function monthDay(value: string, reference: string): string {
  const year = Number(reference.slice(0, 4));
  const options = [year - 1, year, year + 1].map((y) => `${y}-${value.slice(0, 2)}-${value.slice(2)}`);
  const distance = (date: string) =>
    Math.abs(new Date(`${date}T00:00:00Z`).getTime() - new Date(`${reference}T00:00:00Z`).getTime());
  return options.sort((a, b) => distance(a) - distance(b))[0];
}

export function parseReport(
  rawText: string,
  context: {
    week?: string;
    companies: Company[];
    cases: Case[];
    activities: Activity[];
    activityTypes: string[];
    reference?: string;
  },
): ParseResult {
  const reference = context.reference ?? today();
  let lastWeek: string | undefined;
  let thisWeek: string | undefined;
  let department = '';
  let section: Section = 'lastWeek';
  let switched = false;
  const seen = new Set<string>();
  const skipped: string[] = [];
  const pending: { section: Section; name: string; summary: string }[] = [];

  for (const line of rawText.split(/\r?\n/).map((value) => value.trim())) {
    if (!line || /^dept\.?$/i.test(line)) continue;
    const header = HEADER.exec(line);
    if (header) {
      const week = isoWeek(monthDay(header[2], reference));
      if (header[1].toLowerCase() === 'last') lastWeek = week;
      else {
        thisWeek = week;
        // 데이터 줄 뒤에 나오는 This Week 머리글은 구분선 역할임.
        if (pending.length && !switched) {
          section = 'thisWeek';
          switched = true;
        }
      }
      continue;
    }
    if (/^(-{3,}|={3,}|이번\s*주)$/.test(line)) {
      section = 'thisWeek';
      switched = true;
      continue;
    }
    const row = ROW.exec(line);
    if (!row) {
      if (!pending.length && !department) department = line;
      else skipped.push(line);
      continue;
    }
    const name = row[1].trim();
    const key = normalizeName(name);
    if (!switched && seen.has(key)) {
      section = 'thisWeek';
      switched = true;
    }
    seen.add(key);
    pending.push({ section, name, summary: row[2].trim() });
  }

  thisWeek = context.week ?? thisWeek ?? (lastWeek ? shiftWeek(lastWeek, 1) : isoWeek(reference));
  lastWeek = shiftWeek(thisWeek, -1);

  const rows = pending.map<ParsedRow>((item, index) => {
    const match = matchCompany(item.name, context.companies);
    const week = item.section === 'lastWeek' ? lastWeek! : thisWeek!;
    const openCases = match
      ? context.cases
          .filter((entry) => entry.companyId === match.company.id && isOpenCase(entry))
          .sort(
            (a, b) =>
              caseScore(b, item.summary) - caseScore(a, item.summary) ||
              b.updatedAt.localeCompare(a.updatedAt),
          )
      : [];
    return {
      index,
      section: item.section,
      name: item.name,
      summary: item.summary,
      companyId: match?.company.id,
      matchedBy: match?.matchedBy,
      caseId: openCases[0]?.id,
      caseOptions: openCases.map((entry) => ({ id: entry.id, title: entry.title })),
      type: suggestType(item.summary, context.activityTypes),
      closingHint: closedRule.test(item.summary) || undefined,
      duplicate: !!match && context.activities.some(
        (entry) =>
          entry.companyId === match.company.id &&
          entry.week === week &&
          entry.summary.trim() === item.summary,
      ),
    };
  });
  return { department: department || 'Sales', lastWeek, thisWeek, rows, skipped };
}

// ── 생성 ─────────────────────────────────────────────────

export type GeneratedReport = {
  week: string;
  lastWeek: string;
  department: string;
  ranges: { lastWeek: [string, string]; thisWeek: [string, string] };
  rows: { companyId: string; companyName: string; lastWeek: string; thisWeek: string }[];
  text: string;
};

const range = (week: string): [string, string] => {
  const monday = weekMonday(week)!;
  return [monday, addDays(monday, 4)];
};
const compact = ([from, to]: [string, string]) =>
  `${from.slice(5).replace('-', '')}-${to.slice(5).replace('-', '')}`;

/** 선택 주차의 지난주·이번 주 점검 기록을 업체별로 묶어 원문과 같은 형식으로 만듦. */
export function generateReport(
  week: string,
  companies: Company[],
  activities: Activity[],
  department = 'Sales',
): GeneratedReport {
  const lastWeek = shiftWeek(week, -1);
  const names = new Map(companies.map((item) => [item.id, item.name]));
  const order = (items: Activity[]) =>
    [...items].sort(
      (a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.createdAt.localeCompare(b.createdAt),
    );
  const lines = (target: string) => {
    const grouped = new Map<string, string[]>();
    for (const item of order(activities.filter((entry) => entry.week === target)))
      grouped.set(item.companyId, [...(grouped.get(item.companyId) ?? []), item.summary]);
    return grouped;
  };
  const last = lines(lastWeek);
  const current = lines(week);
  const companyIds = [...new Set([...last.keys(), ...current.keys()])];
  const rows = companyIds.map((companyId) => ({
    companyId,
    companyName: names.get(companyId) ?? companyId,
    lastWeek: (last.get(companyId) ?? []).join(' / '),
    thisWeek: (current.get(companyId) ?? []).join(' / '),
  }));
  const ranges = { lastWeek: range(lastWeek), thisWeek: range(week) };
  const text = [
    'Dept.',
    `Last Week (${compact(ranges.lastWeek)})  Key Updates / Issues`,
    `This Week (${compact(ranges.thisWeek)})  Key Plans`,
    department,
    ...rows.filter((row) => row.lastWeek).map((row) => `${row.companyName}: ${row.lastWeek}`),
    ...rows.filter((row) => row.thisWeek).map((row) => `${row.companyName}: ${row.thisWeek}`),
  ].join('\n');
  return { week, lastWeek, department, ranges, rows, text };
}
