import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { CompanyView } from '../src/entities/crm/model';
import { CompanyPanel } from '../src/pages/companies/CompanyPanel';

const company = (updatedAt: string, memo: string): CompanyView =>
  ({
    id: 'CO-1',
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt,
    createdBy: 'US-01',
    name: '충돌상사',
    aliases: [],
    category: '화주',
    services: [],
    status: 'active',
    ownerId: 'US-01',
    competitors: [],
    contacts: [],
    memo,
    openCaseCount: 0,
  }) as CompanyView;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.restoreAllMocks());

test('업체 수정이 409로 거절되면 최신 내용을 불러와 다시 수정을 시작할 수 있음', async () => {
  let current = company('2026-10-01T00:00:00Z', '처음 메모');
  const puts: string[] = [];
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input);
    if (path === '/api/settings')
      return json(200, {
        updatedAt: '',
        users: [{ id: 'US-01', name: '김영업', active: true }],
        options: { category: ['화주'], serviceType: [], route: [], activityType: [], source: [] },
      });
    if (init?.method === 'PUT') {
      puts.push(JSON.parse(String(init.body)).updatedAt);
      // 다른 사람이 먼저 메모를 바꿔 둠.
      current = company('2026-10-02T00:00:00Z', '다른 사람 메모');
      return json(409, { code: 'CONFLICT', message: '다른 사용자가 먼저 변경했습니다.' });
    }
    return json(200, { company: current, cases: [] });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CompanyPanel companyId="CO-1" onNotice={vi.fn()} onDirtyChange={vi.fn()} />
    </QueryClientProvider>,
  );

  fireEvent.click(await screen.findByRole('button', { name: '수정' }));
  fireEvent.change(screen.getByDisplayValue('처음 메모'), { target: { value: '내 메모' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  expect(await screen.findByText(/다른 사용자가 먼저 변경했습니다/)).toBeInTheDocument();
  const reload = await screen.findByRole('button', { name: '최신 내용 불러오기' });
  fireEvent.click(reload);

  await waitFor(() =>
    expect(screen.queryByRole('button', { name: '최신 내용 불러오기' })).not.toBeInTheDocument(),
  );
  expect(screen.getByDisplayValue('다른 사람 메모')).toBeInTheDocument();
  expect(puts).toEqual(['2026-10-01T00:00:00Z']);
});
