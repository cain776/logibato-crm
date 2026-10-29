import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../shared/api/client';
import type {
  CaseView,
  CompanyView,
  GeneratedReport,
  NewsArticle,
  Settings,
  WeeklyReportSummary,
} from './model';
import type { QuoteView } from './quotes';
import type { Target } from './reports';
import type { Prospect } from './prospects';

// 모든 CRM 조회는 ['crm', ...] 키를 씀. 저장 후 전체를 다시 조회해 목록·상세·파생 값을 맞춤.
const key = (...parts: unknown[]) => ['crm', ...parts];
type Items<T> = { items: T[] };

export const useCompanies = () =>
  useQuery({
    queryKey: key('companies'),
    queryFn: () => api<Items<CompanyView>>('GET', '/companies'),
    select: (data) => data.items,
  });

export type CompanyDetail = {
  company: CompanyView;
  cases: CaseView[];
  prospects?: Prospect[];
};
export const useCompanyDetail = (id: string | undefined) =>
  useQuery({
    queryKey: key('company', id),
    queryFn: () => api<CompanyDetail>('GET', `/companies/${encodeURIComponent(id!)}`),
    enabled: !!id,
  });

/** 업체 뉴스 기사 전체(기사 한 건 한 줄)와 최근 수집 일시임. */
export const useNews = () =>
  useQuery({
    queryKey: key('news'),
    queryFn: () => api<Items<NewsArticle> & { collectedAt?: string }>('GET', '/news'),
  });

export const useCases = () =>
  useQuery({
    queryKey: key('cases'),
    queryFn: () => api<Items<CaseView>>('GET', '/cases'),
    select: (data) => data.items,
  });

/** 분기 수주 건수 목표(기획 13.2)임. */
export const useTargets = () =>
  useQuery({
    queryKey: key('targets'),
    queryFn: () => api<Items<Target>>('GET', '/targets'),
    select: (data) => data.items,
  });

export const useSettings = () =>
  useQuery({ queryKey: key('settings'), queryFn: () => api<Settings>('GET', '/settings') });

export const useGeneratedReport = (week: string) =>
  useQuery({
    queryKey: key('weekly-report', week),
    queryFn: () => api<GeneratedReport>('GET', `/weekly/reports/${week}`),
  });

export const useReportHistory = () =>
  useQuery({
    queryKey: key('weekly-reports'),
    queryFn: () => api<Items<WeeklyReportSummary>>('GET', '/weekly/reports'),
    select: (data) => data.items,
  });

export const useBackups = () =>
  useQuery({
    queryKey: key('backups'),
    queryFn: () =>
      api<Items<{ collection: string; count: number; latest?: string }>>('GET', '/backups'),
    select: (data) => data.items,
  });

/**
 * 저장 명령임. 성공하면 CRM 조회를 모두 갱신함. 실패는 호출부가 문구로 표시함.
 * 다른 사람이 먼저 바꿔 409로 거절되거나 이미 지워져 404면 최신 내용을 다시 불러와, 지워진 줄이 목록에 남지 않게 함.
 */
export function useSave<TInput, TResult = unknown>(send: (input: TInput) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: () => client.invalidateQueries({ queryKey: ['crm'] }),
    onError: (error) => {
      if (error instanceof ApiError && (error.status === 409 || error.status === 404))
        void client.invalidateQueries({ queryKey: ['crm'] });
    },
  });
}

export const useQuotes = () =>
  useQuery({
    queryKey: key('quotes'),
    queryFn: () => api<Items<QuoteView>>('GET', '/quotes'),
    select: (data) => data.items,
  });
