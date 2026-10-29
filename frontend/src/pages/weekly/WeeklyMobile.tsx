import { useRef, useState } from 'react';
import {
  Button,
  EmptyState,
  Icon,
  InlineMessage,
  SegmentedControl,
  Select,
  StatusBadge,
  TextInput,
} from '../../design-system';
import {
  caseStatusLabels,
  caseStatusTone,
  isoWeek,
  ownerName,
  ownerOptions,
  pipelineStageLabel,
  pipelineStageTone,
  weekMonday,
  type CaseView,
  type CompanyView,
  type Settings,
} from '../../entities/crm/model';
import { pipelineForCase } from '../../entities/crm/pipelines';
import { useCases, useCompanies, useSettings } from '../../entities/crm/queries';
import { CaseDialog } from '../../features/activities/CaseDialog';
import { ReportGenerateMobile } from '../../features/weekly/ReportGenerateMobile';
import { errorMessage, getCurrentUserId } from '../../shared/api/client';
import { Expand } from '../../shared/expand/Expand';
import { useRevealOpenCard } from '../../shared/expand/reveal';
import { today } from '../../shared/lib/files';
import { BottomSheet } from '../../shared/sheet/BottomSheet';
import {
  businessOptions,
  emptyCheckFilters,
  filterCheckRows,
  openCaseRows,
  useCaseActions,
  type CheckFilters,
} from './weekly-cases';
import '../../shared/mobile/mobile-list.css';
import './weekly-mobile.css';
import './weekly.css';

type CheckView = 'company' | 'date';
const views = [
  { value: 'company', label: '업체별' },
  { value: 'date', label: '일자별' },
];
const mmdd = (date?: string) => (date ? date.slice(5).replace('-', '/') : '-');
const addDays = (date: string, days: number) => {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};

/**
 * 휴대폰 업체 점검임(디자인 '업체 점검 · 안건 점검 + 주간 보고 생성'). 헤더 탭(안건 점검·주간 보고)은 CrmApp이 둠.
 * 안건 점검은 업체별·일자별 묶음 카드이며, 카드를 열면 수정 · 주간 점검 표시/해제 · 삭제와 파이프라인 안건 열기가 나옴.
 * 주간 보고는 생성·복사·XLSX·확정만 두고 가져오기(원문 붙여넣기)는 웹 전용임.
 */
export function WeeklyMobile({
  tab,
  checkView,
  onCheckViewChange,
  week,
  onWeekChange,
  onOpenCase,
  onNotice,
}: {
  tab: 'today' | 'report';
  checkView: CheckView;
  onCheckViewChange: (view: CheckView) => void;
  week: string;
  onWeekChange: (week: string) => void;
  onOpenCase: (companyId: string, caseId: string) => void;
  onNotice: (message: string) => void;
}) {
  if (tab === 'report')
    return (
      <div className="crm-week crm-m-report">
        <SegmentedControl
          label="주간 보고 작업"
          value="generate"
          options={[
            { value: 'import', label: '가져오기', disabled: true },
            { value: 'generate', label: '보고서 생성' },
          ]}
          onValueChange={() => undefined}
        />
        <p className="lb-help-text lb-help-text--plain">
          가져오기(원문 붙여넣기)는 미리보기 확인이 필요해 웹에서만 제공합니다.
        </p>
        <ReportGenerateMobile week={week} onWeekChange={onWeekChange} onNotice={onNotice} />
      </div>
    );
  return (
    <CheckMobile
      key={checkView}
      view={checkView}
      onViewChange={onCheckViewChange}
      onOpenCase={onOpenCase}
      onNotice={onNotice}
    />
  );
}

type Group = {
  key: string;
  label: string;
  danger?: boolean;
  stage?: CompanyView;
  items: CaseView[];
};

function CheckMobile({
  view,
  onViewChange,
  onOpenCase,
  onNotice,
}: {
  view: CheckView;
  onViewChange: (view: CheckView) => void;
  onOpenCase: (companyId: string, caseId: string) => void;
  onNotice: (message: string) => void;
}) {
  const settings = useSettings();
  const companies = useCompanies();
  const cases = useCases();
  const actions = useCaseActions(onNotice);
  const [filters, setFilters] = useState(emptyCheckFilters);
  const [filtering, setFiltering] = useState(false);
  const [open, setOpen] = useState<string>();
  const [dialog, setDialog] = useState<{ item?: CaseView; initialCompanyId?: string }>();
  const list = useRef<HTMLDivElement>(null);
  const now = today();
  const me = getCurrentUserId();
  const monday = weekMonday(isoWeek(now));
  const sunday = addDays(monday, 6);

  const rows = openCaseRows(cases.data ?? []);
  const filtered = filterCheckRows(rows, filters);
  const companyOf = (id: string) => companies.data?.find((company) => company.id === id);
  const pipelineOf = (row: CaseView) => pipelineForCase(companyOf(row.companyId), row);
  const pending = cases.isPending || companies.isPending || settings.isPending;
  const failure = cases.error ?? companies.error ?? settings.error ?? undefined;
  const ready = !pending && !failure;
  const item = rows.find((row) => row.id === open);

  // 카드를 펼치면 그 카드가 목록 맨 위에 오도록 옮김.
  useRevealOpenCard(list, open, pending);

  // 업체별은 업체·사업으로, 일자별은 종료일로 묶음. 종료일이 없는 안건은 마지막임.
  const groupsByKey = new Map<string, Group>();
  const ordered =
    view === 'date'
      ? [...filtered].sort(
          (a, b) =>
            (a.nextActionAt ?? '9999').localeCompare(b.nextActionAt ?? '9999') ||
            (a.companyName ?? '').localeCompare(b.companyName ?? '', 'ko'),
        )
      : filtered;
  for (const row of ordered) {
    const key =
      view === 'date' ? (row.nextActionAt ?? '') : `${row.companyId}|${row.business ?? ''}`;
    const existing = groupsByKey.get(key);
    if (existing) existing.items.push(row);
    else if (view === 'date') {
      const overdue = !!row.nextActionAt && row.nextActionAt < now;
      groupsByKey.set(key, {
        key,
        label: row.nextActionAt ? `${row.nextActionAt}${overdue ? ' · 지남' : ''}` : '종료일 없음',
        danger: overdue,
        items: [row],
      });
    } else {
      groupsByKey.set(key, {
        key,
        label: [row.companyName, row.business].filter(Boolean).join(' · '),
        stage: pipelineOf(row),
        items: [row],
      });
    }
  }
  const groups = [...groupsByKey.values()];

  const set = (patch: Partial<CheckFilters>) => setFilters({ ...filters, ...patch });
  const changed = (['business', 'owner', 'from', 'to'] as const).filter(
    (key) => filters[key],
  ).length;
  const rangeOn = !!(filters.from || filters.to);
  const thisWeekOn = filters.from === monday && filters.to === sunday;
  const chips = [
    ...(rangeOn && !thisWeekOn
      ? [
          {
            label: `종료일 ${mmdd(filters.from)} ~ ${mmdd(filters.to)}`,
            on: true,
            onClick: () => set({ from: '', to: '' }),
          },
        ]
      : []),
    {
      label: '이번 주',
      on: thisWeekOn,
      onClick: () => set(thisWeekOn ? { from: '', to: '' } : { from: monday, to: sunday }),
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

  function loadExisting(existing: CaseView) {
    if (!rows.some((row) => row.id === existing.id)) {
      onNotice('이 활동은 현재 진행 중 목록에 없습니다. 최신 목록을 확인해주세요.');
      return;
    }
    setFilters(emptyCheckFilters);
    setOpen(existing.id);
    onNotice('기존 활동을 불러왔습니다.');
  }

  return (
    <div className="crm-m">
      <div className="crm-m-screen">
        <div className="crm-m-view">
          <SegmentedControl
            label="활동 점검 보기"
            value={view}
            options={views}
            onValueChange={(value) => onViewChange(value as CheckView)}
          />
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
        {view === 'date' && (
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
        )}
        <div className="crm-m-toolbar crm-m-toolbar--spaced">
          <strong>
            진행 중 활동 <span>{filtered.length.toLocaleString('ko-KR')}건</span>
          </strong>
          <Button
            variant="primary"
            className="crm-m-register"
            disabled={!ready || actions.saving}
            onClick={() => setDialog({ initialCompanyId: item?.companyId })}
          >
            등록
          </Button>
        </div>
        <div ref={list} className="crm-m-list">
          {pending ? (
            <EmptyState title="진행 중 활동을 불러오고 있습니다." />
          ) : failure ? (
            <EmptyState
              title="진행 중 활동을 불러오지 못했습니다."
              description={errorMessage(failure)}
              action={
                <Button
                  onClick={() => {
                    void cases.refetch();
                    void companies.refetch();
                    void settings.refetch();
                  }}
                >
                  다시 시도
                </Button>
              }
            />
          ) : !filtered.length ? (
            <EmptyState
              title="진행 중 활동이 없습니다."
              description="등록 버튼으로 업체의 새 활동을 추가할 수 있습니다."
            />
          ) : (
            groups.map((group) => (
              <section key={group.key} className="crm-m-group" aria-label={group.label}>
                <h2
                  className={`crm-m-group-head crm-m-group-head--case${group.danger ? ' crm-text-danger' : ''}`}
                >
                  <strong>{group.label}</strong>
                  {group.stage ? (
                    <StatusBadge tone={pipelineStageTone(group.stage)}>
                      {pipelineStageLabel(group.stage) || '-'}
                    </StatusBadge>
                  ) : (
                    <span>{group.items.length}건</span>
                  )}
                </h2>
                <div className="crm-m-cards">
                  {group.items.map((row) => (
                    <CheckCard
                      key={row.id}
                      row={row}
                      view={view}
                      now={now}
                      settings={settings.data}
                      stage={view === 'date' ? pipelineOf(row) : undefined}
                      open={row.id === open}
                      saving={actions.saving}
                      onToggle={() => setOpen(row.id === open ? undefined : row.id)}
                      onEdit={() => setDialog({ item: row })}
                      onWeeklyCheck={() => void actions.toggleWeeklyCheck(row)}
                      onDelete={() => actions.destroy(row, () => setOpen(undefined))}
                      onOpenCase={() => onOpenCase(row.companyId, row.id)}
                    />
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
      {filtering && (
        <CheckFilterSheet
          view={view}
          filters={filters}
          rows={rows}
          settings={settings.data}
          onApply={(next) => {
            setFilters(next);
            setFiltering(false);
          }}
          onClose={() => setFiltering(false)}
        />
      )}
      {dialog && (
        <CaseDialog
          companies={companies.data ?? []}
          item={dialog.item}
          initialCompanyId={dialog.initialCompanyId}
          existingCases={rows}
          onLoadExisting={loadExisting}
          onClose={() => setDialog(undefined)}
          onNotice={onNotice}
        />
      )}
    </div>
  );
}

/** 안건 카드임. 업체별은 상태·주간 점검·안건명, 일자별은 업체·사업·단계를 머리에 둠. 열면 수정·주간 점검·삭제와 파이프라인 링크가 나옴. */
function CheckCard({
  row,
  view,
  now,
  settings,
  stage,
  open,
  saving,
  onToggle,
  onEdit,
  onWeeklyCheck,
  onDelete,
  onOpenCase,
}: {
  row: CaseView;
  view: CheckView;
  now: string;
  settings?: Settings;
  stage?: CompanyView;
  open: boolean;
  saving: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onWeeklyCheck: () => void;
  onDelete: () => void;
  onOpenCase: () => void;
}) {
  const overdue = !!row.nextActionAt && row.nextActionAt < now;
  const owner = ownerName(settings, row.ownerId) || '-';
  return (
    <article className="crm-m-card crm-m-card--tint" data-open={open}>
      <button type="button" className="crm-m-card-head" aria-expanded={open} onClick={onToggle}>
        {view === 'company' ? (
          <span className="crm-m-badges">
            <StatusBadge tone={caseStatusTone(row.status)}>
              {caseStatusLabels[row.status]}
            </StatusBadge>
            {row.weeklyCheck && <StatusBadge tone="info">주간 점검</StatusBadge>}
            <strong className="crm-m-case-head">{row.title}</strong>
          </span>
        ) : (
          <>
            <span className="crm-m-card-title">
              <strong>{[row.companyName, row.business].filter(Boolean).join(' · ')}</strong>
              {stage && (
                <StatusBadge tone={pipelineStageTone(stage)}>
                  {pipelineStageLabel(stage) || '-'}
                </StatusBadge>
              )}
            </span>
            <span className="crm-m-badges">
              {row.weeklyCheck && <StatusBadge tone="info">주간 점검</StatusBadge>}
              <span className="crm-m-case-title">{row.title}</span>
            </span>
          </>
        )}
        {view === 'company' && row.content && (
          <span className="crm-m-summary crm-m-summary--two">{row.content}</span>
        )}
        {row.nextAction && (
          <span className="crm-m-next">
            {`다음 할 일 · ${row.nextAction}${row.nextActionDone ? ' (완료)' : ''}${row.nextContactAt ? ` · 다음 연락일 ${mmdd(row.nextContactAt)}` : ''}`}
          </span>
        )}
        {view === 'company' ? (
          <span className="crm-m-meta">
            {`${owner} · ${mmdd(row.startedAt)} → ${mmdd(row.nextActionAt)} · `}
            <span className={overdue ? 'crm-text-danger' : undefined}>
              {`종료일 ${mmdd(row.nextActionAt)}${overdue ? ' 지남' : ''}`}
            </span>
          </span>
        ) : (
          <span className="crm-m-meta">{`${owner} · 시작 ${mmdd(row.startedAt)}`}</span>
        )}
      </button>
      <Expand open={open}>
        {open && (
          <>
            <div className="crm-m-card-actions">
              <Button disabled={saving} onClick={onEdit}>
                수정
              </Button>
              <Button disabled={saving} aria-pressed={!!row.weeklyCheck} onClick={onWeeklyCheck}>
                {row.weeklyCheck ? '주간 점검 해제' : '주간 점검 표시'}
              </Button>
              <span className="crm-m-spacer" />
              <Button variant="danger" disabled={saving} onClick={onDelete}>
                삭제
              </Button>
            </div>
            <button type="button" className="crm-m-card-link" onClick={onOpenCase}>
              파이프라인에서 활동 열기
              <Icon name="right" size="sm" aria-hidden />
            </button>
          </>
        )}
      </Expand>
    </article>
  );
}

/** 필터 바텀시트임. 웹 검색 조건과 같은 사업·담당자이며 일자별 보기는 종료일 시작·종료를 더함. */
function CheckFilterSheet({
  view,
  filters,
  rows,
  settings,
  onApply,
  onClose,
}: {
  view: CheckView;
  filters: CheckFilters;
  rows: readonly CaseView[];
  settings?: Settings;
  onApply: (filters: CheckFilters) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(filters);
  const [problem, setProblem] = useState('');
  const change = (patch: Partial<CheckFilters>) => setDraft({ ...draft, ...patch });
  return (
    <BottomSheet
      title="검색 조건"
      note={`조건에 맞는 ${filterCheckRows(rows, draft).length.toLocaleString('ko-KR')}건`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={() => setDraft(emptyCheckFilters)}>초기화</Button>
          <Button
            variant="primary"
            onClick={() => {
              if (draft.from && draft.to && draft.from > draft.to)
                return setProblem('시작일은 종료일보다 늦을 수 없습니다.');
              onApply(draft);
            }}
          >
            조회
          </Button>
        </>
      }
    >
      {problem && <InlineMessage>{problem}</InlineMessage>}
      <div className="crm-m-sheet-grid">
        {view === 'date' && (
          <>
            <TextInput
              label="조회 시작일"
              showLabel
              type="date"
              value={draft.from}
              onChange={(event) => change({ from: event.target.value })}
            />
            <TextInput
              label="조회 종료일"
              showLabel
              type="date"
              value={draft.to}
              onChange={(event) => change({ to: event.target.value })}
            />
          </>
        )}
        <Select
          label="사업"
          showLabel
          value={draft.business}
          options={[{ value: '', label: '전체 사업' }, ...businessOptions(rows)]}
          onValueChange={(business) => change({ business })}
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
