import { expect, test } from 'vitest';
import { lineBusinesses, STALE_DAYS, staleDays } from '../src/entities/crm/pipelines';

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
