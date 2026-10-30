import { useMemo, useState } from 'react';
import {
  Button,
  DataTable,
  EmptyState,
  FilterPanel,
  Icon,
  Select,
  StatusBadge,
  Toast,
} from '../../design-system';
import { ownerName, ownerOptions, selectionOptions, type Settings } from '../../entities/crm/model';
import { useCompanies, useQuotes, useSettings } from '../../entities/crm/queries';
import {
  expiringSoon,
  latestVersion,
  priced,
  quoteStatusLabels,
  quoteStatusTone,
  quoteViewStatus,
  renewingSoon,
  route,
  type QuoteView,
  type QuoteViewStatus,
} from '../../entities/crm/quotes';
import { useClientTable, column } from '../../entities/crm/table';
import { QuoteCreateDialog, QuoteVersionDialog } from '../../features/quotes/QuoteDialog';
import { errorMessage } from '../../shared/api/client';
import { Expand } from '../../shared/expand/Expand';
import { addDays, downloadExcel, today } from '../../shared/lib/files';
import { useMobile } from '../../shared/lib/media';
import { QuoteDetail } from './QuoteDetail';
import { ListToolbar, SidePanelState } from '../../shared/panel/SidePanel';
import '../../shared/mobile/mobile-list.css';
import './quotes.css';

type OpenLine = (companyId: string, business: string, service: string) => void;
const empty = { status: '', business: '', owner: '', dest: '', expiring: '' };
const allOption = (label: string) => ({ value: '', label });

function quoteColumns(settings: Settings | undefined, now: string) {
  const status = (row: QuoteView) => quoteViewStatus(row, now);
  return [
    column<QuoteView>('companyName', '업체', 130, (row) => row.companyName ?? ''),
    column<QuoteView>('line', '사업 · 서비스', 150, (row) =>
      [row.business, row.service].filter(Boolean).join(' · '),
    ),
    column<QuoteView>('route', '구간', 80, route, { contentAlign: 'center' }),
    column<QuoteView>('version', '버전', 56, (row) => `v${latestVersion(row)?.version ?? 1}`, {
      contentAlign: 'center',
    }),
    column<QuoteView>('status', '상태', 90, (row) => quoteStatusLabels[status(row)], {
      tone: (row) => quoteStatusTone[status(row)],
    }),
    column<QuoteView>('sentAt', '발송일', 100, (row) => latestVersion(row)?.sentAt ?? ''),
    column<QuoteView>(
      'validUntil',
      '유효기간',
      100,
      (row) => latestVersion(row)?.validUntil ?? '',
      {
        tone: (row) => (expiringSoon(row, now, addDays(now, 7)) ? 'warning' : undefined),
      },
    ),
    column<QuoteView>('volume', '월 물량', 110, (row) => {
      const version = latestVersion(row);
      return version?.volume === undefined
        ? ''
        : `${version.volume.toLocaleString('ko-KR')} ${version.unit ?? ''}`.trim();
    }),
    column<QuoteView>('unitPrice', '단가', 100, (row) =>
      priced(latestVersion(row)?.unitPrice, latestVersion(row)?.currency),
    ),
    column<QuoteView>('monthlyRevenue', '예상 월 매출', 120, (row) =>
      priced(latestVersion(row)?.monthlyRevenue, latestVersion(row)?.currency),
    ),
    column<QuoteView>('startAt', '개시 예정', 100, (row) => row.startAt ?? ''),
    column<QuoteView>('owner', '담당자', 80, (row) => ownerName(settings, row.ownerId)),
  ];
}

/**
 * 견적·계약 메뉴임(기획 12장). 견적 목록(7:3)과 오른쪽 견적·계약 카드이며 휴대폰은 카드 목록에서 제자리로 펼침.
 * 상태 '만료'는 유효기간으로 계산한 화면 값임. 목록 위에 유효기간 7일 내 만료·갱신 60일 내 건수를 보여줌.
 */
export function QuotesPage({ onOpenLine }: { onOpenLine: OpenLine }) {
  const mobile = useMobile();
  const settings = useSettings();
  const companies = useCompanies();
  const quotes = useQuotes();
  const now = today();
  const [draft, setDraft] = useState(empty);
  const [filters, setFilters] = useState(empty);
  const [selectedId, setSelectedId] = useState<string>();
  const [dirty, setDirty] = useState(false);
  const [creating, setCreating] = useState(false);
  const [versioning, setVersioning] = useState<QuoteView>();
  const [notice, setNotice] = useState('');

  const in7 = addDays(now, 7);
  const in60 = addDays(now, 60);
  const all = quotes.data ?? [];
  const rows = useMemo(
    () =>
      all
        .filter(
          (row) =>
            (!filters.status || quoteViewStatus(row, now) === filters.status) &&
            (!filters.business || row.business === filters.business) &&
            (!filters.owner || row.ownerId === filters.owner) &&
            (!filters.dest || row.dest === filters.dest) &&
            (!filters.expiring || expiringSoon(row, now, in7)),
        )
        .sort((a, b) =>
          (latestVersion(b)?.sentAt || '9999').localeCompare(latestVersion(a)?.sentAt || '9999'),
        ),
    [all, filters, now, in7],
  );
  const columns = useMemo(() => quoteColumns(settings.data, now), [settings.data, now]);
  const { table, sorted, resetPage } = useClientTable(rows, columns, [], { numbered: true });
  const selected = all.find((row) => row.id === selectedId);
  const expiring = all.filter((row) => expiringSoon(row, now, in7)).length;
  const renewing = all.filter((row) => renewingSoon(row, now, in60)).length;
  const dests = [...new Set(all.map((row) => row.dest).filter(Boolean) as string[])].sort();

  function choose(id?: string) {
    if (id === selectedId) return;
    if (dirty && !window.confirm('저장하지 않은 변경이 있습니다. 변경을 버리고 이동할까요?'))
      return;
    setDirty(false);
    setSelectedId(id);
  }
  // 견적 등록은 저장 뒤 새 견적으로 옮기므로, 수정 중이면 먼저 확인함.
  function startCreate() {
    if (dirty && !window.confirm('저장하지 않은 변경이 있습니다. 변경을 버리고 견적을 등록할까요?'))
      return;
    setDirty(false);
    setCreating(true);
  }
  // 수정 중에 새 버전을 더하면 열린 칸이 이전 버전 값이 되므로 먼저 저장·취소하게 함.
  function startVersion(row: QuoteView) {
    if (dirty) return setNotice('수정 중인 견적이 있습니다. 먼저 저장하거나 취소해주세요.');
    setVersioning(row);
  }
  const openLine = (row: QuoteView) => onOpenLine(row.companyId, row.business, row.service ?? '');
  // 조회 전·실패 때는 '0건'으로 보이지 않게 요약을 비움.
  const summary = quotes.data
    ? `유효기간 7일 내 만료 ${expiring}건 · 갱신 60일 내 ${renewing}건`
    : '';
  const failure = quotes.error ?? companies.error ?? undefined;

  const detail = (row: QuoteView, inline: boolean) => (
    <QuoteDetail
      key={row.id}
      quote={row}
      settings={settings.data}
      inline={inline}
      onNotice={setNotice}
      onDirtyChange={setDirty}
      onOpenLine={() => openLine(row)}
      onNewVersion={() => startVersion(row)}
      onDeleted={() => setSelectedId(undefined)}
    />
  );
  const overlays = (
    <>
      {creating && (
        <QuoteCreateDialog
          companies={companies.data ?? []}
          onClose={() => setCreating(false)}
          onSaved={(quote) => {
            setNotice('견적을 등록했습니다.');
            setSelectedId(quote.id);
          }}
        />
      )}
      {versioning && (
        <QuoteVersionDialog
          quote={versioning}
          onClose={() => setVersioning(undefined)}
          onSaved={(quote) => setNotice(`v${quote.versions.length}을 등록했습니다.`)}
        />
      )}
      {notice && <Toast message={notice} onClose={() => setNotice('')} />}
    </>
  );

  if (mobile)
    return (
      <div className="crm-m">
        <div className="crm-m-screen">
          {/* 검색 줄이 없는 화면이라 상태 칩 줄의 오른쪽 끝에 등록을 둠(다른 화면의 필터 옆 자리와 같음). */}
          <div className="crm-m-search-row">
            <div className="crm-m-chips" role="group" aria-label="빠른 조건">
              {(['', 'negotiating', 'sent', 'accepted', 'expired'] as const).map((value) => (
                <button
                  key={value || 'all'}
                  type="button"
                  className="crm-m-chip"
                  aria-pressed={filters.status === value}
                  onClick={() => setFilters({ ...filters, status: value })}
                >
                  {value ? quoteStatusLabels[value as QuoteViewStatus] : '전체'}
                </button>
              ))}
            </div>
            <Button
              variant="primary"
              className="crm-m-register"
              disabled={!companies.data}
              onClick={startCreate}
            >
              등록
            </Button>
          </div>
          <div className="crm-m-toolbar crm-m-toolbar--spaced">
            <strong>
              견적 <span>{quotes.data ? `${rows.length.toLocaleString('ko-KR')}건` : '-'}</span>
            </strong>
          </div>
          {summary && <p className="crm-m-note crm-quote-m-summary">{summary}</p>}
          <div className="crm-m-list">
            {quotes.isPending ? (
              <EmptyState title="견적을 불러오고 있습니다." />
            ) : failure ? (
              <EmptyState
                title="견적을 불러오지 못했습니다."
                description={errorMessage(failure)}
                action={<Button onClick={() => void quotes.refetch()}>다시 시도</Button>}
              />
            ) : !rows.length ? (
              <EmptyState title="조건에 맞는 견적이 없습니다." />
            ) : (
              <div className="crm-m-cards">
                {rows.map((row) => {
                  const open = row.id === selectedId;
                  const status = quoteViewStatus(row, now);
                  const version = latestVersion(row);
                  return (
                    <article key={row.id} className="crm-m-card" data-open={open}>
                      <button
                        type="button"
                        className="crm-m-card-head"
                        aria-expanded={open}
                        onClick={() => choose(open ? undefined : row.id)}
                      >
                        <span className="crm-m-card-title">
                          <strong>{row.companyName}</strong>
                          <StatusBadge tone={quoteStatusTone[status]}>
                            {quoteStatusLabels[status]}
                          </StatusBadge>
                          <Icon name="chevron" size="sm" className="crm-m-chevron" aria-hidden />
                        </span>
                        <span className="crm-m-line">
                          {[row.business, row.service, route(row), `v${version?.version ?? 1}`]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        <span className="crm-m-meta">
                          {[
                            priced(version?.monthlyRevenue, version?.currency) &&
                              `월 ${priced(version?.monthlyRevenue, version?.currency)}`,
                            row.startAt && `${row.startAt} 개시`,
                            ownerName(settings.data, row.ownerId),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </button>
                      <Expand open={open}>{open && detail(row, true)}</Expand>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        {overlays}
      </div>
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
          label="상태"
          width="standard"
          value={draft.status}
          options={[
            allOption('전체 상태'),
            ...(['draft', 'sent', 'negotiating', 'accepted', 'expired'] as const).map((value) => ({
              value,
              label: quoteStatusLabels[value],
            })),
          ]}
          onValueChange={(status) => setDraft({ ...draft, status })}
        />
        <Select
          label="사업"
          width="standard"
          value={draft.business}
          options={[allOption('전체 사업'), ...selectionOptions(settings.data, 'serviceType')]}
          onValueChange={(business) => setDraft({ ...draft, business })}
        />
        <Select
          label="담당자"
          width="standard"
          value={draft.owner}
          options={[allOption('전체 담당자'), ...ownerOptions(settings.data)]}
          onValueChange={(owner) => setDraft({ ...draft, owner })}
        />
        <Select
          label="도착 국가"
          width="standard"
          value={draft.dest}
          options={[allOption('전체 국가'), ...dests.map((value) => ({ value, label: value }))]}
          onValueChange={(dest) => setDraft({ ...draft, dest })}
        />
        <Select
          label="유효기간"
          width="standard"
          value={draft.expiring}
          options={[allOption('전체'), { value: '7', label: '7일 내 만료' }]}
          onValueChange={(expiring) => setDraft({ ...draft, expiring })}
        />
      </FilterPanel>
      <div className="crm-split">
        <DataTable
          label="견적·계약 목록"
          {...table}
          getRowId={(row) => row.id}
          selectionMode="none"
          activateOnClick
          onRowActivate={(row) => choose(row.id)}
          isHighlightedRow={(row) => row.id === selectedId}
          loading={quotes.isPending || companies.isPending}
          error={failure ? errorMessage(failure) : undefined}
          onRetry={() => {
            void quotes.refetch();
            void companies.refetch();
          }}
          emptyDescription="조건에 맞는 견적이 없습니다. 견적 등록으로 파이프라인 줄에 견적을 붙입니다."
          toolbar={
            <ListToolbar title="견적" count={sorted.length}>
              <span className="crm-muted">{summary}</span>
              <Button variant="primary" disabled={!companies.data} onClick={startCreate}>
                견적 등록
              </Button>
              <Button disabled={!selected} onClick={() => selected && startVersion(selected)}>
                새 버전
              </Button>
              <Button
                disabled={!sorted.length}
                onClick={() =>
                  void downloadExcel(
                    '견적계약',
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
        {selected ? (
          detail(selected, false)
        ) : (
          <SidePanelState
            label="견적·계약 정보"
            message="목록에서 견적을 선택해주세요."
            description="행을 누르면 견적·계약·인계 체크리스트를 이곳에서 보고 고칩니다."
          />
        )}
      </div>
      {overlays}
    </div>
  );
}
