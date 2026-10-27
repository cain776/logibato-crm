import assert from 'node:assert/strict';
import { test } from 'node:test';
import { companyViews, type Case, type Company } from '../src/domain.ts';

const base = { createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z', createdBy: 'US-01', ownerId: 'US-01' };
const company: Company = {
  ...base, id: 'CO-1', name: '프롬투데이', aliases: [], category: '화주', status: 'active',
  services: ['B2B', 'Fulfillment'], competitors: [], contacts: [],
  businessPipelines: [{ business: 'B2B', stage: 'contact' }, { business: 'Fulfillment', stage: 'contact' }],
};
const item = (id: string, patch: Partial<Case>): Case => ({ ...base, id, companyId: company.id, title: id, status: 'open', ...patch });

test('진행 상황은 안건 startedAt이 최신인 내용이며 오래된 안건의 수정일이 나중이어도 바뀌지 않음', () => {
  const cases = [
    item('old', { business: 'B2B', startedAt: '2026-09-21', content: '오래된 시작일', updatedAt: '2026-10-26T10:00:00Z' }),
    item('recent', { business: 'B2B', startedAt: '2026-10-12', content: '최신 시작일', updatedAt: '2026-10-15T00:00:00Z' }),
    item('fulfillment', { business: 'Fulfillment', startedAt: '2026-10-26', content: '풀필 최신', updatedAt: '2026-10-01T00:00:00Z' }),
  ];
  const view = companyViews([company], cases)[0];
  assert.equal(view.lastSummary, '풀필 최신');
  assert.equal(view.businessPipelines?.find(line => line.business === 'B2B')?.lastSummary, '최신 시작일');
  assert.equal(view.businessPipelines?.find(line => line.business === 'Fulfillment')?.lastSummary, '풀필 최신');
});

test('같은 시작일이면 수정일로 비교하고 시작일 없는 안건은 알려진 날짜 뒤에 둠', () => {
  const cases = [
    item('blank', { business: 'B2B', content: '시작일 없음', updatedAt: '2026-10-30T00:00:00Z' }),
    item('first', { business: 'B2B', startedAt: '2026-10-26', content: '첫 내용', updatedAt: '2026-10-26T01:00:00Z' }),
    item('second', { business: 'B2B', startedAt: '2026-10-26', content: '최근 수정 내용', updatedAt: '2026-10-26T02:00:00Z' }),
  ];
  const view = companyViews([company], cases)[0];
  assert.equal(view.lastSummary, '최근 수정 내용');
  assert.equal(view.businessPipelines?.find(line => line.business === 'B2B')?.lastSummary, '최근 수정 내용');
  assert.equal(view.businessPipelines?.find(line => line.business === 'Fulfillment')?.lastSummary, undefined);
});
