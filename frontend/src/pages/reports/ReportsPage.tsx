import { useMemo, useState } from 'react';
import { Button, Card, EmptyState, Select, Toast } from '../../design-system';
import {
  money,
  outcomeLabels,
  ownerOptions,
  pipelineStageLabel,
  stageLabels,
} from '../../entities/crm/model';
import { pipelineRows } from '../../entities/crm/pipelines';
import {
  useCases,
  useCompanies,
  useQuotes,
  useSettings,
  useTargets,
} from '../../entities/crm/queries';
import {
  buildReport,
  quarterOf,
  reportQuarters,
  weightedRevenue,
  type ForecastRow,
  type Money,
} from '../../entities/crm/reports';
import { TargetDialog } from '../../features/reports/TargetDialog';
import { errorMessage } from '../../shared/api/client';
import { downloadExcel, today } from '../../shared/lib/files';
import { useMobile } from '../../shared/lib/media';
import { Toggle } from '../../shared/toggle/Toggle';
import '../../shared/board/board.css';
import './reports.css';

type OpenLine = (companyId: string, business: string, service: string) => void;

const percent = (value: number, total: number) =>
  `${total ? Math.min(100, Math.round((value / total) * 100)) : 0}%`;
/** 가중 건수는 소수 한 자리까지 보임. */
const weight = (value: number) => `${Number(value.toFixed(1)).toLocaleString('ko-KR')}건`;
/** 통화별 금액을 나란히 보임. 통화가 다른 금액은 합치지 않음. */
const moneyText = (sum: Money) =>
  Object.entries(sum)
    .map(([currency, value]) => money(Math.round(value), currency))
    .join(' · ');
const monthLabel = (month: string) => `${Number(month.slice(5))}월`;
const lineName = (row: ForecastRow) =>
  [row.line.business, row.line.service].filter(Boolean).join(' · ');

/**
 * 실적·예측임(기획 13장). 분기 목표(팀 수주 건수) · 단계 분포·수주율 · 담당자별 실적 · 개시 예정월 기준 예측을 보여줌.
 * 분기 목표는 팀 전체이고 단계 분포·예측은 담당자 범위로 거름. 휴대폰은 보기만 함(목표 설정·XLSX는 웹).
 */
export function ReportsPage({ onOpenLine }: { onOpenLine: OpenLine }) {
  const settings = useSettings();
  const companies = useCompanies();
  const quotes = useQuotes();
  const cases = useCases();
  const targets = useTargets();
  const mobile = useMobile();
  const now = today();
  const [quarter, setQuarter] = useState(() => quarterOf(now));
  const [owner, setOwner] = useState('');
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState('');

  const lines = useMemo(
    () => pipelineRows(companies.data ?? []).filter((row) => row.stage),
    [companies.data],
  );
  const report = useMemo(
    () =>
      buildReport({
        lines,
        quotes: quotes.data ?? [],
        cases: cases.data ?? [],
        settings: settings.data,
        quarter,
        owner,
        now,
      }),
    [lines, quotes.data, cases.data, settings.data, quarter, owner, now],
  );
  const target = targets.data?.find((item) => item.quarter === quarter);
  const quarters = reportQuarters(now, lines, targets.data ?? []);

  const queries = [settings, companies, quotes, cases, targets];
  const failure = queries.find((query) => query.error)?.error;
  const ready = queries.every((query) => !query.isPending);

  const forecastColumns = [
    { title: '업체', width: 160 },
    { title: '사업 · 서비스', width: 150 },
    { title: '개시 예정', width: 100 },
    { title: '단계', width: 120 },
    { title: '확률', width: 70 },
    { title: '예상 월 매출', width: 140 },
    { title: '가중 매출', width: 140 },
  ];
  const forecastCells = (row: ForecastRow) => {
    const weighted = weightedRevenue(row);
    return [
      row.line.name,
      lineName(row),
      row.line.expectedStartAt ?? '',
      pipelineStageLabel(row.line),
      `${row.probability}%`,
      money(row.revenue, row.currency),
      weighted === undefined ? '' : money(Math.round(weighted), row.currency),
    ];
  };

  return (
    <div className="crm-board crm-report">
      <div className="crm-board-bar">
        <div className="crm-report-quarter">
          <Select
            label="분기"
            value={quarter}
            options={quarters.map((value) => ({ value, label: value }))}
            onValueChange={setQuarter}
          />
        </div>
        <Toggle
          label="담당자 범위"
          value={owner}
          options={[{ value: '', label: '팀 전체' }, ...ownerOptions(settings.data)]}
          onChange={setOwner}
        />
        {!mobile && (
          <div className="crm-report-actions">
            <Button disabled={!ready || !!failure} onClick={() => setEditing(true)}>
              목표 설정
            </Button>
            <Button
              disabled={!report.forecast.rows.length}
              onClick={() =>
                void downloadExcel(
                  `실적예측 ${quarter}`,
                  forecastColumns,
                  report.forecast.rows.map(forecastCells),
                ).catch((error) => setNotice(errorMessage(error)))
              }
            >
              XLSX 내려받기
            </Button>
          </div>
        )}
      </div>
      {failure ? (
        <Card>
          <EmptyState
            title="실적·예측 자료를 불러오지 못했습니다."
            description={errorMessage(failure)}
            action={
              <Button onClick={() => queries.forEach((query) => void query.refetch())}>
                다시 시도
              </Button>
            }
          />
        </Card>
      ) : !ready ? (
        <Card>
          <EmptyState title="실적·예측을 불러오고 있습니다." />
        </Card>
      ) : (
        <div className="crm-report-grid">
          <div className="crm-report-summary">
            <Card className="crm-board-card" aria-label="분기 목표">
              <div className="crm-board-card-head">
                <h2>분기 목표 달성 · 신규 수주 건수</h2>
                <small>{quarter} · 팀 전체</small>
              </div>
              <div className="crm-report-body">
                <div className="crm-report-figures">
                  <Figure label="수주" value={`${report.goal.won}건`} />
                  <Figure
                    label="목표"
                    value={target?.wonCount ? `${target.wonCount}건` : '미설정'}
                  />
                  <Figure
                    label="달성률"
                    value={
                      target?.wonCount
                        ? `${Math.round((report.goal.won / target.wonCount) * 100)}%`
                        : '-'
                    }
                    strong
                  />
                </div>
                <div className="crm-report-progress" aria-hidden>
                  <i
                    style={{
                      width: target?.wonCount ? percent(report.goal.won, target.wonCount) : '0%',
                    }}
                  />
                  {report.goal.pace > 0 && report.goal.pace < 1 && (
                    <b
                      title="오늘 기준 기대 진도"
                      style={{ left: `${Math.round(report.goal.pace * 100)}%` }}
                    />
                  )}
                </div>
                {!target?.wonCount && (
                  <p className="crm-report-note">
                    {mobile
                      ? '이 분기 목표가 없습니다. 목표는 웹에서 정합니다.'
                      : '이 분기 목표가 없습니다. 목표 설정에서 팀 수주 건수를 정해주세요.'}
                  </p>
                )}
                <div className="crm-report-months">
                  {report.goal.months.map((item) => (
                    <div key={item.month}>
                      <span>{monthLabel(item.month)}</span>
                      <strong>{item.won}건</strong>
                      <div className="crm-report-bar" aria-hidden>
                        <i
                          style={{
                            width: percent(
                              item.won,
                              Math.max(1, ...report.goal.months.map((m) => m.won)),
                            ),
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Card>

            <Card className="crm-board-card" aria-label="단계 분포 · 수주율">
              <div className="crm-board-card-head">
                <h2>단계 분포 · 수주율</h2>
                <small>
                  진행 중 {report.funnel.open}건 · 마감은 {quarter} 기준
                </small>
              </div>
              <div className="crm-report-body crm-report-funnel">
                <div className="crm-report-stages">
                  {[
                    ...report.funnel.stages.map((item) => ({
                      key: item.stage,
                      label: stageLabels[item.stage],
                      count: item.count,
                    })),
                    { key: 'won', label: outcomeLabels.won, count: report.funnel.won },
                    { key: 'lost', label: outcomeLabels.lost, count: report.funnel.lost },
                  ].map((item, _, all) => (
                    <div key={item.key} className="crm-report-stage" data-stage={item.key}>
                      <span>{item.label}</span>
                      <div className="crm-report-bar" aria-hidden>
                        <i
                          style={{
                            width: percent(item.count, Math.max(1, ...all.map((x) => x.count))),
                          }}
                        />
                      </div>
                      <strong>{item.count}</strong>
                    </div>
                  ))}
                </div>
                <div className="crm-report-figures crm-report-figures--two">
                  <Figure
                    label="수주율"
                    value={report.funnel.winRate === undefined ? '-' : `${report.funnel.winRate}%`}
                    sub={`수주 ${report.funnel.won} / 마감 ${report.funnel.won + report.funnel.lost}`}
                    strong
                  />
                  <Figure
                    label="진행 중"
                    value={`${report.funnel.open}건`}
                    sub={[
                      `가중 ${weight(report.funnel.weighted)}`,
                      moneyText(report.funnel.revenue) &&
                        `가중 월 매출 ${moneyText(report.funnel.revenue)}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                </div>
              </div>
            </Card>

            <Card className="crm-board-card" aria-label="담당자별 실적">
              <div className="crm-board-card-head">
                <h2>담당자별 실적</h2>
                <small>수주·실주는 {quarter} 마감 · 이번 주 활동은 시작일 기준</small>
              </div>
              <div
                className="crm-report-table-scroll"
                role="region"
                aria-label="담당자별 실적 목록"
                tabIndex={0}
              >
                <table className="lb-simple-table lb-simple-table--truncate crm-report-table">
                  <thead>
                    <tr>
                      <th>담당자</th>
                      <th className="is-number">진행 중</th>
                      <th className="is-number">수주</th>
                      <th className="is-number">실주</th>
                      <th className="is-number">수주율</th>
                      <th className="is-number" data-wide>
                        가중
                      </th>
                      <th className="is-number" data-wide>
                        이번 주 활동
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.owners.map((row) => (
                      <tr key={row.ownerId}>
                        <th scope="row" title={row.name}>
                          {row.name}
                        </th>
                        <td className="is-number">{row.open}</td>
                        <td className="is-number" data-tone="won">
                          {row.won}
                        </td>
                        <td className="is-number">{row.lost}</td>
                        <td className="is-number">
                          {row.winRate === undefined ? '-' : `${row.winRate}%`}
                        </td>
                        <td className="is-number" data-wide>
                          {weight(row.weighted)}
                        </td>
                        <td className="is-number" data-wide>
                          {row.weekActivities}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <Card className="crm-board-card crm-report-forecast-card" aria-label="매출 예측">
            <div className="crm-board-card-head">
              <h2>매출 예측 · 개시 예정월 기준</h2>
              <small>월 매출 × 수주 확률</small>
            </div>
            <div className="crm-report-body">
              {/* 세 달이 같은 열(월 · 막대 · 가중 건수 · 개시 예정·금액)을 나눠 써서 막대 길이와 숫자 위치가 맞음. */}
              <div className="crm-report-forecast-months">
                {report.forecast.months.map((item, _, all) => (
                  <div key={item.month} className="crm-report-forecast">
                    <span>{monthLabel(item.month)}</span>
                    <div className="crm-report-bar crm-report-bar--double" aria-hidden>
                      <i
                        data-kind="count"
                        style={{
                          width: percent(item.count, Math.max(1, ...all.map((x) => x.count))),
                        }}
                      />
                      <i
                        data-kind="weighted"
                        style={{
                          width: percent(item.weighted, Math.max(1, ...all.map((x) => x.count))),
                        }}
                      />
                    </div>
                    <strong className="crm-report-forecast-weight">{weight(item.weighted)}</strong>
                    <small className="crm-report-forecast-detail">
                      {[`개시 예정 ${item.count}건`, moneyText(item.revenue)]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </div>
                ))}
              </div>
              <div className="crm-report-legend">
                <span data-kind="weighted">가중 건수</span>
                <span data-kind="count">개시 예정 건수</span>
              </div>
            </div>
            {report.forecast.rows.length ? (
              <div
                className="crm-report-table-scroll"
                role="region"
                aria-label="매출 예측 목록"
                tabIndex={0}
              >
                <table className="lb-simple-table lb-simple-table--truncate crm-report-table crm-report-table--forecast">
                  <thead>
                    <tr>
                      <th>업체 · 사업</th>
                      <th>개시 예정</th>
                      <th data-stage>단계</th>
                      <th className="is-number">확률</th>
                      <th className="is-number" data-wide>
                        가중 매출
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.forecast.rows.map((row) => {
                      const [, , startAt, stage, probability, , weighted] = forecastCells(row);
                      return (
                        <tr key={row.line.rowId}>
                          <th scope="row">
                            <button
                              type="button"
                              className="crm-report-link"
                              title={[row.line.name, lineName(row)].filter(Boolean).join(' ')}
                              onClick={() =>
                                onOpenLine(row.line.id, row.line.business, row.line.service)
                              }
                            >
                              <strong>{row.line.name}</strong>
                              <span>{lineName(row)}</span>
                            </button>
                          </th>
                          <td title={startAt}>{startAt}</td>
                          <td data-stage title={stage}>
                            {stage}
                          </td>
                          <td className="is-number" title={probability}>
                            {probability}
                          </td>
                          <td className="is-number" data-wide title={weighted || '-'}>
                            {weighted || '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="crm-board-empty">{quarter}에 개시 예정인 건이 없습니다.</p>
            )}
          </Card>
        </div>
      )}
      {editing && (
        <TargetDialog
          quarter={quarter}
          target={target}
          onClose={() => setEditing(false)}
          onSaved={(saved) =>
            setNotice(`${saved.quarter} 목표를 ${saved.wonCount}건으로 저장했습니다.`)
          }
        />
      )}
      {notice && <Toast message={notice} onClose={() => setNotice('')} />}
    </div>
  );
}

/** 이름과 숫자를 가로로 묶고 보조 문구를 이어 보임. */
function Figure({
  label,
  value,
  sub,
  strong,
}: {
  label: string;
  value: string;
  sub?: string;
  strong?: boolean;
}) {
  return (
    <div className="crm-report-figure" data-strong={strong || undefined}>
      <span>{label}</span>
      <strong>{value}</strong>
      {sub && <small>{sub}</small>}
    </div>
  );
}
