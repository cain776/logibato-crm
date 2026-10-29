import { useRef, useState } from 'react';
import {
  Button,
  EmptyState,
  Icon,
  StatusBadge,
  type SelectOption,
  Select,
} from '../../design-system';
import {
  companyStatusTone,
  ownerName,
  statusLabels,
  type CompanyView,
  type Settings,
} from '../../entities/crm/model';
import { useCompanyDetail } from '../../entities/crm/queries';
import { errorMessage, getCurrentUserId } from '../../shared/api/client';
import { Expand } from '../../shared/expand/Expand';
import { useRevealOpenCard } from '../../shared/expand/reveal';
import { useDirtyGuard } from '../../shared/lib/dirty-guard';
import { BottomSheet } from '../../shared/sheet/BottomSheet';
import {
  CompanyEditSections,
  companyBasicItems,
  companySalesItems,
  useCompanyEdit,
} from './company-detail';
import '../../shared/mobile/mobile-list.css';
import './companies-mobile.css';

export type CompanyFilters = {
  keyword: string;
  category: string;
  status: string;
  service: string;
  owner: string;
};
type FilterKey = Exclude<keyof CompanyFilters, 'keyword'>;

/**
 * 휴대폰 업체 정보임(디자인 '업체 정보 · 기준 정보 목록 + 카드 펼침'). 웹 목록 열을 카드 세 줄(업체명·상태 / 분류·국가·사업 / 담당·소개자)로 옮김.
 * 검색어는 바로 걸러지고 나머지 조건은 필터 바텀시트에서 고름. 빠른 칩은 상태·담당자 조건의 지름길임. 기본 정렬은 업체명순임.
 * 카드를 펼치면 웹 오른쪽 카드와 같은 세 구역을 보여주고 수정 → 취소·저장으로 그 자리에서 고침.
 */
export function CompaniesMobile({
  rows,
  filters,
  onFiltersChange,
  filterOptions,
  settings,
  loading,
  error,
  onRetry,
  selectedId,
  onToggle,
  onCreate,
  onOpenPipeline,
  onDelete,
  deleting,
  onNotice,
  onDirtyChange,
}: {
  rows: readonly CompanyView[];
  filters: CompanyFilters;
  onFiltersChange: (filters: CompanyFilters) => void;
  filterOptions: Record<FilterKey, SelectOption[]>;
  settings?: Settings;
  loading: boolean;
  error?: string;
  onRetry: () => void;
  selectedId?: string;
  onToggle: (id: string) => void;
  onCreate: () => void;
  onOpenPipeline: (id: string) => void;
  onDelete: () => void;
  deleting: boolean;
  onNotice: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const me = getCurrentUserId();
  const [filtering, setFiltering] = useState(false);
  const list = useRef<HTMLDivElement>(null);

  // 카드를 펼치면 그 카드가 목록 맨 위에 오도록 옮김.
  useRevealOpenCard(list, selectedId, loading);

  const set = (patch: Partial<CompanyFilters>) => onFiltersChange({ ...filters, ...patch });
  const changed = (['category', 'status', 'service', 'owner'] as const).filter(
    (key) => filters[key],
  ).length;
  const chips = [
    { label: '전체 상태', on: !filters.status, onClick: () => set({ status: '' }) },
    {
      label: statusLabels.active,
      on: filters.status === 'active',
      onClick: () => set({ status: filters.status === 'active' ? '' : 'active' }),
    },
    {
      label: statusLabels.operating,
      on: filters.status === 'operating',
      onClick: () => set({ status: filters.status === 'operating' ? '' : 'operating' }),
    },
    ...(me
      ? [
          {
            label: '내 담당',
            on: filters.owner === me,
            onClick: () => set({ owner: filters.owner === me ? '' : me }),
          },
        ]
      : []),
  ];

  return (
    <div className="crm-m">
      <div className="crm-m-screen">
        <div className="crm-m-search-row">
          <label className="crm-m-search">
            <Icon name="search" aria-hidden />
            <input
              type="search"
              placeholder="업체명·브랜드"
              aria-label="업체명·브랜드·상대 담당자"
              value={filters.keyword}
              onChange={(event) => set({ keyword: event.target.value })}
            />
          </label>
          <Button
            className="crm-m-filter"
            aria-label={changed ? `필터 ${changed}개 적용` : '필터'}
            onClick={() => setFiltering(true)}
          >
            <Icon name="settings" aria-hidden />
            필터
            {changed > 0 && <span className="crm-m-filter-count">{changed}</span>}
          </Button>
        </div>
        <div className="crm-m-chips" role="group" aria-label="빠른 조건">
          {chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              className="crm-m-chip"
              aria-pressed={chip.on}
              onClick={chip.onClick}
            >
              {chip.label}
            </button>
          ))}
        </div>
        <div className="crm-m-toolbar crm-m-toolbar--spaced">
          <strong>
            조회 결과 <span>{rows.length.toLocaleString('ko-KR')}건</span>
          </strong>
          <Button variant="primary" className="crm-m-register" onClick={onCreate}>
            업체 등록
          </Button>
        </div>
        <div ref={list} className="crm-m-list">
          {loading ? (
            <EmptyState title="업체 정보를 불러오고 있습니다." />
          ) : error ? (
            <EmptyState
              title="업체 정보를 불러오지 못했습니다."
              description={error}
              action={<Button onClick={onRetry}>다시 시도</Button>}
            />
          ) : !rows.length ? (
            <EmptyState title="조건에 맞는 업체가 없습니다." />
          ) : (
            <div className="crm-m-cards">
              {rows.map((row) => {
                const open = row.id === selectedId;
                const owner = ownerName(settings, row.ownerId) || '-';
                return (
                  <article key={row.id} className="crm-m-card" data-open={open}>
                    <button
                      type="button"
                      className="crm-m-card-head"
                      aria-expanded={open}
                      onClick={() => onToggle(row.id)}
                    >
                      <span className="crm-m-card-title">
                        <strong>{row.name}</strong>
                        <StatusBadge tone={companyStatusTone(row.status)}>
                          {statusLabels[row.status]}
                        </StatusBadge>
                        <Icon name="chevron" size="sm" className="crm-m-chevron" aria-hidden />
                      </span>
                      <span className="crm-m-line">
                        {[row.category, row.country, row.services.join(' · ')]
                          .filter(Boolean)
                          .join(' · ') || '-'}
                      </span>
                      <span className="crm-m-meta">
                        {`담당 ${owner}${row.referrer ? ` · 소개 ${row.referrer}` : ''}`}
                      </span>
                    </button>
                    <Expand open={open}>
                      {open && (
                        <CompanyMobileDetail
                          key={row.id}
                          row={row}
                          settings={settings}
                          onOpenPipeline={() => onOpenPipeline(row.id)}
                          onDelete={onDelete}
                          deleting={deleting}
                          onNotice={onNotice}
                          onDirtyChange={onDirtyChange}
                        />
                      )}
                    </Expand>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
      {filtering && (
        <FilterSheet
          filters={filters}
          options={filterOptions}
          onApply={(next) => {
            onFiltersChange(next);
            setFiltering(false);
          }}
          onClose={() => setFiltering(false)}
        />
      )}
    </div>
  );
}

/** 읽기 항목(항목명 위 · 값 아래)을 2열로 보여줌. 빈 값은 '-'임. */
function InfoList({
  items,
}: {
  items: readonly (readonly [string, string | undefined, ...('wide' | 'multiline')[]])[];
}) {
  return (
    <dl className="crm-m-info">
      {items.map(([label, value, kind]) => (
        <div key={label} className={kind ? 'is-wide' : undefined}>
          <dt>{label}</dt>
          <dd>{value?.trim() ? value : '-'}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * 펼친 업체 카드임. 기업 정보 · 영업 정보 · 상대 담당자를 보여주고, 영업 현황(단계·안건)은 파이프라인 링크로 넘김.
 * 상세가 오기 전에는 목록 줄(같은 업체 기록)로 먼저 그려 빈 화면이 깜빡이지 않게 함. 안건·자료 수는 상세가 와야 알 수 있음.
 * 삭제는 안건·자료가 없는(잘못 등록한) 업체만 가능하며 최종 판정은 서버가 함.
 */
function CompanyMobileDetail({
  row,
  settings,
  onOpenPipeline,
  onDelete,
  deleting,
  onNotice,
  onDirtyChange,
}: {
  row: CompanyView;
  settings?: Settings;
  onOpenPipeline: () => void;
  onDelete: () => void;
  deleting: boolean;
  onNotice: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const detail = useCompanyDetail(row.id);
  const edit = useCompanyEdit(row.id, onNotice);
  useDirtyGuard(edit.dirty, onDirtyChange);

  if (detail.isError)
    return (
      <div className="crm-m-company">
        <EmptyState
          title="업체 정보를 불러오지 못했습니다."
          description={errorMessage(detail.error)}
          action={<Button onClick={() => void detail.refetch()}>다시 시도</Button>}
        />
      </div>
    );

  const company = detail.data?.company ?? row;
  const caseCount = detail.data?.cases.length;
  const locked = caseCount === undefined || caseCount > 0;
  const deleteNote =
    caseCount === undefined
      ? '활동을 확인하고 있습니다.'
      : locked
        ? '활동이 있는 업체는 삭제할 수 없습니다. 상태를 종료로 바꿔 관리합니다.'
        : '활동이 없는 업체만 삭제할 수 있습니다.';

  return (
    <div className="crm-m-company">
      <div className="crm-m-company-head">
        <span className="crm-m-meta">
          {caseCount === undefined ? '활동 확인 중' : `활동 ${caseCount}건`}
        </span>
        {edit.editing ? (
          <>
            <Button onClick={edit.cancel}>취소</Button>
            <Button
              variant="primary"
              disabled={!edit.dirty || edit.saving}
              onClick={() => void edit.submit()}
            >
              {edit.saving ? '저장 중' : '저장'}
            </Button>
          </>
        ) : (
          <Button variant="primary" onClick={() => edit.start(company)}>
            수정
          </Button>
        )}
      </div>
      {edit.editing ? (
        <CompanyEditSections
          draft={edit.editing.draft}
          error={edit.error}
          onChange={edit.change}
          settings={settings}
          mobile
          onReload={edit.conflict ? () => edit.reload(company) : undefined}
          reloadReady={company.updatedAt !== edit.editing.base.updatedAt}
        />
      ) : (
        <>
          <section className="crm-m-section">
            <h3>기업 정보</h3>
            <InfoList items={companyBasicItems(company)} />
          </section>
          <section className="crm-m-section">
            <h3>영업 정보</h3>
            <InfoList items={companySalesItems(company, settings)} />
          </section>
          <section className="crm-m-section">
            <h3>상대 담당자</h3>
            {company.contacts.length ? (
              <ul className="crm-m-contacts">
                {company.contacts.map((contact, index) => (
                  <li key={index}>
                    <strong>{[contact.name, contact.title].filter(Boolean).join(' ')}</strong>
                    {contact.primary && <StatusBadge tone="info">주 담당</StatusBadge>}
                    <span className="crm-m-meta">
                      {[contact.email, contact.phone, contact.messenger]
                        .filter(Boolean)
                        .join(' · ') || '이메일 · 연락처 · 메신저 -'}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="crm-m-meta">등록된 상대 담당자가 없습니다.</p>
            )}
          </section>
          <div className="crm-m-detail-actions">
            <Button className="crm-m-grow" onClick={onOpenPipeline}>
              파이프라인에서 보기
            </Button>
            <Button
              variant="ghost"
              className="lb-icon-button"
              aria-label="업체 삭제"
              title={deleteNote}
              disabled={locked || deleting}
              onClick={onDelete}
            >
              <Icon name="trash" className="crm-m-danger-icon" aria-hidden />
            </Button>
          </div>
          <p className="crm-m-note">{deleteNote}</p>
        </>
      )}
    </div>
  );
}

/** 필터 바텀시트임. 웹 검색 조건과 같은 항목(분류·상태·사업·담당자)임. 검색어는 목록 위 검색칸이 소유함. */
function FilterSheet({
  filters,
  options,
  onApply,
  onClose,
}: {
  filters: CompanyFilters;
  options: Record<FilterKey, SelectOption[]>;
  onApply: (filters: CompanyFilters) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(filters);
  const select = (key: FilterKey, label: string) => (
    <Select
      label={label}
      showLabel
      value={draft[key]}
      options={options[key]}
      onValueChange={(value) => setDraft({ ...draft, [key]: value })}
    />
  );
  return (
    <BottomSheet
      title="검색 조건"
      onClose={onClose}
      footer={
        <>
          <Button
            onClick={() =>
              setDraft({ keyword: draft.keyword, category: '', status: '', service: '', owner: '' })
            }
          >
            초기화
          </Button>
          <Button variant="primary" onClick={() => onApply(draft)}>
            조회
          </Button>
        </>
      }
    >
      <div className="crm-m-sheet-grid">
        {select('category', '분류')}
        {select('status', '상태')}
        {select('service', '사업')}
        {select('owner', '담당자')}
      </div>
    </BottomSheet>
  );
}
