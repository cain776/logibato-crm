import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { weekMonday } from './dates.ts';
import { type Case, type Company } from './domain.ts';
import { cases, companies, selectionDefaults, settings, weeklyReports } from './db.ts';
import { progressText, runMigrations, type LegacyCase } from './migrate.ts';
import { recordActivities } from './routes-weekly.ts';
import { parseReport } from './weekly-report.ts';
import { dataRoot } from './store.ts';

/**
 * 초기 자료를 만듦. 2026-10-26 사용자 제공 영업 주간 보고(W43·W44)의 18개 업체·안건을 등록한 뒤
 * 같은 원문을 실제 가져오기 파서로 안건 진행 내용으로 변환함. data/가 이미 있으면 거절함.
 * 안건은 예전 형태(안건마다 단계·확률)로 넣고 서버 시작 때와 같은 변환(migrate.ts)으로 고객화 값을 업체로 옮김.
 */

const USER = 'US-01';
type CompanySeed = Partial<Company> & { name: string; category: string };
type CaseSeed = Partial<LegacyCase> & { title: string };

const seeds: [CompanySeed, CaseSeed[]][] = [
  [
    { name: '이공이공', category: '화주', country: 'KR', services: ['3PL 운영'] },
    [
      {
        title: '3PL 운영 계약',
        serviceType: '3PL 운영',
        stage: 'negotiation',
        probability: 100,
        priority: 'high',
        expectedStartAt: '2026-11-16',
      },
    ],
  ],
  [
    {
      name: '아이리스브라이트',
      category: '화주',
      country: 'KR',
      services: ['3PL 운영'],
      memo: 'LOCAD 운영계약 확보',
    },
    [{ title: 'LOCAD 기반 3PL 운영 제안', serviceType: '3PL 운영', stage: 'proposal' }],
  ],
  [
    {
      name: 'JDTC',
      category: '화주',
      services: ['크로스보더 배송'],
      competitors: ['EXMATE'],
      memo: 'MELI 소개를 통해 관계 유지',
    },
    [
      {
        title: '틱톡샵 일본 크로스보더 배송 견적',
        serviceType: '크로스보더 배송',
        route: 'KR→JP',
        stage: 'proposal',
      },
    ],
  ],
  [
    { name: 'JCL', category: '화주', country: 'KR', services: ['단기 3PL'] },
    [
      {
        title: '러쉬코리아 할인행사 단기 3PL(3개월)',
        serviceType: '단기 3PL',
        stage: 'negotiation',
      },
    ],
  ],
  [
    { name: '다이소', category: '화주', country: 'KR', services: ['입찰'] },
    [{ title: '중-한 운송 입찰', serviceType: '입찰', route: 'CN→KR', stage: 'contact' }],
  ],
  [
    {
      name: 'OliveYoung',
      aliases: ['올리브영'],
      category: '화주',
      country: 'KR',
      services: ['통관'],
    },
    [
      {
        title: 'KR-CN BC9610 통관',
        serviceType: '통관',
        route: 'KR→CN',
        stage: 'proposal',
        priority: 'high',
      },
    ],
  ],
  [
    {
      name: 'LX Pantos',
      aliases: ['LX판토스'],
      category: '파트너',
      country: 'KR',
      services: ['항공 부킹'],
      contacts: [
        { name: '전한범', title: '책임', primary: true },
        { name: '이민주', title: '책임' },
      ],
    },
    [
      {
        title: 'SNA 스페이스 1톤/KG',
        serviceType: '항공 부킹',
        stage: 'negotiation',
        contactNames: ['전한범', '이민주'],
      },
    ],
  ],
  [
    { name: 'ECMS', category: '파트너', services: ['특송'] },
    [
      {
        title: '한국발 FedEx IP 견적 (올리브영 2B 입고화물)',
        serviceType: '특송',
        stage: 'proposal',
      },
    ],
  ],
  [
    {
      name: 'Rakuten',
      aliases: ['라쿠텐'],
      category: '플랫폼',
      country: 'JP',
      services: ['플랫폼 제휴'],
    },
    [{ title: '라쿠텐 입점 화주 대상 견적', serviceType: '플랫폼 제휴', stage: 'contact' }],
  ],
  [
    {
      name: '닷대시닷',
      aliases: ['LLOUD'],
      category: '화주',
      status: 'operating',
      country: 'KR',
      services: ['3PL 운영'],
    },
    [
      { title: '10월 CS 케이스·청구', kind: 'issue', issueType: 'CS', stage: 'inProgress' },
      {
        title: 'B2B/B2C/FC 운영',
        serviceType: '3PL 운영',
        stage: 'closed',
        closeOutcome: 'won',
        closedAt: '2026-10-26',
      },
    ],
  ],
  [
    { name: '프롬투데이', category: '화주', country: 'KR', services: ['해상 B2B', 'FBA/FBM 연동'] },
    [
      { title: '한일 해상 해외발송', serviceType: '해상 B2B', route: 'KR→JP', stage: 'contact' },
      { title: '아마존 FBA/FBM 연동', serviceType: 'FBA/FBM 연동', stage: 'negotiation' },
    ],
  ],
  [
    { name: 'Constant', category: '화주', services: ['FBA/FBM 연동'] },
    [
      {
        title: 'FBM 운영 계약',
        serviceType: 'FBA/FBM 연동',
        stage: 'negotiation',
        probability: 100,
      },
    ],
  ],
  [
    {
      name: 'SNE Biz',
      aliases: ['SNE'],
      category: '화주',
      status: 'operating',
      country: 'CN',
      services: ['해상 B2B'],
    },
    [
      {
        title: '중국발 물량 (GSQ·UD·YALE·NK)',
        serviceType: '해상 B2B',
        route: 'CN→KR',
        stage: 'closed',
        closeOutcome: 'won',
        closedAt: '2026-10-26',
      },
    ],
  ],
  [
    {
      name: '징동닷컴',
      aliases: ['JD.com', '징동'],
      category: '플랫폼',
      country: 'CN',
      services: ['플랫폼 제휴'],
    },
    [
      {
        title: '징동닷컴 제휴',
        serviceType: '플랫폼 제휴',
        stage: 'contact',
        nextAction: '지사장 미팅',
        nextActionAt: '2026-10-29',
      },
    ],
  ],
  [
    {
      name: 'JD Japan',
      category: '플랫폼',
      country: 'JP',
      services: ['해상 B2B'],
      contacts: [{ name: 'lewis', primary: true }],
    },
    [
      {
        title: '한국발 홍콩 해상 견적',
        serviceType: '해상 B2B',
        route: 'KR→HK',
        stage: 'proposal',
        contactNames: ['lewis'],
      },
    ],
  ],
  [
    { name: '라임트리', category: '화주', country: 'KR', services: ['해상 B2B'] },
    [
      {
        title: '인천발 상해/닝보 B2B 해상',
        serviceType: '해상 B2B',
        route: '인천→상해/닝보',
        stage: 'proposal',
        nextAction: '대면 미팅 유도',
      },
    ],
  ],
  [
    {
      name: '네이버/카카오 신규 채널',
      aliases: ['기타(네이버/카카오)', '네이버/카카오'],
      category: '내부 과제',
    },
    [{ title: '신규 유입 채널·홈페이지 UI', serviceType: '기타', stage: 'contact' }],
  ],
  [
    {
      name: '대만 항공 부킹',
      aliases: ['대만항공부킹'],
      category: '내부 과제',
      referrer: 'ICS',
      services: ['항공 부킹'],
    },
    [
      {
        title: 'ICS 대만향 서비스 내재화 항공 부킹',
        serviceType: '항공 부킹',
        route: 'KR→TW',
        stage: 'contact',
      },
    ],
  ],
];

const closedCompanies = ['아이리스브라이트', 'JCL', '다이소'];

async function main() {
  const force = process.argv.includes('--force');
  if (!force && (await stat(path.join(dataRoot, 'companies.json')).catch(() => undefined)))
    throw new Error(`이미 자료가 있음: ${dataRoot}. 덮어쓰려면 --force를 사용함.`);

  await settings.replace(
    {
      users: [{ id: USER, name: 'Cain Kim', email: 'cain.kim@logibato.com', active: true }],
    },
    (await settings.read()).updatedAt,
  );
  const companyIds = new Map<string, string>();
  await companies.transact((draft) => {
    for (const [company] of seeds) {
      const item = draft.insert(
        {
          aliases: [],
          services: [],
          status: 'active',
          ownerId: USER,
          competitors: [],
          contacts: [],
          ...company,
        },
        USER,
      );
      companyIds.set(company.name, item.id);
    }
  });
  // 주간 보고에서 'Case closed'로 끝난 세 업체는 실주로 마감한 상태로 넣음.
  await cases.transact((draft) => {
    for (const [company, items] of seeds)
      for (const item of items) {
        const closed = closedCompanies.includes(company.name);
        draft.insert(
          {
            kind: 'sales',
            stage: 'lead',
            priority: 'medium',
            ownerId: USER,
            contactNames: [],
            companyId: companyIds.get(company.name)!,
            ...item,
            ...(closed ? { stage: 'closed', closeOutcome: 'lost', closedAt: '2026-10-26' } : {}),
          } as unknown as Case,
          USER,
        );
      }
  });
  await runMigrations();

  const rawText = await readFile(
    path.join(import.meta.dirname, '..', 'seed', 'weekly-2026-W44.txt'),
    'utf8',
  );
  const parsed = parseReport(rawText, {
    companies: await companies.all(),
    cases: await cases.all(),
    activities: [],
    activityTypes: selectionDefaults.activityType,
    reference: '2026-10-26',
  });
  const unmatched = parsed.rows.filter((row) => !row.companyId);
  if (unmatched.length)
    throw new Error(`업체 매칭 실패: ${unmatched.map((row) => row.name).join(', ')}`);
  const report = await weeklyReports.transact((draft) =>
    draft.insert(
      {
        week: parsed.thisWeek,
        department: parsed.department,
        rawText,
        activityIds: [],
        status: 'confirmed',
      },
      USER,
    ),
  );
  // 열린 안건이 없는(마감된) 업체의 줄은 그 업체의 안건에 붙임.
  const allCases = await cases.all();
  const saved = await recordActivities(
    parsed.rows.map((row) => ({
      companyId: row.companyId!,
      caseId: row.caseId ?? allCases.find((item) => item.companyId === row.companyId)?.id,
      occurredAt: weekMonday(row.section === 'lastWeek' ? parsed.lastWeek : parsed.thisWeek)!,
      type: row.type,
      summary: row.summary,
      section: row.section,
      sourceReportId: report.id,
    })),
    USER,
  );
  await weeklyReports.transact((draft) =>
    draft.update(report.id, { activityIds: saved.map((item) => item.id) }),
  );
  // 안건은 한 장으로 관리하므로 보고 줄을 안건 내용으로도 남김(최신이 위).
  await cases.transact((draft) => {
    for (const item of draft.items) {
      const content = progressText(saved.filter((entry) => entry.caseId === item.id));
      if (content) draft.update(item.id, { content });
    }
  });
  await companies.transact((draft) => {
    for (const name of closedCompanies) draft.update(companyIds.get(name)!, { status: 'closed' });
  });
  console.log(
    `초기 자료 생성 완료: 업체 ${seeds.length}개, 주간 보고 줄 ${saved.length}건 (${parsed.lastWeek}·${parsed.thisWeek}) → ${dataRoot}`,
  );
}

await main();
