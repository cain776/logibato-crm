import { useEffect, useState } from 'react';
import { useGeneratedReport, useReportHistory, useSave } from '../../entities/crm/queries';
import { api, errorMessage } from '../../shared/api/client';
import { downloadExcel } from '../../shared/lib/files';

export const mmdd = (date: string) => date.slice(5).replace('-', '');

/** 주간 보고 생성 화면(웹·모바일)이 함께 쓰는 조회·복사·내려받기·확정임. */
export function useReportActions(week: string, onNotice: (message: string) => void) {
  const report = useGeneratedReport(week);
  const history = useReportHistory();
  const [error, setError] = useState('');
  const confirm = useSave((item: { id: string; updatedAt: string }) =>
    api('PUT', `/weekly/reports/${encodeURIComponent(item.id)}/confirm`, {
      updatedAt: item.updatedAt,
    }),
  );
  const data = report.data;
  // 다른 주차로 옮기면 이전 주차의 확정 실패 문구를 지움.
  useEffect(() => setError(''), [week]);

  async function copy() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.text);
      onNotice('보고서 텍스트를 복사했습니다.');
    } catch {
      setError('클립보드에 복사하지 못했습니다. 텍스트를 직접 선택해 복사해주세요.');
    }
  }

  function download() {
    if (!data) return;
    downloadExcel(
      `주간보고_${week}`,
      [
        { title: '업체', width: 140 },
        {
          title: `Last Week (${mmdd(data.ranges.lastWeek[0])}-${mmdd(data.ranges.lastWeek[1])})`,
          width: 420,
        },
        {
          title: `This Week (${mmdd(data.ranges.thisWeek[0])}-${mmdd(data.ranges.thisWeek[1])})`,
          width: 420,
        },
      ],
      data.rows.map((row) => [row.companyName, row.lastWeek, row.thisWeek]),
    ).catch((failure) => setError(errorMessage(failure)));
  }

  const confirmReport = (item: { id: string; updatedAt: string }) =>
    confirm.mutate(item, {
      onSuccess: () => setError(''),
      onError: (failure) => setError(errorMessage(failure)),
    });

  return {
    report,
    history,
    data,
    error,
    copy,
    download,
    confirmReport,
    confirming: confirm.isPending,
  };
}
