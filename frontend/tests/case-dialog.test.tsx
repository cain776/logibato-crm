import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import type { CaseView, CompanyView } from '../src/entities/crm/model';
import { CaseDialog } from '../src/features/cases/CaseDialog';

const company: CompanyView = {
  id: 'CO-1',
  name: '테스트상사',
  aliases: [],
  category: '화주',
  services: [],
  status: 'active',
  ownerId: 'US-01',
  competitors: [],
  contacts: [],
  openCaseCount: 2,
  createdAt: '2026-10-26T00:00:00Z',
  updatedAt: '2026-10-26T00:00:00Z',
  createdBy: 'US-01',
};
const cases: CaseView[] = [
  {
    id: 'CS-1',
    companyId: company.id,
    companyName: company.name,
    title: '통관 확인',
    content: '첫 번째 내용',
    status: 'open',
    ownerId: 'US-01',
    createdAt: company.createdAt,
    updatedAt: company.updatedAt,
    createdBy: 'US-01',
  },
  {
    id: 'CS-2',
    companyId: company.id,
    companyName: company.name,
    title: '통관 확인',
    content: '두 번째 내용',
    nextAction: '세관에 확인',
    status: 'open',
    ownerId: 'US-01',
    createdAt: company.createdAt,
    updatedAt: company.updatedAt,
    createdBy: 'US-01',
  },
];
const fetchMock = vi.fn<typeof fetch>();

beforeAll(() => {
  // jsdom에서는 네이티브 dialog의 표시·닫기만 대체함. 팝업 내용과 공통 선택 부품은 실제 구현을 사용함.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(
    async () =>
      new Response(
        JSON.stringify({
          users: [{ id: 'US-01', name: '담당자', active: true }],
          options: {
            category: [],
            serviceType: [],
            route: [],
            activityType: [],
            documentType: [],
            source: [],
          },
          updatedAt: company.updatedAt,
        }),
        { headers: { 'content-type': 'application/json' } },
      ),
  );
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function showDialog(existingCases: readonly CaseView[] = cases) {
  const onClose = vi.fn();
  const onLoadExisting = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CaseDialog
        companies={[company]}
        initialCompanyId={company.id}
        existingCases={existingCases}
        onLoadExisting={onLoadExisting}
        onClose={onClose}
        onNotice={vi.fn()}
      />
    </QueryClientProvider>,
  );
  return { onClose, onLoadExisting };
}

test('기존 안건을 정확히 선택해 불러오며 복제하거나 저장 요청을 보내지 않음', async () => {
  const user = userEvent.setup();
  const { onClose, onLoadExisting } = showDialog();
  await screen.findByRole('textbox', { name: '안건명' });
  await user.click(screen.getByRole('button', { name: '기존 안건 불러오기' }));
  expect(screen.getByRole('button', { name: /^불러오기$/ })).toBeDisabled();
  await user.click(screen.getByRole('combobox', { name: '기존 안건' }));
  const choices = await screen.findAllByRole('option', { name: '테스트상사 · 통관 확인' });
  await user.click(choices[1]);
  expect(screen.getByRole('textbox', { name: '내용' })).toHaveValue('두 번째 내용');
  expect(screen.getByRole('textbox', { name: '내용' })).toHaveAttribute('readonly');
  expect(screen.getByRole('textbox', { name: '다음 할 일' })).toHaveValue('세관에 확인');
  await user.click(screen.getByRole('button', { name: /^불러오기$/ }));
  expect(onLoadExisting).toHaveBeenCalledTimes(1);
  expect(onLoadExisting).toHaveBeenCalledWith(cases[1]);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalled();
  expect(fetchMock.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
});

test('새 안건 입력 중 등록 방식 변경을 취소하면 입력을 보존하고 승인하면 전환함', async () => {
  const user = userEvent.setup();
  showDialog();
  const title = await screen.findByRole('textbox', { name: '안건명' });
  fireEvent.change(title, { target: { value: '작성 중인 새 안건' } });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await user.click(screen.getByRole('button', { name: '기존 안건 불러오기' }));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(title).toHaveValue('작성 중인 새 안건');
  expect(screen.queryByRole('combobox', { name: '기존 안건' })).not.toBeInTheDocument();
  confirm.mockReturnValue(true);
  await user.click(screen.getByRole('button', { name: '기존 안건 불러오기' }));
  expect(screen.getByRole('combobox', { name: '기존 안건' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '새 안건 등록' }));
  await waitFor(() => expect(screen.getByRole('textbox', { name: '안건명' })).toHaveValue(''));
  expect(confirm).toHaveBeenCalledTimes(2);
});

test('불러올 이름 있는 안건이 없으면 안내하고 불러오기를 막음', async () => {
  const user = userEvent.setup();
  showDialog([{ ...cases[0], title: ' ' }]);
  await screen.findByRole('textbox', { name: '안건명' });
  await user.click(screen.getByRole('button', { name: '기존 안건 불러오기' }));
  expect(screen.getByText('선택한 업체에 불러올 미해결 안건이 없습니다.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^불러오기$/ })).toBeDisabled();
});
