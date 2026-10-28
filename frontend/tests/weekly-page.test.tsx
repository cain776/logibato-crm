import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { readSearch } from '../src/app/search';
import type { CaseView, CompanyView, Settings } from '../src/entities/crm/model';
import { WeeklyPage } from '../src/pages/crm/WeeklyPage';

// 실제 행 병합·선택을 검증하므로 Canvas 대역을 사용하지 않음.
vi.unmock('../src/design-system/components/DataTable');

// 지난 종료일은 빨간 배지로 그려 셀 구조가 달라지므로, 자료의 기한이 지나지 않은 날(2026-10-26 한국 시각)로 고정함.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-26T09:00:00+09:00'));
});
afterEach(() => vi.useRealTimers());

const base = {
  createdAt: '2026-10-26T00:00:00Z',
  updatedAt: '2026-10-26T00:00:00Z',
  createdBy: 'US-1',
  ownerId: 'US-1',
};
const companies: CompanyView[] = ['가상사', '나상사'].map((name, index) => ({
  ...base,
  id: `CO-${index + 1}`,
  name,
  aliases: [],
  category: '화주',
  services: [],
  status: 'active',
  competitors: [],
  contacts: [],
  openCaseCount: 2,
}));
const cases: CaseView[] = [
  {
    ...base,
    id: 'CS-1',
    companyId: 'CO-1',
    companyName: '가상사',
    title: '늦은 일정',
    status: 'open',
    nextAction: '회신',
    nextActionAt: '2026-10-29',
  },
  {
    ...base,
    id: 'CS-2',
    companyId: 'CO-1',
    companyName: '가상사',
    title: '첫 일정',
    status: 'open',
    nextAction: '확인',
    nextActionAt: '2026-10-27',
  },
  {
    ...base,
    id: 'CS-3',
    companyId: 'CO-2',
    companyName: '나상사',
    title: '같은 날 다른 업체',
    status: 'open',
    nextAction: '방문',
    nextActionAt: '2026-10-27',
  },
  {
    ...base,
    id: 'CS-4',
    companyId: 'CO-2',
    companyName: '나상사',
    title: '일정 없는 안건',
    status: 'open',
  },
  {
    ...base,
    id: 'CS-5',
    companyId: 'CO-1',
    companyName: '가상사',
    title: '해결한 안건',
    status: 'resolved',
    nextActionAt: '2026-10-26',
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
    documentType: [],
    source: [],
  },
};

function showPage(
  initialView: 'company' | 'date' = 'company',
  dataCases = cases,
  dataCompanies = companies,
  dataSettings = settings,
) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(['crm', 'cases'], { items: dataCases });
  client.setQueryData(['crm', 'companies'], { items: dataCompanies });
  client.setQueryData(['crm', 'settings'], dataSettings);
  const onOpen = vi.fn();
  function Harness() {
    const [view, setView] = useState(initialView);
    return (
      <WeeklyPage
        tab="today"
        checkView={view}
        onCheckViewChange={setView}
        onWeekChange={() => {}}
        onOpenCase={onOpen}
      />
    );
  }
  render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  );
  return { onOpen };
}

function titles() {
  return screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => cases.find((item) => row.textContent?.includes(item.title))?.title);
}

test('업체별에서 일자별로 전환하면 같은 기한을 합치고 미정은 마지막에 표시함', async () => {
  showPage();
  await screen.findByText('첫 일정');
  expect(screen.getByText('가상사')).toHaveAttribute('rowspan', '2');
  expect(screen.getByText('나상사')).toHaveAttribute('rowspan', '2');
  fireEvent.click(screen.getByRole('tab', { name: '일자별' }));
  const undated = (await screen.findByText('일정 없는 안건')).closest('tr')!;
  // 일자별 맨 앞은 시작일 · 종료일이며, 묶음 칸(rowspan)은 종료일임.
  const undatedGroup = within(undated)
    .getAllByRole('cell', { name: '-' })
    .find((cell) => cell.hasAttribute('rowspan'));
  expect(undatedGroup).toHaveAttribute('rowspan', '1');
  expect(screen.getByRole('tabpanel')).toHaveAccessibleName('일자별');
  expect(screen.getByText('2026-10-27')).toHaveAttribute('rowspan', '2');
  expect(screen.getAllByText('가상사')).toHaveLength(2);
  expect(titles()).toEqual(['첫 일정', '같은 날 다른 업체', '늦은 일정', '일정 없는 안건']);
  expect(screen.queryByText('해결한 안건')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '종료일 내림차순' }));
  expect(titles()).toEqual(['늦은 일정', '첫 일정', '같은 날 다른 업체', '일정 없는 안건']);
  fireEvent.click(screen.getByRole('tab', { name: '업체별' }));
  await screen.findByText('첫 일정');
  expect(screen.getByText('가상사')).toHaveAttribute('rowspan', '2');
  expect(screen.getByRole('button', { name: '업체' }).closest('th')).toHaveAttribute(
    'aria-sort',
    'ascending',
  );
});

test('일자별 병합의 두 번째 행도 해당 업체·안건을 선택하고 열 수 있음', async () => {
  const { onOpen } = showPage('date');
  const row = (await screen.findByText('같은 날 다른 업체')).closest('tr')!;
  expect(screen.getByRole('button', { name: '수정' })).toBeDisabled();
  fireEvent.click(within(row).getByRole('checkbox'));
  expect(screen.getByRole('button', { name: '수정' })).toBeEnabled();
  expect(screen.getByRole('button', { name: '삭제' })).toBeEnabled();
  expect(row).toHaveAttribute('aria-selected', 'true');
  fireEvent.doubleClick(row);
  expect(onOpen).toHaveBeenCalledWith('CO-2', 'CS-3');
  fireEvent.keyDown(row, { key: 'Enter' });
  expect(onOpen).toHaveBeenCalledTimes(2);
});

test('주소의 일자별 탭을 복원하며 허용하지 않은 보기 값은 버림', () => {
  expect(readSearch({ weeklyTab: 'today', checkView: 'date' })).toEqual({
    weeklyTab: 'today',
    checkView: 'date',
  });
  expect(readSearch({ checkView: 'unknown' })).toEqual({});
});

test('같은 업체라도 사업이 다른 안건은 별도 묶음과 각 사업 단계로 표시함', async () => {
  const dataCases = cases.map((item, index) => ({
    ...item,
    business: index === 1 ? 'Fulfillment' : 'Express',
  }));
  const dataCompanies: CompanyView[] = [
    {
      ...companies[0],
      services: ['Express', 'Fulfillment'],
      businessPipelines: [
        { business: 'Express', stage: 'negotiation', openCaseCount: 1 },
        { business: 'Fulfillment', stage: 'closed', closeOutcome: 'lost', openCaseCount: 1 },
      ],
    },
    companies[1],
  ];
  showPage('company', dataCases, dataCompanies);
  await screen.findByText('첫 일정');
  expect(screen.getAllByText('가상사')).toHaveLength(2);
  expect(
    within(screen.getByText('늦은 일정').closest('tr')!).getByText('In Negotiation'),
  ).toBeInTheDocument();
  expect(
    within(screen.getByText('첫 일정').closest('tr')!).getByText('실주(Lost)'),
  ).toBeInTheDocument();
});

test('일자별 기간·사업·담당자 조건을 함께 적용하고 초기화로 미정 안건도 다시 보여줌', async () => {
  const user = userEvent.setup();
  const dataCases = cases.map((item, index) => ({
    ...item,
    business: index === 1 ? 'Fulfillment' : 'Express',
    ownerId: index >= 2 ? 'US-2' : 'US-1',
  }));
  showPage('date', dataCases, companies, {
    ...settings,
    users: [...settings.users, { id: 'US-2', name: 'Colin', active: true }],
  });
  await screen.findByText('첫 일정');
  fireEvent.change(screen.getByLabelText('조회 시작일'), { target: { value: '2026-10-27' } });
  fireEvent.change(screen.getByLabelText('조회 종료일'), { target: { value: '2026-10-29' } });
  await user.click(screen.getByRole('combobox', { name: '사업' }));
  await user.click(await screen.findByRole('option', { name: 'Express' }));
  await user.click(screen.getByRole('combobox', { name: '담당자' }));
  await user.click(await screen.findByRole('option', { name: 'Colin' }));
  fireEvent.click(screen.getByRole('button', { name: '조회' }));
  expect(screen.getByText('같은 날 다른 업체')).toBeInTheDocument();
  expect(screen.queryByText('첫 일정')).not.toBeInTheDocument();
  expect(screen.queryByText('늦은 일정')).not.toBeInTheDocument();
  expect(screen.queryByText('일정 없는 안건')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '초기화' }));
  expect(await screen.findByText('일정 없는 안건')).toBeInTheDocument();
});

function mockWeeklyCheck(dataCases: CaseView[], conflict = false) {
  let current = dataCases;
  const requests: { path: string; body: { weeklyCheck: boolean; updatedAt: string } }[] = [];
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input);
    let data: unknown;
    if (init?.method === 'PUT') {
      const body = JSON.parse(String(init.body));
      requests.push({ path, body });
      const id = path.split('/')[3];
      const item = current.find((row) => row.id === id)!;
      const updated = {
        ...item,
        weeklyCheck: conflict || body.weeklyCheck || undefined,
        updatedAt: `2026-10-26T00:00:0${requests.length}Z`,
      };
      current = current.map((row) => (row.id === id ? updated : row));
      if (conflict)
        return new Response(
          JSON.stringify({ code: 'CONFLICT', message: '다른 사용자가 먼저 변경했습니다.' }),
          { status: 409 },
        );
      data = updated;
    } else if (path === '/api/cases') data = { items: current };
    else if (path === '/api/companies') data = { items: companies };
    else if (path === '/api/settings') data = settings;
    else throw new Error(`예상하지 않은 요청: ${path}`);
    return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
  });
  return { requests, restore: () => fetchMock.mockRestore() };
}

test('한 건을 선택해 주간 점검 마크를 표시·해제하고 수정 기준과 정확한 안건 ID를 보냄', async () => {
  const dataCases = cases.slice(0, 2);
  const mock = mockWeeklyCheck(dataCases);
  try {
    showPage('company', dataCases);
    await screen.findByText('첫 일정');
    expect(screen.getByRole('button', { name: '주간 점검 표시' })).toBeDisabled();
    const first = screen.getByText('늦은 일정').closest('tr')!;
    fireEvent.click(within(first).getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: '주간 점검 표시' }));
    await screen.findByText('주간 점검 마크를 표시했습니다.');
    expect(
      within(screen.getByText('늦은 일정').closest('tr')!).getByText('주간 점검'),
    ).toBeInTheDocument();
    const second = screen.getByText('첫 일정').closest('tr')!;
    fireEvent.click(within(second).getByRole('checkbox'));
    expect(screen.getByRole('button', { name: '주간 점검 표시' })).toBeDisabled();
    fireEvent.click(within(second).getByRole('checkbox'));
    const remove = screen.getByRole('button', { name: '주간 점검 해제' });
    expect(remove).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(remove);
    await screen.findByText('주간 점검 마크를 해제했습니다.');
    expect(
      within(screen.getByText('늦은 일정').closest('tr')!).queryByText('주간 점검'),
    ).not.toBeInTheDocument();
    expect(mock.requests).toEqual([
      {
        path: '/api/cases/CS-1/weekly-check',
        body: { weeklyCheck: true, updatedAt: base.updatedAt },
      },
      {
        path: '/api/cases/CS-1/weekly-check',
        body: { weeklyCheck: false, updatedAt: '2026-10-26T00:00:01Z' },
      },
    ]);
  } finally {
    mock.restore();
  }
});

test('주간 점검 마크 저장이 충돌하면 최신 상태를 다시 보여주고 임의로 재시도하지 않음', async () => {
  const dataCases = [cases[0]];
  const mock = mockWeeklyCheck(dataCases, true);
  try {
    showPage('date', dataCases);
    const row = (await screen.findByText('늦은 일정')).closest('tr')!;
    fireEvent.click(within(row).getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: '주간 점검 표시' }));
    await screen.findByText('다른 사용자가 먼저 변경했습니다.');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '주간 점검 해제' })).toBeEnabled(),
    );
    expect(mock.requests).toHaveLength(1);
    expect(screen.queryByText('주간 점검 마크를 표시했습니다.')).not.toBeInTheDocument();
  } finally {
    mock.restore();
  }
});
