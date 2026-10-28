import {
  isoWeek,
  ownerOptions,
  weekMonday,
  type Base,
  type CaseView,
  type Settings,
} from './model';
import type { PipelineView } from './pipelines';
import { latestVersion, quoteViewStatus, type QuoteView } from './quotes';

// 실적·예측(기획 13장) 집계임. 파이프라인 줄(업체 × 사업 × 서비스)을 단위로 세며 화면 없이 계산만 함.

/** 분기 수주 건수 목표임. 분기 하나에 한 건만 둠. */
export type Target = Base & { quarter: string; wonCount: number };

/** 통화별 금액임. 통화가 다른 금액은 합치지 않음. */
export type Money = Record<string, number>;
const addMoney = (sum: Money, currency: string, value: number) => {
  sum[currency] = (sum[currency] ?? 0) + value;
};

export const quarterOf = (date: string) =>
  `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`;
/** 분기의 세 달 `2026-10` …임. */
export function quarterMonths(quarter: string): string[] {
  const first = (Number(quarter.slice(6)) - 1) * 3 + 1;
  return [0, 1, 2].map((step) => `${quarter.slice(0, 4)}-${String(first + step).padStart(2, '0')}`);
}
export function shiftQuarter(quarter: string, steps: number): string {
  const index = Number(quarter.slice(0, 4)) * 4 + Number(quarter.slice(6)) - 1 + steps;
  return `${Math.floor(index / 4)}-Q${(index % 4) + 1}`;
}
const inQuarter = (date: string | undefined, quarter: string) =>
  !!date && quarterOf(date) === quarter;

/** 분기 선택지: 이번 분기 앞뒤 한 분기와 마감·개시 예정·목표가 있는 분기를 최근 순으로 둠. */
export function reportQuarters(
  now: string,
  lines: readonly PipelineView[],
  targets: readonly Target[],
): string[] {
  const current = quarterOf(now);
  const found = [
    shiftQuarter(current, -1),
    current,
    shiftQuarter(current, 1),
    ...lines.flatMap((line) =>
      [line.closedAt, line.expectedStartAt].filter(Boolean).map((date) => quarterOf(date!)),
    ),
    ...targets.map((target) => target.quarter),
  ];
  return [...new Set(found)].sort().reverse();
}

const isOpen = (line: PipelineView) => !!line.stage && line.stage !== 'closed';
const isWon = (line: PipelineView) => line.stage === 'closed' && line.closeOutcome === 'won';
const isLost = (line: PipelineView) => line.stage === 'closed' && line.closeOutcome !== 'won';
export const winRate = (won: number, lost: number) =>
  won + lost ? Math.round((won / (won + lost)) * 100) : undefined;

/** 줄에 붙은 견적 중 만료·초안이 아닌 가장 최근에 고친 견적임. */
export function lineQuote(line: PipelineView, quotes: readonly QuoteView[], now: string) {
  return quotes
    .filter(
      (quote) =>
        quote.companyId === line.id &&
        quote.business === line.business &&
        (quote.service ?? '') === line.service &&
        quote.status !== 'draft' &&
        quoteViewStatus(quote, now) !== 'expired',
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}

export type ForecastRow = {
  line: PipelineView;
  /** 줄의 수주 확률(%)임. 수주 줄은 100, 비어 있으면 0이며 가중 건수에 씀. */
  probability: number;
  /** 가중 매출에 쓰는 확률(%)임. 수락·계약 견적이면 100, 아니면 줄 확률(기획 13.1). */
  revenueProbability: number;
  revenue?: number;
  currency?: string;
};
/** 예상 월 매출 × 확률임. 견적 금액이 없으면 비어 있음. */
export const weightedRevenue = (row: ForecastRow) =>
  row.revenue === undefined ? undefined : (row.revenue * row.revenueProbability) / 100;

function forecastRow(line: PipelineView, quotes: readonly QuoteView[], now: string): ForecastRow {
  const quote = lineQuote(line, quotes, now);
  const version = quote && latestVersion(quote);
  const probability = isWon(line) ? 100 : (line.probability ?? 0);
  return {
    line,
    probability,
    revenueProbability: quote?.status === 'accepted' ? 100 : probability,
    revenue: version?.monthlyRevenue,
    currency: version?.monthlyRevenue === undefined ? undefined : version.currency,
  };
}
const sumRevenue = (rows: readonly ForecastRow[]) =>
  rows.reduce<Money>((sum, row) => {
    const value = weightedRevenue(row);
    if (value !== undefined) addMoney(sum, row.currency!, value);
    return sum;
  }, {});
const sumWeight = (rows: readonly ForecastRow[]) =>
  rows.reduce((sum, row) => sum + row.probability / 100, 0);

export type Report = ReturnType<typeof buildReport>;

/**
 * 한 분기의 실적·예측임(기획 13.1).
 * 분기 목표는 팀 전체, 단계 분포·매출 예측은 담당자 범위(owner)로 거르며 담당자별 실적은 모든 사용 중 담당자를 보여줌.
 */
export function buildReport({
  lines,
  quotes,
  cases,
  settings,
  quarter,
  owner,
  now,
}: {
  lines: readonly PipelineView[];
  quotes: readonly QuoteView[];
  cases: readonly CaseView[];
  settings?: Settings;
  quarter: string;
  owner: string;
  now: string;
}) {
  const closedIn = (line: PipelineView) => inQuarter(line.closedAt, quarter);
  const months = quarterMonths(quarter);
  const wonLines = lines.filter((line) => isWon(line) && closedIn(line));

  // 오늘 기준 기대 진도: 이번 분기면 지난 날 수 ÷ 분기 날 수, 지난 분기는 100%, 다음 분기는 0%.
  const current = quarterOf(now);
  const start = `${months[0]}-01`;
  const end = new Date(Date.UTC(Number(quarter.slice(0, 4)), Number(months[2].slice(5)), 1));
  const totalDays = (end.getTime() - Date.parse(`${start}T00:00:00Z`)) / 86_400_000;
  const passed =
    (Date.parse(`${now}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000 + 1;
  const pace = quarter < current ? 1 : quarter > current ? 0 : Math.min(1, passed / totalDays);

  const scoped = lines.filter((line) => !owner || line.ownerId === owner);
  const open = scoped.filter(isOpen);
  const openRows = open.map((line) => forecastRow(line, quotes, now));
  const won = scoped.filter((line) => isWon(line) && closedIn(line)).length;
  const lost = scoped.filter((line) => isLost(line) && closedIn(line)).length;

  const monday = weekMonday(isoWeek(now));
  const sunday = new Date(Date.parse(`${monday}T00:00:00Z`) + 6 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const owners = ownerOptions(settings).map(({ value, label }) => {
    const mine = lines.filter((line) => line.ownerId === value);
    const ownerWon = mine.filter((line) => isWon(line) && closedIn(line)).length;
    const ownerLost = mine.filter((line) => isLost(line) && closedIn(line)).length;
    const mineOpen = mine.filter(isOpen);
    return {
      ownerId: value,
      name: label,
      open: mineOpen.length,
      won: ownerWon,
      lost: ownerLost,
      winRate: winRate(ownerWon, ownerLost),
      weighted: sumWeight(mineOpen.map((line) => forecastRow(line, quotes, now))),
      weekActivities: cases.filter((item) => {
        const date = item.startedAt ?? item.createdAt.slice(0, 10);
        return item.ownerId === value && date >= monday && date <= sunday;
      }).length,
    };
  });

  const forecastRows = scoped
    .filter((line) => (isOpen(line) || isWon(line)) && inQuarter(line.expectedStartAt, quarter))
    .map((line) => forecastRow(line, quotes, now))
    .sort((a, b) => a.line.expectedStartAt!.localeCompare(b.line.expectedStartAt!));

  return {
    goal: {
      won: wonLines.length,
      pace,
      months: months.map((month) => ({
        month,
        won: wonLines.filter((line) => line.closedAt!.startsWith(month)).length,
      })),
    },
    funnel: {
      stages: (['lead', 'contact', 'proposal', 'negotiation'] as const).map((stage) => ({
        stage,
        count: open.filter((line) => line.stage === stage).length,
      })),
      won,
      lost,
      winRate: winRate(won, lost),
      open: open.length,
      weighted: sumWeight(openRows),
      revenue: sumRevenue(openRows),
    },
    owners,
    forecast: {
      months: months.map((month) => {
        const rows = forecastRows.filter((row) => row.line.expectedStartAt!.startsWith(month));
        return { month, count: rows.length, weighted: sumWeight(rows), revenue: sumRevenue(rows) };
      }),
      rows: forecastRows,
    },
  };
}
