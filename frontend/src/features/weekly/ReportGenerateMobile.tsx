import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  InlineMessage,
  StatusBadge,
  TextInput,
} from '../../design-system';
import { weekLabel } from '../../entities/crm/model';
import { errorMessage } from '../../shared/api/client';
import { koreanDateTime } from '../../shared/lib/files';
import { TextArea } from '../../shared/form/TextArea';
import { mmdd, useReportActions } from './report-actions';
import './weekly.css';

/**
 * 휴대폰 주간 보고 생성임(디자인 '주간 보고 · 생성'). 주차 선택은 제목 아래 한 줄, 복사·XLSX는 반반 버튼이며
 * 업체별 지난주/이번 주 블록 뒤에 원문 텍스트를 둠. 이력은 줄마다 주차·부서·건수·일시와 상태 배지, 초안이면 확정 버튼임.
 */
export function ReportGenerateMobile({
  week,
  onWeekChange,
  onNotice,
}: {
  week: string;
  onWeekChange: (week: string) => void;
  onNotice: (message: string) => void;
}) {
  const { report, history, data, error, copy, download, confirmReport, confirming } =
    useReportActions(week, onNotice);
  const range = (dates: [string, string]) => `${mmdd(dates[0])}-${mmdd(dates[1])}`;
  return (
    <div className="crm-weekly-generate">
      <Card aria-label="주간 보고 생성">
        <CardHeader title={`주간 보고 · ${weekLabel(week)}`} />
        <div className="crm-report-m-week">
          <TextInput
            label="보고 주차"
            leadingLabel="보고 주차"
            type="week"
            value={week}
            onChange={(event) => event.target.value && onWeekChange(event.target.value)}
          />
        </div>
        <div className="crm-card-body">
          <div className="crm-report-m-actions">
            <Button disabled={!data} onClick={() => void copy()}>
              텍스트 복사
            </Button>
            <Button disabled={!data?.rows.length} onClick={download}>
              XLSX 내려받기
            </Button>
          </div>
          {report.isError && (
            <InlineMessage>
              {errorMessage(report.error)}{' '}
              <Button variant="link" onClick={() => void report.refetch()}>
                다시 시도
              </Button>
            </InlineMessage>
          )}
          {data && !data.rows.length && (
            <EmptyState
              title="이 주차에 주간 점검 대상 활동의 업데이트가 없습니다."
              description="활동 점검에서 ‘주간 점검 표시’ 버튼으로 대상을 고르고 업데이트하면 보고서가 만들어집니다."
            />
          )}
          {data &&
            data.rows.map((row) => (
              <div key={row.companyId} className="crm-report-m-block">
                <strong>{row.companyName}</strong>
                <div className="crm-report-m-grid">
                  <span>
                    지난주
                    <br />
                    {range(data.ranges.lastWeek)}
                  </span>
                  <span>{row.lastWeek || '-'}</span>
                  <span>
                    이번 주
                    <br />
                    {range(data.ranges.thisWeek)}
                  </span>
                  <span>{row.thisWeek || '-'}</span>
                </div>
              </div>
            ))}
          {data && data.rows.length > 0 && (
            <TextArea label="보고서 텍스트" rows={6} readOnly value={data.text} />
          )}
          <p className="lb-help-text lb-help-text--plain">
            활동 점검에서 ‘주간 점검 표시’한 활동만 대상입니다.
          </p>
        </div>
      </Card>
      <Card aria-label="가져온 보고서 이력">
        <CardHeader title="가져온 보고서 이력" />
        {history.isError && (
          <div className="crm-card-body">
            <InlineMessage>{errorMessage(history.error)}</InlineMessage>
          </div>
        )}
        {history.data && !history.data.length && (
          <div className="crm-card-body">
            <p className="lb-help-text lb-help-text--plain">가져온 보고서가 없습니다.</p>
          </div>
        )}
        {!!history.data?.length && (
          <ul className="crm-report-m-history">
            {history.data.map((item) => (
              <li key={item.id}>
                <div>
                  <Button variant="link" onClick={() => onWeekChange(item.week)}>
                    {weekLabel(item.week)}
                  </Button>
                  <span>
                    {`${item.department} · 업데이트 ${item.activityCount}건 · ${koreanDateTime(item.createdAt)}`}
                  </span>
                </div>
                <StatusBadge tone={item.status === 'confirmed' ? 'success' : 'neutral'}>
                  {item.status === 'confirmed' ? '확정' : '초안'}
                </StatusBadge>
                {item.status === 'draft' && (
                  <Button size="sm" disabled={confirming} onClick={() => confirmReport(item)}>
                    확정
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {error && <InlineMessage>{error}</InlineMessage>}
    </div>
  );
}
