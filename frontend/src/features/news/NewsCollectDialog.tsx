import { useState } from 'react';
import {
  Button,
  DatePresetButtons,
  InlineMessage,
  Modal,
  type DatePreset,
} from '../../design-system';
import { FilterDate } from '../../shared/form/FilterDate';
import { addDays, today } from '../../shared/lib/files';
import './news.css';

export type NewsPeriod = { from: string; to: string };

/** 빠른 기간 버튼(전월·당월·오늘)을 한국 날짜 기간으로 바꿈. */
function presetPeriod(preset: DatePreset, now: string): NewsPeriod {
  const monthStart = `${now.slice(0, 7)}-01`;
  if (preset === 'today') return { from: now, to: now };
  if (preset === 'currentMonth') return { from: monthStart, to: now };
  const previousEnd = addDays(monthStart, -1);
  return { from: `${previousEnd.slice(0, 7)}-01`, to: previousEnd };
}

/**
 * 업체 뉴스 수집 기간 팝업임(기획 5.9). 기본은 오늘까지 최근 30일이며 종료일은 오늘을 넘을 수 없음.
 * 수집 실행·처리 중 표시는 호출 화면이 맡고, 이 팝업은 기간만 넘김. 1년 초과 등 최종 판정은 서버가 함.
 */
export function NewsCollectDialog({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (period: NewsPeriod) => void;
}) {
  const now = today();
  const [period, setPeriod] = useState<NewsPeriod>({ from: addDays(now, -29), to: now });
  const [error, setError] = useState('');

  function submit() {
    if (!period.from || !period.to) return setError('시작일과 종료일을 골라주세요.');
    if (period.from > period.to) return setError('시작일이 종료일보다 늦습니다.');
    if (period.to > now) return setError('종료일은 오늘까지 고를 수 있습니다.');
    onSubmit(period);
  }

  return (
    <Modal
      title="뉴스 수집"
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" onClick={submit}>
            수집
          </Button>
        </>
      }
    >
      <div className="crm-news-collect">
        <p className="crm-news-collect-guide">
          조회기간에 나온 기사를 종료 업체를 뺀 화주사와 플랫폼에서만 수집합니다. 업체마다 한 달에
          최신 5건까지 남기며, 지난 기간은 1~2분 걸릴 수 있습니다.
        </p>
        <div className="crm-news-collect-row">
          <FilterDate
            label="조회 시작일"
            leadingLabel="시작일"
            value={period.from}
            onValueChange={(from) => setPeriod({ ...period, from })}
          />
          <span className="crm-news-collect-separator" aria-hidden="true">
            ~
          </span>
          <FilterDate
            label="조회 종료일"
            leadingLabel="종료일"
            value={period.to}
            onValueChange={(to) => setPeriod({ ...period, to })}
          />
        </div>
        <DatePresetButtons onSelect={(preset) => setPeriod(presetPeriod(preset, now))} />
        {error && <InlineMessage>{error}</InlineMessage>}
      </div>
    </Modal>
  );
}
