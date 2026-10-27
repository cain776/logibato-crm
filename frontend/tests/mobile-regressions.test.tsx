import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CaseView, CompanyView, Settings } from '../src/entities/crm/model';
import { CompaniesPage } from '../src/pages/crm/CompaniesPage';
import { PipelinePage } from '../src/pages/crm/PipelinePage';
import { WeeklyPage } from '../src/pages/crm/WeeklyPage';

const base = {
  createdAt: '2026-10-26T00:00:00Z',
  updatedAt: '2026-10-26T00:00:00Z',
  createdBy: 'US-1',
  ownerId: 'US-1',
};
const company: CompanyView = {
  ...base,
  id: 'CO-1',
  name: '가상사',
  aliases: [],
  category: '화주',
  services: ['Express', 'Fulfillment'],
  status: 'active',
  competitors: [],
  contacts: [],
  openCaseCount: 3,
  businessPipelines: [
    { business: 'Express', stage: 'contact', openCaseCount: 2 },
    { business: 'Fulfillment', stage: 'proposal', openCaseCount: 1 },
  ],
};
const item: CaseView = {
  ...base,
  id: 'CS-1',
  companyId: company.id,
  companyName: company.name,
  business: 'Express',
  title: '기존 안건',
  status: 'open',
  startedAt: '2026-10-26',
  nextActionAt: '2026-10-27',
};
const settings: Settings = {
  updatedAt: base.updatedAt,
  users: [{ id: 'US-1', name: '담당자', active: true }],
  options: {
    category: ['화주'],
    serviceType: ['Express', 'Fulfillment'],
    route: [],
    activityType: [],
    documentType: [],
    source: [],
  },
};

beforeEach(() => {
  vi.spyOn(window, 'matchMedia').mockImplementation((media) => ({
    matches: media === '(max-width: 600px)',
    media,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
});
afterEach(() => vi.restoreAllMocks());

function showPage(page: ReactNode, cases = [item]) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(['crm', 'companies'], { items: [company] });
  client.setQueryData(['crm', 'company', company.id], { company, cases, documents: [] });
  client.setQueryData(['crm', 'cases'], { items: cases });
  client.setQueryData(['crm', 'settings'], settings);
  render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

test.each(['업체', '안건'] as const)(
  '모바일 %s 편집을 숨기는 검색은 취소 시 초안을 유지하고 승인 시 한 번만 버림',
  async (kind) => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    function Harness() {
      const [selected, setSelected] = useState<{
        id?: string;
        caseId?: string;
        business?: string;
        service?: string;
      }>({ id: company.id, caseId: item.id, business: 'Express' });
      return kind === '업체' ? (
        <CompaniesPage
          selectedId={selected.id}
          onSelect={(id) => setSelected({ id })}
          onOpenPipeline={() => {}}
        />
      ) : (
        <PipelinePage
          selectedId={selected.id}
          caseId={selected.caseId}
          business={selected.business}
          service={selected.service}
          onSelect={(id, caseId, business, service) =>
            setSelected({ id, caseId, business, service })
          }
          onOpenCompany={() => {}}
        />
      );
    }
    showPage(<Harness />);
    if (kind === '업체') fireEvent.click(await screen.findByRole('button', { name: '수정' }));
    const field = kind === '업체' ? '업체명' : '안건명';
    const search = screen.getByRole('searchbox');
    fireEvent.change(await screen.findByRole('textbox', { name: field }), {
      target: { value: '저장 전 초안' },
    });

    // 선택 카드가 남는 검색은 초안을 유지하고 확인을 띄우지 않음.
    fireEvent.change(search, { target: { value: '가' } });
    expect(screen.getByRole('textbox', { name: field })).toHaveValue('저장 전 초안');
    expect(confirm).not.toHaveBeenCalled();

    fireEvent.change(search, { target: { value: '없는 업체' } });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(search).toHaveValue('가');
    expect(screen.getByRole('textbox', { name: field })).toHaveValue('저장 전 초안');

    confirm.mockReturnValue(true);
    fireEvent.change(search, { target: { value: '없는 업체' } });
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(search).toHaveValue('없는 업체');
    expect(screen.queryByRole('textbox', { name: field })).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: '없는 업체 추가 검색' } });
    expect(confirm).toHaveBeenCalledTimes(2);

    // 승인한 초안은 검색을 지우고 같은 카드를 다시 열어도 되살아나지 않음.
    fireEvent.change(search, { target: { value: '' } });
    fireEvent.click(
      screen.getByRole('button', { name: kind === '업체' ? /가상사/ : /가상사.*Express/ }),
    );
    if (kind === '업체') fireEvent.click(await screen.findByRole('button', { name: '수정' }));
    else fireEvent.click((await screen.findByText(item.title)).closest('button')!);
    expect(await screen.findByRole('textbox', { name: field })).toHaveValue(
      kind === '업체' ? company.name : item.title,
    );
  },
);

test('모바일 업체별 안건은 종료일순 사업 A/B/A도 한 그룹에 모으고 첫 등장 순서를 유지함', async () => {
  const cases: CaseView[] = [
    { ...item, id: 'CS-3', title: 'A의 마지막 안건', nextActionAt: '2026-10-29' },
    {
      ...item,
      id: 'CS-2',
      title: 'B의 안건',
      business: 'Fulfillment',
      nextActionAt: '2026-10-28',
    },
    { ...item, title: 'A의 첫 안건' },
  ];
  showPage(
    <WeeklyPage
      tab="today"
      checkView="company"
      onCheckViewChange={() => {}}
      onWeekChange={() => {}}
      onOpenCase={() => {}}
    />,
    cases,
  );
  const express = await screen.findByRole('region', { name: '가상사 · Express' });
  const fulfillment = screen.getByRole('region', { name: '가상사 · Fulfillment' });
  const groups = screen.getAllByRole('region');
  expect(groups).toEqual([express, fulfillment]);
  expect(
    within(express)
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual([expect.stringContaining('A의 첫 안건'), expect.stringContaining('A의 마지막 안건')]);
  expect(within(fulfillment).getByText('B의 안건')).toBeInTheDocument();
});
