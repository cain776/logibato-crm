import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { hashPassword } from '../src/auth-password.ts';
import { savedDocument, savedBackups } from './storage-helpers.ts';

// 실제 서버를 임시 data 폴더로 띄워 저장·충돌·파생 값·가져오기를 확인함.
const port = 5190 + Math.floor(Math.random() * 50);
const url = `http://127.0.0.1:${port}`;
let server: ChildProcess;
let dataDir: string;
let cookie = '';
let csrfToken = '';
// 네이버 뉴스 검색 대신 응답하는 가짜 서버임. 키가 다르면 401, failAllNews면 500,
// '실패뉴스상사' 검색은 500으로 응답함. 받은 검색어는 newsQueries에 남김.
const newsPort = port + 100;
let newsServer: Server;
let failAllNews = false;
const newsQueries: string[] = [];
// 기간 수집을 날짜와 무관하게 확인하도록 2026년 8월 고정 기사를 돌려줌. 첫 쪽(start=1)만 결과가 있음.
function newsItems(query: string) {
  const items: Record<string, [string, string, string][]> = {
    '"뉴스상사"': [
      ['해외 진출', 'https://www.yna.co.kr/4', '2026-08-08T03:00:00Z'],
      ['<b>뉴스상사</b> 물류 확장 발표', 'https://www.hankyung.com/1', '2026-08-07T03:00:00Z'],
      ['뉴스상사 물류 확장 발표', 'https://www.mk.co.kr/2', '2026-08-06T03:00:00Z'],
      [
        '뉴스상사, 인천 물류센터 신규 개소…채용 확대',
        'https://biz.chosun.com/3',
        '2026-08-05T03:00:00Z',
      ],
      [
        '뉴스상사 인천 물류센터 신규 개소 채용 나서',
        'https://www.news1.kr/9',
        '2026-08-04T03:00:00Z',
      ],
      ['매출 증가', 'https://www.mt.co.kr/5', '2026-08-03T03:00:00Z'],
      ['투자 유치', 'https://www.edaily.co.kr/6', '2026-08-02T03:00:00Z'],
      ['대표 인터뷰', 'https://www.sedaily.com/7', '2026-08-01T03:00:00Z'],
      ['기간 밖 기사', 'https://www.hani.co.kr/8', '2026-07-15T03:00:00Z'],
    ],
    // 다른 업체의 같은 소식(제목 60% 이상 같음)이지만 더 늦게 나온 기사라 지워져야 함.
    '"비슷뉴스상사"': [
      ['뉴스상사 물류 확장 발표 소식', 'https://www.etnews.com/10', '2026-08-07T01:00:00Z'],
    ],
  };
  return (items[query] ?? []).map(([title, link, publishedAt]) => ({
    title,
    originallink: link,
    link: `https://n.news.naver.com${new URL(link).pathname}`,
    description: `${title} 요약`,
    pubDate: new Date(publishedAt).toUTCString(),
  }));
}

async function call<T = any>(
  method: string,
  route: string,
  body?: unknown,
): Promise<{ status: number; body: T }> {
  const response = await fetch(url + route, {
    method,
    headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': csrfToken },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as T };
}

before(async () => {
  newsServer = createServer((request, response) => {
    const params = new URL(request.url ?? '/', 'http://localhost').searchParams;
    const query = params.get('query') ?? '';
    newsQueries.push(query);
    if (request.headers['x-ncp-apigw-api-key-id'] !== 'test-key-id')
      return void response.writeHead(401).end();
    if (failAllNews || query === '"실패뉴스상사"') return void response.writeHead(500).end();
    response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    const items = params.get('start') === '1' ? newsItems(query) : [];
    response.end(JSON.stringify({ total: items.length, items }));
  });
  await new Promise<void>((resolve) => newsServer.listen(newsPort, '127.0.0.1', resolve));
  dataDir = await mkdtemp(path.join(tmpdir(), 'crm-api-'));
  const stamp = '2026-10-01T00:00:00Z';
  await writeFile(
    path.join(dataDir, 'companies.json'),
    JSON.stringify({
      collection: 'companies',
      version: 1,
      nextSeq: 100,
      updatedAt: stamp,
      items: [
        {
          id: 'CO-legacy',
          name: '폐기필드업체',
          aliases: [],
          services: ['Express'],
          status: 'active',
          ownerId: 'US-01',
          competitors: [],
          contacts: [],
          createdAt: stamp,
          updatedAt: stamp,
          createdBy: 'US-01',
          stage: 'closed',
          closeOutcome: 'lost',
          closedAt: '2026-09-30',
          closeReason: '과거 사유',
          routes: ['과거 업체 경로'],
          businessPipelines: [
            {
              business: 'Express',
              service: '기존 서비스',
              routes: ['KR-JP', '기존 경로'],
              stage: 'closed',
              closeOutcome: 'lost',
              closedAt: '2026-09-30',
              closeReason: '과거 사업 사유',
            },
          ],
        },
      ],
    }),
  );
  await writeFile(
    path.join(dataDir, 'settings.json'),
    JSON.stringify({
      updatedAt: stamp,
      users: [
        { id: 'US-01', name: '테스트 담당자', active: true },
        { id: 'US-old', name: '과거 담당자', active: false },
        { id: 'US-02', name: 'Michael', active: true },
      ],
      codes: {
        category: [],
        serviceType: [],
        route: ['KR-JP', 'KR-WW', 'UPS', 'FEDEX', 'Resell'].map((label) => ({
          label,
          active: true,
        })),
        activityType: [],
        closeReason: [{ label: '과거 코드', active: true }],
        documentType: [],
        source: [],
      },
    }),
  );
  const password = 'API test admin password 123';
  await writeFile(
    path.join(dataDir, 'auth-accounts.json'),
    JSON.stringify({
      updatedAt: stamp,
      accounts: [
        {
          id: 'AU-01',
          username: 'api-admin',
          userId: 'US-01',
          role: 'admin',
          active: true,
          updatedAt: stamp,
          ...(await hashPassword(password)),
        },
      ],
    }),
  );
  server = spawn(process.execPath, [path.join(import.meta.dirname, '..', 'src', 'main.ts')], {
    env: {
      ...process.env,
      CRM_DATA_DIR: dataDir,
      CRM_API_PORT: String(port),
      CRM_API_HOST: '127.0.0.1',
      CRM_PUBLIC_ORIGIN: '',
      CRM_COOKIE_SECURE: 'false',
      CRM_NEWS_API_URL: `http://127.0.0.1:${newsPort}/search/v1/news`,
      CRM_NAVER_API_KEY_ID: 'test-key-id',
      CRM_NAVER_API_KEY: 'test-key',
    },
    stdio: 'pipe',
  });
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      if ((await fetch(`${url}/api/health`)).ok) {
        ready = true;
        break;
      }
    } catch {
      /* 기동 대기 */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error('서버가 시작되지 않음');
  const response = await fetch(`${url}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'api-admin', password }),
  });
  assert.equal(response.status, 200);
  const session = (await response.json()) as { csrfToken: string };
  cookie = response.headers.get('set-cookie')!.split(';')[0];
  csrfToken = session.csrfToken;
});

after(async () => {
  if (server?.exitCode === null) {
    const stopped = once(server, 'exit');
    server.kill();
    await stopped;
  }
  await new Promise<void>((resolve, reject) => newsServer.close(error => error ? reject(error) : resolve()));
  await rm(dataDir, { recursive: true, force: true });
});

test('폐기한 마감 사유 필드는 시작할 때 제거하고 마감 결과·날짜는 보존함', async () => {
  const data = (await call('GET', '/api/export')).body;
  const company = data.companies.find((item: any) => item.id === 'CO-legacy');
  assert.equal(Object.hasOwn(company, 'closeReason'), false);
  assert.equal(Object.hasOwn(company.businessPipelines[0], 'closeReason'), false);
  assert.deepEqual(
    [company.stage, company.closeOutcome, company.closedAt],
    ['closed', 'lost', '2026-09-30'],
  );
  assert.deepEqual(
    [company.businessPipelines[0].stage, company.businessPipelines[0].closedAt],
    ['closed', '2026-09-30'],
  );
});

test('이전 코드 설정을 백업 후 제거하고 담당자와 업무의 서비스 선택값을 보존함', async () => {
  const stored = savedDocument(dataDir, 'settings');
  assert.deepEqual(Object.keys(stored).sort(), ['updatedAt', 'users']);
  assert.deepEqual(stored.users, [
    { id: 'US-01', name: '테스트 담당자', active: true },
    { id: 'US-old', name: '과거 담당자', active: false },
    { id: 'US-02', name: 'Michael', active: true },
  ]);
  const backups = savedBackups(dataDir, 'settings');
  assert.ok(backups.some((item) => Object.hasOwn(item, 'codes')));
  const settings = (await call('GET', '/api/settings')).body;
  assert.equal(Object.hasOwn(settings, 'codes'), false);
  assert.deepEqual(Object.keys(settings.options).sort(), [
    'activityType',
    'category',
    'route',
    'serviceType',
    'source',
  ]);
  assert.deepEqual(settings.options.route.slice(0, 5), [
    'KR-JP',
    'KR-WW',
    'UPS',
    'FEDEX',
    'Resell',
  ]);
  for (const value of ['과거 업체 경로', '기존 서비스', '기존 경로'])
    assert.ok(settings.options.route.includes(value), value);
  assert.deepEqual(settings.options.serviceType, [
    'Express',
    'Fulfillment',
    'Freight Forwarding',
    'B2B',
    'ETC',
  ]);
  assert.ok(
    Object.values(settings.options).every((items: any) =>
      items.every((item: unknown) => typeof item === 'string'),
    ),
  );
  assert.equal(Object.hasOwn((await call('GET', '/api/export')).body.settings, 'codes'), false);
});

test('전체 설정 수정 API를 제거하고 선택값은 조회로만 제공함', async () => {
  const before = (await call('GET', '/api/settings')).body;
  const changed = await call('PUT', '/api/settings', {
    ...before,
    users: [],
    options: { ...before.options, category: ['바뀌면 안 됨'] },
    codes: { category: [{ label: '바뀌면 안 됨', active: true }] },
  });
  assert.equal(changed.status, 405);
  assert.equal(changed.body.code, 'METHOD_NOT_ALLOWED');
  assert.deepEqual((await call('GET', '/api/settings')).body, before);
});

test('업체·안건 저장과 파생 값', async () => {
  const company = await call('POST', '/api/companies', {
    name: '테스트상사',
    category: '화주',
    ownerId: 'US-01',
  });
  assert.equal(company.status, 201);
  // 업체를 등록해도 파이프라인 줄은 생기지 않음(파이프라인 '등록'으로만 만듦).
  assert.equal(company.body.stage, undefined);
  assert.deepEqual(company.body.businessPipelines, []);
  const duplicate = await call('POST', '/api/companies', {
    name: '테스트 상사',
    category: '화주',
    ownerId: 'US-01',
  });
  assert.equal(duplicate.status, 409);
  const created = await call('POST', '/api/cases', {
    companyId: company.body.id,
    title: '해상 견적 회신 지연',
    content: '견적 비교 중',
    ownerId: 'US-01',
    nextAction: '회신 확인',
    nextActionAt: '2026-10-30',
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.status, 'open');
  // 시작일은 비우면 처음 등록한 날로 두고, 종료일(nextActionAt)은 시작일보다 빠를 수 없음.
  assert.equal(created.body.startedAt.length, 10);
  const reversed = await call('PUT', `/api/cases/${created.body.id}`, {
    ...created.body,
    startedAt: '2026-11-01',
    nextActionAt: '2026-10-30',
  });
  assert.equal(reversed.status, 400);
  const list = await call('GET', '/api/companies');
  const view = list.body.items.find((item: any) => item.id === company.body.id);
  // 진행 상황·최근 업데이트는 가장 최근에 고친 안건의 내용·날짜임(하위 진행 기록과 무관).
  assert.equal(view.lastSummary, '견적 비교 중');
  assert.match(view.lastUpdatedAt, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(view.openCaseCount, 1);
  assert.equal(view.nextAction, '회신 확인');
  assert.equal(view.nextActionAt, '2026-10-30');
  const resolved = await call('PUT', `/api/cases/${created.body.id}`, {
    ...created.body,
    status: 'resolved',
  });
  assert.equal(resolved.body.resolvedAt.length, 10);
  const reopened = await call('PUT', `/api/cases/${created.body.id}`, {
    ...resolved.body,
    status: 'open',
  });
  assert.equal(reopened.body.resolvedAt, undefined);
});

test('업체 마감은 결과·마감일 필수이며 사유 없이 실주·수주로 저장하고 다시 열 수 있음', async () => {
  const created = (
    await call('POST', '/api/companies', { name: '마감상사', category: '화주', ownerId: 'US-01' })
  ).body;
  const company = (
    await call('POST', `/api/companies/${created.id}/pipelines`, {
      business: 'Express',
      service: 'KR-JP',
      updatedAt: created.updatedAt,
    })
  ).body;
  const put = (patch: object, updatedAt = company.updatedAt) =>
    call('PUT', `/api/companies/${company.id}/pipeline`, {
      business: 'Express',
      service: 'KR-JP',
      stage: 'proposal',
      ...patch,
      updatedAt,
    });
  assert.equal((await put({ stage: 'closed' })).status, 400);
  assert.equal((await put({ stage: 'closed', closeOutcome: 'lost' })).status, 400);
  assert.equal(
    (
      await put({
        stage: 'closed',
        closeOutcome: 'hold',
        closeReason: '기타',
        closedAt: '2026-10-26',
      })
    ).status,
    400,
  );
  const lost = await put({ stage: 'closed', closeOutcome: 'lost', closedAt: '2026-10-26' });
  assert.equal(lost.status, 200);
  const won = await put(
    { stage: 'closed', closeOutcome: 'won', closedAt: '2026-10-26' },
    lost.body.updatedAt,
  );
  assert.equal(won.status, 200);
  assert.deepEqual([won.body.status, won.body.services], ['operating', ['Express']]);
  assert.equal((await put({ stage: 'negotiation' })).status, 409);
  const reopened = await put({ stage: 'negotiation' }, won.body.updatedAt);
  assert.deepEqual(
    [reopened.body.stage, reopened.body.closeOutcome, reopened.body.closedAt],
    ['negotiation', undefined, undefined],
  );
  // 기본 정보 수정은 고객화 값을 지우지 않음.
  const edited = await call('PUT', `/api/companies/${company.id}`, {
    ...reopened.body,
    memo: '메모',
  });
  assert.equal(edited.body.stage, 'negotiation');
  // 이미 수주인 줄을 고칠 때는 업체 상태를 다시 운영 중으로 덮지 않음.
  const rewon = await put(
    { stage: 'closed', closeOutcome: 'won', closedAt: '2026-10-27' },
    edited.body.updatedAt,
  );
  assert.equal(rewon.body.status, 'operating');
  const dormant = await call('PUT', `/api/companies/${company.id}`, {
    ...rewon.body,
    status: 'dormant',
  });
  const remarked = await put(
    { stage: 'closed', closeOutcome: 'won', closedAt: '2026-10-27', remark: '비고만 수정' },
    dormant.body.updatedAt,
  );
  assert.deepEqual([remarked.body.status, remarked.body.remark], ['dormant', '비고만 수정']);
});

test('사업별 파이프라인 수정은 다른 사업을 보존하고 오래된 수정 기준은 409로 거절함', async () => {
  const company = (
    await call('POST', '/api/companies', { name: '사업상사', category: '화주', ownerId: 'US-01' })
  ).body;
  const first = await call('POST', `/api/companies/${company.id}/pipelines`, {
    business: 'Fulfillment',
    service: 'KR WH',
    updatedAt: company.updatedAt,
  });
  assert.equal(first.status, 201);
  const second = await call('POST', `/api/companies/${company.id}/pipelines`, {
    business: 'Express',
    service: 'KR-JP',
    updatedAt: first.body.updatedAt,
  });
  assert.equal(second.status, 201);
  const fulfillment = await call('PUT', `/api/companies/${company.id}/pipeline`, {
    business: 'Fulfillment',
    service: 'KR WH',
    stage: 'closed',
    closeOutcome: 'lost',
    closeReason: '기타',
    closedAt: '2026-09-16',
    probability: 15,
    expectedVolume: 'TBU',
    updatedAt: second.body.updatedAt,
  });
  assert.equal(fulfillment.status, 200);
  assert.equal(
    fulfillment.body.businessPipelines.find((item: any) => item.business === 'Express').stage,
    'lead',
  );
  const stale = await call('PUT', `/api/companies/${company.id}/pipeline`, {
    business: 'Express',
    service: 'KR-JP',
    stage: 'negotiation',
    updatedAt: second.body.updatedAt,
  });
  assert.equal(stale.status, 409);
  const express = await call('PUT', `/api/companies/${company.id}/pipeline`, {
    business: 'Express',
    service: 'KR-JP',
    stage: 'negotiation',
    probability: 70,
    expectedVolume: '300/Day',
    summary: '특송 제안',
    sourceDate: '2026-09-16',
    nextAction: '특송 회신',
    updatedAt: fulfillment.body.updatedAt,
  });
  assert.equal(express.status, 200);
  assert.deepEqual(express.body.services, ['Fulfillment', 'Express']);
  const profiles = (await call('GET', `/api/companies/${company.id}`)).body.company
    .businessPipelines;
  const fc = profiles.find((item: any) => item.business === 'Fulfillment');
  const ex = profiles.find((item: any) => item.business === 'Express');
  assert.deepEqual(
    [fc.stage, fc.probability, fc.expectedVolume, fc.routes],
    ['closed', 15, 'TBU', ['KR WH']],
  );
  assert.deepEqual(
    [ex.stage, ex.probability, ex.expectedVolume, ex.routes, ex.lastSummary],
    ['negotiation', 70, '300/Day', ['KR-JP'], '특송 제안'],
  );
  const item = (
    await call('POST', '/api/cases', {
      companyId: company.id,
      business: 'Fulfillment',
      title: '창고 확인',
      ownerId: 'US-01',
      content: '창고 내용',
    })
  ).body;
  const views = (await call('GET', `/api/companies/${company.id}`)).body.company.businessPipelines;
  assert.equal(
    views.find((entry: any) => entry.business === 'Fulfillment').lastSummary,
    '창고 내용',
  );
  assert.equal(views.find((entry: any) => entry.business === 'Express').lastSummary, '특송 제안');
  assert.equal(
    (await call('GET', '/api/cases')).body.items.find((entry: any) => entry.id === item.id)
      .business,
    'Fulfillment',
  );
});

test('파이프라인 줄은 등록으로만 만들고, 같은 줄은 거절하며, 안건이 붙은 줄은 삭제하지 않음', async () => {
  const company = (
    await call('POST', '/api/companies', {
      name: '줄관리상사',
      category: '화주',
      ownerId: 'US-01',
      services: ['Express'],
    })
  ).body;
  // 업체 정보의 사업 값만으로는 줄이 생기지 않음.
  assert.deepEqual(
    (await call('GET', `/api/companies/${company.id}`)).body.company.businessPipelines,
    [],
  );
  assert.equal(
    (
      await call('POST', `/api/companies/${company.id}/pipelines`, {
        business: 'Express',
        updatedAt: company.updatedAt,
      })
    ).status,
    400,
  );
  const jp = await call('POST', `/api/companies/${company.id}/pipelines`, {
    business: 'Express',
    service: 'KR-JP',
    probability: 30,
    ownerId: 'US-01',
    updatedAt: company.updatedAt,
  });
  assert.equal(jp.status, 201);
  assert.deepEqual([jp.body.stage, jp.body.probability, jp.body.routes], ['lead', 30, ['KR-JP']]);
  const duplicate = await call('POST', `/api/companies/${company.id}/pipelines`, {
    business: 'Express',
    service: 'KR-JP',
    updatedAt: jp.body.updatedAt,
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.code, 'DUPLICATE');
  const ww = await call('POST', `/api/companies/${company.id}/pipelines`, {
    business: 'Express',
    service: 'KR-WW',
    updatedAt: jp.body.updatedAt,
  });
  assert.equal(ww.status, 201);
  await call('POST', '/api/cases', {
    companyId: company.id,
    business: 'Express',
    service: 'KR-JP',
    title: '일본향 견적',
    ownerId: 'US-01',
  });
  const refused = await call('DELETE', `/api/companies/${company.id}/pipelines`, {
    business: 'Express',
    service: 'KR-JP',
    updatedAt: ww.body.updatedAt,
  });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'IN_USE');
  // 견적이 붙은 줄도 지우지 않음(견적만 남지 않게 함).
  const quote = await call('POST', '/api/quotes', {
    companyId: company.id,
    business: 'Express',
    service: 'KR-WW',
    ownerId: 'US-01',
  });
  const quoted = await call('DELETE', `/api/companies/${company.id}/pipelines`, {
    business: 'Express',
    service: 'KR-WW',
    updatedAt: ww.body.updatedAt,
  });
  assert.deepEqual([quoted.status, quoted.body.code], [409, 'IN_USE']);
  assert.match(quoted.body.message, /견적 1건/);
  await call('DELETE', `/api/quotes/${quote.body.id}`, { updatedAt: quote.body.updatedAt });
  const removed = await call('DELETE', `/api/companies/${company.id}/pipelines`, {
    business: 'Express',
    service: 'KR-WW',
    updatedAt: ww.body.updatedAt,
  });
  assert.equal(removed.status, 200);
  assert.deepEqual(
    removed.body.businessPipelines.map((line: any) => line.service),
    ['KR-JP'],
  );
  assert.deepEqual(removed.body.routes, ['KR-JP']);
  const settings = (await call('GET', '/api/settings')).body;
  assert.deepEqual(settings.options.route.slice(0, 5), [
    'KR-JP',
    'KR-WW',
    'UPS',
    'FEDEX',
    'Resell',
  ]);
});

test('한 사업을 서비스별 줄로 나누고 안건은 서비스 줄에 붙음(서비스 없으면 첫 줄)', async () => {
  const company = (
    await call('POST', '/api/companies', {
      name: '서비스상사',
      category: '화주',
      ownerId: 'US-01',
      services: ['Express'],
    })
  ).body;
  // 수정 경로는 없는 줄을 만들지 않음(줄은 등록으로만 만듦).
  const missing = await call('PUT', `/api/companies/${company.id}/pipeline`, {
    business: 'Express',
    service: 'KR-JP',
    updatedAt: company.updatedAt,
  });
  assert.equal(missing.status, 404);
  assert.equal(
    (
      await call('PUT', `/api/companies/${company.id}/pipeline`, {
        stage: 'proposal',
        updatedAt: company.updatedAt,
      })
    ).status,
    400,
  );
  const jp = await call('POST', `/api/companies/${company.id}/pipelines`, {
    business: 'Express',
    service: 'KR-JP',
    stage: 'proposal',
    probability: 50,
    expectedVolume: '3000/month',
    updatedAt: company.updatedAt,
  });
  assert.equal(jp.status, 201);
  const us = await call('POST', `/api/companies/${company.id}/pipelines`, {
    business: 'Express',
    service: 'KR-US',
    stage: 'contact',
    probability: 30,
    updatedAt: jp.body.updatedAt,
  });
  assert.equal(us.status, 201);
  assert.deepEqual(us.body.routes, ['KR-JP', 'KR-US']);
  const legacy = (
    await call('POST', '/api/cases', {
      companyId: company.id,
      title: '서비스 미지정 안건',
      ownerId: 'US-01',
    })
  ).body;
  const usCase = (
    await call('POST', '/api/cases', {
      companyId: company.id,
      business: 'Express',
      service: 'KR-US',
      title: '미국향 견적',
      ownerId: 'US-01',
    })
  ).body;
  const lines = (await call('GET', `/api/companies/${company.id}`)).body.company.businessPipelines;
  // 서비스 없는 사업 전체 줄은 서비스별 줄이 생기며 없어지고, 두 줄은 각자의 값을 가짐.
  assert.deepEqual(
    lines.map((line: any) => [
      line.business,
      line.service,
      line.stage,
      line.probability,
      line.routes,
      line.openCaseCount,
    ]),
    [
      ['Express', 'KR-JP', 'proposal', 50, ['KR-JP'], 1],
      ['Express', 'KR-US', 'contact', 30, ['KR-US'], 1],
    ],
  );
  // 안건 목록은 저장된 원본을 그대로 돌려줌. 줄 연결 보정은 집계·화면에서만 함.
  const items = (await call('GET', '/api/cases')).body.items;
  assert.equal(items.find((entry: any) => entry.id === legacy.id).service, undefined);
  assert.equal(items.find((entry: any) => entry.id === usCase.id).service, 'KR-US');
});

test('한 사업의 기존 안건은 자동 연결하고 여러 사업의 미분류 안건은 임의 배정하지 않음', async () => {
  const lines = async (name: string, businesses: string[]) => {
    let company = (
      await call('POST', '/api/companies', {
        name,
        category: '화주',
        ownerId: 'US-01',
        services: businesses,
      })
    ).body;
    for (const business of businesses)
      company = (
        await call('POST', `/api/companies/${company.id}/pipelines`, {
          business,
          service: 'KR-JP',
          updatedAt: company.updatedAt,
        })
      ).body;
    return company;
  };
  const single = await lines('단일사업', ['Express']);
  const multiple = await lines('다중사업', ['Express', 'Fulfillment']);
  const one = (
    await call('POST', '/api/cases', { companyId: single.id, title: '기존 안건', ownerId: 'US-01' })
  ).body;
  await call('POST', '/api/cases', {
    companyId: multiple.id,
    title: '기존 공통 안건',
    ownerId: 'US-01',
  });
  const count = async (id: string) =>
    (await call('GET', `/api/companies/${id}`)).body.company.businessPipelines.map(
      (line: any) => line.openCaseCount,
    );
  assert.deepEqual(await count(single.id), [1]);
  assert.deepEqual(await count(multiple.id), [0, 0]);
  // 원본 사업 값은 비어 있는 그대로 보존함.
  assert.equal(
    (await call('GET', '/api/cases')).body.items.find((entry: any) => entry.id === one.id).business,
    undefined,
  );
});

test('주간 점검 대상은 updatedAt과 함께 켜고 끔', async () => {
  const company = await call('POST', '/api/companies', {
    name: '점검상사',
    category: '화주',
    ownerId: 'US-01',
  });
  const item = (
    await call('POST', '/api/cases', {
      companyId: company.body.id,
      title: '항공',
      ownerId: 'US-01',
    })
  ).body;
  const on = await call('PUT', `/api/cases/${item.id}/weekly-check`, {
    weeklyCheck: true,
    updatedAt: item.updatedAt,
  });
  assert.equal(on.body.weeklyCheck, true);
  const stale = await call('PUT', `/api/cases/${item.id}/weekly-check`, {
    weeklyCheck: false,
    updatedAt: item.updatedAt,
  });
  assert.equal(stale.status, 409);
  const off = await call('PUT', `/api/cases/${item.id}/weekly-check`, {
    weeklyCheck: false,
    updatedAt: on.body.updatedAt,
  });
  assert.equal(off.body.weeklyCheck, undefined);
});

test('활동은 유형·다음 연락일을 저장하고, 할 일 완료는 따로 켜며 할 일이 바뀌면 풂', async () => {
  const company = await call('POST', '/api/companies', {
    name: '활동상사',
    category: '화주',
    ownerId: 'US-01',
  });
  const base = { companyId: company.body.id, title: '견적 회신', ownerId: 'US-01' };
  const created = (
    await call('POST', '/api/cases', {
      ...base,
      type: '통화',
      nextAction: '회신 전화',
      nextContactAt: '2026-11-03',
      nextActionDone: true,
    })
  ).body;
  assert.equal(created.type, '통화');
  assert.equal(created.nextContactAt, '2026-11-03');
  assert.equal(created.nextActionDone, true);

  const noAction = (await call('POST', '/api/cases', { ...base, nextActionDone: true })).body;
  assert.equal(noAction.nextActionDone, undefined);
  const refused = await call('PUT', `/api/cases/${noAction.id}/next-action`, {
    done: true,
    updatedAt: noAction.updatedAt,
  });
  assert.equal(refused.status, 400);

  const off = await call('PUT', `/api/cases/${created.id}/next-action`, {
    done: false,
    updatedAt: created.updatedAt,
  });
  assert.equal(off.body.nextActionDone, undefined);
  const stale = await call('PUT', `/api/cases/${created.id}/next-action`, {
    done: true,
    updatedAt: created.updatedAt,
  });
  assert.equal(stale.status, 409);
  const on = await call('PUT', `/api/cases/${created.id}/next-action`, {
    done: true,
    updatedAt: off.body.updatedAt,
  });
  assert.equal(on.body.nextActionDone, true);

  // 같은 할 일·날짜로 저장하면 완료를 유지하고, 날짜가 바뀌면 새 할 일로 보고 풂.
  const kept = await call('PUT', `/api/cases/${created.id}`, {
    ...base,
    type: '통화',
    nextAction: '회신 전화',
    nextContactAt: '2026-11-03',
    nextActionDone: true,
    updatedAt: on.body.updatedAt,
  });
  assert.equal(kept.body.nextActionDone, true);
  const moved = await call('PUT', `/api/cases/${created.id}`, {
    ...base,
    type: '통화',
    nextAction: '회신 전화',
    nextContactAt: '2026-11-05',
    nextActionDone: true,
    updatedAt: kept.body.updatedAt,
  });
  assert.equal(moved.body.nextContactAt, '2026-11-05');
  assert.equal(moved.body.nextActionDone, undefined);

  // 달력에서 끌면 다음 연락일만 옮기고 할 일·완료는 그대로 둠. 바꿀 값이 없으면 400.
  const dragged = await call('PUT', `/api/cases/${created.id}/next-action`, {
    nextContactAt: '2026-11-07',
    updatedAt: moved.body.updatedAt,
  });
  assert.equal(dragged.body.nextContactAt, '2026-11-07');
  assert.equal(dragged.body.nextAction, '회신 전화');
  assert.equal(dragged.body.nextActionDone, undefined);
  const empty = await call('PUT', `/api/cases/${created.id}/next-action`, {
    updatedAt: dragged.body.updatedAt,
  });
  assert.equal(empty.status, 400);
});

test('연결된 안건·점검 기록·자료가 없는 업체만 삭제함', async () => {
  const unused = await call('POST', '/api/companies', {
    name: '삭제상사',
    category: '화주',
    ownerId: 'US-01',
  });
  const used = await call('POST', '/api/companies', {
    name: '사용상사',
    category: '화주',
    ownerId: 'US-01',
  });
  await call('POST', '/api/cases', {
    companyId: used.body.id,
    title: '항공 견적',
    ownerId: 'US-01',
  });
  const refused = await call('DELETE', `/api/companies/${used.body.id}`, {
    updatedAt: used.body.updatedAt,
  });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'IN_USE');
  assert.equal((await call('DELETE', `/api/companies/${unused.body.id}`)).status, 400);
  const stale = await call('DELETE', `/api/companies/${unused.body.id}`, {
    updatedAt: '2000-01-01T00:00:00.000Z',
  });
  assert.equal(stale.body.code, 'CONFLICT');
  assert.equal(
    (await call('DELETE', `/api/companies/${unused.body.id}`, { updatedAt: unused.body.updatedAt }))
      .status,
    200,
  );
  assert.equal((await call('GET', `/api/companies/${unused.body.id}`)).status, 404);
});

test('진행 이력·자료가 없는 안건은 updatedAt을 확인한 뒤 삭제함', async () => {
  const company = await call('POST', '/api/companies', {
    name: '빈안건삭제상사',
    category: '화주',
    ownerId: 'US-01',
  });
  const item = (
    await call('POST', '/api/cases', {
      companyId: company.body.id,
      title: '잘못 등록한 안건',
      ownerId: 'US-01',
    })
  ).body;
  assert.equal((await call('DELETE', `/api/cases/${item.id}`)).status, 400);
  assert.ok((await call('GET', '/api/cases')).body.items.some((row: any) => row.id === item.id));
  const removed = await call('DELETE', `/api/cases/${item.id}`, { updatedAt: item.updatedAt });
  assert.equal(removed.status, 200);
  assert.equal(removed.body.id, item.id);
  assert.ok(!(await call('GET', '/api/cases')).body.items.some((row: any) => row.id === item.id));
  assert.equal(
    (await call('DELETE', `/api/cases/${item.id}`, { updatedAt: item.updatedAt })).status,
    404,
  );
});

test('먼저 변경된 안건은 삭제를 거절하고 최신 내용을 보존함', async () => {
  const company = await call('POST', '/api/companies', {
    name: '삭제충돌상사',
    category: '화주',
    ownerId: 'US-01',
  });
  const item = (
    await call('POST', '/api/cases', {
      companyId: company.body.id,
      title: '항공 견적',
      ownerId: 'US-01',
    })
  ).body;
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
  const company = await call('POST', '/api/companies', {
    name: '이력안건삭제상사',
    category: '화주',
    ownerId: 'US-01',
  });
  const item = (
    await call('POST', '/api/cases', {
      companyId: company.body.id,
      title: '항공 견적',
      ownerId: 'US-01',
    })
  ).body;
  const imported = await call('POST', '/api/weekly/import', {
    thisWeek: '2026-W44',
    rawText: 'x',
    rows: [
      {
        section: 'thisWeek',
        name: '이력안건삭제상사',
        summary: '고객 요구사항 확인',
        type: '메모',
        companyId: company.body.id,
        caseId: item.id,
      },
    ],
  });
  assert.equal(imported.body.activityCount, 1);
  const other = await call('POST', '/api/companies', {
    name: '옮길업체상사',
    category: '화주',
    ownerId: 'US-01',
  });
  const moved = await call('PUT', `/api/cases/${item.id}`, { ...item, companyId: other.body.id });
  assert.deepEqual([moved.status, moved.body.code], [409, 'IN_USE']);
  const refused = await call('DELETE', `/api/cases/${item.id}`, { updatedAt: item.updatedAt });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'IN_USE');
  assert.match(refused.body.message, /종료/);
  const saved = (await call('GET', '/api/cases')).body.items.find((row: any) => row.id === item.id);
  assert.equal(saved.updatedAt, item.updatedAt);
  const report = (await call('GET', '/api/weekly/reports')).body.items.find(
    (row: any) => row.id === imported.body.reportId,
  );
  assert.equal(report.activityCount, 1);
});

test('업체 뉴스는 종료 업체를 뺀 화주·플랫폼만 기간별로 수집하고 유사 제목·달별 5건·삭제 기사를 정리함', async () => {
  const create = async (name: string, status = 'active', category = '화주') => {
    const result = await call('POST', '/api/companies', { name, category, status, ownerId: 'US-01' });
    assert.equal(result.status, 201);
    return result;
  };
  const company = await create('뉴스상사');
  const similar = await create('비슷뉴스상사', 'active', '플랫폼');
  await create('실패뉴스상사');
  await create('종료뉴스상사', 'closed');
  await create('종료플랫폼', 'closed', '플랫폼');
  await create('파트너뉴스상사', 'active', '파트너');
  await create('내부뉴스과제', 'active', '내부 과제');
  newsQueries.length = 0;
  const august = { from: '2026-08-01', to: '2026-08-31' };

  assert.equal(
    (await call('POST', '/api/news/collect', { from: '2026-08-31', to: '2026-08-01' })).status,
    400,
  );
  const collected = await call('POST', '/api/news/collect', august);
  assert.equal(collected.status, 201);
  assert.equal(collected.body.from, '2026-08-01');
  assert.deepEqual(
    collected.body.failed.map((item: any) => item.name),
    ['실패뉴스상사'],
  );
  assert.equal(collected.body.collected, collected.body.companies - 1);
  assert.equal(newsQueries.includes('"뉴스상사"'), true);
  assert.equal(newsQueries.includes('"비슷뉴스상사"'), true);
  for (const name of ['종료뉴스상사', '종료플랫폼', '파트너뉴스상사', '내부뉴스과제'])
    assert.equal(newsQueries.includes(`"${name}"`), false, `${name}는 수집하지 않음`);

  // 같은 제목·60% 이상 같은 제목은 최신 1건, 기간 밖 제외, 8월은 최신 5건까지임.
  const listed = (await call('GET', '/api/news')).body;
  const titlesOf = (items: any[], id: string) =>
    items.filter((item: any) => item.companyId === id).map((item: any) => item.title);
  assert.deepEqual(titlesOf(listed.items, company.body.id), [
    '해외 진출',
    '뉴스상사 물류 확장 발표',
    '뉴스상사, 인천 물류센터 신규 개소…채용 확대',
    '매출 증가',
    '투자 유치',
  ]);
  assert.deepEqual(titlesOf(listed.items, similar.body.id), []);
  const own = listed.items.filter((item: any) => item.companyId === company.body.id);
  assert.equal(own[1].source, 'hankyung.com');
  assert.equal(own[1].summary, '뉴스상사 물류 확장 발표 요약');
  assert.ok(listed.collectedAt);

  // 기간 없는 수집은 최근 30일이며, 지난 8월 기사는 지우지 않고 그대로 둠.
  assert.equal((await call('POST', '/api/news/collect')).status, 201);
  const titles = async () => titlesOf((await call('GET', '/api/news')).body.items, company.body.id);
  assert.deepEqual(await titles(), titlesOf(listed.items, company.body.id));

  // 전체 실패는 502이며 저장된 기사는 그대로 둠.
  failAllNews = true;
  const failed = await call('POST', '/api/news/collect', august);
  failAllNews = false;
  assert.equal(failed.status, 502);
  assert.equal((await titles()).length, 5);

  // 기사 한 건을 지우면 목록에서 빠지고 다시 수집해도 돌아오지 않음. 없는 기사는 404임.
  const route = `/api/news/${company.body.id}/articles/${own[3].id}`;
  const removed = await call('DELETE', route);
  assert.equal(removed.status, 200);
  assert.equal(removed.body.title, '매출 증가');
  assert.equal((await call('DELETE', route)).status, 404);
  assert.equal((await call('POST', '/api/news/collect', august)).status, 201);
  assert.deepEqual(await titles(), [
    '해외 진출',
    '뉴스상사 물류 확장 발표',
    '뉴스상사, 인천 물류센터 신규 개소…채용 확대',
    '투자 유치',
    '대표 인터뷰',
  ]);

  // 업체를 지우면 그 업체의 뉴스도 지움.
  const current = (await call('GET', `/api/companies/${company.body.id}`)).body.company;
  assert.equal(
    (await call('DELETE', `/api/companies/${company.body.id}`, { updatedAt: current.updatedAt }))
      .status,
    200,
  );
  const after = (await call('GET', '/api/news')).body.items;
  assert.equal(
    after.some((item: any) => item.companyId === company.body.id),
    false,
  );
});

test('주소를 우편번호·기본주소·상세주소로 나눠 저장함', async () => {
  const created = await call('POST', '/api/companies', {
    name: '주소상사',
    category: '화주',
    ownerId: 'US-01',
    postalCode: '06178',
    address: '서울특별시 강남구 삼성로85길 39',
    addressDetail: '3층 C308',
  });
  assert.equal(created.status, 201);
  const saved = (await call('GET', `/api/companies/${created.body.id}`)).body.company;
  assert.equal(saved.postalCode, '06178');
  assert.equal(saved.address, '서울특별시 강남구 삼성로85길 39');
  assert.equal(saved.addressDetail, '3층 C308');
});

test('업체 고객화 값을 검사해 저장함', async () => {
  const created = (
    await call('POST', '/api/companies', { name: '시트상사', category: '화주', ownerId: 'US-01' })
  ).body;
  const company = (
    await call('POST', `/api/companies/${created.id}/pipelines`, {
      business: 'Express',
      service: 'KR-JP',
      updatedAt: created.updatedAt,
    })
  ).body;
  const put = (patch: object) =>
    call('PUT', `/api/companies/${company.id}/pipeline`, {
      business: 'Express',
      service: 'KR-JP',
      ...patch,
      updatedAt: company.updatedAt,
    });
  assert.equal((await put({ quarter: 'Q4' })).status, 400);
  assert.equal((await put({ probability: 120 })).status, 400);
  assert.equal((await put({ stage: 'contract' })).status, 400);
  const saved = await put({
    stage: 'proposal',
    quarter: '2026-Q4',
    probability: 30,
    expectedVolume: '300/month',
    expectedRevenue: 5000000,
    revenueCurrency: 'KRW',
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(
    [saved.body.stage, saved.body.probability, saved.body.routes],
    ['proposal', 30, ['KR-JP']],
  );
  // 시작일은 비우면 비운 대로 둠(오늘로 바꾸지 않음).
  assert.equal(saved.body.openedAt, undefined);
});

test('다른 사람이 먼저 수정하면 409로 거절하고 백업을 남김', async () => {
  const company = await call('POST', '/api/companies', {
    name: '충돌상사',
    category: '화주',
    ownerId: 'US-01',
  });
  const first = await call('PUT', `/api/companies/${company.body.id}`, {
    ...company.body,
    memo: 'A',
  });
  assert.equal(first.status, 200);
  const stale = await call('PUT', `/api/companies/${company.body.id}`, {
    ...company.body,
    memo: 'B',
  });
  assert.equal(stale.status, 409);
  assert.ok(savedBackups(dataDir, 'companies').length >= 1);
});

test('잘못된 입력은 400과 문구를 돌려줌', async () => {
  const response = await call('POST', '/api/cases', {
    companyId: 'CO-9999',
    title: 'x',
    ownerId: 'US-01',
    nextActionAt: '2026/10/27',
  });
  assert.equal(response.status, 400);
  assert.equal(response.body.code, 'VALIDATION');
  // 형식만 맞고 달력에 없는 날짜는 거절함.
  const company = (
    await call('POST', '/api/companies', {
      name: '입력검사상사',
      category: '화주',
      ownerId: 'US-01',
    })
  ).body;
  const base = { companyId: company.id, title: '검사', ownerId: 'US-01' };
  for (const startedAt of ['2026-02-30', '2026-13-01', '2026-00-10'])
    assert.equal((await call('POST', '/api/cases', { ...base, startedAt })).status, 400);
  assert.equal(
    (await call('POST', '/api/cases', { ...base, startedAt: '2028-02-29' })).status,
    201,
  );
  // 금액·확률은 숫자나 숫자 글자만 받음. 참·거짓은 거절하고 공백은 빈 값으로 봄.
  const line = (probability: unknown, updatedAt: string) =>
    call('POST', `/api/companies/${company.id}/pipelines`, {
      business: 'Express',
      service: 'KR-JP',
      probability,
      updatedAt,
    });
  assert.equal((await line(true, company.updatedAt)).status, 400);
  const blank = await line(' ', company.updatedAt);
  assert.deepEqual([blank.status, blank.body.probability], [201, undefined]);
  // 깨진 %인코딩 주소는 서버 오류가 아니라 400임.
  const broken = await call('GET', '/api/companies/%E0%A4%A');
  assert.deepEqual([broken.status, broken.body.code], [400, 'BAD_PATH']);
  // 진행 내용 화면을 없애며 점검 기록 경로도 지웠음.
  assert.equal((await call('GET', '/api/activities')).status, 404);
});

test('주간 보고 미리보기 → 가져오기 → 생성', async () => {
  const preview = await call('POST', '/api/weekly/parse', {
    week: '2026-W44',
    rawText: 'Sales\n충돌상사: 견적 요청\n신규물류: 소개자료 송부\n---\n충돌상사: Case closed.',
  });
  assert.equal(preview.status, 201);
  const rows = preview.body.rows.map((row: any) => ({
    ...row,
    newCompanyCategory: row.companyId ? undefined : '화주',
  }));
  const imported = await call('POST', '/api/weekly/import', {
    thisWeek: '2026-W44',
    rawText: 'x',
    rows,
  });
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
    await call('PUT', `/api/cases/${item.id}/weekly-check`, {
      weeklyCheck: true,
      updatedAt: item.updatedAt,
    });
  const report = await call('GET', '/api/weekly/reports/2026-W44');
  assert.match(report.body.text, /신규물류: 소개자료 송부/);
  assert.match(report.body.text, /충돌상사: Case closed\./);
});

test('중지된 담당자의 안건도 목록은 저장 원본 담당자를 그대로 돌려줘 저장 때 덮어쓰지 않음', async () => {
  const company = (
    await call('POST', '/api/companies', {
      name: '담당자연결',
      category: '화주',
      ownerId: 'US-02',
      services: ['Express'],
    })
  ).body;
  const item = (
    await call('POST', '/api/cases', {
      companyId: company.id,
      title: '기존 안건',
      content: '원문',
      ownerId: 'US-old',
    })
  ).body;
  const view = (await call('GET', '/api/cases')).body.items.find(
    (entry: any) => entry.id === item.id,
  );
  assert.equal(view.ownerId, 'US-old');
  const saved = await call('PUT', `/api/cases/${item.id}`, { ...view, content: '수정' });
  assert.deepEqual(
    [saved.body.ownerId, saved.body.business, saved.body.createdBy],
    ['US-old', undefined, 'US-01'],
  );
});

test('견적은 버전을 쌓고, 계약을 처음 넣으면 기본 인계 항목으로 시작하며 초안만 삭제함', async () => {
  const company = await call('POST', '/api/companies', {
    name: '견적상사',
    category: '화주',
    ownerId: 'US-01',
  });
  const header = {
    companyId: company.body.id,
    business: 'Express',
    service: 'KR-US',
    ownerId: 'US-01',
    origin: 'KR',
    dest: 'US',
  };
  // 견적은 파이프라인 줄에 붙으므로 줄이 없으면 등록하지 않음.
  assert.equal((await call('POST', '/api/quotes', header)).status, 400);
  await call('POST', `/api/companies/${company.body.id}/pipelines`, {
    business: 'Express',
    service: 'KR-US',
    updatedAt: company.body.updatedAt,
  });
  const created = await call('POST', '/api/quotes', {
    ...header,
    status: 'sent',
    version: {
      sentAt: '2026-10-20',
      validUntil: '2026-11-03',
      unitPrice: 4200,
      currency: 'KRW',
      monthlyRevenue: 6300000,
      link: 'https://drive.example.com/q1',
    },
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.versions.length, 1);
  assert.equal(created.body.versions[0].version, 1);
  assert.equal(
    (await call('POST', '/api/quotes', { ...header, version: { link: 'file:///c/q.pdf' } })).status,
    400,
  );

  const v2 = await call('POST', `/api/quotes/${created.body.id}/versions`, {
    unitPrice: 4000,
    currency: 'KRW',
    note: '단가 조정',
    updatedAt: created.body.updatedAt,
  });
  assert.deepEqual(
    v2.body.versions.map((item: { version: number }) => item.version),
    [1, 2],
  );
  const stale = await call('POST', `/api/quotes/${created.body.id}/versions`, {
    updatedAt: created.body.updatedAt,
  });
  assert.equal(stale.status, 409);

  const accepted = await call('PUT', `/api/quotes/${created.body.id}`, {
    ...header,
    status: 'accepted',
    contract: { signedAt: '2026-10-24', startsAt: '2026-11-01', endsAt: '2027-10-31' },
    updatedAt: v2.body.updatedAt,
  });
  assert.equal(accepted.body.contract.signedAt, '2026-10-24');
  assert.equal(accepted.body.versions.length, 2);
  assert.equal(accepted.body.handover.length, 5);
  const checked = await call('PUT', `/api/quotes/${created.body.id}/handover`, {
    handover: [{ label: '운영팀 킥오프', done: true, doneAt: '2026-10-25' }],
    updatedAt: accepted.body.updatedAt,
  });
  assert.deepEqual(checked.body.handover, [
    { label: '운영팀 킥오프', done: true, doneAt: '2026-10-25' },
  ]);

  const refused = await call('DELETE', `/api/quotes/${created.body.id}`, {
    updatedAt: checked.body.updatedAt,
  });
  assert.equal(refused.status, 409);
  assert.equal(
    (
      await call('DELETE', `/api/companies/${company.body.id}`, {
        updatedAt: company.body.updatedAt,
      })
    ).status,
    409,
  );
  const draft = await call('POST', '/api/quotes', { ...header });
  assert.equal(
    (await call('DELETE', `/api/quotes/${draft.body.id}`, { updatedAt: draft.body.updatedAt }))
      .status,
    200,
  );
});

test('분기 수주 건수 목표는 처음 저장하면 만들고 이후 수정은 수정 기준이 같아야 함', async () => {
  assert.equal((await call('PUT', '/api/targets/2026-Q5', { wonCount: 3 })).status, 400);
  assert.equal((await call('PUT', '/api/targets/2026-Q4', { wonCount: 1.5 })).status, 400);
  const created = await call('PUT', '/api/targets/2026-Q4', { wonCount: 12 });
  assert.equal(created.status, 200);
  assert.equal(created.body.quarter, '2026-Q4');
  assert.equal(created.body.wonCount, 12);
  // 이미 있는 분기를 기준 없이 고치면 다른 사람의 먼저 저장을 덮지 않게 409로 막음.
  assert.equal((await call('PUT', '/api/targets/2026-Q4', { wonCount: 9 })).status, 409);
  const updated = await call('PUT', '/api/targets/2026-Q4', {
    wonCount: 15,
    updatedAt: created.body.updatedAt,
  });
  assert.equal(updated.body.id, created.body.id);
  assert.equal(updated.body.wonCount, 15);
  const list = await call('GET', '/api/targets');
  assert.deepEqual(
    list.body.items.map((item: { quarter: string; wonCount: number }) => [
      item.quarter,
      item.wonCount,
    ]),
    [['2026-Q4', 15]],
  );
});

test('활동 수정에서 시작일·종료일(해결일)을 보내지 않으면 저장된 날짜를 지킴', async () => {
  const company = await call('POST', '/api/companies', {
    name: '날짜보존상사',
    category: '화주',
    ownerId: 'US-01',
  });
  const created = (
    await call('POST', '/api/cases', {
      companyId: company.body.id,
      title: '계약 검토',
      ownerId: 'US-01',
      status: 'resolved',
      startedAt: '2026-09-01',
      resolvedAt: '2026-09-15',
    })
  ).body;
  const { startedAt: _s, resolvedAt: _r, ...rest } = created;
  const edited = await call('PUT', `/api/cases/${created.id}`, {
    ...rest,
    title: '계약 검토 완료',
  });
  assert.equal(edited.status, 200);
  assert.deepEqual(
    [edited.body.title, edited.body.startedAt, edited.body.resolvedAt],
    ['계약 검토 완료', '2026-09-01', '2026-09-15'],
  );
  // 저장된 시작일보다 빠른 종료일은 시작일을 보내지 않아도 거절함.
  const early = await call('PUT', `/api/cases/${created.id}`, {
    ...rest,
    nextActionAt: '2026-08-01',
    updatedAt: edited.body.updatedAt,
  });
  assert.equal(early.status, 400);
});

test('주간 보고 가져오기는 모든 행을 먼저 검사해 실패하면 새 업체·활동을 남기지 않음', async () => {
  const company = await call('POST', '/api/companies', {
    name: '가져오기검사상사',
    category: '화주',
    ownerId: 'US-01',
  });
  const other = await call('POST', '/api/companies', {
    name: '다른검사상사',
    category: '화주',
    ownerId: 'US-01',
  });
  const otherCase = (
    await call('POST', '/api/cases', {
      companyId: other.body.id,
      title: '남의 활동',
      ownerId: 'US-01',
    })
  ).body;
  const before = (await call('GET', '/api/cases')).body.items.length;
  const send = (rows: object[]) =>
    call('POST', '/api/weekly/import', { thisWeek: '2026-W44', rawText: 'x', rows });
  const fresh = {
    section: 'thisWeek',
    name: '새로운검사상사',
    summary: '첫 미팅',
    newCompanyCategory: '화주',
  };
  const empty = await send([
    fresh,
    { section: 'thisWeek', name: '가져오기검사상사', summary: ' ', companyId: company.body.id },
  ]);
  assert.equal(empty.status, 400);
  assert.match(empty.body.message, /2번째 행/);
  const wrongCase = await send([
    fresh,
    { summary: '회신', companyId: company.body.id, caseId: otherCase.id },
  ]);
  assert.equal(wrongCase.status, 400);
  assert.equal((await send([{ ...fresh, newCompanyCategory: 3 }])).status, 400);
  const names = (await call('GET', '/api/companies')).body.items.map((item: any) => item.name);
  assert.equal(names.includes('새로운검사상사'), false);
  assert.equal((await call('GET', '/api/cases')).body.items.length, before);
});

test('기사를 원문 주소로 직접 등록하면 주요 기사로 들어가고, 업체를 비우면 업체 없음 기사가 됨', async () => {
  const company = await call('POST', '/api/companies', {
    name: '주요기사상사',
    category: '화주',
    ownerId: 'US-01',
  });
  const general = await call('POST', '/api/news/articles', {
    link: 'https://dream.kotra.or.kr/news?id=1',
    title: '일본 화장품 시장 진출 전략',
    summary: '유통 구조 요약',
    publishedAt: '2026-10-01',
  });
  assert.equal(general.status, 201);
  assert.deepEqual(
    [general.body.companyId, general.body.important, general.body.manual, general.body.source],
    ['GENERAL', true, true, 'dream.kotra.or.kr'],
  );
  const own = await call('POST', '/api/news/articles', {
    link: 'https://news.example.com/2',
    title: '주요기사상사 투자 유치',
    publishedAt: '2026-10-02',
    companyId: company.body.id,
  });
  assert.equal(own.body.companyName, '주요기사상사');
  // 주요 기사로 표시를 끄고 등록하면 일반 기사임.
  const plain = await call('POST', '/api/news/articles', {
    link: 'https://news.example.com/3',
    title: '주요기사상사 일반 기사',
    publishedAt: '2026-10-03',
    companyId: company.body.id,
    important: false,
  });
  assert.deepEqual([plain.body.important, plain.body.manual], [undefined, true]);
  const duplicate = await call('POST', '/api/news/articles', {
    link: 'https://dream.kotra.or.kr/news?id=1',
    title: '같은 기사',
    publishedAt: '2026-10-01',
  });
  assert.deepEqual([duplicate.status, duplicate.body.code], [409, 'DUPLICATE']);
  assert.equal(
    (
      await call('POST', '/api/news/articles', {
        link: 'ftp://x/1',
        title: 'x',
        publishedAt: '2026-10-01',
      })
    ).status,
    400,
  );

  const list = (await call('GET', '/api/news')).body.items;
  const row = list.find((item: any) => item.id === general.body.id);
  assert.deepEqual([row.companyId, row.companyName, row.important], ['GENERAL', '', true]);

  const off = await call('PUT', `/api/news/GENERAL/articles/${general.body.id}/important`, {
    important: false,
  });
  assert.equal(off.body.important, undefined);
  assert.equal(
    (await call('PUT', `/api/news/GENERAL/articles/none/important`, { important: true })).status,
    404,
  );
  // 원문 불러오기는 내부망·로컬 주소를 대신 받지 않음.
  const local = await call('POST', '/api/news/preview', {
    link: 'http://127.0.0.1:5187/api/health',
  });
  assert.equal(local.status, 400);
});
