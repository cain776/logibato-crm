import { useState } from 'react';
import { Button, Icon, Select } from '../../design-system';
import { ownerOptions, type Settings } from '../../entities/crm/model';
import {
  prospectGroupLabels,
  prospectStatusLabels,
  type Prospect,
} from '../../entities/crm/prospects';
import { getCurrentUserId } from '../../shared/api/client';
import { BottomSheet } from '../../shared/sheet/BottomSheet';
import { companyKeywordMatches } from './prospect-views';

export type ProspectFilters = {
  keyword: string;
  status: string;
  group: string;
  priority: string;
  owner: string;
};
export const emptyProspectFilters: ProspectFilters = {
  keyword: '',
  status: 'unconverted',
  group: '',
  priority: '',
  owner: '',
};

/** 검색어를 뺀 조건(컨택 상태·대상 구분·우선순위·담당자)에 맞는지 봄. 웹 표와 휴대폰 목록이 같이 씀. */
export const matchesProspectFilters = (row: Prospect, filters: ProspectFilters) =>
  (filters.status === 'unconverted'
    ? row.status !== 'converted'
    : !filters.status || row.status === filters.status) &&
  (!filters.group || row.group === filters.group) &&
  (!filters.priority || row.priority === filters.priority) &&
  (!filters.owner || row.ownerId === filters.owner);

/** 기본값(미이관)과 다른 조건의 수임. 필터 버튼의 숫자로 보여줌. */
const changedCount = (filters: ProspectFilters) =>
  (filters.status !== 'unconverted' ? 1 : 0) +
  (filters.group ? 1 : 0) +
  (filters.priority ? 1 : 0) +
  (filters.owner ? 1 : 0);

/**
 * 휴대폰 영업 타겟팅의 검색 줄임(파이프라인과 같은 배치). 검색어는 바로 걸러지고,
 * 나머지 조건은 필터 바텀시트에서 고름. 빠른 칩은 미이관·내 담당·주요 타겟의 지름길이며 등록 버튼은 필터 오른쪽에 둠.
 */
export function ProspectMobileFilter({
  rows,
  filters,
  settings,
  onChange,
  onRegister,
}: {
  rows: readonly Prospect[];
  filters: ProspectFilters;
  settings?: Settings;
  onChange: (filters: ProspectFilters) => void;
  onRegister: () => void;
}) {
  const me = getCurrentUserId();
  const [filtering, setFiltering] = useState(false);
  const set = (patch: Partial<ProspectFilters>) => onChange({ ...filters, ...patch });
  const changed = changedCount(filters);
  const chips = [
    {
      label: '미이관',
      on: filters.status === 'unconverted',
      onClick: () => set({ status: filters.status === 'unconverted' ? '' : 'unconverted' }),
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
    {
      label: prospectGroupLabels.primary,
      on: filters.group === 'primary',
      onClick: () => set({ group: filters.group === 'primary' ? '' : 'primary' }),
    },
  ];
  return (
    <>
      <div className="crm-m-search-row">
        <label className="crm-m-search">
          <Icon name="search" aria-hidden />
          <input
            type="search"
            placeholder="브랜드·법인·연락처"
            aria-label="브랜드·법인·연락처·배송사"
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
            onClick={chip.onClick}
          >
            {chip.label}
          </button>
        ))}
      </div>
      {filtering && (
        <FilterSheet
          rows={rows}
          filters={filters}
          settings={settings}
          onApply={(next) => {
            onChange(next);
            setFiltering(false);
          }}
          onClose={() => setFiltering(false)}
        />
      )}
    </>
  );
}

/** 필터 바텀시트임. 웹 검색 조건과 같은 항목이며 아래에 고른 조건의 법인 수를 미리 보여줌. 검색어는 검색 줄이 소유함. */
function FilterSheet({
  rows,
  filters,
  settings,
  onApply,
  onClose,
}: {
  rows: readonly Prospect[];
  filters: ProspectFilters;
  settings?: Settings;
  onApply: (filters: ProspectFilters) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(filters);
  const change = (patch: Partial<ProspectFilters>) => setDraft({ ...draft, ...patch });
  const count = rows.filter(
    (row) => matchesProspectFilters(row, draft) && companyKeywordMatches(draft.keyword, row),
  ).length;
  return (
    <BottomSheet
      title="검색 조건"
      note={`조건에 맞는 법인 ${count.toLocaleString('ko-KR')}개`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={() => setDraft({ ...emptyProspectFilters, keyword: draft.keyword })}>
            초기화
          </Button>
          <Button variant="primary" onClick={() => onApply(draft)}>
            조회
          </Button>
        </>
      }
    >
      <div className="crm-m-sheet-grid">
        <Select
          label="컨택 상태"
          showLabel
          value={draft.status}
          options={[
            { value: '', label: '전체 상태' },
            { value: 'unconverted', label: '미이관' },
            ...Object.entries(prospectStatusLabels).map(([value, label]) => ({ value, label })),
          ]}
          onValueChange={(status) => change({ status })}
        />
        <Select
          label="대상 구분"
          showLabel
          value={draft.group}
          options={[
            { value: '', label: '전체 대상' },
            ...Object.entries(prospectGroupLabels).map(([value, label]) => ({ value, label })),
          ]}
          onValueChange={(group) => change({ group })}
        />
        <Select
          label="우선순위"
          showLabel
          value={draft.priority}
          options={[
            { value: '', label: '전체 우선순위' },
            ...['A', 'B', 'C'].map((value) => ({ value, label: value })),
          ]}
          onValueChange={(priority) => change({ priority })}
        />
        <Select
          label="담당자"
          showLabel
          value={draft.owner}
          options={[{ value: '', label: '전체 담당자' }, ...ownerOptions(settings)]}
          onValueChange={(owner) => change({ owner })}
        />
      </div>
    </BottomSheet>
  );
}
