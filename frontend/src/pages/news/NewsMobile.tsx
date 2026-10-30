import { useEffect, useRef, useState } from 'react';
import { Button, EmptyState, Icon, Select, type SelectOption } from '../../design-system';
import type { NewsArticle } from '../../entities/crm/model';
import { matchesKeyword } from '../../entities/crm/table';
import { Expand } from '../../shared/expand/Expand';
import { koreanDate, koreanDateTime } from '../../shared/lib/files';
import { BottomSheet } from '../../shared/sheet/BottomSheet';
import { openArticle } from './news-columns';
import '../../shared/mobile/mobile-list.css';
import './news-mobile.css';

/**
 * 휴대폰 업체 뉴스임. 기사를 날짜별로 묶은 카드 목록이며, 카드를 펼치면 요약·원문 링크와 삭제·자세히 보기가 나옴.
 * 검색어(업체명·기사제목·요약)는 바로 걸러지고 업체는 필터 바텀시트에서 고름. 펼친 기사는 URL(article)이 소유함.
 */
export function NewsMobile({
  rows,
  companyOptions,
  companyId,
  onCompanyChange,
  collectedAt,
  loading,
  error,
  onRetry,
  selectedId,
  onToggle,
  onCollect,
  collecting,
  onDelete,
  deleting,
  important,
  onImportantChange,
  onRegister,
  onToggleImportant,
  marking,
}: {
  rows: readonly NewsArticle[];
  companyOptions: readonly SelectOption[];
  companyId: string;
  onCompanyChange: (companyId: string) => void;
  /** 'only'면 주요 기사만 봄. */
  important: string;
  onImportantChange: (important: string) => void;
  onRegister: () => void;
  onToggleImportant: (article: NewsArticle) => void;
  marking: boolean;
  collectedAt?: string;
  loading: boolean;
  error?: string;
  onRetry: () => void;
  selectedId?: string;
  onToggle: (id: string) => void;
  onCollect: () => void;
  collecting: boolean;
  onDelete: (article: NewsArticle) => void;
  deleting: boolean;
}) {
  const [keyword, setKeyword] = useState('');
  const [filtering, setFiltering] = useState(false);
  const list = useRef<HTMLDivElement>(null);

  // 카드를 펼치면 그 카드가 목록 맨 위에 오도록 옮김.
  useEffect(() => {
    if (!selectedId) return;
    list.current
      ?.querySelector<HTMLElement>('[data-open="true"]')
      ?.scrollIntoView({ block: 'start' });
  }, [selectedId, loading]);

  const filtered = rows.filter((row) =>
    matchesKeyword(keyword, [row.companyName, row.title, row.summary, row.source]),
  );
  // 목록은 최신 기사가 위이며 기사일자로 묶음.
  const groups: { date: string; rows: NewsArticle[] }[] = [];
  for (const row of [...filtered].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))) {
    const date = koreanDate(row.publishedAt);
    const last = groups.at(-1);
    if (last?.date === date) last.rows.push(row);
    else groups.push({ date, rows: [row] });
  }
  const companyLabel = companyOptions.find((option) => option.value === companyId)?.label;
  const filterCount = (companyId ? 1 : 0) + (important ? 1 : 0);

  return (
    <div className="crm-m">
      <div className="crm-m-screen">
        <div className="crm-m-search-row">
          <label className="crm-m-search">
            <Icon name="search" aria-hidden />
            <input
              type="search"
              placeholder="업체명·기사제목"
              aria-label="업체명·기사제목·요약"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
            />
          </label>
          <Button
            className="crm-m-filter"
            aria-label={filterCount ? `필터 ${filterCount}개 적용` : '필터'}
            onClick={() => setFiltering(true)}
          >
            <Icon name="settings" aria-hidden />
            필터
            {filterCount > 0 && <span className="crm-m-filter-count">{filterCount}</span>}
          </Button>
          <Button className="crm-m-register" onClick={onRegister}>
            등록
          </Button>
        </div>
        {filterCount > 0 && (
          <div className="crm-m-chips" role="group" aria-label="적용한 조건">
            {companyId && (
              <button
                type="button"
                className="crm-m-chip"
                aria-pressed
                onClick={() => onCompanyChange('')}
              >
                {companyLabel}
                <Icon name="close" size="sm" aria-hidden />
              </button>
            )}
            {important && (
              <button
                type="button"
                className="crm-m-chip"
                aria-pressed
                onClick={() => onImportantChange('')}
              >
                주요 기사만
                <Icon name="close" size="sm" aria-hidden />
              </button>
            )}
          </div>
        )}
        <div className="crm-m-toolbar crm-m-toolbar--spaced">
          <strong>
            조회 결과 <span>{filtered.length.toLocaleString('ko-KR')}건</span>
          </strong>
          {/* 기사 등록은 위 검색 줄의 필터 옆에 있고, 뉴스 수집만 오른쪽 끝에 둠. */}
          <Button
            variant="primary"
            className="crm-m-register"
            disabled={collecting}
            onClick={onCollect}
          >
            {collecting ? '수집 중' : '뉴스 수집'}
          </Button>
        </div>
        <div ref={list} className="crm-m-list">
          {collectedAt && (
            <p className="crm-m-news-collected">최근 수집 {koreanDateTime(collectedAt)}</p>
          )}
          {loading ? (
            <EmptyState title="기사를 불러오고 있습니다." />
          ) : error ? (
            <EmptyState
              title="기사를 불러오지 못했습니다."
              description={error}
              action={<Button onClick={onRetry}>다시 시도</Button>}
            />
          ) : !filtered.length ? (
            <EmptyState
              title={collectedAt ? '조건에 맞는 기사가 없습니다.' : '수집한 기사가 없습니다.'}
              description={collectedAt ? undefined : '뉴스 수집을 눌러주세요.'}
            />
          ) : (
            groups.map((group) => (
              <section key={group.date} className="crm-m-group" aria-label={group.date}>
                <h2 className="crm-m-group-head">
                  {group.date}
                  <span>{group.rows.length}건</span>
                </h2>
                <div className="crm-m-cards">
                  {group.rows.map((row) => {
                    const open = row.id === selectedId;
                    return (
                      <article key={row.id} className="crm-m-card" data-open={open}>
                        <button
                          type="button"
                          className="crm-m-card-head"
                          aria-expanded={open}
                          onClick={() => onToggle(row.id)}
                        >
                          <span className="crm-m-card-title">
                            <strong>{row.companyName || '업계 동향'}</strong>
                            {row.important && (
                              <span className="crm-news-stars" aria-label="주요 기사">
                                ★★★
                              </span>
                            )}
                            <span className="crm-m-meta">{row.source}</span>
                            <Icon name="chevron" size="sm" className="crm-m-chevron" aria-hidden />
                          </span>
                          <span className={`crm-m-news-title${open ? ' is-open' : ''}`}>
                            {row.title}
                          </span>
                        </button>
                        <Expand open={open}>
                          {open && (
                            <div className="crm-m-news-detail">
                              <p className="crm-m-news-summary">
                                {row.summary || '요약이 없습니다.'}
                              </p>
                              <a
                                className="crm-m-news-link"
                                href={row.link}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {row.link}
                              </a>
                              <div className="crm-m-detail-actions">
                                <Button
                                  variant="primary"
                                  className="crm-m-grow"
                                  onClick={() => openArticle(row)}
                                >
                                  자세히 보기
                                </Button>
                                <Button
                                  aria-pressed={!!row.important}
                                  disabled={marking}
                                  onClick={() => onToggleImportant(row)}
                                >
                                  {row.important ? '주요 해제' : '주요'}
                                </Button>
                                <Button
                                  variant="ghost"
                                  className="lb-icon-button"
                                  aria-label="기사 삭제"
                                  title="업체와 관계없는 기사를 지웁니다. 지운 기사는 다시 수집해도 넣지 않습니다."
                                  disabled={deleting}
                                  onClick={() => onDelete(row)}
                                >
                                  <Icon name="trash" className="crm-m-danger-icon" aria-hidden />
                                </Button>
                              </div>
                            </div>
                          )}
                        </Expand>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
      {filtering && (
        <CompanySheet
          options={companyOptions}
          value={companyId}
          important={important}
          onApply={(next, nextImportant) => {
            onCompanyChange(next);
            onImportantChange(nextImportant);
            setFiltering(false);
          }}
          onClose={() => setFiltering(false)}
        />
      )}
    </div>
  );
}

/** 필터 바텀시트임. 웹 검색 조건과 같은 업체·주요 기사 선택임. */
function CompanySheet({
  options,
  value,
  important,
  onApply,
  onClose,
}: {
  options: readonly SelectOption[];
  value: string;
  important: string;
  onApply: (companyId: string, important: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const [importantDraft, setImportantDraft] = useState(important);
  return (
    <BottomSheet
      title="검색 조건"
      onClose={onClose}
      footer={
        <>
          <Button
            onClick={() => {
              setDraft('');
              setImportantDraft('');
            }}
          >
            초기화
          </Button>
          <Button variant="primary" onClick={() => onApply(draft, importantDraft)}>
            조회
          </Button>
        </>
      }
    >
      <Select
        label="업체"
        showLabel
        searchable
        value={draft}
        options={options}
        onValueChange={setDraft}
      />
      <Select
        label="주요 기사"
        showLabel
        value={importantDraft}
        options={[
          { value: '', label: '전체 기사' },
          { value: 'only', label: '주요 기사만' },
        ]}
        onValueChange={setImportantDraft}
      />
    </BottomSheet>
  );
}
