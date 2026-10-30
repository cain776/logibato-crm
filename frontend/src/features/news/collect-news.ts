import { api, ApiError } from '../../shared/api/client';
import type { NewsCollectResult } from '../../entities/crm/model';
import type { NewsPeriod } from './NewsCollectDialog';
type Result = NewsCollectResult & {
  job?: {
    id: string;
    status: string;
    phase: string;
    completed: number;
    total: number;
    progress?: { completed: number; total: number };
  };
  error?: string;
};
export async function collectNews(period: NewsPeriod, onProgress: (message: string) => void) {
  let result: Result;
  try {
    result = await api<Result>('POST', '/news/collect', period);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error;
    result = await api<Result>('POST', '/news/collect', period);
  }
  while (result.job?.status === 'running') {
    const { phase, completed, total, progress } = result.job;
    const articles = progress ? ` ${progress.completed}/${progress.total}건` : '';
    if (phase === 'fetch') onProgress(`뉴스를 수집하고 있습니다. ${completed}/${total}곳`);
    else if (phase === 'prepare')
      onProgress(`수집한 기사를 정리할 준비를 하고 있습니다. ${completed}/${total}곳`);
    else if (phase === 'within') onProgress(`업체별 중복 기사를 정리하고 있습니다.${articles}`);
    else if (phase === 'similar') onProgress(`비슷한 제목의 기사를 비교하고 있습니다.${articles}`);
    else if (phase === 'finalize') onProgress('정리한 기사를 저장하고 있습니다.');
    else onProgress('수집한 기사를 정리하고 있습니다.');
    try {
      result = await api<Result>(
        'POST',
        `/news/collect/${encodeURIComponent(result.job.id)}/step`,
        {},
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        continue;
      }
      throw error;
    }
  }
  if (result.job?.status === 'failed')
    throw new Error(result.error ?? '뉴스를 수집하지 못했습니다.');
  return result;
}
