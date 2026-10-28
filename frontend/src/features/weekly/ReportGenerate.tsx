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

/** 선택 주차의 지난주·이번 주 업데이트를 업체별로 묶은 보고서임. 주간 점검 대상 안건만 모으며 원문과 같은 형식으로 복사함. */
export function ReportGenerate({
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

  return (
    <div className="crm-weekly-generate">
      <Card aria-label="주간 보고 생성">
        <CardHeader title={`주간 보고 · ${weekLabel(week)}`}>
          <div className="crm-inline-actions">
            <TextInput
              label="보고 주차"
              leadingLabel="보고 주차"
              type="week"
              value={week}
              onChange={(event) => event.target.value && onWeekChange(event.target.value)}
            />
            <Button disabled={!data} onClick={() => void copy()}>
              텍스트 복사
            </Button>
            <Button disabled={!data?.rows.length} onClick={download}>
              XLSX 내려받기
            </Button>
          </div>
        </CardHeader>
        <div className="crm-card-body">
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
              description="활동 점검에서 ‘주간 점검 표시’ 버튼으로 대상을 고르고 업데이트하거나 주간 보고를 가져오면 보고서가 만들어집니다."
            />
          )}
          {data && data.rows.length > 0 && (
            <div className="crm-report-columns">
              <TextArea label="보고서 텍스트" rows={16} readOnly value={data.text} />
              <div className="crm-table-scroll">
                <table className="lb-simple-table crm-report-table">
                  <thead>
                    <tr>
                      <th className="crm-col-company">업체</th>
                      <th>
                        지난주 ({mmdd(data.ranges.lastWeek[0])}-{mmdd(data.ranges.lastWeek[1])})
                      </th>
                      <th>
                        이번 주 ({mmdd(data.ranges.thisWeek[0])}-{mmdd(data.ranges.thisWeek[1])})
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((row) => (
                      <tr key={row.companyId}>
                        <th scope="row">{row.companyName}</th>
                        <td>{row.lastWeek}</td>
                        <td>{row.thisWeek}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </Card>
      <Card aria-label="가져온 보고서 이력">
        <CardHeader title="가져온 보고서 이력" />
        <div className="crm-card-body">
          {history.isError && <InlineMessage>{errorMessage(history.error)}</InlineMessage>}
          {history.data && !history.data.length && (
            <p className="lb-help-text lb-help-text--plain">가져온 보고서가 없습니다.</p>
          )}
          {!!history.data?.length && (
            <table className="lb-simple-table">
              <thead>
                <tr>
                  <th>주차</th>
                  <th>부서</th>
                  <th>업데이트</th>
                  <th>상태</th>
                  <th>가져온 일시</th>
                  <th aria-label="동작" />
                </tr>
              </thead>
              <tbody>
                {history.data.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Button variant="link" onClick={() => onWeekChange(item.week)}>
                        {weekLabel(item.week)}
                      </Button>
                    </td>
                    <td>{item.department}</td>
                    <td>{item.activityCount}건</td>
                    <td>
                      <StatusBadge tone={item.status === 'confirmed' ? 'success' : 'neutral'}>
                        {item.status === 'confirmed' ? '확정' : '초안'}
                      </StatusBadge>
                    </td>
                    <td>{koreanDateTime(item.createdAt)}</td>
                    <td>
                      {item.status === 'draft' && (
                        <Button size="sm" disabled={confirming} onClick={() => confirmReport(item)}>
                          확정
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
      {error && <InlineMessage>{error}</InlineMessage>}
    </div>
  );
}
