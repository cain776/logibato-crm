import { expect, test } from 'vitest';
import type { CaseView, Settings } from '../src/entities/crm/model';
import type { PipelineView } from '../src/entities/crm/pipelines';
import type { QuoteView } from '../src/entities/crm/quotes';
import {
  buildReport,
  quarterMonths,
  reportQuarters,
  shiftQuarter,
} from '../src/entities/crm/reports';

const now = '2026-10-28';
const settings: Settings = {
  updatedAt: '',
  users: [
    { id: 'US-1', name: '김영업', active: true },
    { id: 'US-2', name: '이영업', active: true },
  ],
  options: { category: [], serviceType: [], route: [], activityType: [], source: [] },
};
let seq = 0;
const line = (values: Partial<PipelineView>) =>
  ({
    id: `CO-${++seq}`,
    rowId: `row-${seq}`,
    name: `업체${seq}`,
    business: 'Express',
    service: '',
    ownerId: 'US-1',
    ...values,
  }) as PipelineView;

const lines = [
  line({ stage: 'closed', closeOutcome: 'won', closedAt: '2026-10-05', ownerId: 'US-1' }),
  line({ stage: 'closed', closeOutcome: 'won', closedAt: '2026-11-02', ownerId: 'US-2' }),
  line({ stage: 'closed', closeOutcome: 'lost', closedAt: '2026-10-20', ownerId: 'US-1' }),
  // 지난 분기 마감은 이번 분기 수주·실주에 들지 않음.
  line({ stage: 'closed', closeOutcome: 'won', closedAt: '2026-09-30', ownerId: 'US-1' }),
  line({ stage: 'negotiation', probability: 50, expectedStartAt: '2026-11-15', name: '견적상사' }),
  line({ stage: 'lead', ownerId: 'US-2', expectedStartAt: '2027-01-10' }),
  line({ stage: 'proposal', probability: 30, expectedStartAt: '2026-12-01', ownerId: 'US-2' }),
];
const quote = {
  id: 'QT-1',
  createdAt: '',
  updatedAt: '2026-10-20T00:00:00Z',
  createdBy: 'US-1',
  companyId: lines[4].id,
  business: 'Express',
  ownerId: 'US-1',
  status: 'negotiating',
  versions: [{ version: 1, currency: 'KRW', monthlyRevenue: 1_000_000, validUntil: '2026-11-30' }],
  handover: [],
} as QuoteView;
const cases = [
  { id: 'CS-1', ownerId: 'US-1', startedAt: '2026-10-26', createdAt: '2026-10-26T00:00:00Z' },
  { id: 'CS-2', ownerId: 'US-1', createdAt: '2026-10-27T01:00:00Z' },
  { id: 'CS-3', ownerId: 'US-2', startedAt: '2026-10-19', createdAt: '2026-10-19T00:00:00Z' },
] as CaseView[];

const report = (owner = '') =>
  buildReport({ lines, quotes: [quote], cases, settings, quarter: '2026-Q4', owner, now });

test('분기 계산: 세 달·앞뒤 분기·선택지는 최근 순', () => {
  expect(quarterMonths('2026-Q4')).toEqual(['2026-10', '2026-11', '2026-12']);
  expect(shiftQuarter('2026-Q4', 1)).toBe('2027-Q1');
  expect(shiftQuarter('2026-Q1', -1)).toBe('2025-Q4');
  expect(reportQuarters(now, lines, [])).toEqual(['2027-Q1', '2026-Q4', '2026-Q3']);
});

test('분기 목표는 마감일 기준 팀 수주 건수와 월별 수주, 오늘 기준 기대 진도를 셈', () => {
  const { goal } = report('US-2');
  expect(goal.won).toBe(2);
  expect(goal.months.map((month) => month.won)).toEqual([1, 1, 0]);
  expect(goal.pace).toBeCloseTo(28 / 92);
});

test('단계 분포·수주율은 담당자 범위로 거르고 견적이 있으면 가중 월 매출을 더함', () => {
  const team = report().funnel;
  expect(team.stages.map((stage) => stage.count)).toEqual([1, 0, 1, 1]);
  expect([team.won, team.lost, team.winRate, team.open]).toEqual([2, 1, 67, 3]);
  expect(team.weighted).toBeCloseTo(0.8);
  expect(team.revenue).toEqual({ KRW: 500_000 });
  const mine = report('US-2').funnel;
  expect([mine.won, mine.lost, mine.open]).toEqual([1, 0, 2]);
  expect(mine.revenue).toEqual({});
});

test('담당자별 실적은 모든 담당자를 보이고 이번 주 활동은 시작일(없으면 등록일)로 셈', () => {
  expect(
    report('US-2').owners.map((row) => [
      row.name,
      row.open,
      row.won,
      row.lost,
      row.winRate,
      row.weekActivities,
    ]),
  ).toEqual([
    ['김영업', 1, 1, 1, 50, 2],
    ['이영업', 2, 1, 0, 100, 0],
  ]);
});

test('매출 예측은 분기 안 개시 예정 줄을 월별로 묶고 개시 예정일 순으로 보임', () => {
  const { forecast } = report();
  expect(forecast.rows.map((row) => [row.line.name, row.probability, row.revenue])).toEqual([
    ['견적상사', 50, 1_000_000],
    [lines[6].name, 30, undefined],
  ]);
  expect(forecast.months.map((month) => [month.count, month.weighted])).toEqual([
    [0, 0],
    [1, 0.5],
    [1, 0.3],
  ]);
  expect(forecast.months[1].revenue).toEqual({ KRW: 500_000 });
});

test('수락 견적은 가중 매출만 100%로 보고 가중 건수는 줄 확률(30%)로 셈', () => {
  const accepted = {
    ...quote,
    id: 'QT-2',
    companyId: lines[6].id,
    status: 'accepted',
  } as QuoteView;
  const { forecast } = buildReport({
    lines,
    quotes: [quote, accepted],
    cases,
    settings,
    quarter: '2026-Q4',
    owner: '',
    now,
  });
  const december = forecast.months[2];
  expect(december.weighted).toBeCloseTo(0.3);
  expect(december.revenue).toEqual({ KRW: 1_000_000 });
});
