import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import type { CaseView, CompanyView, Settings } from '../src/entities/crm/model';
import { DashboardPage } from '../src/pages/dashboard/DashboardPage';

const base = {
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
  createdBy: 'US-1',
  ownerId: 'US-1',
  companyId: 'CO-1',
  companyName: '가상사',
  business: 'Express',
  status: 'open' as const,
};
const cases: CaseView[] = [
  {
    ...base,
    id: 'CS-1',
    title: '지난 연락',
    nextAction: '견적 회신 확인',
    nextContactAt: '2026-10-23',
  },
  {
    ...base,
    id: 'CS-2',
    title: '오늘 연락',
    type: '통화',
    nextAction: '부보 확인',
    nextContactAt: '2026-10-27',
  },
  {
    ...base,
    id: 'CS-3',
    title: '내일 연락',
    nextAction: '청구서 발송',
    nextContactAt: '2026-10-28',
  },
  {
    ...base,
    id: 'CS-4',
    title: '끝낸 할 일',
    nextAction: '방문',
    nextContactAt: '2026-10-27',
    nextActionDone: true,
  },
];
const companies = [
  {
    ...base,
    id: 'CO-1',
    name: '가상사',
    aliases: [],
    category: '화주',
    services: ['Express'],
    status: 'active',
    competitors: [],
    contacts: [],
    openCaseCount: 3,
    businessPipelines: [
      {
        business: 'Express',
        stage: 'proposal',
        openedAt: '2026-09-01',
        lastUpdatedAt: '2026-10-01',
        openCaseCount: 3,
        expectedStartAt: '2026-11-10',
        expectedRevenue: 3000000,
        revenueCurrency: 'KRW',
      },
    ],
  },
] as unknown as CompanyView[];
const quotes = [
  {
    ...base,
    id: 'QT-1',
    business: 'Express',
    service: 'KR-US',
    status: 'negotiating',
    startAt: '2026-11-10',
    handover: [],
    versions: [{ version: 2, currency: 'KRW', monthlyRevenue: 3000000, validUntil: '2026-11-20' }],
  },
  {
    ...base,
    id: 'QT-2',
    companyName: '만료상사',
    business: 'Express',
    status: 'sent',
    startAt: '2026-11-05',
    handover: [],
    versions: [{ version: 1, currency: 'KRW', validUntil: '2026-10-20' }],
  },
];
const settings: Settings = {
  updatedAt: base.updatedAt,
  users: [{ id: 'US-1', name: '담당자', active: true }],
  options: {
    category: [],
    serviceType: [],
    route: [],
    activityType: [],

    source: [],
  },
};

beforeAll(() => {
  // jsdom에서는 네이티브 dialog의 표시·닫기만 대체함.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

// 오늘을 2026-10-27(화, 한국 시각)로 고정함.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-27T09:00:00+09:00'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function show() {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(['crm', 'cases'], { items: cases });
  client.setQueryData(['crm', 'companies'], { items: companies });
  client.setQueryData(['crm', 'settings'], settings);
  client.setQueryData(['crm', 'quotes'], { items: quotes });
  const handlers = {
    onOpenCase: vi.fn(),
    onOpenLine: vi.fn(),
    onOpenActivities: vi.fn(),
    onOpenQuotes: vi.fn(),
  };
  render(
    <QueryClientProvider client={client}>
      <DashboardPage {...handlers} />
    </QueryClientProvider>,
  );
  return handlers;
}

test('처음 들어오면 오늘 할 일 팝업을 지난 기한·오늘 연락으로 띄움', async () => {
  const { onOpenActivities } = show();
  const popup = await screen.findByRole('dialog');
  expect(within(popup).getByText(/오늘 후속 연락 1건, 기한이 지난 연락 1건/)).toBeInTheDocument();
  fireEvent.click(within(popup).getByRole('button', { name: '활동·일정으로 이동' }));
  expect(onOpenActivities).toHaveBeenCalledWith('schedule');
});

test('후속 연락을 날짜로 묶고, 장기 미접촉·계약 예정 줄을 보여주며 완료 체크는 완료만 보냄', async () => {
  const requests: { path: string; body: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input);
    if (init?.method === 'PUT') {
      requests.push({ path, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ ...cases[1], nextActionDone: true }), {
        headers: { 'content-type': 'application/json' },
      });
    }
    const data =
      path === '/api/cases'
        ? { items: cases }
        : path === '/api/companies'
          ? { items: companies }
          : path === '/api/quotes'
            ? { items: quotes }
            : settings;
    return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
  });
  const { onOpenQuotes } = show();
  const follow = screen.getByRole('region', { name: '후속 연락' });
  expect(within(follow).getByRole('region', { name: '지난 기한' })).toHaveTextContent('D+4');
  expect(within(follow).getByRole('region', { name: '오늘' })).toHaveTextContent('부보 확인');
  expect(within(follow).getByRole('region', { name: '내일' })).toHaveTextContent('청구서 발송');
  expect(within(follow).queryByText('방문')).not.toBeInTheDocument();

  const stale = screen.getByRole('region', { name: '장기 미접촉 업체' });
  expect(within(stale).getByText('26일 전')).toBeInTheDocument();
  const upcoming = screen.getByRole('region', { name: '계약 예정 건' });
  // 협상 중 견적만 들어가고 유효기간이 지난(만료) 견적은 빠짐.
  expect(within(upcoming).getByText('11/10 개시')).toBeInTheDocument();
  expect(within(upcoming).getByText('3,000,000 KRW')).toBeInTheDocument();
  expect(within(upcoming).queryByText('만료상사')).not.toBeInTheDocument();
  fireEvent.click(within(upcoming).getByRole('button'));
  expect(onOpenQuotes).toHaveBeenCalled();

  fireEvent.click(screen.getByRole('checkbox', { name: "'부보 확인' 완료" }));
  await waitFor(() => expect(requests).toHaveLength(1));
  expect(requests[0]).toEqual({
    path: '/api/cases/CS-2/next-action',
    body: { done: true, updatedAt: base.updatedAt },
  });
});
