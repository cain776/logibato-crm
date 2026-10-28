import { useState, type DragEvent } from 'react';
import { Button, Card, EmptyState, Icon } from '../../design-system';
import {
  activityTypeTone,
  isFollowUp,
  isoWeek,
  ownerName,
  ownerOptions,
  weekMonday,
  type CaseView,
  type Settings,
} from '../../entities/crm/model';
import { useCases, useSave, useSettings } from '../../entities/crm/queries';
import { api, errorMessage } from '../../shared/api/client';
import { addDays, today } from '../../shared/lib/files';

type OpenCase = (companyId: string, caseId: string) => void;
type View = 'week' | 'month';
const weekdays = ['월', '화', '수', '목', '금', '토', '일'];
const mmdd = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const mondayOf = (date: string) => weekMonday(isoWeek(date));

/** 지난 업무 한 건임. 활동은 시작일 칸, 완료한 할 일은 다음 연락일 칸에 놓음. */
export type PastEntry = { kind: 'activity' | 'done'; date: string; item: CaseView };

/**
 * 달력 칸에 올릴 후속 연락(다음 연락일이 있는 것)과 담당자 범위로 거른 목록임.
 * past는 '지난 업무 보기'용으로, 활동(시작일)과 완료한 할 일(다음 연락일)을 날짜별로 꺼냄.
 */
export function useFollowUps(owner: string) {
  const cases = useCases();
  const scoped = (cases.data ?? []).filter((item) => !owner || item.ownerId === owner);
  const all = scoped.filter(isFollowUp);
  const past: PastEntry[] = [
    ...scoped
      .filter((item) => item.startedAt)
      .map((item) => ({ kind: 'activity' as const, date: item.startedAt!, item })),
    ...scoped
      .filter((item) => item.nextActionDone && item.nextAction && item.nextContactAt)
      .map((item) => ({ kind: 'done' as const, date: item.nextContactAt!, item })),
  ];
  return {
    cases,
    dated: all
      .filter((item) => item.nextContactAt)
      .sort((a, b) => a.nextContactAt!.localeCompare(b.nextContactAt!)),
    undatedCount: all.filter((item) => !item.nextContactAt).length,
    past,
  };
}

/** 다음 연락일만 옮김(카드 끌기). 완료 여부와 할 일은 그대로이며 먼저 변경은 409로 거절됨. */
export function useMoveContact(onNotice: (message: string) => void) {
  const move = useSave(({ item, date }: { item: CaseView; date: string }) =>
    api('PUT', `/cases/${encodeURIComponent(item.id)}/next-action`, {
      nextContactAt: date,
      updatedAt: item.updatedAt,
    }),
  );
  return (item: CaseView, date: string) => {
    if (item.nextContactAt === date) return;
    // 앞서 옮긴 카드가 저장·다시 조회되기 전에는 예전 updatedAt이라 409가 나므로 기다리게 함.
    if (move.isPending)
      return onNotice('앞서 옮긴 일정을 저장하고 있습니다. 잠시 후 다시 옮겨주세요.');
    move.mutate(
      { item, date },
      {
        onSuccess: () => onNotice(`'${item.title}' 다음 연락일을 ${mmdd(date)}로 옮겼습니다.`),
        onError: (error) => onNotice(errorMessage(error)),
      },
    );
  };
}

/**
 * 후속 일정 탭임(기획 11.3 2-B). 끝내지 않은 할 일의 다음 연락일을 주·월 달력에 놓음.
 * 카드를 다른 날로 끌면 다음 연락일만 바꾸고, 누르면 파이프라인의 그 활동을 엶. 지난 기한은 위 띠에 모아 보여줌.
 * '지난 업무 보기'를 켜면 활동(시작일)과 완료한 할 일(다음 연락일)을 회색으로 함께 보여줌. 지난 업무는 끌지 않음.
 */
export function ActivitySchedule({
  onOpenCase,
  onNotice,
}: {
  onOpenCase: OpenCase;
  onNotice: (message: string) => void;
}) {
  const settings = useSettings();
  const now = today();
  const [view, setView] = useState<View>('week');
  const [anchor, setAnchor] = useState(now);
  const [owner, setOwner] = useState('');
  const [dropDate, setDropDate] = useState<string>();
  const [showPast, setShowPast] = useState(false);
  const { cases, dated, undatedCount, past } = useFollowUps(owner);
  const moveContact = useMoveContact(onNotice);
  const overdue = dated.filter((item) => item.nextContactAt! < now);

  const monthStart = `${anchor.slice(0, 7)}-01`;
  const gridStart = view === 'week' ? mondayOf(anchor) : mondayOf(monthStart);
  const nextMonth = `${addDays(monthStart, 32).slice(0, 7)}-01`;
  const dayCount =
    view === 'week'
      ? 7
      : Math.ceil(
          (Date.parse(`${nextMonth}T00:00:00Z`) - Date.parse(`${gridStart}T00:00:00Z`)) /
            (7 * 86400000),
        ) * 7;
  const days = Array.from({ length: dayCount }, (_, index) => addDays(gridStart, index));
  const label =
    view === 'week'
      ? `${isoWeek(gridStart)} (${mmdd(gridStart)}~${mmdd(addDays(gridStart, 6))})`
      : `${anchor.slice(0, 4)}년 ${Number(anchor.slice(5, 7))}월`;
  const shift = (delta: number) =>
    setAnchor(
      view === 'week'
        ? addDays(anchor, delta * 7)
        : `${addDays(monthStart, delta > 0 ? 32 : -1).slice(0, 7)}-01`,
    );

  function drop(event: DragEvent, date: string) {
    event.preventDefault();
    setDropDate(undefined);
    const item = dated.find((entry) => entry.id === event.dataTransfer.getData('text/plain'));
    if (item) moveContact(item, date);
  }

  /** 주간 카드: 유형 알약 · 담당자 첫 글자 / 업체명 / 다음 할 일. */
  const weekCard = (item: CaseView) => (
    <button
      key={item.id}
      type="button"
      draggable
      className="crm-schedule-card"
      title={`${item.companyName ?? ''} · ${item.nextAction ?? ''}`}
      onDragStart={(event) => event.dataTransfer.setData('text/plain', item.id)}
      onClick={() => onOpenCase(item.companyId, item.id)}
    >
      <span className="crm-schedule-card-head">
        {item.type && <TypePill type={item.type} />}
        <OwnerInitial settings={settings.data} ownerId={item.ownerId} />
      </span>
      <strong>{item.companyName}</strong>
      <span className="crm-schedule-card-action">{item.nextAction}</span>
    </button>
  );
  /** 지난 업무 카드(주간): 회색 바탕, '활동' 또는 '완료' 표시 · 업체명 · 제목(활동) 또는 할 일(완료). */
  const pastCard = (entry: PastEntry) => (
    <button
      key={`${entry.kind}:${entry.item.id}`}
      type="button"
      className="crm-schedule-card is-past"
      title={`${entry.item.companyName ?? ''} · ${entry.kind === 'done' ? entry.item.nextAction : entry.item.title}`}
      onClick={() => onOpenCase(entry.item.companyId, entry.item.id)}
    >
      <span className="crm-schedule-card-head">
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
      <strong>{entry.item.companyName}</strong>
      <span className="crm-schedule-card-action">
        {entry.kind === 'done' ? entry.item.nextAction : entry.item.title}
      </span>
    </button>
  );
  /** 지난 업무 알약(월간): 회색 바탕, 완료는 체크 · 활동은 담당자 첫 글자. */
  const pastPill = (entry: PastEntry) => (
    <button
      key={`${entry.kind}:${entry.item.id}`}
      type="button"
      className="crm-schedule-pill is-past"
      title={`${entry.item.companyName ?? ''} · ${entry.kind === 'done' ? entry.item.nextAction : entry.item.title}`}
      onClick={() => onOpenCase(entry.item.companyId, entry.item.id)}
    >
      <b>
        {entry.kind === 'done' ? (
          <Icon name="check" size="sm" aria-label="완료" />
        ) : (
          Array.from(ownerName(settings.data, entry.item.ownerId) || '-')[0]
        )}
      </b>
      <span>{entry.item.companyName}</span>
    </button>
  );
  /** 월간 알약: 유형 색 바탕에 담당자 첫 글자 · 업체명 한 줄. */
  const monthPill = (item: CaseView) => (
    <button
      key={item.id}
      type="button"
      draggable
      className="crm-schedule-pill"
      data-tone={activityTypeTone(item.type) ?? 'neutral'}
      title={`${item.companyName ?? ''} · ${item.nextAction ?? ''}`}
      onDragStart={(event) => event.dataTransfer.setData('text/plain', item.id)}
      onClick={() => onOpenCase(item.companyId, item.id)}
    >
      <b>{Array.from(ownerName(settings.data, item.ownerId) || '-')[0]}</b>
      <span>{item.companyName}</span>
    </button>
  );

  return (
    <Card className="crm-schedule" aria-label="후속 일정">
      <div className="crm-schedule-toolbar">
        <Button className="lb-icon-button" aria-label="이전" onClick={() => shift(-1)}>
          <Icon name="left" size="sm" />
        </Button>
        <strong className="crm-schedule-label">{label}</strong>
        <Button className="lb-icon-button" aria-label="다음" onClick={() => shift(1)}>
          <Icon name="right" size="sm" />
        </Button>
        <Button onClick={() => setAnchor(now)}>오늘</Button>
        <Toggle
          label="달력 보기"
          value={view}
          options={[
            { value: 'week', label: '주' },
            { value: 'month', label: '월' },
          ]}
          onChange={(value) => setView(value as View)}
        />
        <div className="crm-toggle" role="group" aria-label="지난 업무">
          <button type="button" aria-pressed={showPast} onClick={() => setShowPast(!showPast)}>
            지난 업무 보기
          </button>
        </div>
        <span className="crm-muted">카드를 끌어 다음 연락일 이동</span>
        <span className="crm-schedule-spacer" />
        {undatedCount > 0 && <span className="crm-muted">날짜 미정 {undatedCount}건</span>}
        <Toggle
          label="담당자 범위"
          value={owner}
          options={[{ value: '', label: '팀 전체' }, ...ownerOptions(settings.data)]}
          onChange={setOwner}
        />
      </div>
      {overdue.length > 0 && (
        <div className="crm-schedule-overdue" role="status">
          <strong>지난 기한 {overdue.length}건</strong>
          {overdue.map((item) => (
            <button
              key={item.id}
              type="button"
              className="crm-schedule-overdue-chip"
              onClick={() => onOpenCase(item.companyId, item.id)}
            >
              <span>{mmdd(item.nextContactAt!)}</span>
              {`${item.companyName} · ${item.nextAction}`}
            </button>
          ))}
        </div>
      )}
      {cases.isPending ? (
        <EmptyState title="후속 일정을 불러오고 있습니다." />
      ) : cases.isError ? (
        <EmptyState
          title="후속 일정을 불러오지 못했습니다."
          description={errorMessage(cases.error)}
          action={<Button onClick={() => void cases.refetch()}>다시 시도</Button>}
        />
      ) : (
        <div className={`crm-schedule-grid crm-schedule-grid--${view}`}>
          {view === 'month' &&
            weekdays.map((day, index) => (
              <div key={day} className="crm-schedule-weekday" data-weekend={weekend(index)}>
                {day}
              </div>
            ))}
          {days.map((date, index) => {
            const items = dated.filter((item) => item.nextContactAt === date);
            const pastItems = showPast ? past.filter((entry) => entry.date === date) : [];
            const outside = view === 'month' && date.slice(0, 7) !== anchor.slice(0, 7);
            return (
              <div
                key={date}
                className="crm-schedule-day"
                data-today={date === now || undefined}
                data-outside={outside || undefined}
                data-drop={dropDate === date || undefined}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDropDate(date);
                }}
                onDragLeave={() => setDropDate(undefined)}
                onDrop={(event) => drop(event, date)}
              >
                <div className="crm-schedule-day-head" data-weekend={weekend(index % 7)}>
                  {view === 'week' && <span>{weekdays[index % 7]}</span>}
                  <strong>{Number(date.slice(8, 10))}</strong>
                  {items.length > 0 && <small>{items.length}건</small>}
                </div>
                <div className="crm-schedule-day-items">
                  {items.map((item) => (view === 'week' ? weekCard(item) : monthPill(item)))}
                  {pastItems.map((entry) => (view === 'week' ? pastCard(entry) : pastPill(entry)))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

/** 일요일 표시 값임(날짜·요일을 빨강으로 둠). */
const weekend = (index: number) => (index === 6 ? 'sun' : undefined);

/** 유형 알약(18px)임. 카드 안에서 공통 배지보다 작게 씀. */
export function TypePill({ type }: { type: string }) {
  return (
    <span className="crm-type-pill" data-tone={activityTypeTone(type) ?? 'neutral'}>
      {type}
    </span>
  );
}

/** 달력 툴바의 가벼운 선택 묶음임(디자인 'CRM 개편'). 고른 칸은 연한 초록 알약임. 대시보드도 씀. */
export function Toggle({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="crm-toggle" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** 담당자 이름 첫 글자 동그라미임. 이름은 title로 보여줌. */
export function OwnerInitial({ settings, ownerId }: { settings?: Settings; ownerId: string }) {
  const name = ownerName(settings, ownerId) || '-';
  return (
    <span className="crm-owner-initial" title={name} aria-label={`담당 ${name}`}>
      {Array.from(name)[0]}
    </span>
  );
}
