import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { Case } from '../src/entities/crm/model';
import { CaseForm } from '../src/features/activities/CaseForm';

const item = {
  id: 'CS-1',
  createdAt: '2026-10-20T00:00:00Z',
  updatedAt: '2026-10-20T00:00:00Z',
  createdBy: 'US-01',
  companyId: 'CO-1',
  title: '대체 어카운트 제안',
  status: 'open',
  ownerId: 'US-01',
  startedAt: '2026-10-20',
} as Case;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.restoreAllMocks());

test('보기로 연 활동은 칸이 잠기고 수정을 눌러야 입력하며, 저장하면 다시 보기로 돌아감', async () => {
  const puts: unknown[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
    if (init?.method === 'PUT') {
      puts.push(JSON.parse(String(init.body)));
      return json(200, { ...item, title: '새 제목', updatedAt: '2026-10-21T00:00:00Z' });
    }
    return json(200, {
      updatedAt: '',
      users: [{ id: 'US-01', name: '김영업', active: true }],
      options: { category: [], serviceType: [], route: [], activityType: [], source: [] },
    });
  });
  const onDone = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CaseForm
        companyId="CO-1"
        item={item}
        viewFirst
        onDone={onDone}
        onNotice={vi.fn()}
        onDirtyChange={vi.fn()}
      />
    </QueryClientProvider>,
  );

  const title = screen.getByRole('textbox', { name: '제목' });
  expect(title).toBeDisabled();
  expect(screen.queryByRole('button', { name: '저장' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: '수정' }));
  expect(title).toBeEnabled();
  fireEvent.change(title, { target: { value: '새 제목' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));

  await waitFor(() => expect(screen.getByRole('button', { name: '수정' })).toBeInTheDocument());
  expect(puts).toHaveLength(1);
  expect(puts[0]).toMatchObject({ title: '새 제목', updatedAt: item.updatedAt });
  expect(onDone).not.toHaveBeenCalled();

  // 취소하면 입력을 버리고 보기로 돌아감(선택은 그대로).
  fireEvent.click(screen.getByRole('button', { name: '수정' }));
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(screen.getByRole('textbox', { name: '제목' })).toBeDisabled();
  expect(onDone).not.toHaveBeenCalled();
});
