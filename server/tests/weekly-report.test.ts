import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { isoWeek, shiftWeek, weekMonday } from '../src/dates.ts';
import { type Case, type Company } from '../src/domain.ts';
import { generateReport, matchCompany, parseReport, suggestType } from '../src/weekly-report.ts';

const base = {
  createdAt: '2026-10-26T00:00:00Z',
  updatedAt: '2026-10-26T00:00:00Z',
  createdBy: 'US-01',
};
const company = (id: string, name: string, aliases: string[] = []): Company => ({
  ...base,
  id,
  name,
  aliases,
  category: '화주',
  services: [],
  status: 'active',
  ownerId: 'US-01',
  competitors: [],
  contacts: [],
});
const openCase = (id: string, companyId: string, title: string): Case => ({
  ...base,
  id,
  companyId,
  title,
  status: 'open',
  ownerId: 'US-01',
});
const types = ['미팅', '통화', '메일', '견적', '제안', '계약', '입고', 'CS', '내부 검토', '메모'];

test('ISO 주차와 월요일을 계산함', () => {
  assert.equal(isoWeek('2026-10-26'), '2026-W44');
  assert.equal(isoWeek('2026-10-23'), '2026-W43');
  assert.equal(weekMonday('2026-W44'), '2026-10-26');
  assert.equal(shiftWeek('2026-W01', -1), '2025-W52');
  assert.equal(isoWeek('2021-01-03'), '2020-W53');
});

test('괄호·별칭으로 업체를 찾음', () => {
  const companies = [
    company('CO-1', '네이버/카카오 신규 채널', ['네이버/카카오']),
    company('CO-2', 'SNE Biz'),
  ];
  assert.equal(matchCompany('기타(네이버/카카오)', companies)?.company.id, 'CO-1');
  assert.equal(matchCompany('sne biz', companies)?.matchedBy, 'name');
  assert.equal(matchCompany('없는 업체', companies), undefined);
});

test('유형 제안은 앞선 규칙을 우선함', () => {
  assert.equal(suggestType('대면 미팅 완료 및 견적 협의 중', types), '미팅');
  assert.equal(suggestType('현재 TF 내부회의 및 이사 검토 중', types), '내부 검토');
  assert.equal(suggestType('Shopify platform 문의', types), '메일');
  assert.equal(suggestType('특이사항 없음', types), '메모');
});

test('제공된 2주 보고를 지난주·이번 주로 나누고 업체·안건·종료를 제안함', async () => {
  const raw = await readFile(
    path.join(import.meta.dirname, '..', 'seed', 'weekly-2026-W44.txt'),
    'utf8',
  );
  const companies = [
    company('CO-1', '이공이공'),
    company('CO-2', '닷대시닷'),
    company('CO-3', '다이소'),
    company('CO-4', 'SNE Biz'),
  ];
  const cases = [
    openCase('CS-1', 'CO-2', '10월 CS 케이스·청구'),
    openCase('CS-2', 'CO-2', 'B2B/B2C/FC 운영'),
    openCase('CS-3', 'CO-3', '중-한 운송 입찰'),
    openCase('CS-4', 'CO-4', '중국발 물량'),
  ];
  const result = parseReport(raw, {
    companies,
    cases,
    activities: [],
    activityTypes: types,
    reference: '2026-10-26',
  });
  assert.equal(result.department, 'Sales');
  assert.equal(result.lastWeek, '2026-W43');
  assert.equal(result.thisWeek, '2026-W44');
  assert.equal(result.rows.length, 26);
  assert.equal(result.rows.filter((row) => row.section === 'lastWeek').length, 12);
  const dot = result.rows.filter((row) => row.companyId === 'CO-2');
  // CS 줄은 안건명 낱말이 겹치는 'CS 케이스·청구' 안건을 제안하고, 두 안건을 모두 고를 수 있음.
  assert.equal(dot[1].caseId, 'CS-1');
  assert.equal(dot[0].caseOptions.length, 2);
  const daiso = result.rows.filter((row) => row.companyId === 'CO-3');
  assert.deepEqual(
    daiso.map((row) => row.closingHint),
    [undefined, true],
  );
  // '할증료 면제 종료'는 안건 종료가 아님.
  assert.equal(result.rows.find((row) => row.companyId === 'CO-4')?.closingHint, undefined);
  // 이공이공·닷대시닷·다이소 각 2줄, SNE Biz 1줄만 등록 업체임.
  assert.equal(result.rows.filter((row) => !row.companyId).length, 26 - 7);
});

test('같은 주차·업체·내용은 중복으로 표시함', () => {
  const companies = [company('CO-1', '이공이공')];
  const activity = {
    ...base,
    id: 'AC-1',
    companyId: 'CO-1',
    occurredAt: '2026-10-26',
    week: '2026-W44',
    type: '메모',
    summary: '입고 가능일 안내함.',
    authorId: 'US-01',
  };
  const result = parseReport('이공이공: 입고 가능일 안내함.', {
    week: '2026-W44',
    companies,
    cases: [],
    activities: [activity],
    activityTypes: types,
  });
  assert.equal(result.rows[0].section, 'lastWeek');
  assert.equal(result.rows[0].duplicate, false);
  const current = parseReport('---\n이공이공: 입고 가능일 안내함.', {
    week: '2026-W44',
    companies,
    cases: [],
    activities: [activity],
    activityTypes: types,
  });
  assert.equal(current.rows[0].section, 'thisWeek');
  assert.equal(current.rows[0].duplicate, true);
});

test('생성한 보고는 원문 형식과 업체 순서를 따름', () => {
  const companies = [company('CO-1', '이공이공'), company('CO-2', 'JDTC')];
  const make = (id: string, companyId: string, week: string, summary: string) => ({
    ...base,
    id,
    companyId,
    occurredAt: weekMonday(week)!,
    week,
    type: '메모',
    summary,
    authorId: 'US-01',
  });
  const report = generateReport('2026-W44', companies, [
    make('AC-1', 'CO-1', '2026-W43', '계약 예정'),
    make('AC-2', 'CO-2', '2026-W43', '견적 검토'),
    make('AC-3', 'CO-1', '2026-W44', '입고 안내'),
  ]);
  assert.deepEqual(report.ranges.thisWeek, ['2026-10-26', '2026-10-30']);
  assert.equal(
    report.text,
    [
      'Dept.',
      'Last Week (1019-1023)  Key Updates / Issues',
      'This Week (1026-1030)  Key Plans',
      'Sales',
      '이공이공: 계약 예정',
      'JDTC: 견적 검토',
      '이공이공: 입고 안내',
    ].join('\n'),
  );
});
