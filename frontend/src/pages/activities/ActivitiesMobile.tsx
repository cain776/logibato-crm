import { useState } from 'react';
import { Button, EmptyState, Icon, StatusBadge } from '../../design-system';
import {
  activityNextLine,
  activityTypeTone,
  caseStatusLabels,
  caseStatusTone,
  isoWeek,
  ownerName,
  weekMonday,
  type CaseView,
} from '../../entities/crm/model';
import { useCases, useCompanies, useSettings } from '../../entities/crm/queries';
import { ActivityDrawer } from '../../features/activities/ActivityDrawer';
import { CaseDialog } from '../../features/activities/CaseDialog';
import { errorMessage, getCurrentUserId } from '../../shared/api/client';
import { addDays, today } from '../../shared/lib/files';
import { OwnerInitial, TypePill } from '../../features/activities/ActivityMarks';
import { useFollowUps, type PastEntry } from './ActivitySchedule';
import '../../shared/mobile/mobile-list.css';
import './activities.css';

type OpenCase = (companyId: string, caseId: string) => void;
const weekdays = ['월', '화', '수', '목', '금', '토', '일'];
const mmdd = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

/**
 * 휴대폰 활동·일정임. 활동 기록은 시작일별 카드 목록(누르면 수정 창), 업무 일정은 한 주의 날짜별 목록(누르면 파이프라인 활동)임.
 * 헤더 탭(활동 기록 · 업무 일정)은 CrmApp의 보조 탭 줄이 둠. 달력 끌기는 휴대폰에서 두지 않음.
 */
export function ActivitiesMobile({
  tab,
  onOpenCase,
  onNotice,
}: {
  tab: 'log' | 'schedule';
  onOpenCase: OpenCase;
  onNotice: (message: string) => void;
}) {
  return tab === 'schedule' ? (
    <ScheduleMobile onOpenCase={onOpenCase} onNotice={onNotice} />
  ) : (
    <LogMobile onNotice={onNotice} />
  );
}

function LogMobile({ onNotice }: { onNotice: (message: string) => void }) {
  const settings = useSettings();
  const companies = useCompanies();
  const cases = useCases();
  const me = getCurrentUserId();
  const now = today();
  const [status, setStatus] = useState<'' | 'open' | 'resolved'>('');
  const [mine, setMine] = useState(false);
  const [dialog, setDialog] = useState<{ item?: CaseView }>();
  const rows = (cases.data ?? [])
    .filter((row) => (!status || row.status === status) && (!mine || row.ownerId === me))
    .sort(
      (a, b) =>
        (b.startedAt ?? '').localeCompare(a.startedAt ?? '') ||
        b.updatedAt.localeCompare(a.updatedAt),
    );
  const groups: { date: string; rows: CaseView[] }[] = [];
  for (const row of rows) {
    const date = row.startedAt ?? '시작일 없음';
    const last = groups.at(-1);
    if (last?.date === date) last.rows.push(row);
    else groups.push({ date, rows: [row] });
  }
  const chips = [
    { label: '전체', on: status === '', onClick: () => setStatus('') },
    { label: '진행 중', on: status === 'open', onClick: () => setStatus('open') },
    { label: '종료', on: status === 'resolved', onClick: () => setStatus('resolved') },
    ...(me ? [{ label: '내 담당', on: mine, onClick: () => setMine(!mine) }] : []),
  ];

  return (
    <div className="crm-m">
      <div className="crm-m-screen">
        {/* 검색 줄이 없는 화면이라 빠른 칩 줄의 오른쪽 끝에 등록을 둠(다른 화면의 필터 옆 자리와 같음). */}
        <div className="crm-m-search-row">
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
          <Button
            variant="primary"
            className="crm-m-register"
            disabled={!companies.data}
            onClick={() => setDialog({})}
          >
            등록
          </Button>
        </div>
        <div className="crm-m-toolbar crm-m-toolbar--spaced">
          <strong>
            활동 기록 <span>{rows.length.toLocaleString('ko-KR')}건</span>
          </strong>
        </div>
        <div className="crm-m-list">
          {cases.isPending ? (
            <EmptyState title="활동을 불러오고 있습니다." />
          ) : cases.isError ? (
            <EmptyState
              title="활동을 불러오지 못했습니다."
              description={errorMessage(cases.error)}
              action={<Button onClick={() => void cases.refetch()}>다시 시도</Button>}
            />
          ) : !rows.length ? (
            <EmptyState title="조건에 맞는 활동이 없습니다." />
          ) : (
            groups.map((group) => (
              <section key={group.date} className="crm-m-group" aria-label={group.date}>
                <h2 className="crm-m-group-head">
                  {group.date}
                  <span>{group.rows.length}건</span>
                </h2>
                <div className="crm-m-cards">
                  {group.rows.map((row) => {
                    const next = activityNextLine(row, now);
                    return (
                      <article key={row.id} className="crm-m-card">
                        <button
                          type="button"
                          className="crm-m-card-head"
                          onClick={() => setDialog({ item: row })}
                        >
                          <span className="crm-m-badges">
                            {row.type && (
                              <StatusBadge tone={activityTypeTone(row.type)}>
                                {row.type}
                              </StatusBadge>
                            )}
                            {row.status !== 'open' && (
                              <StatusBadge tone={caseStatusTone(row.status)}>
                                {caseStatusLabels[row.status]}
                              </StatusBadge>
                            )}
                            <span className="crm-m-meta">
                              {ownerName(settings.data, row.ownerId) || '-'}
                            </span>
                          </span>
                          <strong className="crm-m-case-head">{row.title}</strong>
                          <span className="crm-m-line">
                            {[row.companyName, row.business].filter(Boolean).join(' · ')}
                          </span>
                          {next.text && (
                            <span className={`crm-m-meta${next.danger ? ' crm-text-danger' : ''}`}>
                              {next.text}
                            </span>
                          )}
                        </button>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
      {dialog && (
        <CaseDialog
          companies={companies.data ?? []}
          item={dialog.item}
          viewFirst
          onClose={() => setDialog(undefined)}
          onNotice={onNotice}
        />
      )}
    </div>
  );
}

/**
 * 휴대폰 업무 일정임. 한 주를 날짜별 묶음으로 두고, 날짜 머리는 알약(오늘은 초록 채움·일요일 빨강)과 건수임.
 * 카드는 왼쪽 띠가 유형 색(지난 기한은 빨강, 지난 업무는 회색)이며 업체명·유형 알약·담당자 첫 글자·다음 할 일을 둠.
 * 위 줄의 주 이동·이번 주·칩은 모두 28px(size="sm")로 높이를 맞춤.
 */
function ScheduleMobile({
  onOpenCase,
  onNotice,
}: {
  onOpenCase: OpenCase;
  onNotice: (message: string) => void;
}) {
  // 카드를 누르면 메뉴를 옮기지 않고 아래 창으로 활동을 엶.
  const [opened, setOpened] = useState<string>();
  const settings = useSettings();
  const now = today();
  const me = getCurrentUserId();
  const [monday, setMonday] = useState(() => weekMonday(isoWeek(now)));
  const [mine, setMine] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const { cases, dated, undatedCount, past } = useFollowUps(mine ? me : '');
  const overdue = dated.filter((item) => item.nextContactAt! < now);
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const daysLate = (date: string) =>
    Math.round((Date.parse(`${now}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86400000);

  /** 날짜 머리: 날짜 알약(요일은 작게) 뒤에 건수. 지난 기한 묶음은 빨강 알약임. */
  const head = (
    label: string,
    count: number,
    options: { weekday?: string; today?: boolean; sunday?: boolean; danger?: boolean } = {},
  ) => (
    <h2
      className="crm-m-group-head crm-m-sched-head"
      data-today={options.today || undefined}
      data-weekend={options.sunday ? 'sun' : undefined}
      data-tone={options.danger ? 'danger' : undefined}
    >
      <span className="crm-m-sched-date">
        <b>{label}</b>
        {options.weekday && <small>{options.weekday}</small>}
      </span>
      <span className="crm-m-sched-count" data-empty={!count || undefined}>
        {count ? `${count}건` : '없음'}
      </span>
    </h2>
  );
  /** 후속 연락 카드. 지난 기한이면 띠를 빨강으로 두고 예정일·지난 일수를 붙임. */
  const item = (row: CaseView, late = false) => (
    <article
      key={row.id}
      className="crm-m-card crm-m-sched-card"
      data-tone={late ? 'danger' : (activityTypeTone(row.type) ?? 'neutral')}
    >
      <button type="button" className="crm-m-card-head" onClick={() => setOpened(row.id)}>
        <span className="crm-m-card-title">
          <strong>{row.companyName}</strong>
          {row.type && <TypePill type={row.type} />}
          <OwnerInitial settings={settings.data} ownerId={row.ownerId} />
        </span>
        <span className="crm-m-line">{row.nextAction}</span>
        {late && (
          <span className="crm-m-meta crm-text-danger">
            {`${mmdd(row.nextContactAt!)} 예정 · ${daysLate(row.nextContactAt!)}일 지남`}
          </span>
        )}
      </button>
    </article>
  );
  /** 지난 업무 카드: 회색 띠·흐린 글자. 완료한 할 일은 초록 체크, 활동은 유형 알약임. */
  const pastItem = (entry: PastEntry) => (
    <article
      key={`${entry.kind}:${entry.item.id}`}
      className="crm-m-card crm-m-sched-card crm-m-card--past"
    >
      <button type="button" className="crm-m-card-head" onClick={() => setOpened(entry.item.id)}>
        <span className="crm-m-card-title">
          <strong>{entry.item.companyName}</strong>
          {entry.kind === 'done' ? (
            <span className="crm-schedule-done">
              <Icon name="check" size="sm" aria-hidden />
              완료
            </span>
          ) : (
            entry.item.type && <TypePill type={entry.item.type} />
          )}
          <OwnerInitial settings={settings.data} ownerId={entry.item.ownerId} />
        </span>
        <span className="crm-m-line">
          {entry.kind === 'done' ? entry.item.nextAction : entry.item.title}
        </span>
      </button>
    </article>
  );

  return (
    <div className="crm-m">
      <div className="crm-m-screen">
        <div className="crm-m-view crm-m-sched-view">
          <Button
            variant="ghost"
            size="sm"
            className="lb-icon-button"
            aria-label="이전 주"
            onClick={() => setMonday(addDays(monday, -7))}
          >
            <Icon name="left" size="sm" />
          </Button>
          <strong>{`${mmdd(monday)}~${mmdd(addDays(monday, 6))}`}</strong>
          <Button
            variant="ghost"
            size="sm"
            className="lb-icon-button"
            aria-label="다음 주"
            onClick={() => setMonday(addDays(monday, 7))}
          >
            <Icon name="right" size="sm" />
          </Button>
          <Button size="sm" onClick={() => setMonday(weekMonday(isoWeek(now)))}>
            이번 주
          </Button>
          <button
            type="button"
            className="crm-m-chip"
            aria-pressed={showPast}
            onClick={() => setShowPast(!showPast)}
          >
            지난 업무
          </button>
          {me && (
            <button
              type="button"
              className="crm-m-chip"
              aria-pressed={mine}
              onClick={() => setMine(!mine)}
            >
              내 담당
            </button>
          )}
        </div>
        <div className="crm-m-list">
          {undatedCount > 0 && (
            <p className="crm-m-note crm-m-undated">
              날짜 미정 <b>{undatedCount}건</b>
            </p>
          )}
          {cases.isPending ? (
            <EmptyState title="업무 일정을 불러오고 있습니다." />
          ) : cases.isError ? (
            <EmptyState
              title="업무 일정을 불러오지 못했습니다."
              description={errorMessage(cases.error)}
              action={<Button onClick={() => void cases.refetch()}>다시 시도</Button>}
            />
          ) : (
            <>
              {overdue.length > 0 && (
                <section className="crm-m-group" aria-label="지난 기한">
                  {head('지난 기한', overdue.length, { danger: true })}
                  <div className="crm-m-cards">{overdue.map((row) => item(row, true))}</div>
                </section>
              )}
              {days.map((date, index) => {
                const rows = dated.filter((row) => row.nextContactAt === date);
                const pastRows = showPast ? past.filter((entry) => entry.date === date) : [];
                const count = rows.length + pastRows.length;
                return (
                  <section key={date} className="crm-m-group" aria-label={date}>
                    {head(mmdd(date), count, {
                      weekday: weekdays[index],
                      today: date === now,
                      sunday: index === 6,
                    })}
                    {count > 0 && (
                      <div className="crm-m-cards">
                        {rows.map((row) => item(row))}
                        {pastRows.map(pastItem)}
                      </div>
                    )}
                  </section>
                );
              })}
            </>
          )}
        </div>
      </div>
      {opened && (
        <ActivityDrawer
          caseId={opened}
          onClose={() => setOpened(undefined)}
          onOpenPipeline={onOpenCase}
          onNotice={onNotice}
        />
      )}
    </div>
  );
}
