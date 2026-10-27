import assert from 'node:assert/strict';
import { test } from 'node:test';
import { caseFromLegacy, migrateServiceTypes, pipelineFromCases, type LegacyCase } from '../src/migrate.ts';

// v0.6 변환 규칙: 고객화 값은 업체로(가장 최근에 움직인 안건 값), 안건은 이슈만 남김.
const legacy = (id: string, patch: Partial<LegacyCase>): LegacyCase => ({
  id,
  createdAt: '2026-10-25T16:00:00.000Z',
  updatedAt: '2026-10-25T16:00:00.000Z',
  createdBy: 'US-01',
  companyId: 'CO-0001',
  title: id,
  ownerId: 'US-01',
  kind: 'sales',
  stage: 'proposal',
  ...patch,
});
const movedBy = (dates: Record<string, string>) => (item: LegacyCase) => dates[item.id];

test('열린 안건 중 가장 최근에 움직인 안건의 값을 업체 고객화 값으로 쓰고 서비스는 모음', () => {
  const result = pipelineFromCases(
    [
      legacy('CS-1', { stage: 'contact', probability: 15, route: 'KR WH', serviceType: 'Fulfillment' }),
      legacy('CS-2', { stage: 'negotiation', probability: 70, route: 'KR-JP', serviceType: 'Express', quarter: '2026-Q4' }),
      legacy('CS-3', { stage: 'closed', closeOutcome: 'lost', route: 'KR-US' }),
    ],
    movedBy({ 'CS-1': '2026-10-01', 'CS-2': '2026-10-20', 'CS-3': '2026-10-25' }),
    '2026-10-26',
  );
  assert.equal(result?.pipeline.stage, 'negotiation');
  assert.equal(result?.pipeline.probability, 70);
  assert.equal(result?.pipeline.quarter, '2026-Q4');
  assert.deepEqual(result?.pipeline.routes, ['KR WH', 'KR-JP', 'KR-US']);
  assert.deepEqual(result?.services, ['Fulfillment', 'Express']);
  assert.equal(result?.won, false);
});

test('안건이 모두 닫혔으면 업체를 마감함: 운영·수주는 수주, 그 밖은 실주', () => {
  const won = pipelineFromCases([legacy('CS-1', { stage: 'operating' })], () => '2026-10-20', '2026-10-26');
  assert.deepEqual(
    [won?.pipeline.stage, won?.pipeline.closeOutcome, won?.won],
    ['closed', 'won', true],
  );
  const lost = pipelineFromCases(
    [legacy('CS-1', { stage: 'closed', closeOutcome: 'lost', closeReason: '연락 두절', closedAt: '2026-10-19' })],
    () => '2026-10-20',
    '2026-10-26',
  );
  assert.deepEqual([lost?.pipeline.closeOutcome, lost?.pipeline.closedAt], ['lost', '2026-10-19']);
  assert.equal(pipelineFromCases([legacy('CS-1', { kind: 'issue', stage: 'open' })], () => '', '2026-10-26'), undefined);
});

test('계약 단계는 In Negotiation 100%로 옮김', () => {
  const result = pipelineFromCases([legacy('CS-1', { stage: 'contract' })], () => '2026-10-20', '2026-10-26');
  assert.deepEqual([result?.pipeline.stage, result?.pipeline.probability], ['negotiation', 100]);
});

test('예전 안건은 이슈 안건으로 줄이고 고객화 값은 지움', () => {
  const open = caseFromLegacy(legacy('CS-1', { stage: 'proposal', memo: '견적 협의', probability: 30 }));
  assert.deepEqual([open.status, open.content, open.resolvedAt, open.probability, open.stage], ['open', '견적 협의', undefined, undefined, undefined]);
  const done = caseFromLegacy(legacy('CS-2', { stage: 'closed', closedAt: '2026-10-19' }));
  assert.deepEqual([done.status, done.resolvedAt], ['resolved', '2026-10-19']);
});

test('사업 코드를 앞에 추가하고 이전 서비스 유형은 사용 중지로 남김', () => {
  const next = migrateServiceTypes([{ label: '3PL 운영', active: true }]);
  assert.deepEqual(next, [
    { label: 'Express', active: true },
    { label: 'Fulfillment', active: true },
    { label: 'Freight Forwarding', active: true },
    { label: 'B2B', active: true },
    { label: 'ETC', active: true },
    { label: '3PL 운영', active: false },
  ]);
  assert.equal(migrateServiceTypes(next!), undefined);
});
