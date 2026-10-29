import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { QuoteView } from '../src/entities/crm/quotes';
import { QuoteDetail } from '../src/pages/quotes/QuoteDetail';

const quote: QuoteView = {
  id: 'QT-1',
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
  createdBy: 'US-1',
  companyId: 'CO-1',
  companyName: '가상사',
  business: 'Express',
  service: 'KR-US',
  ownerId: 'US-1',
  origin: 'KR',
  dest: 'US',
  status: 'negotiating',
  startAt: '2026-11-10',
  versions: [
    { version: 1, sentAt: '2026-10-01', currency: 'KRW', unitPrice: 4200, note: '최초 제안' },
    {
      version: 2,
      sentAt: '2026-10-10',
      validUntil: '2026-10-20',
      currency: 'KRW',
      unitPrice: 4000,
      link: 'https://drive.example.com/v2',
    },
  ],
  contract: { signedAt: '2026-10-24', renewAt: '2026-12-01' },
  handover: [{ label: '운영팀 킥오프' }, { label: 'WMS 셀러 코드 발급', done: true }],
};

// 오늘을 2026-10-27(한국 시각)로 고정함. 현재 버전 유효기간(10/20)이 지나 '만료'로 보임.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-27T09:00:00+09:00'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const handlers = {
    onNotice: vi.fn(),
    onDirtyChange: vi.fn(),
    onOpenLine: vi.fn(),
    onNewVersion: vi.fn(),
    onDeleted: vi.fn(),
  };
  render(
    <QueryClientProvider client={client}>
      <QuoteDetail quote={quote} {...handlers} />
    </QueryClientProvider>,
  );
  return handlers;
}

test('유효기간이 지난 협상 중 견적은 만료로 보이고 버전 이력은 최신이 위에 링크와 함께 나옴', () => {
  show();
  expect(screen.getByText('만료')).toBeInTheDocument();
  const history = screen.getByRole('heading', { name: '버전 이력' }).parentElement!;
  const items = within(history).getAllByRole('listitem');
  expect(items[0]).toHaveTextContent('v2');
  expect(within(items[0]).getByRole('link', { name: '견적서 열기' })).toHaveAttribute(
    'href',
    'https://drive.example.com/v2',
  );
  expect(items[1]).toHaveTextContent('최초 제안');
});

test('인계 항목을 체크하면 완료일과 함께 수정 기준을 보내 바로 저장함', async () => {
  const requests: { path: string; body: { handover: unknown; updatedAt: string } }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    requests.push({ path: String(input), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(quote), { headers: { 'content-type': 'application/json' } });
  });
  show();
  fireEvent.click(screen.getByRole('tab', { name: /인계 체크리스트 1\/2/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: '운영팀 킥오프' }));
  await waitFor(() => expect(requests).toHaveLength(1));
  expect(requests[0]).toEqual({
    path: '/api/quotes/QT-1/handover',
    body: {
      handover: [
        { label: '운영팀 킥오프', done: true, doneAt: '2026-10-27' },
        { label: 'WMS 셀러 코드 발급', done: true },
      ],
      updatedAt: quote.updatedAt,
    },
  });
});

test('계약 탭은 갱신일까지 남은 날을 D-n으로 보여줌', () => {
  show();
  fireEvent.click(screen.getByRole('tab', { name: '계약' }));
  expect(screen.getByDisplayValue('2026-12-01 (D-35)')).toBeInTheDocument();
});
