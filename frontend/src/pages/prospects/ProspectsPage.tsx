import { useMemo, useState } from 'react';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  FilterPanel,
  KeywordSearch,
  Pagination,
  Select,
  StatusBadge,
  Toast,
} from '../../design-system';
import { ownerOptions } from '../../entities/crm/model';
import {
  prospectGroupLabels,
  prospectStatusLabels,
  prospectStatusTone,
  useProspects,
  type Prospect,
} from '../../entities/crm/prospects';
import { useCompanies, useSave, useSettings } from '../../entities/crm/queries';
import { useClientTable } from '../../entities/crm/table';
import { ConvertProspectDialog } from '../../features/prospects/ConvertProspectDialog';
import { ProspectDialog } from '../../features/prospects/ProspectDialog';
import { api, errorMessage } from '../../shared/api/client';
import { BottomSheet } from '../../shared/sheet/BottomSheet';
import { downloadExcel } from '../../shared/lib/files';
import { useMobile } from '../../shared/lib/media';
import { ListToolbar, SidePanel, SidePanelState } from '../../shared/panel/SidePanel';
import { Toggle } from '../../shared/toggle/Toggle';
import { ProspectDetails } from './ProspectDetails';
import {
  brandColumns,
  brandName,
  brandRows,
  companyColumns,
  companyKeywordMatches,
  prospectViewOptions,
  type ProspectView,
} from './prospect-views';
import {
  emptyProspectFilters as empty,
  matchesProspectFilters,
  ProspectMobileFilter,
} from './ProspectMobileFilter';
import './prospects.css';

/** 휴대폰 카드 제목 옆 배지: 우선순위(있을 때) · 컨택 상태. */
const prospectBadges = (row: Prospect) => (
  <>
    {row.priority && <StatusBadge tone="info">{`우선순위 ${row.priority}`}</StatusBadge>}
    <StatusBadge tone={prospectStatusTone[row.status]}>
      {prospectStatusLabels[row.status]}
    </StatusBadge>
  </>
);
const followersText = (value?: number) => `팔로워 ${value?.toLocaleString('ko-KR') ?? '-'}`;

export function ProspectsPage({ onOpenCompany }: { onOpenCompany: (id: string) => void }) {
  const query = useProspects(),
    settings = useSettings(),
    companies = useCompanies();
  const mobile = useMobile();
  const [draft, setDraft] = useState(empty),
    [filters, setFilters] = useState(empty);
  const [view, setView] = useState<ProspectView>('company');
  // 브랜드 행을 고르면 법인 ID와 샵 순번을 함께 둠. 상세·수정·이관은 법인 단위임.
  const [selectedId, setSelectedId] = useState('');
  const [selectedShop, setSelectedShop] = useState<number>();
  const select = (id: string, shop?: number) => {
    setSelectedId(id);
    setSelectedShop(shop);
  };
  const [editing, setEditing] = useState<Prospect | 'new'>();
  const [converting, setConverting] = useState<Prospect>();
  const [notice, setNotice] = useState('');
  const remove = useSave((item: Prospect) =>
    api('DELETE', `/prospects/${encodeURIComponent(item.id)}`, { updatedAt: item.updatedAt }),
  );
  const rows = useMemo(
    () => (query.data ?? []).filter((row) => matchesProspectFilters(row, filters)),
    [query.data, filters],
  );
  const companyList = useMemo(
    () => rows.filter((row) => companyKeywordMatches(filters.keyword, row)),
    [rows, filters.keyword],
  );
  const brandList = useMemo(() => brandRows(rows, filters.keyword), [rows, filters.keyword]);
  const columns = useMemo(() => companyColumns(settings.data), [settings.data]);
  const brandCols = useMemo(() => brandColumns(settings.data), [settings.data]);
  const companyTable = useClientTable(companyList, columns, [{ id: 'followers', desc: true }], {
    numbered: true,
  });
  const brandTable = useClientTable(brandList, brandCols, [{ id: 'followers', desc: true }], {
    numbered: true,
  });
  const count = view === 'brand' ? brandTable.sorted.length : companyTable.sorted.length;
  const pagination = view === 'brand' ? brandTable.table.pagination : companyTable.table.pagination;
  const resetPage = () => {
    companyTable.resetPage();
    brandTable.resetPage();
  };
  // 보고 있는 단위의 열·행 그대로 내려받음.
  const download = () =>
    (view === 'brand'
      ? downloadExcel(
          '영업 타겟팅 브랜드',
          brandCols.map((col) => ({ title: col.title, width: col.width })),
          brandTable.sorted.map((row) => brandCols.map((col) => col.getText(row))),
        )
      : downloadExcel(
          '영업 타겟팅 업체',
          columns.map((col) => ({ title: col.title, width: col.width })),
          companyTable.sorted.map((row) => columns.map((col) => col.getText(row))),
        )
    ).catch((error) => setNotice(errorMessage(error)));
  const viewToggle = (
    <Toggle
      label="보기 단위"
      value={view}
      options={prospectViewOptions}
      onChange={(next) => setView(next as ProspectView)}
    />
  );
  const selected = query.data?.find((row) => row.id === selectedId);
  const failure = query.error || settings.error || companies.error;
  const pending = query.isPending || settings.isPending || companies.isPending;
  const retry = () => {
    void query.refetch();
    void settings.refetch();
    void companies.refetch();
  };
  async function destroy() {
    if (
      !selected ||
      selected.status === 'converted' ||
      !window.confirm(`'${selected.name}' 타겟을 삭제할까요?`)
    )
      return;
    try {
      await remove.mutateAsync(selected);
      select('');
      setNotice('타겟 업체를 삭제했습니다.');
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }
  const actions = selected && (
    <>
      {selected.status === 'converted' ? (
        <Button variant="primary" onClick={() => onOpenCompany(selected.companyId!)}>
          관리 업체 열기
        </Button>
      ) : (
        <>
          <Button onClick={() => setEditing(selected)}>수정</Button>
          <Button variant="primary" onClick={() => setConverting(selected)}>
            관리 업체로 이관
          </Button>
        </>
      )}
    </>
  );
  if (failure || pending)
    return (
      <Card>
        <EmptyState
          title={
            failure
              ? '영업 타겟 정보를 불러오지 못했습니다.'
              : '영업 타겟 정보를 불러오고 있습니다.'
          }
          description={failure ? errorMessage(failure) : undefined}
          action={failure ? <Button onClick={retry}>다시 시도</Button> : undefined}
        />
      </Card>
    );
  // 휴대폰은 검색 줄·필터 시트가 조건을 바로 적용하고, 웹은 검색 조건 패널에서 조회를 눌러 적용함.
  const summary = (
    <>
      <span>
        <small>법인</small>
        <strong>{query.data!.length}개</strong>
      </span>
      <span>
        <small>원문 샵</small>
        <strong>{query.data!.reduce((sum, row) => sum + (row.shops?.length ?? 0), 0)}개</strong>
      </span>
      {Object.entries(prospectStatusLabels).map(([status, label]) => (
        <span key={status}>
          <small>{label}</small>
          <strong>{query.data!.filter((row) => row.status === status).length}개</strong>
        </span>
      ))}
    </>
  );
  const overlays = (
    <>
      {mobile && selected && (
        <BottomSheet title={selected.name} onClose={() => select('')} footer={actions}>
          <ProspectDetails
            item={selected}
            settings={settings.data}
            shopIndex={view === 'brand' ? selectedShop : undefined}
          />
          {selected.status !== 'converted' && (
            <Button variant="danger" disabled={remove.isPending} onClick={() => void destroy()}>
              타겟 삭제
            </Button>
          )}
        </BottomSheet>
      )}
      {editing && (
        <ProspectDialog
          item={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(undefined)}
          onSaved={(row) => {
            select(row.id, row.id === selectedId ? selectedShop : undefined);
            setNotice('타겟 업체를 저장했습니다.');
          }}
        />
      )}
      {converting && (
        <ConvertProspectDialog
          item={converting}
          onClose={() => setConverting(undefined)}
          onSaved={(result) => {
            select(result.prospect.id, selectedShop);
            setNotice(`${result.company.name} 관리 업체에 이관했습니다.`);
          }}
        />
      )}
      {notice && <Toast message={notice} onClose={() => setNotice('')} />}
    </>
  );

  // 휴대폰은 검색 줄·필터 시트가 조건을 바로 적용하고, 웹은 검색 조건 패널에서 조회를 눌러 적용함.
  if (mobile)
    return (
      <div className="crm-m">
        <div className="crm-m-screen">
          <ProspectMobileFilter
            rows={query.data!}
            filters={filters}
            settings={settings.data}
            onChange={(next) => {
              setDraft(next);
              setFilters(next);
              resetPage();
            }}
            onRegister={() => setEditing('new')}
          />
          <div className="crm-prospect-summary" aria-label="타겟 현황">
            {summary}
          </div>
          <div className="crm-prospect-mobile">
            <div className="crm-m-toolbar crm-m-toolbar--spaced">
              <strong>
                조회 결과 <span>{count.toLocaleString('ko-KR')}건</span>
              </strong>
              {viewToggle}
            </div>
            {/* 파이프라인과 같은 카드 목록임. 카드를 누르면 아래 창(바텀시트)에 상세를 엶. */}
            <div className="crm-m-list">
              {!count && <EmptyState title="조건에 맞는 타겟 업체가 없습니다." />}
              <div className="crm-m-cards">
                {view === 'brand'
                  ? brandTable.table.rows.map((row) => (
                      <article key={row.key} className="crm-m-card">
                        <button
                          type="button"
                          className="crm-m-card-head"
                          onClick={() => select(row.prospect.id, row.index)}
                        >
                          <span className="crm-m-card-title">
                            <strong>{brandName(row)}</strong>
                            {prospectBadges(row.prospect)}
                          </span>
                          <span className="crm-m-line">{row.prospect.name}</span>
                          <span className="crm-m-meta">
                            {followersText((row.shop ?? row.prospect).followers)}
                          </span>
                        </button>
                      </article>
                    ))
                  : companyTable.table.rows.map((row) => (
                      <article key={row.id} className="crm-m-card">
                        <button
                          type="button"
                          className="crm-m-card-head"
                          onClick={() => select(row.id)}
                        >
                          <span className="crm-m-card-title">
                            <strong>{row.name}</strong>
                            {prospectBadges(row)}
                          </span>
                          <span className="crm-m-line">{row.aliases.join(' · ') || '-'}</span>
                          <span className="crm-m-meta">{followersText(row.followers)}</span>
                        </button>
                      </article>
                    ))}
              </div>
            </div>
            {pagination && <Pagination {...pagination} />}
          </div>
        </div>
        {overlays}
      </div>
    );

  const toolbar = (
    <ListToolbar title="조회 결과" count={count}>
      {viewToggle}
      <Button variant="primary" onClick={() => setEditing('new')}>
        타겟 등록
      </Button>
      <Button
        variant="danger"
        disabled={!selected || selected.status === 'converted' || remove.isPending}
        onClick={() => void destroy()}
      >
        삭제
      </Button>
      <Button disabled={!count} onClick={() => void download()}>
        XLSX 내려받기
      </Button>
    </ListToolbar>
  );
  return (
    <div className="crm-page">
      <FilterPanel
        onReset={() => {
          setDraft(empty);
          setFilters(empty);
          resetPage();
        }}
        onSearch={(event) => {
          event.preventDefault();
          setFilters(draft);
          resetPage();
        }}
      >
        <Select
          label="컨택 상태"
          width="standard"
          value={draft.status}
          options={[
            { value: '', label: '전체 상태' },
            { value: 'unconverted', label: '미이관' },
            ...Object.entries(prospectStatusLabels).map(([value, label]) => ({ value, label })),
          ]}
          onValueChange={(status) => setDraft({ ...draft, status })}
        />
        <Select
          label="대상 구분"
          width="standard"
          value={draft.group}
          options={[
            { value: '', label: '전체 대상' },
            ...Object.entries(prospectGroupLabels).map(([value, label]) => ({ value, label })),
          ]}
          onValueChange={(group) => setDraft({ ...draft, group })}
        />
        <Select
          label="우선순위"
          width="standard"
          value={draft.priority}
          options={[
            { value: '', label: '전체 우선순위' },
            ...['A', 'B', 'C'].map((value) => ({ value, label: value })),
          ]}
          onValueChange={(priority) => setDraft({ ...draft, priority })}
        />
        <Select
          label="담당자"
          width="standard"
          value={draft.owner}
          options={[{ value: '', label: '전체 담당자' }, ...ownerOptions(settings.data)]}
          onValueChange={(owner) => setDraft({ ...draft, owner })}
        />
        <KeywordSearch
          label="브랜드·법인·연락처·배송사"
          value={draft.keyword}
          onChange={(keyword) => setDraft({ ...draft, keyword })}
        />
      </FilterPanel>
      <div className="crm-prospect-summary" aria-label="타겟 현황">
        {summary}
      </div>
      <div className="crm-split crm-split--wide-panel">
        {view === 'brand' ? (
          <DataTable
            key="brand"
            label="영업 타겟팅 브랜드 목록"
            {...brandTable.table}
            getRowId={(row) => row.key}
            selectionMode="none"
            activateOnClick
            onRowActivate={(row) => select(row.prospect.id, row.index)}
            isHighlightedRow={(row) => row.prospect.id === selectedId && row.index === selectedShop}
            emptyDescription="조건에 맞는 브랜드가 없습니다."
            toolbar={toolbar}
          />
        ) : (
          <DataTable
            key="company"
            label="영업 타겟팅 업체 목록"
            {...companyTable.table}
            getRowId={(row) => row.id}
            selectionMode="none"
            activateOnClick
            onRowActivate={(row) => select(row.id)}
            isHighlightedRow={(row) => row.id === selectedId}
            emptyDescription="조건에 맞는 타겟 업체가 없습니다."
            toolbar={toolbar}
          />
        )}
        {selected ? (
          <SidePanel label="타겟 업체 상세" title={selected.name} actions={actions}>
            <ProspectDetails
              item={selected}
              settings={settings.data}
              shopIndex={view === 'brand' ? selectedShop : undefined}
            />
          </SidePanel>
        ) : (
          <SidePanelState
            label="타겟 업체 상세"
            message="목록에서 타겟 업체를 선택해주세요."
            description="원문 연락처·물류 정보를 확인하고, 실제 컨택 후 관리 업체로 이관합니다."
          />
        )}
      </div>
      {overlays}
    </div>
  );
}
