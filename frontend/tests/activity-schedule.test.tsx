import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CaseView, Settings } from '../src/entities/crm/model';
import { ActivitySchedule } from '../src/pages/activities/ActivitySchedule';

const base = {
  createdAt: '2026-10-26T00:00:00Z',
  updatedAt: '2026-10-26T00:00:00Z',
  createdBy: 'US-1',
  ownerId: 'US-1',
  companyId: 'CO-1',
  companyName: '가상사',
  status: 'open' as const,
};
const cases: CaseView[] = [
  {
    ...base,
    id: 'CS-1',
    title: '견적 회신',
    type: '통화',
    nextAction: '회신 전화',
    nextContactAt: '2026-10-28',
  },
  {
    ...base,
    id: 'CS-2',
    title: '지난 할 일',
    nextAction: '자료 송부',
    nextContactAt: '2026-10-26',
  },
  {
    ...base,
    id: 'CS-3',
    title: '끝낸 할 일',
    nextAction: '방문',
    nextContactAt: '2026-10-29',
    nextActionDone: true,
  },
  {
    ...base,
    id: 'CS-4',
    title: '종료 활동',
    status: 'resolved',
    nextAction: '정리',
    nextContactAt: '2026-10-29',
  },
  { ...base, id: 'CS-5', title: '날짜 없는 할 일', nextAction: '연락' },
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

// 오늘을 2026-10-27(화, 한국 시각)로 고정해 지난 기한·이번 주 칸이 항상 같게 함.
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
  client.setQueryData(['crm', 'settings'], settings);
  client.setQueryData(['crm', 'companies'], { items: [] });
  const onOpen = vi.fn();
  const onNotice = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <ActivitySchedule onOpenCase={onOpen} onNotice={onNotice} />
    </QueryClientProvider>,
  );
  return { onOpen, onNotice };
}

test('끝내지 않은 할 일을 다음 연락일 칸에 놓고(활동이 종료돼도 남은 할 일 포함) 지난 기한·날짜 미정을 따로 보여줌', () => {
  show();
  expect(screen.getByText('2026-W44 (10/26~11/1)')).toBeInTheDocument();
  const overdue = screen.getByRole('status');
  expect(within(overdue).getByText('지난 기한 1건')).toBeInTheDocument();
  expect(within(overdue).getByText('가상사 · 자료 송부')).toBeInTheDocument();
  expect(screen.getByTitle('가상사 · 회신 전화')).toBeInTheDocument();
  expect(screen.queryByTitle('가상사 · 방문')).not.toBeInTheDocument();
  // 활동은 종료했지만 다음 할 일(정리)을 끝내지 않았으므로 업무 일정에 보임.
  expect(screen.getByTitle('가상사 · 정리')).toBeInTheDocument();
  expect(screen.getByText('날짜 미정 1건')).toBeInTheDocument();
});

test('카드를 다른 날로 끌면 다음 연락일만 수정 기준과 함께 보냄', async () => {
  const requests: { path: string; body: Record<string, unknown> }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input);
    if (init?.method === 'PUT') {
      const body = JSON.parse(String(init.body));
      requests.push({ path, body });
      return new Response(JSON.stringify({ ...cases[0], ...body }), {
        headers: { 'content-type': 'application/json' },
      });
    }
    const data = path === '/api/cases' ? { items: cases } : settings;
    return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
  });
  const { onNotice } = show();
  const card = screen.getByTitle('가상사 · 회신 전화');
  const target = screen.getAllByText('30')[0].closest('.crm-schedule-day')!;
  const data = new Map<string, string>();
  const dataTransfer = {
    setData: (key: string, value: string) => data.set(key, value),
    getData: (key: string) => data.get(key) ?? '',
  };
  fireEvent(card, Object.assign(createEvent.dragStart(card), { dataTransfer }));
  fireEvent(target, Object.assign(createEvent.drop(target), { dataTransfer }));
  await waitFor(() => expect(requests).toHaveLength(1));
  expect(requests[0]).toEqual({
    path: '/api/cases/CS-1/next-action',
    body: { nextContactAt: '2026-10-30', updatedAt: base.updatedAt },
  });
  await waitFor(() =>
    expect(onNotice).toHaveBeenCalledWith("'견적 회신' 다음 연락일을 10/30로 옮겼습니다."),
  );
});

test('지난 업무 보기를 켜면 활동(시작일)과 완료한 할 일(다음 연락일)을 회색으로 더 보여줌', () => {
  show();
  expect(screen.queryByTitle('가상사 · 방문')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '지난 업무 보기' }));
  expect(screen.getByRole('button', { name: '지난 업무 보기' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const done = screen.getByTitle('가상사 · 방문');
  expect(done).toHaveClass('is-past');
  expect(done).not.toHaveAttribute('draggable');
  expect(within(done).getByText('완료')).toBeInTheDocument();
});

test('카드를 누르면 메뉴를 옮기지 않고 옆 창에 그 활동을 열고, 파이프라인에서 보기로만 이동함', () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  const { onOpen } = show();
  fireEvent.click(screen.getByTitle('가상사 · 회신 전화'));
  expect(onOpen).not.toHaveBeenCalled();
  const drawer = screen.getByRole('dialog', { name: '가상사' });
  expect(within(drawer).getByText(/2026-10-28 · 회신 전화 · 담당자/)).toBeInTheDocument();
  expect(within(drawer).getByRole('textbox', { name: '제목' })).toHaveValue('견적 회신');
  expect(within(drawer).getByRole('textbox', { name: '제목' })).toBeDisabled();
  fireEvent.click(within(drawer).getByRole('button', { name: '파이프라인에서 보기' }));
  expect(onOpen).toHaveBeenCalledWith('CO-1', 'CS-1');
});
