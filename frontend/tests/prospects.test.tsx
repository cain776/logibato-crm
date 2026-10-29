import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import type { CompanyView, Settings } from '../src/entities/crm/model';
import type { Prospect } from '../src/entities/crm/prospects';
import { ConvertProspectDialog } from '../src/features/prospects/ConvertProspectDialog';
import { ProspectsPage } from '../src/pages/prospects/ProspectsPage';

const item: Prospect = {
  id: 'PR-1',
  name: '브랜드 법인',
  aliases: ['브랜드', 'BRAND'],
  legalName: '브랜드 법인',
  shopName: '공식샵',
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: 'target-version',
  createdBy: 'migration',
  importKey: 'shop',
  group: 'primary',
  priority: 'A',
  status: 'pending',
  sources: [],
  ownerId: 'US-1',
};
const settings: Settings = {
  updatedAt: '',
  users: [{ id: 'US-1', name: '담당자', active: true }],
  options: { category: [], serviceType: [], route: [], activityType: [], source: [] },
};
const company = {
  id: 'CO-1',
  name: '브랜드 법인',
  aliases: [],
  updatedAt: 'company-version',
} as unknown as CompanyView;
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
afterEach(() => vi.restoreAllMocks());
function cache(companies: CompanyView[] = []) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(['crm', 'settings'], settings);
  client.setQueryData(['crm', 'companies'], { items: companies });
  return client;
}
function contact() {
  fireEvent.change(screen.getByLabelText('실제 컨택일'), { target: { value: '2026-10-29' } });
  fireEvent.change(screen.getByLabelText('컨택 내용'), {
    target: { value: '담당자 통화 후 견적 요청' },
  });
}

test('실제 컨택 내용을 입력해야 이관하며 새 업체는 확인한 브랜드·담당자와 수정 기준을 보냄', async () => {
  const onSaved = vi.fn(),
    onClose = vi.fn();
  const request = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(
      new Response(
        JSON.stringify({ prospect: { ...item, status: 'converted' }, company: { id: 'CO-new' } }),
        { headers: { 'content-type': 'application/json' } },
      ),
    );
  render(
    <QueryClientProvider client={cache()}>
      <ConvertProspectDialog item={item} onSaved={onSaved} onClose={onClose} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: '컨택 완료 · 관리 업체로 이관' }));
  expect(await screen.findByText('실제 컨택일과 컨택 내용을 입력해주세요.')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
  contact();
  fireEvent.click(screen.getByRole('button', { name: '컨택 완료 · 관리 업체로 이관' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  const [path, init] = request.mock.calls[0];
  expect(path).toBe('/api/prospects/PR-1/convert');
  expect(JSON.parse(String(init?.body))).toEqual({
    updatedAt: 'target-version',
    contactedAt: '2026-10-29',
    contactNote: '담당자 통화 후 견적 요청',
    name: '브랜드 법인',
    ownerId: 'US-1',
    aliases: ['브랜드', 'BRAND'],
  });
  expect(onClose).toHaveBeenCalled();
});

test('기존 법인을 추천하고 업체·타겟 수정 기준을 함께 보내며 충돌이면 창과 입력을 유지함', async () => {
  const client = cache([company]),
    onSaved = vi.fn(),
    onClose = vi.fn();
  const request = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(
      new Response(
        JSON.stringify({ code: 'CONFLICT', message: '다른 사용자가 먼저 변경했습니다.' }),
        { status: 409, headers: { 'content-type': 'application/json' } },
      ),
    );
  render(
    <QueryClientProvider client={client}>
      <ConvertProspectDialog item={item} onSaved={onSaved} onClose={onClose} />
    </QueryClientProvider>,
  );
  expect(screen.getByText(/이름·브랜드가 같은 관리 업체 1곳/)).toBeInTheDocument();
  client.setQueryData(['crm', 'companies'], {
    items: [{ ...company, updatedAt: 'newer-version' }],
  });
  contact();
  fireEvent.click(screen.getByRole('button', { name: '컨택 완료 · 관리 업체로 이관' }));
  expect(await screen.findByText('다른 사용자가 먼저 변경했습니다.')).toBeInTheDocument();
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toMatchObject({
    updatedAt: 'target-version',
    companyId: 'CO-1',
    companyUpdatedAt: 'company-version',
  });
  expect(screen.getByLabelText('컨택 내용')).toHaveValue('담당자 통화 후 견적 요청');
  expect(onSaved).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

test('조회 실패를 타겟 0건으로 표시하지 않고 다시 시도를 제공함', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify({ message: '타겟 파일 읽기 실패' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    }),
  );
  render(
    <QueryClientProvider client={cache()}>
      <ProspectsPage onOpenCompany={vi.fn()} />
    </QueryClientProvider>,
  );
  expect(await screen.findByText('영업 타겟 정보를 불러오지 못했습니다.')).toBeInTheDocument();
  expect(screen.getByText('타겟 파일 읽기 실패')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
  expect(screen.queryByLabelText('타겟 현황')).not.toBeInTheDocument();
});

test('브랜드별 보기는 샵마다 한 행이고 검색어는 그 샵 값으로 맞추며 고른 브랜드를 상세 맨 위에 보임', async () => {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (media) =>
      ({
        matches: media === '(max-width: 600px)',
        media,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }) as unknown as MediaQueryList,
  );
  const shop = (name: string, email: string, followers: number) => ({
    name,
    aliases: [],
    shopName: `${name} 샵`,
    email,
    followers,
  });
  const client = cache();
  client.setQueryData(['crm', 'prospects'], {
    items: [
      {
        ...item,
        aliases: ['알파', '베타'],
        shops: [shop('알파', 'alpha@example.com', 300), shop('베타', 'beta@example.com', 100)],
      },
    ],
  });
  render(
    <QueryClientProvider client={client}>
      <ProspectsPage onOpenCompany={vi.fn()} />
    </QueryClientProvider>,
  );
  expect(screen.getAllByRole('button', { name: /^브랜드 법인/ })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: '브랜드별' }));
  expect(screen.getByRole('button', { name: /^알파브랜드 법인/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^베타브랜드 법인/ })).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('브랜드·법인·연락처·배송사'), {
    target: { value: 'beta@' },
  });
  fireEvent.click(screen.getByRole('button', { name: '조회' }));
  expect(screen.queryByRole('button', { name: /^알파브랜드 법인/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /^베타브랜드 법인/ }));
  expect(await screen.findByText('선택한 브랜드 · 베타')).toBeInTheDocument();
});
