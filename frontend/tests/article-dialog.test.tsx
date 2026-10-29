import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import { ArticleDialog } from '../src/features/news/ArticleDialog';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
afterEach(() => vi.restoreAllMocks());

test('원문 주소로 제목·요약·일자를 불러와 업체 없이 주요 기사로 등록함', async () => {
  const bodies: Record<string, unknown>[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const body = JSON.parse(String(init?.body));
    bodies.push(body);
    return String(input) === '/api/news/preview'
      ? json(201, {
          link: 'https://dream.kotra.or.kr/news?id=1',
          title: '일본 화장품 시장 진출 전략',
          summary: '유통 구조 요약',
          source: 'dream.kotra.or.kr',
          publishedAt: '2026-10-01',
        })
      : json(201, { ...body, id: 'a1', companyId: 'GENERAL', companyName: '', important: true });
  });
  const onSaved = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ArticleDialog
        companyOptions={[{ value: 'CO-1', label: '리필드' }]}
        onClose={vi.fn()}
        onSaved={onSaved}
      />
    </QueryClientProvider>,
  );

  fireEvent.change(screen.getByRole('textbox', { name: '원문 주소' }), {
    target: { value: 'https://dream.kotra.or.kr/news?id=1' },
  });
  fireEvent.click(screen.getByRole('button', { name: '불러오기' }));
  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: /기사제목/ })).toHaveValue(
      '일본 화장품 시장 진출 전략',
    ),
  );
  expect(screen.getByDisplayValue('2026-10-01')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: '등록' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(bodies[1]).toEqual({
    link: 'https://dream.kotra.or.kr/news?id=1',
    title: '일본 화장품 시장 진출 전략',
    summary: '유통 구조 요약',
    source: 'dream.kotra.or.kr',
    publishedAt: '2026-10-01',
    important: true,
  });
});
