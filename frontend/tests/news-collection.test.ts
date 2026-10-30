import { afterEach, expect, test, vi } from 'vitest';
import { collectNews } from '../src/features/news/collect-news';
import { setSession } from '../src/shared/api/client';

afterEach(() => {
  setSession(undefined);
  vi.restoreAllMocks();
});
test('뉴스 수집부터 정리·저장 완료까지 현재 단계와 실제 처리 건수를 안내함', async () => {
  const phases = [
    { phase: 'fetch', completed: 0, total: 35 },
    { phase: 'prepare', completed: 12, total: 35 },
    { phase: 'within', completed: 35, total: 35, progress: { completed: 20, total: 760 } },
    { phase: 'similar', completed: 35, total: 35, progress: { completed: 530, total: 684 } },
    { phase: 'finalize', completed: 35, total: 35 },
    { phase: 'done', completed: 35, total: 35 },
  ];
  let index = 0;
  const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    const stage = phases[index++];
    return Response.json({
      from: '2026-10-01',
      to: '2026-10-30',
      companies: 35,
      collected: 35,
      added: 8,
      removed: 8,
      failed: [],
      job: { id: 'test-job', status: stage.phase === 'done' ? 'done' : 'running', ...stage },
    });
  });
  const progress = vi.fn();
  const result = await collectNews({ from: '2026-10-01', to: '2026-10-30' }, progress);
  expect(progress.mock.calls.map(([message]) => message)).toEqual([
    '뉴스를 수집하고 있습니다. 0/35곳',
    '수집한 기사를 정리할 준비를 하고 있습니다. 12/35곳',
    '업체별 중복 기사를 정리하고 있습니다. 20/760건',
    '비슷한 제목의 기사를 비교하고 있습니다. 530/684건',
    '정리한 기사를 저장하고 있습니다.',
  ]);
  expect(result.job?.status).toBe('done');
  expect(result.added).toBe(8);
  expect(fetcher).toHaveBeenCalledTimes(phases.length);
});
