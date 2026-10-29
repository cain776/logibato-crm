import { expect, test } from 'vitest';
import {
  lineBusinesses,
  STALE_DAYS,
  staleDays,
  type PipelineView,
} from '../src/entities/crm/pipelines';
import {
  companyFilterOptions,
  emptyPipelineFilters,
  withCategory,
} from '../src/pages/pipeline/pipeline-list';

test('장기 미접촉은 마지막 활동(없으면 Creation Date)부터 세고 화면마다 같은 기준(14일 이상)을 씀', () => {
  const now = '2026-10-28';
  expect(staleDays({ lastUpdatedAt: '2026-10-14', openedAt: '2026-01-01' }, now)).toBe(14);
  expect(staleDays({ openedAt: '2026-10-20' }, now)).toBe(8);
  expect(staleDays({}, now)).toBe(0);
  expect(staleDays({ lastUpdatedAt: '2026-10-14' }, now) >= STALE_DAYS).toBe(true);
});

test('활동을 붙일 사업은 파이프라인 줄이 있는 사업만임', () => {
  expect(
    lineBusinesses({
      businessPipelines: [
        { business: 'Express', service: 'KR-JP' },
        { business: 'Express', service: 'KR-US' },
        { business: 'Fulfillment' },
      ] as never,
    }),
  ).toEqual(['Express', 'Fulfillment']);
  expect(lineBusinesses(undefined)).toEqual([]);
});

test('분류를 고르면 업체 선택지가 그 분류의 업체로 줄고, 다른 분류의 업체를 골라 뒀으면 업체 선택을 비움', () => {
  const rows = [
    { id: 'CO-1', name: '나상사', category: '화주' },
    { id: 'CO-2', name: '가플랫폼', category: '플랫폼' },
    { id: 'CO-1', name: '나상사', category: '화주' },
  ] as never as PipelineView[];
  expect(companyFilterOptions(rows, '').map((option) => option.label)).toEqual([
    '전체 업체',
    '가플랫폼',
    '나상사',
  ]);
  expect(companyFilterOptions(rows, '화주').map((option) => option.value)).toEqual(['', 'CO-1']);
  const picked = { ...emptyPipelineFilters, company: 'CO-2' };
  expect(withCategory(picked, '화주', rows).company).toBe('');
  expect(withCategory(picked, '플랫폼', rows).company).toBe('CO-2');
});
