import { useMemo, useState } from 'react';
import { Button, DataTable, FilterPanel, LoadingPopup, Select, Toast } from '../../design-system';
import type { NewsArticle, NewsCollectResult } from '../../entities/crm/model';
import { useCompanies, useNews, useSave } from '../../entities/crm/queries';
import { useClientTable } from '../../entities/crm/table';
import { api, errorMessage } from '../../shared/api/client';
import { koreanDate, koreanDateTime } from '../../shared/lib/files';
import { newsColumns } from './record-columns';
import { ListToolbar, SidePanel, SidePanelState } from './SidePanel';
import './crm.css';

/**
 * 업체 뉴스(기획 5.9)임. 한 줄이 기사 한 건이며 행을 누르면 오른쪽에 요약·원문 링크를 보여줌.
 * 뉴스 수집은 종료 업체를 뺀 전체 업체를 서버가 한 번에 수집함. 선택 기사는 URL(article)에 둠.
 */
export function NewsPage({
  articleId,
  onSelect,
}: {
  articleId?: string;
  onSelect: (id?: string) => void;
}) {
  const companies = useCompanies();
  const news = useNews();
  const [draft, setDraft] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [notice, setNotice] = useState('');
  const collect = useSave(() => api<NewsCollectResult>('POST', '/news/collect'));

  const companyOptions = useMemo(
    () => [
      { value: '', label: '전체 업체' },
      ...(companies.data ?? [])
        .filter((item) => item.status !== 'closed')
        .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
        .map((item) => ({ value: item.id, label: item.name })),
    ],
    [companies.data],
  );
  const columns = useMemo(() => newsColumns(), []);
  const rows = useMemo(
    () => (news.data?.items ?? []).filter((row) => !companyId || row.companyId === companyId),
    [news.data, companyId],
  );
  const { table, sorted, resetPage } = useClientTable(
    rows,
    columns,
    [{ id: 'publishedAt', desc: true }],
    { numbered: true },
  );
  const selected = news.data?.items.find((item) => item.id === articleId);

  function run() {
    collect.mutate(undefined, {
      onSuccess: (result) =>
        setNotice(
          `${result.collected}/${result.companies}곳을 수집해 기사 ${result.articles}건을 저장했습니다.` +
            (result.failed.length
              ? ` 실패: ${result.failed.map((item) => item.name).join(', ')}`
              : ''),
        ),
      onError: (failure) => setNotice(errorMessage(failure)),
    });
  }

  return (
    <div className="crm-page">
      <FilterPanel
        onReset={() => {
          setDraft('');
          setCompanyId('');
          resetPage();
        }}
        onSearch={(event) => {
          event.preventDefault();
          setCompanyId(draft);
          resetPage();
        }}
      >
        <Select
          label="업체"
          width="large"
          value={draft}
          options={companyOptions}
          onValueChange={setDraft}
        />
      </FilterPanel>
      <div className="crm-split">
        <DataTable
          label="업체 뉴스 목록"
          {...table}
          getRowId={(row) => row.id}
          selectionMode="none"
          activateOnClick
          onRowActivate={(row) => row.id !== articleId && onSelect(row.id)}
          isHighlightedRow={(row) => row.id === articleId}
          loading={news.isPending}
          error={news.isError ? errorMessage(news.error) : undefined}
          onRetry={() => void news.refetch()}
          emptyDescription={
            news.data?.collectedAt
              ? '조건에 맞는 기사가 없습니다.'
              : '수집한 기사가 없습니다. 뉴스 수집을 눌러주세요.'
          }
          toolbar={
            <ListToolbar title="조회 결과" count={sorted.length}>
              {news.data?.collectedAt && (
                <span className="crm-news-meta">
                  최근 수집 {koreanDateTime(news.data.collectedAt)}
                </span>
              )}
              <Button variant="primary" disabled={collect.isPending} onClick={run}>
                {collect.isPending ? '수집 중' : '뉴스 수집'}
              </Button>
            </ListToolbar>
          }
        />
        <ArticlePanel
          articleId={articleId}
          article={selected}
          pending={news.isPending}
          failed={news.isError}
        />
      </div>
      {/* 전체 업체 수집은 10초 안팎 걸리므로 화면을 덮어 처리 중임을 알림. */}
      {collect.isPending && <LoadingPopup message="뉴스를 수집하고 있습니다." />}
      {notice && <Toast message={notice} onClose={() => setNotice('')} />}
    </div>
  );
}

/** 고른 기사의 상세 카드임. 제목줄의 자세히 보기와 본문의 원문 링크는 같은 원문을 새 탭으로 엶. */
function ArticlePanel({
  articleId,
  article,
  pending,
  failed,
}: {
  articleId?: string;
  article?: NewsArticle;
  pending: boolean;
  failed: boolean;
}) {
  const label = '기사 상세';
  if (!articleId)
    return (
      <SidePanelState
        label={label}
        message="목록에서 기사를 선택해주세요."
        description="행을 누르면 기사 요약과 원문 링크를 이곳에 보여줍니다."
      />
    );
  if (pending) return <SidePanelState label={label} message="기사를 불러오고 있습니다." />;
  // 목록 조회 실패는 목록 쪽에서 다시 시도를 보여줌.
  if (failed) return <SidePanelState label={label} message="기사를 불러오지 못했습니다." />;
  if (!article)
    return (
      <SidePanelState
        label={label}
        message="기사를 찾을 수 없습니다."
        description="다시 수집하면서 목록에서 빠졌을 수 있습니다. 목록에서 다시 선택해주세요."
      />
    );

  return (
    <SidePanel
      label={label}
      title={article.companyName}
      heading={article.title}
      actions={
        <Button
          variant="primary"
          onClick={() => window.open(article.link, '_blank', 'noopener,noreferrer')}
        >
          자세히 보기
        </Button>
      }
    >
      <div className="crm-news-detail">
        <p className="crm-news-meta">
          {koreanDate(article.publishedAt)} · {article.source}
        </p>
        <p className="crm-news-summary">{article.summary || '요약이 없습니다.'}</p>
        <a className="crm-news-link" href={article.link} target="_blank" rel="noopener noreferrer">
          {article.link}
        </a>
      </div>
    </SidePanel>
  );
}
