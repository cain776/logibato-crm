import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(cleanup);
// jsdom has no layout/scroll implementation; no visual scrolling is asserted here.
window.scrollTo = vi.fn();
window.matchMedia ??= vi.fn().mockImplementation((media: string) => ({
  matches: false,
  media,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}));

// jsdom lacks these pointer/layout APIs used by Radix. Select itself is not mocked.
HTMLElement.prototype.hasPointerCapture ??= () => false;
HTMLElement.prototype.setPointerCapture ??= () => {};
HTMLElement.prototype.releasePointerCapture ??= () => {};
HTMLElement.prototype.scrollIntoView ??= () => {};

vi.mock('@glideapps/glide-data-grid', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@glideapps/glide-data-grid')>();
  const { createGridTestDouble } = await import('./glide-test-double');
  return { ...actual, default: createGridTestDouble(actual.CompactSelection) };
});

// 운영 번들에서는 목록 그리드를 지연 로딩함(design-system/components/DataTable). 유닛 테스트는 그리드 동작을
// 동기로 검증하므로 Suspense 경계를 걷어내고 본체를 바로 렌더함. 경계 자체는 e2e가 확인함.
vi.mock('../src/design-system/components/DataTable', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/design-system/components/DataTable')>();
  const { default: DataGrid } = await import('../src/design-system/components/DataGrid');
  return { ...actual, DataTable: DataGrid };
});

// 라우트 화면을 지연 로딩하므로 첫 렌더가 비동기임(app/router.tsx). 파일 병렬 실행 중에는
// 모듈 변환까지 겹쳐 기본 대기 1초를 넘길 수 있어 findBy*의 대기 한도를 늘림.
configure({ asyncUtilTimeout: 5000 });
