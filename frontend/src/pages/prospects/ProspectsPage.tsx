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
  Toast,
} from '../../design-system';
import { ownerName, ownerOptions } from '../../entities/crm/model';
import {
  prospectGroupLabels,
  prospectStatusLabels,
  useProspects,
  type Prospect,
} from '../../entities/crm/prospects';
import { useCompanies, useSave, useSettings } from '../../entities/crm/queries';
import { column, matchesKeyword, useClientTable } from '../../entities/crm/table';
import { ConvertProspectDialog } from '../../features/prospects/ConvertProspectDialog';
import { ProspectDialog } from '../../features/prospects/ProspectDialog';
import { api, errorMessage } from '../../shared/api/client';
import { BottomSheet } from '../../shared/sheet/BottomSheet';
import { downloadExcel } from '../../shared/lib/files';
import { useMobile } from '../../shared/lib/media';
import { ListToolbar, SidePanel, SidePanelState } from '../../shared/panel/SidePanel';
import { ProspectDetails } from './ProspectDetails';
import './prospects.css';

const empty = { keyword: '', status: 'unconverted', group: '', priority: '', owner: '' };
export function ProspectsPage({ onOpenCompany }: { onOpenCompany: (id: string) => void }) {
  const query = useProspects(),
    settings = useSettings(),
    companies = useCompanies();
  const mobile = useMobile();
  const [draft, setDraft] = useState(empty),
    [filters, setFilters] = useState(empty);
  const [selectedId, setSelectedId] = useState('');
  const [editing, setEditing] = useState<Prospect | 'new'>();
  const [converting, setConverting] = useState<Prospect>();
  const [notice, setNotice] = useState('');
  const remove = useSave((item: Prospect) =>
    api('DELETE', `/prospects/${encodeURIComponent(item.id)}`, { updatedAt: item.updatedAt }),
  );
  const rows = useMemo(
    () =>
      (query.data ?? []).filter(
        (row) =>
          (filters.status === 'unconverted'
            ? row.status !== 'converted'
            : !filters.status || row.status === filters.status) &&
          (!filters.group || row.group === filters.group) &&
          (!filters.priority || row.priority === filters.priority) &&
          (!filters.owner || row.ownerId === filters.owner) &&
          matchesKeyword(filters.keyword, [
            row.name,
            ...row.aliases,
            row.legalName,
            row.shopName,
            row.email,
            row.phone,
            row.carrier,
            row.carrierGroup,
            row.memo,
            ...(row.shops ?? []).flatMap((shop) => [
              shop.name,
              shop.shopName,
              shop.email,
              shop.phone,
              shop.carrier,
            ]),
          ]),
      ),
    [query.data, filters],
  );
  const columns = useMemo(
    () => [
      column<Prospect>('name', '법인·업체명', 200, (row) => row.name, { grow: 1 }),
      column<Prospect>('brands', '브랜드', 220, (row) => row.aliases.join(' · '), {
        grow: 1,
      }),
      column<Prospect>('priority', '우선', 64, (row) => row.priority ?? ''),
      column<Prospect>('status', '컨택 상태', 88, (row) => prospectStatusLabels[row.status]),
      column<Prospect>('category', '카테고리', 110, (row) => row.category ?? ''),
      column<Prospect>('carrier', '배송사', 110, (row) => row.carrierGroup || row.carrier || ''),
      column<Prospect>(
        'followers',
        '샵 팔로워 합계',
        100,
        (row) => row.followers?.toLocaleString('ko-KR') ?? '',
        { contentAlign: 'right' },
      ),
      column<Prospect>('owner', '담당자', 88, (row) => ownerName(settings.data, row.ownerId)),
    ],
    [settings.data],
  );
  const { table, sorted, resetPage } = useClientTable(
    rows,
    columns,
    [{ id: 'followers', desc: true }],
    { numbered: true },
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
      setSelectedId('');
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
        <span>
          법인 <strong>{query.data!.length}개</strong> · 원문 샵{' '}
          <strong>{query.data!.reduce((sum, row) => sum + (row.shops?.length ?? 0), 0)}개</strong>
        </span>
        {Object.entries(prospectStatusLabels).map(([status, label]) => (
          <span key={status}>
            {label} <strong>{query.data!.filter((row) => row.status === status).length}개</strong>
          </span>
        ))}
      </div>
      <div className={mobile ? 'crm-prospect-mobile' : 'crm-split crm-split--wide-panel'}>
        {mobile ? (
          <>
            <ListToolbar title="조회 결과" count={sorted.length}>
              <Button variant="primary" onClick={() => setEditing('new')}>
                타겟 등록
              </Button>
            </ListToolbar>
            <div className="crm-prospect-mobile-list">
              {!sorted.length && <EmptyState title="조건에 맞는 타겟 업체가 없습니다." />}
              {table.rows.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  className="crm-prospect-mobile-row"
                  onClick={() => setSelectedId(row.id)}
                >
                  <strong>{row.name}</strong>
                  <span>{row.aliases.join(' · ')}</span>
                  <span>
                    {row.priority ? `${row.priority} · ` : ''}
                    {prospectStatusLabels[row.status]} · 팔로워{' '}
                    {row.followers?.toLocaleString('ko-KR') ?? '-'}
                  </span>
                </button>
              ))}
            </div>
            {table.pagination && <Pagination {...table.pagination} />}
          </>
        ) : (
          <DataTable
            label="영업 타겟팅 업체 목록"
            {...table}
            getRowId={(row) => row.id}
            selectionMode="none"
            activateOnClick
            onRowActivate={(row) => setSelectedId(row.id)}
            isHighlightedRow={(row) => row.id === selectedId}
            emptyDescription="조건에 맞는 타겟 업체가 없습니다."
            toolbar={
              <ListToolbar title="조회 결과" count={sorted.length}>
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
                <Button
                  disabled={!sorted.length}
                  onClick={() =>
                    void downloadExcel(
                      '영업 타겟팅 업체',
                      columns.map((col) => ({ title: col.title, width: col.width })),
                      sorted.map((row) => columns.map((col) => col.getText(row))),
                    ).catch((error) => setNotice(errorMessage(error)))
                  }
                >
                  XLSX 내려받기
                </Button>
              </ListToolbar>
            }
          />
        )}
        {!mobile &&
          (selected ? (
            <SidePanel label="타겟 업체 상세" title={selected.name} actions={actions}>
              <ProspectDetails item={selected} settings={settings.data} />
            </SidePanel>
          ) : (
            <SidePanelState
              label="타겟 업체 상세"
              message="목록에서 타겟 업체를 선택해주세요."
              description="원문 연락처·물류 정보를 확인하고, 실제 컨택 후 관리 업체로 이관합니다."
            />
          ))}
      </div>
      {mobile && selected && (
        <BottomSheet title={selected.name} onClose={() => setSelectedId('')} footer={actions}>
          <ProspectDetails item={selected} settings={settings.data} />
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
            setSelectedId(row.id);
            setNotice('타겟 업체를 저장했습니다.');
          }}
        />
      )}
      {converting && (
        <ConvertProspectDialog
          item={converting}
          onClose={() => setConverting(undefined)}
          onSaved={(result) => {
            setSelectedId(result.prospect.id);
            setNotice(`${result.company.name} 관리 업체에 이관했습니다.`);
          }}
        />
      )}
      {notice && <Toast message={notice} onClose={() => setNotice('')} />}
    </div>
  );
}
