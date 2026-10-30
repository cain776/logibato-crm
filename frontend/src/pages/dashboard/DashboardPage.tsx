import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button, Card, EmptyState, Modal, Toast } from '../../design-system';
import {
  daysSince,
  isFollowUp,
  isoWeek,
  money,
  ownerOptions,
  pipelineStageLabel,
  pipelineStageTone,
  weekMonday,
  type CaseView,
  type Settings,
} from '../../entities/crm/model';
import {
  pipelineRows,
  STALE_DAYS,
  staleDays,
  type PipelineView,
} from '../../entities/crm/pipelines';
import {
  useCases,
  useCompanies,
  useQuotes,
  useSave,
  useSettings,
} from '../../entities/crm/queries';
import {
  latestVersion,
  priced,
  quoteStatusLabels,
  quoteStatusTone,
  quoteViewStatus,
  type QuoteView,
} from '../../entities/crm/quotes';
import { api, errorMessage } from '../../shared/api/client';
import { addDays, today } from '../../shared/lib/files';
import { scrollBehavior } from '../../shared/lib/media';
import { ActivityDrawer } from '../../features/activities/ActivityDrawer';
import { OwnerInitial, TypePill } from '../../features/activities/ActivityMarks';
import { Toggle } from '../../shared/toggle/Toggle';
import '../../shared/board/board.css';
import './dashboard.css';

type Bucket = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later';
const buckets: { id: Bucket; label: string }[] = [
  { id: 'overdue', label: '지난 기한' },
  { id: 'today', label: '오늘' },
  { id: 'tomorrow', label: '내일' },
  { id: 'week', label: '이번 주' },
  { id: 'later', label: '다음 주 이후' },
];
const mmdd = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const dayLabel = (date: string) =>
  `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일 (${'일월화수목금토'[new Date(`${date}T00:00:00Z`).getUTCDay()]})`;
// '오늘 하루 보지 않기'를 고른 날짜를 이 브라우저에 남김. 저장소를 못 쓰면 매번 보여줌.
const popupKey = 'crm.today-popup.hidden';
const popupHiddenToday = (now: string) => {
  try {
    return window.localStorage.getItem(popupKey) === now;
  } catch {
    return false;
  }
};
// 같은 접속에서는 대시보드에 처음 들어올 때 한 번만 띄움.
let popupShown = false;

/**
 * 대시보드임(기획 11.3 2-C). 로그인 뒤 첫 화면이며 담당자 범위로 거름.
 * 요약 타일 4개, 후속 연락(완료 체크), 장기 미접촉 업체(진행 중 줄, 14일 이상), 계약 예정(협상 중·수락 견적 중 30일 안 개시)을 보여줌.
 * 처음 들어오면 오늘 할 일 팝업을 띄우며 '오늘 하루 보지 않기'를 고르면 그날은 띄우지 않음.
 */
export function DashboardPage({
  onOpenCase,
  onOpenLine,
  onOpenActivities,
  onOpenQuotes,
}: {
  onOpenCase: (companyId: string, caseId: string) => void;
  onOpenQuotes: () => void;
  onOpenLine: (companyId: string, business: string, service: string) => void;
  onOpenActivities: (tab: 'log' | 'schedule') => void;
}) {
  const settings = useSettings();
  const companies = useCompanies();
  const cases = useCases();
  const quotes = useQuotes();
  const now = today();
  const [owner, setOwner] = useState('');
  const [notice, setNotice] = useState('');
  const [popup, setPopup] = useState(false);
  // 후속 연락 줄을 누르면 메뉴를 옮기지 않고 옆 창(휴대폰은 아래 창)으로 활동을 엶.
  const [opened, setOpened] = useState<string>();
  const done = useSave((item: CaseView) =>
    api('PUT', `/cases/${encodeURIComponent(item.id)}/next-action`, {
      done: true,
      updatedAt: item.updatedAt,
    }),
  );
  const inScope = (id?: string) => !owner || id === owner;

  const sunday = addDays(weekMonday(isoWeek(now)), 6);
  const bucketOf = (date: string): Bucket =>
    date < now
      ? 'overdue'
      : date === now
        ? 'today'
        : date === addDays(now, 1)
          ? 'tomorrow'
          : date <= sunday
            ? 'week'
            : 'later';
  const follow = (cases.data ?? [])
    .filter((item) => isFollowUp(item) && item.nextContactAt && inScope(item.ownerId))
    .sort((a, b) => a.nextContactAt!.localeCompare(b.nextContactAt!));
  const inBucket = (id: Bucket) => follow.filter((item) => bucketOf(item.nextContactAt!) === id);
  const overdueItems = inBucket('overdue');
  const todayItems = inBucket('today');
  const dueLate = (cases.data ?? []).filter(
    (item) =>
      item.status === 'open' &&
      !!item.nextActionAt &&
      item.nextActionAt < now &&
      inScope(item.ownerId),
  ).length;

  const lines = useMemo(
    () => pipelineRows(companies.data ?? []).filter((row) => row.stage),
    [companies.data],
  );
  const stale = lines
    .filter((row) => row.stage !== 'closed' && inScope(row.ownerId))
    .map((row) => ({ row, days: staleDays(row, now) }))
    .filter((entry) => entry.days >= STALE_DAYS)
    .sort((a, b) => b.days - a.days);
  const until = addDays(now, 30);
  // 계약 예정: 협상 중·수락 견적(만료 제외) 중 운영 개시 예정일이 30일 안인 것(기획 12.3).
  const upcoming = (quotes.data ?? [])
    .filter((row) => {
      const status = quoteViewStatus(row, now);
      return (
        (status === 'negotiating' || status === 'accepted') &&
        !!row.startAt &&
        row.startAt >= now &&
        row.startAt <= until &&
        inScope(row.ownerId)
      );
    })
    .sort((a, b) => a.startAt!.localeCompare(b.startAt!));
  // 통화가 다른 금액은 합치지 않고 통화별로 나란히 보여줌.
  const revenueTotal = Object.entries(
    upcoming.reduce<Record<string, number>>((sum, row) => {
      const version = latestVersion(row);
      if (version?.monthlyRevenue === undefined) return sum;
      sum[version.currency] = (sum[version.currency] ?? 0) + version.monthlyRevenue;
      return sum;
    }, {}),
  )
    .map(([currency, value]) => money(value, currency))
    .join(' · ');

  const ready = !cases.isPending && !companies.isPending && !quotes.isPending;
  const failure = cases.error ?? companies.error ?? quotes.error ?? undefined;
  // 조회에 실패하면 '0건'으로 판단하지 않고, 다시 불러온 뒤에 띄울지 정함.
  useEffect(() => {
    if (!ready || failure || popupShown || popupHiddenToday(now)) return;
    popupShown = true;
    if (overdueItems.length || todayItems.length) setPopup(true);
  }, [ready, failure, now, overdueItems.length, todayItems.length]);

  function complete(item: CaseView) {
    done.mutate(item, {
      onSuccess: () => setNotice(`'${item.nextAction}' 할 일을 완료했습니다.`),
      onError: (error) => setNotice(errorMessage(error)),
    });
  }

  const tiles = [
    {
      label: '오늘 할 일',
      value: todayItems.length,
      sub: `후속 연락 ${todayItems.length}건 · 내일 ${inBucket('tomorrow').length}건`,
      danger: false,
      go: () => onOpenActivities('schedule'),
    },
    {
      label: '기한 초과',
      value: overdueItems.length,
      sub: `연락 기한 지남 ${overdueItems.length}건 · 활동 종료일 지남 ${dueLate}건`,
      danger: overdueItems.length > 0,
      go: () => onOpenActivities('schedule'),
    },
    {
      label: '장기 미접촉 업체',
      value: stale.length,
      sub: '14일 이상 활동 없음',
      danger: false,
      // 옮길 화면이 없어 아래 장기 미접촉 카드로 내려감(휴대폰에서는 한참 아래에 있음).
      go: () =>
        document
          .getElementById('crm-dash-stale')
          ?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }),
    },
    {
      label: '계약 예정',
      value: upcoming.length,
      sub: `30일 내 개시${revenueTotal ? ` · 월 매출 ${revenueTotal}` : ''}`,
      danger: false,
      go: onOpenQuotes,
    },
  ];

  return (
    <div className="crm-board">
      <div className="crm-board-bar">
        <span className="crm-dash-date">{dayLabel(now)}</span>
        <span className="crm-dash-divider" aria-hidden />
        <Toggle
          label="담당자 범위"
          value={owner}
          options={[{ value: '', label: '팀 전체' }, ...ownerOptions(settings.data)]}
          onChange={setOwner}
        />
        <Button
          className="crm-dash-today"
          disabled={!ready || !!failure}
          onClick={() => setPopup(true)}
        >
          오늘 할 일
        </Button>
      </div>
      {failure ? (
        <Card>
          <EmptyState
            title="대시보드 자료를 불러오지 못했습니다."
            description={errorMessage(failure)}
            action={
              <Button
                onClick={() => {
                  void cases.refetch();
                  void companies.refetch();
                  void quotes.refetch();
                }}
              >
                다시 시도
              </Button>
            }
          />
        </Card>
      ) : !ready ? (
        <Card>
          <EmptyState title="대시보드를 불러오고 있습니다." />
        </Card>
      ) : (
        <>
          <div className="crm-dash-tiles">
            {tiles.map((tile) => (
              <button
                key={tile.label}
                type="button"
                className="crm-dash-tile"
                disabled={!tile.go}
                onClick={tile.go}
              >
                <strong>
                  {tile.label}
                  <span data-danger={tile.danger || undefined}>{tile.value}건</span>
                </strong>
                <small>{tile.sub}</small>
              </button>
            ))}
          </div>
          <div className="crm-dash-columns">
            <Card className="crm-board-card" aria-label="후속 연락">
              <div className="crm-board-card-head">
                <h2>
                  후속 연락 <span>{follow.length}</span>
                </h2>
                <Button variant="primary" size="sm" onClick={() => onOpenActivities('log')}>
                  활동 기록
                </Button>
              </div>
              {!follow.length && (
                <p className="crm-board-empty">다음 연락일이 정해진 할 일이 없습니다.</p>
              )}
              {buckets.map((bucket) => {
                const items = inBucket(bucket.id);
                if (!items.length) return null;
                return (
                  <section key={bucket.id} aria-label={bucket.label}>
                    <h3 className="crm-dash-group" data-bucket={bucket.id}>
                      {bucket.label}
                      <span>{items.length}건</span>
                    </h3>
                    {items.map((item) => (
                      <FollowRow
                        key={item.id}
                        item={item}
                        now={now}
                        settings={settings.data}
                        busy={done.isPending}
                        onDone={() => complete(item)}
                        onOpen={() => setOpened(item.id)}
                      />
                    ))}
                  </section>
                );
              })}
            </Card>
            <div className="crm-dash-side">
              <Card id="crm-dash-stale" className="crm-board-card" aria-label="장기 미접촉 업체">
                <div className="crm-board-card-head">
                  <h2>
                    장기 미접촉 업체 <span>{stale.length}</span>
                  </h2>
                  <small>14일 이상 · 진행 중 파이프라인</small>
                </div>
                {!stale.length && <p className="crm-board-empty">14일 넘게 멈춘 줄이 없습니다.</p>}
                {stale.map(({ row, days }) => (
                  <LineRow
                    key={row.rowId}
                    row={row}
                    settings={settings.data}
                    onOpen={() => onOpenLine(row.id, row.business, row.service)}
                    end={
                      <span className="crm-dash-days" data-long={days >= 30 || undefined}>
                        {days}일 전
                      </span>
                    }
                  />
                ))}
              </Card>
              <Card className="crm-board-card" aria-label="계약 예정 건">
                <div className="crm-board-card-head">
                  <h2>
                    계약 예정 건 <span>{upcoming.length}</span>
                  </h2>
                  <small>
                    30일 내 운영 개시{revenueTotal ? ` · 월 매출 합계 ${revenueTotal}` : ''}
                  </small>
                </div>
                {!upcoming.length && (
                  <p className="crm-board-empty">30일 안에 개시 예정인 견적이 없습니다.</p>
                )}
                {upcoming.map((row) => (
                  <QuoteRow
                    key={row.id}
                    row={row}
                    now={now}
                    settings={settings.data}
                    onOpen={onOpenQuotes}
                  />
                ))}
              </Card>
            </div>
          </div>
        </>
      )}
      {popup && (
        <TodayPopup
          now={now}
          items={[...overdueItems, ...todayItems]}
          todayCount={todayItems.length}
          overdueCount={overdueItems.length}
          scoped={!!owner}
          settings={settings.data}
          onClose={() => setPopup(false)}
          onGo={() => {
            setPopup(false);
            onOpenActivities('schedule');
          }}
        />
      )}
      {opened && (
        <ActivityDrawer
          caseId={opened}
          onClose={() => setOpened(undefined)}
          onOpenPipeline={onOpenCase}
          onNotice={setNotice}
        />
      )}
      {notice && <Toast message={notice} onClose={() => setNotice('')} />}
    </div>
  );
}

/** 후속 연락 한 줄: 완료 체크 · 날짜(D+n·오늘·내일·M/D) · 유형 · 업체·사업 · 할 일 · 담당자. 줄을 누르면 그 활동을 엶. */
function FollowRow({
  item,
  now,
  settings,
  busy,
  onDone,
  onOpen,
}: {
  item: CaseView;
  now: string;
  settings?: Settings;
  busy: boolean;
  onDone: () => void;
  onOpen: () => void;
}) {
  const date = item.nextContactAt!;
  const late = date < now;
  const text = late
    ? `D+${daysSince(date, now)}`
    : date === now
      ? '오늘'
      : date === addDays(now, 1)
        ? '내일'
        : mmdd(date);
  return (
    <div className="crm-dash-follow">
      {/* 저장에 성공하면 줄이 빠지므로 늘 빈 칸으로 둠. 실패하면 체크가 남아 완료된 것처럼 보이지 않게 함. */}
      <input
        type="checkbox"
        checked={false}
        aria-label={`'${item.nextAction}' 완료`}
        title="완료 처리"
        disabled={busy}
        onChange={onDone}
      />
      <span
        className="crm-dash-follow-date"
        data-late={late || undefined}
        data-today={date === now || undefined}
      >
        {text}
      </span>
      <span>{item.type && <TypePill type={item.type} />}</span>
      <button type="button" className="crm-dash-follow-main" onClick={onOpen}>
        <span className="crm-dash-follow-company">
          <strong>{item.companyName}</strong>
          {item.business && <span> · {item.business}</span>}
        </span>
        <span className="crm-dash-follow-action">{item.nextAction}</span>
      </button>
      <OwnerInitial settings={settings} ownerId={item.ownerId} />
    </div>
  );
}

/** 파이프라인 줄 한 줄: 업체·사업(서비스) · 단계 · 끝 칸 · 담당자. 줄을 누르면 파이프라인에서 그 줄을 엶. */
function LineRow({
  row,
  settings,
  end,
  onOpen,
}: {
  row: PipelineView;
  settings?: Settings;
  end: ReactNode;
  onOpen: () => void;
}) {
  return (
    <button type="button" className="crm-dash-line" onClick={onOpen}>
      <span className="crm-dash-follow-company">
        <strong>{row.name}</strong>
        <span> · {[row.business, row.service].filter(Boolean).join(' ')}</span>
      </span>
      <span className="crm-type-pill" data-tone={pipelineStageTone(row) ?? 'neutral'}>
        {pipelineStageLabel(row)}
      </span>
      {end}
      <OwnerInitial settings={settings} ownerId={row.ownerId} />
    </button>
  );
}

/** 계약 예정 견적 한 줄: 업체 · 사업·서비스 · 상태 · 월 매출 · 개시일 · 담당자. 누르면 견적·계약으로 감. */
function QuoteRow({
  row,
  now,
  settings,
  onOpen,
}: {
  row: QuoteView;
  now: string;
  settings?: Settings;
  onOpen: () => void;
}) {
  const status = quoteViewStatus(row, now);
  const version = latestVersion(row);
  return (
    <button type="button" className="crm-dash-line" onClick={onOpen}>
      <span className="crm-dash-follow-company">
        <strong>{row.companyName}</strong>
        <span> · {[row.business, row.service].filter(Boolean).join(' ')}</span>
      </span>
      <span className="crm-type-pill" data-tone={quoteStatusTone[status]}>
        {quoteStatusLabels[status]}
      </span>
      <span className="crm-dash-money">
        {priced(version?.monthlyRevenue, version?.currency) || '-'}
      </span>
      <span className="crm-dash-start">{mmdd(row.startAt!)} 개시</span>
      <OwnerInitial settings={settings} ownerId={row.ownerId} />
    </button>
  );
}

/** 오늘 할 일 팝업: 지난 기한 + 오늘 후속 연락 목록, '오늘 하루 보지 않기', 활동·일정으로 이동. */
function TodayPopup({
  now,
  items,
  todayCount,
  overdueCount,
  scoped,
  settings,
  onClose,
  onGo,
}: {
  now: string;
  items: CaseView[];
  todayCount: number;
  overdueCount: number;
  scoped: boolean;
  settings?: Settings;
  onClose: () => void;
  onGo: () => void;
}) {
  const [hideToday, setHideToday] = useState(false);
  const close = () => {
    try {
      if (hideToday) window.localStorage.setItem(popupKey, now);
    } catch {
      // 저장소를 못 쓰면 다음에도 띄움.
    }
    onClose();
  };
  return (
    <Modal
      title={`오늘 할 일 · ${dayLabel(now)}`}
      size="sm"
      onClose={close}
      footer={
        <>
          <label className="crm-dash-popup-hide">
            <input
              type="checkbox"
              checked={hideToday}
              onChange={(event) => setHideToday(event.target.checked)}
            />
            오늘 하루 보지 않기
          </label>
          <Button onClick={close}>닫기</Button>
          <Button
            variant="primary"
            onClick={() => {
              close();
              onGo();
            }}
          >
            활동·일정으로 이동
          </Button>
        </>
      }
    >
      <p className="crm-dash-popup-summary">
        {`오늘 후속 연락 ${todayCount}건, 기한이 지난 연락 ${overdueCount}건이 있습니다.${scoped ? '' : ' 팀 전체 기준입니다.'}`}
      </p>
      {items.map((item) => {
        const late = item.nextContactAt! < now;
        return (
          <div key={item.id} className="crm-dash-popup-row">
            {item.type ? <TypePill type={item.type} /> : <span />}
            <span className="crm-dash-follow-company">
              <strong>{item.companyName}</strong> · {item.nextAction}
              <span className={late ? 'crm-text-danger' : undefined}>
                {` · ${late ? `D+${daysSince(item.nextContactAt, now)}` : '오늘'}`}
              </span>
            </span>
            <OwnerInitial settings={settings} ownerId={item.ownerId} />
          </div>
        );
      })}
    </Modal>
  );
}
