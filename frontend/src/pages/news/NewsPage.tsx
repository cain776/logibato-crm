import { useMemo, useState } from 'react';
import { Button, DataTable, FilterPanel, LoadingPopup, Select, Toast } from '../../design-system';
import { GENERAL_NEWS_ID, type NewsArticle } from '../../entities/crm/model';
import { useCompanies, useNews, useSave } from '../../entities/crm/queries';
import { useClientTable } from '../../entities/crm/table';
import { ArticleDialog } from '../../features/news/ArticleDialog';
import { NewsCollectDialog, type NewsPeriod } from '../../features/news/NewsCollectDialog';
import { api, errorMessage } from '../../shared/api/client';
import { koreanDate, koreanDateTime } from '../../shared/lib/files';
import { useMobile } from '../../shared/lib/media';
import { NewsMobile } from './NewsMobile';
import { newsColumns, newsMenu, openArticle } from './news-columns';
import { ListToolbar, SidePanel, SidePanelState } from '../../shared/panel/SidePanel';
import './news.css';
import { collectNews } from '../../features/news/collect-news';

/**
 * 업체 뉴스(기획 5.9)임. 한 줄이 기사 한 건이며 행을 누르면 오른쪽에 요약·원문 링크를 보여줌.
 * 뉴스 수집은 종료 업체를 뺀 화주·플랫폼을 서버가 한 번에 수집함. 선택 기사는 URL(article)에 둠.
 * 업체와 관계없는 기사는 지울 수 있으며, 지운 기사는 서버가 제외 목록에 남겨 다시 수집해도 넣지 않음.
 * 주요 기사: 오른쪽 카드에서 주요로 표시하고(초록 ★★★), '주요 기사만'으로 거름. '기사 등록'으로 원문 주소를 직접 넣으며
 * 업체를 비우면 업계 동향 기사로 같은 표에 보임.
 * 휴대폰(600px 이하)에서는 날짜별 카드 목록으로 보여주고 카드를 제자리에서 펼침(NewsMobile).
 */
export function NewsPage({
  articleId,
  onSelect,
}: {
  articleId?: string;
  onSelect: (id?: string) => void;
}) {
  const mobile = useMobile();
  const companies = useCompanies();
  const news = useNews();
  const [draft, setDraft] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [importantDraft, setImportantDraft] = useState('');
  const [important, setImportant] = useState('');
  const [registering, setRegistering] = useState(false);
  const [notice, setNotice] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [collectProgress, setCollectProgress] = useState('뉴스를 수집하고 있습니다.');
  const collect = useSave((period: NewsPeriod) => collectNews(period, setCollectProgress));
  const mark = useSave((row: NewsArticle) =>
    api<NewsArticle>(
      'PUT',
      `/news/${encodeURIComponent(row.companyId)}/articles/${encodeURIComponent(row.id)}/important`,
      { important: !row.important },
    ),
  );
  const remove = useSave((row: NewsArticle) =>
    api(
      'DELETE',
      `/news/${encodeURIComponent(row.companyId)}/articles/${encodeURIComponent(row.id)}`,
    ),
  );

  // 업체 목록을 못 불러오면 업체 선택지가 '전체 업체' 하나뿐이 되므로 기사 목록과 함께 오류로 보임.
  const newsFailure = news.error ?? companies.error ?? undefined;
  const openCompanies = useMemo(
    () =>
      (companies.data ?? [])
        .filter((item) => item.status !== 'closed')
        .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
        .map((item) => ({ value: item.id, label: item.name })),
    [companies.data],
  );
  const companyOptions = useMemo(
    () => [
      { value: '', label: '전체 업체' },
      { value: GENERAL_NEWS_ID, label: '업계 동향' },
      ...openCompanies,
    ],
    [openCompanies],
  );
  const columns = useMemo(() => newsColumns(), []);
  const rows = useMemo(
    () =>
      (news.data?.items ?? []).filter(
        (row) => (!companyId || row.companyId === companyId) && (!important || row.important),
      ),
    [news.data, companyId, important],
  );
  const { table, sorted, resetPage } = useClientTable(
    rows,
    columns,
    [{ id: 'publishedAt', desc: true }],
    { numbered: true },
  );
  const selected = news.data?.items.find((item) => item.id === articleId);

  /** 기간 팝업을 닫고 수집함. 처리 중에는 화면을 덮는 팝업을 띄움. */
  function run(period: NewsPeriod) {
    setChoosing(false);
    collect.mutate(period, {
      onSuccess: (result) =>
        setNotice(
          `${result.from}~${result.to} 기간으로 ${result.collected}/${result.companies}곳을 수집해 새 기사 ${result.added}건을 더했습니다.` +
            (result.removed ? ` 비슷한 제목 등 ${result.removed}건은 정리했습니다.` : '') +
            (result.failed.length
              ? ` 실패: ${result.failed.map((item) => item.name).join(', ')}`
              : ''),
        ),
      onError: (failure) => setNotice(errorMessage(failure)),
    });
  }

  /** 주요 표시를 켜고 끔. */
  function toggleImportant(row: NewsArticle) {
    mark.mutate(row, {
      onSuccess: () =>
        setNotice(row.important ? '주요 기사에서 뺐습니다.' : '주요 기사로 표시했습니다.'),
      onError: (failure) => setNotice(errorMessage(failure)),
    });
  }

  /** 기사 한 건을 지움. 보고 있던 기사를 지우면 오른쪽 카드를 비움. */
  function destroy(row: NewsArticle) {
    if (
      !window.confirm(
        `'${row.title}' 기사를 삭제할까요? 삭제한 기사는 다시 수집해도 목록에 넣지 않습니다.`,
      )
    )
      return;
    remove.mutate(row, {
      onSuccess: () => {
        if (row.id === articleId) onSelect(undefined);
        setNotice('기사를 삭제했습니다.');
      },
      onError: (failure) => setNotice(errorMessage(failure)),
    });
  }

  const overlays = (
    <>
      {choosing && <NewsCollectDialog onClose={() => setChoosing(false)} onSubmit={run} />}
      {registering && (
        <ArticleDialog
          companyOptions={openCompanies}
          onClose={() => setRegistering(false)}
          onSaved={(article) => {
            setNotice(
              article.important ? '기사를 주요 기사로 등록했습니다.' : '기사를 등록했습니다.',
            );
            onSelect(article.id);
          }}
        />
      )}
      {/* 전체 업체 수집은 10초~2분 걸리므로 화면을 덮어 처리 중임을 알림. */}
      {collect.isPending && <LoadingPopup message={collectProgress} />}
      {notice && <Toast message={notice} onClose={() => setNotice('')} />}
    </>
  );

  if (mobile)
    return (
      <>
        <NewsMobile
          rows={rows}
          companyOptions={companyOptions}
          companyId={companyId}
          onCompanyChange={(next) => {
            setDraft(next);
            setCompanyId(next);
          }}
          important={important}
          onImportantChange={(next) => {
            setImportantDraft(next);
            setImportant(next);
          }}
          onRegister={() => setRegistering(true)}
          onToggleImportant={toggleImportant}
          marking={mark.isPending}
          collectedAt={news.data?.collectedAt}
          loading={news.isPending}
          error={newsFailure ? errorMessage(newsFailure) : undefined}
          onRetry={() => {
            void news.refetch();
            void companies.refetch();
          }}
          selectedId={articleId}
          onToggle={(id) => onSelect(id === articleId ? undefined : id)}
          onCollect={() => setChoosing(true)}
          collecting={collect.isPending}
          onDelete={destroy}
          deleting={remove.isPending}
        />
        {overlays}
      </>
    );

  return (
    <div className="crm-page">
      <FilterPanel
        onReset={() => {
          setDraft('');
          setCompanyId('');
          setImportantDraft('');
          setImportant('');
          resetPage();
        }}
        onSearch={(event) => {
          event.preventDefault();
          setCompanyId(draft);
          setImportant(importantDraft);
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
        <Select
          label="주요 기사"
          value={importantDraft}
          options={importantOptions}
          onValueChange={setImportantDraft}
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
          contextMenu={(row) => newsMenu(row, destroy)}
          loading={news.isPending}
          error={newsFailure ? errorMessage(newsFailure) : undefined}
          onRetry={() => {
            void news.refetch();
            void companies.refetch();
          }}
          emptyDescription={
            news.data?.collectedAt
              ? '조건에 맞는 기사가 없습니다.'
              : '수집한 기사가 없습니다. 수집을 눌러주세요.'
          }
          toolbar={
            <ListToolbar title="조회 결과" count={sorted.length}>
              {news.data?.collectedAt && (
                <span className="crm-news-meta">
                  최근 수집 {koreanDateTime(news.data.collectedAt)}
                </span>
              )}
              <Button onClick={() => setRegistering(true)}>기사 등록</Button>
              <Button
                variant="primary"
                disabled={collect.isPending}
                onClick={() => setChoosing(true)}
              >
                {collect.isPending ? '수집 중' : '수집'}
              </Button>
            </ListToolbar>
          }
        />
        <ArticlePanel
          articleId={articleId}
          article={selected}
          pending={news.isPending}
          failed={news.isError}
          deleting={remove.isPending}
          onDelete={destroy}
          marking={mark.isPending}
          onToggleImportant={toggleImportant}
        />
      </div>
      {overlays}
    </div>
  );
}

const importantOptions = [
  { value: '', label: '전체 기사' },
  { value: 'only', label: '주요 기사만' },
];

/** 고른 기사의 상세 카드임. 제목줄의 삭제는 확인 뒤 지우고, 자세히 보기와 본문의 원문 링크는 같은 원문을 새 탭으로 엶. */
function ArticlePanel({
  articleId,
  article,
  pending,
  failed,
  deleting,
  onDelete,
  marking,
  onToggleImportant,
}: {
  articleId?: string;
  article?: NewsArticle;
  pending: boolean;
  failed: boolean;
  deleting: boolean;
  onDelete: (article: NewsArticle) => void;
  marking: boolean;
  onToggleImportant: (article: NewsArticle) => void;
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
      title={article.companyName || '업계 동향'}
      heading={article.title}
      badges={
        article.important ? (
          <span className="crm-news-stars" aria-label="주요 기사">
            ★★★
          </span>
        ) : undefined
      }
      actions={
        <>
          <Button
            aria-pressed={!!article.important}
            disabled={marking}
            onClick={() => onToggleImportant(article)}
          >
            {article.important ? '주요 해제' : '주요'}
          </Button>
          <Button variant="danger" disabled={deleting} onClick={() => onDelete(article)}>
            삭제
          </Button>
          <Button variant="primary" onClick={() => openArticle(article)}>
            자세히 보기
          </Button>
        </>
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
