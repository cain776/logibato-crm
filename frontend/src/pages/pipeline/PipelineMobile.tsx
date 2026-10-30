import { useRef, useState } from 'react';
import {
  Button,
  EmptyState,
  Icon,
  InlineMessage,
  SegmentedControl,
  Select,
  TextInput,
  type SelectOption,
} from '../../design-system';
import type { CaseView, Settings } from '../../entities/crm/model';
import type { PipelineView } from '../../entities/crm/pipelines';
import { getCurrentUserId } from '../../shared/api/client';
import { useRevealOpenCard } from '../../shared/expand/reveal';
import { today } from '../../shared/lib/files';
import { transitionView } from '../../shared/lib/view-transition';
import { BottomSheet } from '../../shared/sheet/BottomSheet';
import {
  changedFilterCount,
  companyFilterOptions,
  emptyPipelineFilters,
  filterPipelines,
  quarterOf,
  withCategory,
  type PipelineFilters,
} from './pipeline-list';
import type { PipelineTab } from './PipelinePanel';
import { PipelineMobileCard, PipelineMobileDetail, PipelineMobileEdit } from './PipelineMobileCard';
import '../../shared/mobile/mobile-list.css';
import './pipeline-mobile.css';

type FilterOptions = Record<
  Exclude<keyof PipelineFilters, 'keyword' | 'from' | 'to'>,
  SelectOption[]
>;

/**
 * 휴대폰 파이프라인임(디자인 '파이프라인 모바일 · 최종안'). 웹 표·오른쪽 카드를 분기별 카드 목록 + 제자리 펼침으로 옮김.
 * 검색어는 바로 걸러지고, 나머지 조건은 필터 바텀시트(웹과 같은 항목)에서 고름. 빠른 칩은 기존 조건의 지름길임.
 * 펼친 카드는 URL 선택 줄과 같으며, '파이프라인 수정'은 목록을 가리고 수정 화면을 엶(하단 취소·저장).
 */
export function PipelineMobile({
  pipelines,
  rows,
  filters,
  onFiltersChange,
  filterOptions,
  settings,
  loading,
  error,
  onRetry,
  selected,
  businesses,
  cases,
  casesLoading,
  casesError,
  onRetryCases,
  caseId,
  tab,
  onTabChange,
  onToggle,
  onSelectCase,
  onOpenCompany,
  onRegister,
  onDelete,
  deleting,
  onNotice,
  onDirtyChange,
}: {
  pipelines: readonly PipelineView[];
  rows: readonly PipelineView[];
  filters: PipelineFilters;
  onFiltersChange: (filters: PipelineFilters) => void;
  filterOptions: FilterOptions;
  settings?: Settings;
  loading: boolean;
  error?: string;
  onRetry: () => void;
  selected?: PipelineView;
  businesses: readonly string[];
  cases: CaseView[];
  casesLoading: boolean;
  casesError?: string;
  onRetryCases: () => void;
  caseId?: string;
  tab: PipelineTab;
  onTabChange: (tab: PipelineTab) => void;
  onToggle: (row: PipelineView) => void;
  onSelectCase: (id?: string) => void;
  onOpenCompany: (id: string) => void;
  onRegister: () => void;
  onDelete: (row: PipelineView) => void;
  deleting: boolean;
  onNotice: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const now = today();
  const me = getCurrentUserId();
  const [filtering, setFiltering] = useState(false);
  // 수정 화면을 연 줄임. 다른 줄이 선택되면(뒤로 가기 등) 수정 화면을 보이지 않음.
  const [editRow, setEditRow] = useState<string>();
  const editing = !!selected && editRow === selected.rowId;
  // 목록 ↔ 수정 화면은 통째로 바뀌므로 크로스페이드로 넘김.
  const showEdit = (rowId?: string) => transitionView(() => setEditRow(rowId));
  const list = useRef<HTMLDivElement>(null);

  // 카드를 펼치면(주간 점검에서 안건을 열고 들어온 경우 포함) 그 카드가 목록 맨 위에 오도록 옮김.
  useRevealOpenCard(list, selected?.rowId, loading);

  const set = (patch: Partial<PipelineFilters>) => onFiltersChange({ ...filters, ...patch });
  const quarter = quarterOf(now);
  const chips = [
    { label: '진행 중', on: filters.status === 'open', toggle: { status: 'open' } },
    ...(me ? [{ label: '내 담당', on: filters.owner === me, toggle: { owner: me } }] : []),
    { label: '14일 이상 미업데이트', on: filters.unchecked === '14', toggle: { unchecked: '14' } },
    { label: quarter, on: filters.quarter === quarter, toggle: { quarter } },
  ];
  const changed = changedFilterCount(filters);

  // 목록 순서(분기 최신 → …)를 유지한 채 분기별로 묶음.
  const groups: { label: string; rows: PipelineView[] }[] = [];
  for (const row of rows) {
    const label = row.quarter || '분기 미지정';
    const group = groups.at(-1)?.label === label ? groups.at(-1) : undefined;
    if (group) group.rows.push(row);
    else groups.push({ label, rows: [row] });
  }

  return (
    <div className="crm-m">
      <div className="crm-m-screen" hidden={editing}>
        <div className="crm-m-search-row">
          <label className="crm-m-search">
            <Icon name="search" aria-hidden />
            <input
              type="search"
              placeholder="업체명·서비스·내용"
              aria-label="업체명·서비스·내용"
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
          <Button variant="primary" className="crm-m-register" onClick={onRegister}>
            등록
          </Button>
        </div>
        <div className="crm-m-chips" role="group" aria-label="빠른 조건">
          {chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              className="crm-m-chip"
              aria-pressed={chip.on}
              onClick={() =>
                set(
                  Object.fromEntries(
                    Object.entries(chip.toggle).map(([key, value]) => [key, chip.on ? '' : value]),
                  ),
                )
              }
            >
              {chip.label}
            </button>
          ))}
        </div>
        <div ref={list} className="crm-m-list">
          {loading ? (
            <EmptyState title="파이프라인을 불러오고 있습니다." />
          ) : error ? (
            <EmptyState
              title="파이프라인을 불러오지 못했습니다."
              description={error}
              action={<Button onClick={onRetry}>다시 시도</Button>}
            />
          ) : !rows.length ? (
            <EmptyState title="조건에 맞는 업체가 없습니다." />
          ) : (
            groups.map((group, index) => (
              <section key={group.label} className="crm-m-group" aria-label={group.label}>
                {/* 첫 묶음 머리에 조회 결과 건수를 함께 둬 줄 하나를 아낌. 아래 묶음은 분기·건수만 보임. */}
                <h2 className="crm-m-group-head">
                  {index === 0 && (
                    <strong className="crm-m-group-total">
                      조회 결과 <span>{rows.length.toLocaleString('ko-KR')}건</span>
                    </strong>
                  )}
                  {group.label}
                  <span>{group.rows.length}건</span>
                </h2>
                <div className="crm-m-cards">
                  {group.rows.map((row) => {
                    const open = row.rowId === selected?.rowId;
                    return (
                      <PipelineMobileCard
                        key={row.rowId}
                        row={row}
                        open={open}
                        now={now}
                        settings={settings}
                        onToggle={() => onToggle(row)}
                      >
                        {open && (
                          <PipelineMobileDetail
                            key={row.rowId}
                            row={row}
                            settings={settings}
                            businesses={businesses}
                            cases={cases}
                            loading={casesLoading}
                            error={casesError}
                            onRetry={onRetryCases}
                            caseId={caseId}
                            tab={tab}
                            onTabChange={onTabChange}
                            onSelectCase={onSelectCase}
                            onEdit={() => showEdit(row.rowId)}
                            onOpenCompany={onOpenCompany}
                            onDelete={() => onDelete(row)}
                            deleting={deleting}
                            onNotice={onNotice}
                            onDirtyChange={onDirtyChange}
                          />
                        )}
                      </PipelineMobileCard>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
      {editing && (
        <PipelineMobileEdit
          key={selected.rowId}
          row={selected}
          cases={cases}
          settings={settings}
          onClose={() => showEdit(undefined)}
          onNotice={onNotice}
          onDirtyChange={onDirtyChange}
        />
      )}
      {filtering && (
        <FilterSheet
          pipelines={pipelines}
          filters={filters}
          options={filterOptions}
          settings={settings}
          now={now}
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

/** 필터 바텀시트임. 웹 검색 조건과 같은 항목이며 아래에 고른 조건의 건수를 미리 보여줌. 검색어는 목록 위 검색칸이 소유함. */
function FilterSheet({
  pipelines,
  filters,
  options,
  settings,
  now,
  onApply,
  onClose,
}: {
  pipelines: readonly PipelineView[];
  filters: PipelineFilters;
  options: FilterOptions;
  settings?: Settings;
  now: string;
  onApply: (filters: PipelineFilters) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(filters);
  const [problem, setProblem] = useState('');
  const change = (patch: Partial<PipelineFilters>) => setDraft({ ...draft, ...patch });
  const count = filterPipelines(pipelines, draft, now, settings).length;
  const select = (key: keyof FilterOptions, label: string) => (
    <Select
      label={label}
      showLabel
      value={draft[key]}
      options={options[key]}
      onValueChange={(value) => change({ [key]: value })}
    />
  );
  return (
    <BottomSheet
      title="검색 조건"
      note={`조건에 맞는 ${count.toLocaleString('ko-KR')}건`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={() => setDraft({ ...emptyPipelineFilters, keyword: draft.keyword })}>
            초기화
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              if (draft.from && draft.to && draft.from > draft.to)
                return setProblem('최근 업데이트 시작일은 종료일보다 늦을 수 없습니다.');
              onApply(draft);
            }}
          >
            조회
          </Button>
        </>
      }
    >
      {problem && <InlineMessage>{problem}</InlineMessage>}
      <div className="crm-m-status">
        <SegmentedControl
          label="진행 상태"
          showLabel
          value={draft.status}
          options={[
            { value: 'open', label: '진행 중' },
            { value: 'closed', label: '마감' },
            { value: '', label: '전체' },
          ]}
          onValueChange={(status) => change({ status })}
        />
      </div>
      <div className="crm-m-sheet-grid">
        {select('quarter', '분기')}
        <Select
          label="분류"
          showLabel
          value={draft.category}
          options={options.category}
          onValueChange={(category) => setDraft(withCategory(draft, category, pipelines))}
        />
        <Select
          label="업체"
          showLabel
          searchable
          value={draft.company}
          options={companyFilterOptions(pipelines, draft.category)}
          onValueChange={(company) => change({ company })}
        />
        {select('stage', '단계')}
        {select('service', '사업')}
        {select('owner', '담당자')}
        {select('unchecked', '미업데이트 기간')}
        <TextInput
          label="최근 업데이트 시작일"
          showLabel
          type="date"
          value={draft.from}
          onChange={(event) => change({ from: event.target.value })}
        />
        <TextInput
          label="최근 업데이트 종료일"
          showLabel
          type="date"
          value={draft.to}
          onChange={(event) => change({ to: event.target.value })}
        />
      </div>
    </BottomSheet>
  );
}
