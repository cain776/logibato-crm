import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

// 실제 서버를 임시 data 폴더로 띄워 저장·충돌·파생 값·가져오기를 확인함.
const port = 5190 + Math.floor(Math.random() * 50);
const url = `http://127.0.0.1:${port}`;
let server: ChildProcess;
let dataDir: string;

async function call<T = any>(method: string, route: string, body?: unknown): Promise<{ status: number; body: T }> {
  const response = await fetch(url + route, {
    method,
    headers: { 'content-type': 'application/json', 'x-crm-user': 'US-01' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as T };
}

before(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), 'crm-api-'));
  const stamp = '2026-10-01T00:00:00Z';
  await writeFile(path.join(dataDir, 'companies.json'), JSON.stringify({ collection: 'companies', version: 1, nextSeq: 100, updatedAt: stamp, items: [{
    id: 'CO-legacy', name: '폐기필드업체', aliases: [], services: ['Express'], status: 'active', ownerId: 'US-01', competitors: [], contacts: [],
    createdAt: stamp, updatedAt: stamp, createdBy: 'US-01', stage: 'closed', closeOutcome: 'lost', closedAt: '2026-09-30', closeReason: '과거 사유',
    businessPipelines: [{ business: 'Express', service: 'KR-JP', routes: ['KR-JP'], stage: 'closed', closeOutcome: 'lost', closedAt: '2026-09-30', closeReason: '과거 사업 사유' }],
  }] }));
  await writeFile(path.join(dataDir, 'settings.json'), JSON.stringify({ updatedAt: stamp, users: [{ id: 'US-01', name: '테스트 담당자', active: true }], codes: {
    category: [], serviceType: [], route: ['KR-JP', 'KR-WW', 'UPS', 'FEDEX', 'Resell'].map(label => ({ label, active: true })), activityType: [], closeReason: [{ label: '과거 코드', active: true }], documentType: [], source: [],
  } }));
  server = spawn(process.execPath, [path.join(import.meta.dirname, '..', 'src', 'main.ts')], {
    env: { ...process.env, CRM_DATA_DIR: dataDir, CRM_API_PORT: String(port) },
    stdio: 'pipe',
  });
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      if ((await fetch(`${url}/api/health`)).ok) return;
    } catch {
      /* 기동 대기 */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('서버가 시작되지 않음');
});

after(async () => {
  server.kill();
  await rm(dataDir, { recursive: true, force: true });
});

test('폐기한 마감 사유 필드·코드는 시작할 때 제거하고 마감 결과·날짜는 보존함', async () => {
  const data = (await call('GET', '/api/export')).body;
  const company = data.companies.find((item: any) => item.id === 'CO-legacy');
  assert.equal(Object.hasOwn(company, 'closeReason'), false);
  assert.equal(Object.hasOwn(company.businessPipelines[0], 'closeReason'), false);
  assert.equal(Object.hasOwn(data.settings.codes, 'closeReason'), false);
  assert.deepEqual([company.stage, company.closeOutcome, company.closedAt], ['closed', 'lost', '2026-09-30']);
  assert.deepEqual([company.businessPipelines[0].stage, company.businessPipelines[0].closedAt], ['closed', '2026-09-30']);
});

test('업체·안건 저장과 파생 값', async () => {
  const company = await call('POST', '/api/companies', { name: '테스트상사', category: '화주', ownerId: 'US-01' });
  assert.equal(company.status, 201);
  // 업체를 등록해도 파이프라인 줄은 생기지 않음(파이프라인 '등록'으로만 만듦).
  assert.equal(company.body.stage, undefined);
  assert.deepEqual(company.body.businessPipelines, []);
  const duplicate = await call('POST', '/api/companies', { name: '테스트 상사', category: '화주', ownerId: 'US-01' });
  assert.equal(duplicate.status, 409);
  const created = await call('POST', '/api/cases', {
    companyId: company.body.id, title: '해상 견적 회신 지연', content: '견적 비교 중', ownerId: 'US-01',
    nextAction: '회신 확인', nextActionAt: '2026-10-30',
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.status, 'open');
  // 시작일은 비우면 처음 등록한 날로 두고, 종료일(nextActionAt)은 시작일보다 빠를 수 없음.
  assert.equal(created.body.startedAt.length, 10);
  const reversed = await call('PUT', `/api/cases/${created.body.id}`, { ...created.body, startedAt: '2026-11-01', nextActionAt: '2026-10-30' });
  assert.equal(reversed.status, 400);
  const list = await call('GET', '/api/companies');
  const view = list.body.items.find((item: any) => item.id === company.body.id);
  // 진행 상황·최근 업데이트는 가장 최근에 고친 안건의 내용·날짜임(하위 진행 기록과 무관).
  assert.equal(view.lastSummary, '견적 비교 중');
  assert.match(view.lastUpdatedAt, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(view.openCaseCount, 1);
  assert.equal(view.nextAction, '회신 확인');
  assert.equal(view.nextActionAt, '2026-10-30');
  const resolved = await call('PUT', `/api/cases/${created.body.id}`, { ...created.body, status: 'resolved' });
  assert.equal(resolved.body.resolvedAt.length, 10);
  const reopened = await call('PUT', `/api/cases/${created.body.id}`, { ...resolved.body, status: 'open' });
  assert.equal(reopened.body.resolvedAt, undefined);
});

test('업체 마감은 결과·마감일 필수이며 사유 없이 실주·수주로 저장하고 다시 열 수 있음', async () => {
  const created = (await call('POST', '/api/companies', { name: '마감상사', category: '화주', ownerId: 'US-01' })).body;
  const company = (await call('POST', `/api/companies/${created.id}/pipelines`, { business: 'Express', service: 'KR-JP', updatedAt: created.updatedAt })).body;
  const put = (patch: object, updatedAt = company.updatedAt) =>
    call('PUT', `/api/companies/${company.id}/pipeline`, { business: 'Express', service: 'KR-JP', stage: 'proposal', ...patch, updatedAt });
  assert.equal((await put({ stage: 'closed' })).status, 400);
  assert.equal((await put({ stage: 'closed', closeOutcome: 'lost' })).status, 400);
  assert.equal((await put({ stage: 'closed', closeOutcome: 'hold', closeReason: '기타', closedAt: '2026-10-26' })).status, 400);
  const lost = await put({ stage: 'closed', closeOutcome: 'lost', closedAt: '2026-10-26' });
  assert.equal(lost.status, 200);
  const won = await put({ stage: 'closed', closeOutcome: 'won', closedAt: '2026-10-26' }, lost.body.updatedAt);
  assert.equal(won.status, 200);
  assert.deepEqual([won.body.status, won.body.services], ['operating', ['Express']]);
  assert.equal((await put({ stage: 'negotiation' })).status, 409);
  const reopened = await put({ stage: 'negotiation' }, won.body.updatedAt);
  assert.deepEqual(
    [reopened.body.stage, reopened.body.closeOutcome, reopened.body.closedAt],
    ['negotiation', undefined, undefined],
  );
  // 기본 정보 수정은 고객화 값을 지우지 않음.
  const edited = await call('PUT', `/api/companies/${company.id}`, { ...reopened.body, memo: '메모' });
  assert.equal(edited.body.stage, 'negotiation');
});

test('사업별 파이프라인 수정은 다른 사업을 보존하고 오래된 수정 기준은 409로 거절함', async () => {
  const company = (await call('POST', '/api/companies', { name: '사업상사', category: '화주', ownerId: 'US-01' })).body;
  const first = await call('POST', `/api/companies/${company.id}/pipelines`, { business: 'Fulfillment', service: 'KR WH', updatedAt: company.updatedAt });
  assert.equal(first.status, 201);
  const second = await call('POST', `/api/companies/${company.id}/pipelines`, { business: 'Express', service: 'KR-JP', updatedAt: first.body.updatedAt });
  assert.equal(second.status, 201);
  const fulfillment = await call('PUT', `/api/companies/${company.id}/pipeline`, {
    business: 'Fulfillment', service: 'KR WH', stage: 'closed', closeOutcome: 'lost', closeReason: '기타', closedAt: '2026-09-16',
    probability: 15, expectedVolume: 'TBU', updatedAt: second.body.updatedAt,
  });
  assert.equal(fulfillment.status, 200);
  assert.equal(fulfillment.body.businessPipelines.find((item: any) => item.business === 'Express').stage, 'lead');
  const stale = await call('PUT', `/api/companies/${company.id}/pipeline`, { business: 'Express', service: 'KR-JP', stage: 'negotiation', updatedAt: second.body.updatedAt });
  assert.equal(stale.status, 409);
  const express = await call('PUT', `/api/companies/${company.id}/pipeline`, {
    business: 'Express', service: 'KR-JP', stage: 'negotiation', probability: 70, expectedVolume: '300/Day',
    summary: '특송 제안', sourceDate: '2026-09-16', nextAction: '특송 회신', updatedAt: fulfillment.body.updatedAt,
  });
  assert.equal(express.status, 200);
  assert.deepEqual(express.body.services, ['Fulfillment', 'Express']);
  const profiles = (await call('GET', `/api/companies/${company.id}`)).body.company.businessPipelines;
  const fc = profiles.find((item: any) => item.business === 'Fulfillment');
  const ex = profiles.find((item: any) => item.business === 'Express');
  assert.deepEqual([fc.stage, fc.probability, fc.expectedVolume, fc.routes], ['closed', 15, 'TBU', ['KR WH']]);
  assert.deepEqual([ex.stage, ex.probability, ex.expectedVolume, ex.routes, ex.lastSummary], ['negotiation', 70, '300/Day', ['KR-JP'], '특송 제안']);
  const item = (await call('POST', '/api/cases', { companyId: company.id, business: 'Fulfillment', title: '창고 확인', ownerId: 'US-01', content: '창고 내용' })).body;
  const views = (await call('GET', `/api/companies/${company.id}`)).body.company.businessPipelines;
  assert.equal(views.find((entry: any) => entry.business === 'Fulfillment').lastSummary, '창고 내용');
  assert.equal(views.find((entry: any) => entry.business === 'Express').lastSummary, '특송 제안');
  assert.equal((await call('GET', '/api/cases')).body.items.find((entry: any) => entry.id === item.id).business, 'Fulfillment');
});

test('파이프라인 줄은 등록으로만 만들고, 같은 줄은 거절하며, 안건이 붙은 줄은 삭제하지 않음', async () => {
  const company = (await call('POST', '/api/companies', { name: '줄관리상사', category: '화주', ownerId: 'US-01', services: ['Express'] })).body;
  // 업체 정보의 사업 값만으로는 줄이 생기지 않음.
  assert.deepEqual((await call('GET', `/api/companies/${company.id}`)).body.company.businessPipelines, []);
  assert.equal((await call('POST', `/api/companies/${company.id}/pipelines`, { business: 'Express', updatedAt: company.updatedAt })).status, 400);
  const jp = await call('POST', `/api/companies/${company.id}/pipelines`, {
    business: 'Express', service: 'KR-JP', probability: 30, ownerId: 'US-01', updatedAt: company.updatedAt,
  });
  assert.equal(jp.status, 201);
  assert.deepEqual([jp.body.stage, jp.body.probability, jp.body.routes], ['lead', 30, ['KR-JP']]);
  const duplicate = await call('POST', `/api/companies/${company.id}/pipelines`, { business: 'Express', service: 'KR-JP', updatedAt: jp.body.updatedAt });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.code, 'DUPLICATE');
  const ww = await call('POST', `/api/companies/${company.id}/pipelines`, { business: 'Express', service: 'KR-WW', updatedAt: jp.body.updatedAt });
  assert.equal(ww.status, 201);
  await call('POST', '/api/cases', { companyId: company.id, business: 'Express', service: 'KR-JP', title: '일본향 견적', ownerId: 'US-01' });
  const refused = await call('DELETE', `/api/companies/${company.id}/pipelines`, { business: 'Express', service: 'KR-JP', updatedAt: ww.body.updatedAt });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'IN_USE');
  const removed = await call('DELETE', `/api/companies/${company.id}/pipelines`, { business: 'Express', service: 'KR-WW', updatedAt: ww.body.updatedAt });
  assert.equal(removed.status, 200);
  assert.deepEqual(removed.body.businessPipelines.map((line: any) => line.service), ['KR-JP']);
  assert.deepEqual(removed.body.routes, ['KR-JP']);
  const settings = (await call('GET', '/api/settings')).body;
  assert.deepEqual(settings.codes.route.slice(0, 5).map((item: any) => item.label), ['KR-JP', 'KR-WW', 'UPS', 'FEDEX', 'Resell']);
});

test('한 사업을 서비스별 줄로 나누고 안건은 서비스 줄에 붙음(서비스 없으면 첫 줄)', async () => {
  const company = (await call('POST', '/api/companies', { name: '서비스상사', category: '화주', ownerId: 'US-01', services: ['Express'] })).body;
  // 수정 경로는 없는 줄을 만들지 않음(줄은 등록으로만 만듦).
  const missing = await call('PUT', `/api/companies/${company.id}/pipeline`, { business: 'Express', service: 'KR-JP', updatedAt: company.updatedAt });
  assert.equal(missing.status, 404);
  assert.equal((await call('PUT', `/api/companies/${company.id}/pipeline`, { stage: 'proposal', updatedAt: company.updatedAt })).status, 400);
  const jp = await call('POST', `/api/companies/${company.id}/pipelines`, {
    business: 'Express', service: 'KR-JP', stage: 'proposal', probability: 50, expectedVolume: '3000/month', updatedAt: company.updatedAt,
  });
  assert.equal(jp.status, 201);
  const us = await call('POST', `/api/companies/${company.id}/pipelines`, {
    business: 'Express', service: 'KR-US', stage: 'contact', probability: 30, updatedAt: jp.body.updatedAt,
  });
  assert.equal(us.status, 201);
  assert.deepEqual(us.body.routes, ['KR-JP', 'KR-US']);
  const legacy = (await call('POST', '/api/cases', { companyId: company.id, title: '서비스 미지정 안건', ownerId: 'US-01' })).body;
  const usCase = (await call('POST', '/api/cases', { companyId: company.id, business: 'Express', service: 'KR-US', title: '미국향 견적', ownerId: 'US-01' })).body;
  const lines = (await call('GET', `/api/companies/${company.id}`)).body.company.businessPipelines;
  // 서비스 없는 사업 전체 줄은 서비스별 줄이 생기며 없어지고, 두 줄은 각자의 값을 가짐.
  assert.deepEqual(
    lines.map((line: any) => [line.business, line.service, line.stage, line.probability, line.routes, line.openCaseCount]),
    [['Express', 'KR-JP', 'proposal', 50, ['KR-JP'], 1], ['Express', 'KR-US', 'contact', 30, ['KR-US'], 1]],
  );
  // 안건 목록은 저장된 원본을 그대로 돌려줌. 줄 연결 보정은 집계·화면에서만 함.
  const items = (await call('GET', '/api/cases')).body.items;
  assert.equal(items.find((entry: any) => entry.id === legacy.id).service, undefined);
  assert.equal(items.find((entry: any) => entry.id === usCase.id).service, 'KR-US');
});

test('한 사업의 기존 안건은 자동 연결하고 여러 사업의 미분류 안건은 임의 배정하지 않음', async () => {
  const lines = async (name: string, businesses: string[]) => {
    let company = (await call('POST', '/api/companies', { name, category: '화주', ownerId: 'US-01', services: businesses })).body;
    for (const business of businesses)
      company = (await call('POST', `/api/companies/${company.id}/pipelines`, { business, service: 'KR-JP', updatedAt: company.updatedAt })).body;
    return company;
  };
  const single = await lines('단일사업', ['Express']);
  const multiple = await lines('다중사업', ['Express', 'Fulfillment']);
  const one = (await call('POST', '/api/cases', { companyId: single.id, title: '기존 안건', ownerId: 'US-01' })).body;
  await call('POST', '/api/cases', { companyId: multiple.id, title: '기존 공통 안건', ownerId: 'US-01' });
  const count = async (id: string) =>
    (await call('GET', `/api/companies/${id}`)).body.company.businessPipelines.map((line: any) => line.openCaseCount);
  assert.deepEqual(await count(single.id), [1]);
  assert.deepEqual(await count(multiple.id), [0, 0]);
  // 원본 사업 값은 비어 있는 그대로 보존함.
  assert.equal((await call('GET', '/api/cases')).body.items.find((entry: any) => entry.id === one.id).business, undefined);
});

test('주간 점검 대상은 updatedAt과 함께 켜고 끔', async () => {
  const company = await call('POST', '/api/companies', { name: '점검상사', category: '화주', ownerId: 'US-01' });
  const item = (await call('POST', '/api/cases', { companyId: company.body.id, title: '항공', ownerId: 'US-01' })).body;
  const on = await call('PUT', `/api/cases/${item.id}/weekly-check`, { weeklyCheck: true, updatedAt: item.updatedAt });
  assert.equal(on.body.weeklyCheck, true);
  const stale = await call('PUT', `/api/cases/${item.id}/weekly-check`, { weeklyCheck: false, updatedAt: item.updatedAt });
  assert.equal(stale.status, 409);
  const off = await call('PUT', `/api/cases/${item.id}/weekly-check`, { weeklyCheck: false, updatedAt: on.body.updatedAt });
  assert.equal(off.body.weeklyCheck, undefined);
});

test('연결된 안건·점검 기록·자료가 없는 업체만 삭제함', async () => {
  const unused = await call('POST', '/api/companies', { name: '삭제상사', category: '화주', ownerId: 'US-01' });
  const used = await call('POST', '/api/companies', { name: '사용상사', category: '화주', ownerId: 'US-01' });
  await call('POST', '/api/cases', { companyId: used.body.id, title: '항공 견적', ownerId: 'US-01' });
  const refused = await call('DELETE', `/api/companies/${used.body.id}`, { updatedAt: used.body.updatedAt });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'IN_USE');
  assert.equal((await call('DELETE', `/api/companies/${unused.body.id}`)).status, 400);
  const stale = await call('DELETE', `/api/companies/${unused.body.id}`, { updatedAt: '2000-01-01T00:00:00.000Z' });
  assert.equal(stale.body.code, 'CONFLICT');
  assert.equal((await call('DELETE', `/api/companies/${unused.body.id}`, { updatedAt: unused.body.updatedAt })).status, 200);
  assert.equal((await call('GET', `/api/companies/${unused.body.id}`)).status, 404);
});

test('진행 이력·자료가 없는 안건은 updatedAt을 확인한 뒤 삭제함', async () => {
  const company = await call('POST', '/api/companies', { name: '빈안건삭제상사', category: '화주', ownerId: 'US-01' });
  const item = (await call('POST', '/api/cases', { companyId: company.body.id, title: '잘못 등록한 안건', ownerId: 'US-01' })).body;
  assert.equal((await call('DELETE', `/api/cases/${item.id}`)).status, 400);
  assert.ok((await call('GET', '/api/cases')).body.items.some((row: any) => row.id === item.id));
  const removed = await call('DELETE', `/api/cases/${item.id}`, { updatedAt: item.updatedAt });
  assert.equal(removed.status, 200);
  assert.equal(removed.body.id, item.id);
  assert.ok(!(await call('GET', '/api/cases')).body.items.some((row: any) => row.id === item.id));
  assert.equal((await call('DELETE', `/api/cases/${item.id}`, { updatedAt: item.updatedAt })).status, 404);
});

test('먼저 변경된 안건은 삭제를 거절하고 최신 내용을 보존함', async () => {
  const company = await call('POST', '/api/companies', { name: '삭제충돌상사', category: '화주', ownerId: 'US-01' });
  const item = (await call('POST', '/api/cases', { companyId: company.body.id, title: '항공 견적', ownerId: 'US-01' })).body;
  const changed = await call('PUT', `/api/cases/${item.id}`, { ...item, title: '해상 견적' });
  assert.equal(changed.status, 200);
  const refused = await call('DELETE', `/api/cases/${item.id}`, { updatedAt: item.updatedAt });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'CONFLICT');
  const saved = (await call('GET', '/api/cases')).body.items.find((row: any) => row.id === item.id);
  assert.equal(saved.title, changed.body.title);
  assert.equal(saved.updatedAt, changed.body.updatedAt);
});

test('주간 보고 줄이 연결된 안건은 삭제하지 않고 안건과 보고 줄을 보존함', async () => {
  const company = await call('POST', '/api/companies', { name: '이력안건삭제상사', category: '화주', ownerId: 'US-01' });
  const item = (await call('POST', '/api/cases', { companyId: company.body.id, title: '항공 견적', ownerId: 'US-01' })).body;
  const imported = await call('POST', '/api/weekly/import', {
    thisWeek: '2026-W44', rawText: 'x',
    rows: [{ section: 'thisWeek', name: '이력안건삭제상사', summary: '고객 요구사항 확인', type: '메모', companyId: company.body.id, caseId: item.id }],
  });
  assert.equal(imported.body.activityCount, 1);
  const refused = await call('DELETE', `/api/cases/${item.id}`, { updatedAt: item.updatedAt });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'IN_USE');
  assert.match(refused.body.message, /해결/);
  const saved = (await call('GET', '/api/cases')).body.items.find((row: any) => row.id === item.id);
  assert.equal(saved.updatedAt, item.updatedAt);
  const report = (await call('GET', '/api/weekly/reports')).body.items.find((row: any) => row.id === imported.body.reportId);
  assert.equal(report.activityCount, 1);
});

test('연결 자료가 있는 안건은 삭제하지 않고 안건과 자료를 보존함', async () => {
  const company = await call('POST', '/api/companies', { name: '자료안건삭제상사', category: '화주', ownerId: 'US-01' });
  const item = (await call('POST', '/api/cases', { companyId: company.body.id, title: '해상 견적', ownerId: 'US-01' })).body;
  const document = await call('POST', '/api/documents', {
    companyId: company.body.id, caseId: item.id, title: '견적서', type: '견적서', url: 'https://example.com/quote.pdf',
  });
  assert.equal(document.status, 201);
  const refused = await call('DELETE', `/api/cases/${item.id}`, { updatedAt: item.updatedAt });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'IN_USE');
  const saved = (await call('GET', '/api/cases')).body.items.find((row: any) => row.id === item.id);
  assert.equal(saved.updatedAt, item.updatedAt);
  assert.ok((await call('GET', '/api/documents')).body.items.some((row: any) => row.id === document.body.id));
});

test('주소를 우편번호·기본주소·상세주소로 나눠 저장함', async () => {
  const created = await call('POST', '/api/companies', {
    name: '주소상사', category: '화주', ownerId: 'US-01',
    postalCode: '06178', address: '서울특별시 강남구 삼성로85길 39', addressDetail: '3층 C308',
  });
  assert.equal(created.status, 201);
  const saved = (await call('GET', `/api/companies/${created.body.id}`)).body.company;
  assert.equal(saved.postalCode, '06178');
  assert.equal(saved.address, '서울특별시 강남구 삼성로85길 39');
  assert.equal(saved.addressDetail, '3층 C308');
});

test('업체 고객화 값을 검사해 저장함', async () => {
  const created = (await call('POST', '/api/companies', { name: '시트상사', category: '화주', ownerId: 'US-01' })).body;
  const company = (await call('POST', `/api/companies/${created.id}/pipelines`, { business: 'Express', service: 'KR-JP', updatedAt: created.updatedAt })).body;
  const put = (patch: object) =>
    call('PUT', `/api/companies/${company.id}/pipeline`, { business: 'Express', service: 'KR-JP', ...patch, updatedAt: company.updatedAt });
  assert.equal((await put({ quarter: 'Q4' })).status, 400);
  assert.equal((await put({ probability: 120 })).status, 400);
  assert.equal((await put({ stage: 'contract' })).status, 400);
  const saved = await put({
    stage: 'proposal', quarter: '2026-Q4', probability: 30,
    expectedVolume: '300/month', expectedRevenue: 5000000, revenueCurrency: 'KRW',
  });
  assert.equal(saved.status, 200);
  assert.deepEqual([saved.body.stage, saved.body.probability, saved.body.routes], ['proposal', 30, ['KR-JP']]);
  // 시작일은 비우면 비운 대로 둠(오늘로 바꾸지 않음).
  assert.equal(saved.body.openedAt, undefined);
});

test('다른 사람이 먼저 수정하면 409로 거절하고 백업을 남김', async () => {
  const company = await call('POST', '/api/companies', { name: '충돌상사', category: '화주', ownerId: 'US-01' });
  const first = await call('PUT', `/api/companies/${company.body.id}`, { ...company.body, memo: 'A' });
  assert.equal(first.status, 200);
  const stale = await call('PUT', `/api/companies/${company.body.id}`, { ...company.body, memo: 'B' });
  assert.equal(stale.status, 409);
  assert.ok((await readdir(path.join(dataDir, 'backups', 'companies'))).length >= 1);
});

test('잘못된 입력은 400과 문구를 돌려줌', async () => {
  const response = await call('POST', '/api/cases', { companyId: 'CO-9999', title: 'x', ownerId: 'US-01', nextActionAt: '2026/10/27' });
  assert.equal(response.status, 400);
  assert.equal(response.body.code, 'VALIDATION');
  // 진행 내용 화면을 없애며 점검 기록 경로도 지웠음.
  assert.equal((await call('GET', '/api/activities')).status, 404);
});

test('주간 보고 미리보기 → 가져오기 → 생성', async () => {
  const preview = await call('POST', '/api/weekly/parse', {
    week: '2026-W44',
    rawText: 'Sales\n충돌상사: 견적 요청\n신규물류: 소개자료 송부\n---\n충돌상사: Case closed.',
  });
  assert.equal(preview.status, 201);
  const rows = preview.body.rows.map((row: any) => ({ ...row, newCompanyCategory: row.companyId ? undefined : '화주' }));
  const imported = await call('POST', '/api/weekly/import', { thisWeek: '2026-W44', rawText: 'x', rows });
  assert.equal(imported.status, 201);
  assert.equal(imported.body.activityCount, 3);
  assert.equal(imported.body.companyCount, 1);
  // 모든 줄이 안건에 붙고(안건이 없던 업체는 업체명 안건), 'Case closed'는 안건을 해결하지 않음.
  const made = (await call('GET', '/api/cases')).body.items.filter((item: any) =>
    ['충돌상사', '신규물류'].includes(item.companyName),
  );
  assert.equal(made.length, 2);
  assert.ok(made.every((item: any) => item.status === 'open'));
  // 주간 보고는 주간 점검 대상으로 체크한 안건만 모음.
  assert.doesNotMatch((await call('GET', '/api/weekly/reports/2026-W44')).body.text, /신규물류/);
  for (const item of made)
    await call('PUT', `/api/cases/${item.id}/weekly-check`, { weeklyCheck: true, updatedAt: item.updatedAt });
  const report = await call('GET', '/api/weekly/reports/2026-W44');
  assert.match(report.body.text, /신규물류: 소개자료 송부/);
  assert.match(report.body.text, /충돌상사: Case closed\./);
});

test('중지된 담당자의 안건도 목록은 저장 원본 담당자를 그대로 돌려줘 저장 때 덮어쓰지 않음', async () => {
  const settings = (await call('GET', '/api/settings')).body;
  const users = [...settings.users.map((user: any) => ({ ...user, active: false })), { id: 'US-02', name: 'Michael', active: true }];
  // 처음 저장한 뒤의 설정은 updatedAt이 같아야 바뀜(빠지거나 다르면 409).
  const changed = await call('PUT', '/api/settings', { ...settings, users });
  assert.equal(changed.status, 200);
  assert.equal((await call('PUT', '/api/settings', { ...settings, users })).status, 409);
  assert.equal((await call('PUT', '/api/settings', { ...changed.body, updatedAt: undefined })).status, 409);
  const company = (await call('POST', '/api/companies', { name: '담당자연결', category: '화주', ownerId: 'US-02', services: ['Express'] })).body;
  const item = (await call('POST', '/api/cases', { companyId: company.id, title: '기존 안건', content: '원문', ownerId: 'US-01' })).body;
  const view = (await call('GET', '/api/cases')).body.items.find((entry: any) => entry.id === item.id);
  assert.equal(view.ownerId, 'US-01');
  const saved = await call('PUT', `/api/cases/${item.id}`, { ...view, content: '수정' });
  assert.deepEqual([saved.body.ownerId, saved.body.business, saved.body.createdBy], ['US-01', undefined, 'US-01']);
});
