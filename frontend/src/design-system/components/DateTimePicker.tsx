import { useEffect, useRef, useState } from 'react';
import { Button, TextInput } from './controls';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { Select } from './Select';
import './date-time-picker.css';

type DateTimePickerProps = {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  /** 기본은 날짜·시간임. date는 YYYY-MM-DD만 입력·출력함. */
  mode?: 'datetime' | 'date';
  /** 데스크톱 상단 항목명 표시임. 기존 사용처를 위해 기본값은 true임. */
  showLabel?: boolean;
  disabled?: boolean;
  required?: boolean;
  /** 데스크톱 항목명 옆 필수 표시임. 날짜 선택 동작은 required를 따름. */
  showRequired?: boolean;
  placeholder?: string;
  /** datetime의 입력·출력은 YYYY-MM-DDTHH:mm임. 시간대 변환은 호출부가 담당함. */
  timeZoneLabel?: string;
  /** 오늘 버튼 기준일임. 생략하면 브라우저의 로컬 날짜를 사용함. */
  today?: string;
};

const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
const monthOptions = Array.from({ length: 12 }, (_, index) => ({
  value: String(index + 1).padStart(2, '0'),
  label: `${index + 1}월`,
}));
const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const calendarDate = (value: string) => new Date(`${value}T12:00:00Z`);
const dateLabel = (value: string) => value.replace(/^(\d+)-(\d+)-(\d+)$/, '$1년 $2월 $3일');

/** 초안은 완료 시에만 전달함. Modal이 닫기·Escape·포커스 복귀를 공통 처리함. */
export function DateTimePicker(props: DateTimePickerProps) {
  const [open, setOpen] = useState(false);
  const mode = props.mode ?? 'datetime';
  return (
    <div className="lb-date-time-picker" data-mode={mode}>
      {props.showLabel !== false && (
        <span
          className="lb-field-label"
          data-required={props.showRequired || undefined}
          aria-hidden="true"
        >
          {props.label}
        </span>
      )}
      <Button
        className="lb-date-time-trigger"
        aria-label={props.label}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={props.disabled}
        onClick={() => setOpen(true)}
      >
        <span data-placeholder={!props.value || undefined}>
          {props.value
            ? mode === 'date'
              ? props.value.slice(0, 10).replaceAll('-', '. ')
              : `${props.value.slice(0, 10).replaceAll('-', '. ')}  ${props.value.slice(11, 16)}`
            : (props.placeholder ?? (mode === 'date' ? '날짜를 선택하세요' : '날짜와 시간을 선택하세요'))}
        </span>
        <Icon name="calendar" />
      </Button>
      {open && <DateTimeDialog {...props} onClose={() => setOpen(false)} />}
    </div>
  );
}

function DateTimeDialog({
  label,
  value,
  onValueChange,
  mode = 'datetime',
  required,
  timeZoneLabel,
  today,
  onClose,
}: DateTimePickerProps & { onClose: () => void }) {
  const now = new Date();
  const currentDate =
    today ??
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const [date, setDate] = useState(value.slice(0, 10));
  const [hour, setHour] = useState(value.slice(11, 13) || '00');
  const [minute, setMinute] = useState(value.slice(14, 16) || '00');
  const [month, setMonth] = useState((date || currentDate).slice(0, 7));
  const focusDate = useRef('');
  const dayButtons = useRef(new Map<string, HTMLButtonElement>());
  useEffect(() => {
    if (focusDate.current) {
      dayButtons.current.get(focusDate.current)?.focus();
      focusDate.current = '';
    }
  }, [date, month]);

  const first = calendarDate(`${month}-01`);
  first.setUTCDate(1 - first.getUTCDay());
  const days = Array.from({ length: 42 }, (_, index) => {
    const day = new Date(first);
    day.setUTCDate(first.getUTCDate() + index);
    return dateKey(day);
  });
  const timeValid =
    /^\d{1,2}$/.test(hour) && Number(hour) < 24 && /^\d{1,2}$/.test(minute) && Number(minute) < 60;
  const selection = !date
    ? ''
    : mode === 'date'
      ? date
      : timeValid
        ? `${date}T${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`
        : '';
  const selectDate = (next: string, focus = false) => {
    if (!/^\d{4}-/.test(next) || next.startsWith('0000')) return;
    if (focus) focusDate.current = next;
    setDate(next);
    setMonth(next.slice(0, 7));
  };
  const moveMonth = (offset: number) => {
    const next = calendarDate(`${month}-01`);
    next.setUTCMonth(next.getUTCMonth() + offset);
    const key = dateKey(next);
    if (/^\d{4}-/.test(key) && !key.startsWith('0000')) setMonth(key.slice(0, 7));
  };
  return (
    <Modal
      title={label}
      size="sm"
      onClose={onClose}
      footer={
        <>
          {!required && (
            <Button
              className="lb-date-time-clear"
              variant="ghost"
              onClick={() => {
                onValueChange('');
                onClose();
              }}
            >
              값 지우기
            </Button>
          )}
          <Button onClick={onClose}>취소</Button>
          <Button
            variant="primary"
            disabled={!selection}
            onClick={() => {
              onValueChange(selection);
              onClose();
            }}
          >
            완료
          </Button>
        </>
      }
    >
      <div className="lb-date-time-content">
        <div className="lb-date-time-month">
          <Button
            className="lb-icon-button"
            variant="ghost"
            aria-label="이전 달"
            onClick={() => moveMonth(-1)}
          >
            <Icon name="left" />
          </Button>
          <TextInput
            label="연도"
            type="number"
            min={1}
            max={9999}
            value={Number(month.slice(0, 4))}
            onChange={(event) => {
              const year = Number(event.target.value);
              if (Number.isInteger(year) && year >= 1 && year <= 9999)
                setMonth(`${String(year).padStart(4, '0')}-${month.slice(5)}`);
            }}
          />
          <Select
            label="월"
            value={month.slice(5)}
            options={monthOptions}
            onValueChange={(next) => setMonth(`${month.slice(0, 4)}-${next}`)}
          />
          <Button
            className="lb-icon-button"
            variant="ghost"
            aria-label="다음 달"
            onClick={() => moveMonth(1)}
          >
            <Icon name="right" />
          </Button>
        </div>
        <div className="lb-date-time-calendar" role="group" aria-label="날짜 선택">
          {weekdays.map((day) => (
            <span className="lb-date-time-weekday" key={day}>
              {day}
            </span>
          ))}
          {days.map((day) => (
            <Button
              key={day}
              ref={(element) => {
                if (element) dayButtons.current.set(day, element);
                else dayButtons.current.delete(day);
              }}
              variant={date === day ? 'primary' : 'ghost'}
              className="lb-date-time-day"
              data-outside={day.slice(0, 7) !== month || undefined}
              aria-label={dateLabel(day)}
              aria-pressed={date === day}
              aria-current={day === currentDate ? 'date' : undefined}
              disabled={!/^\d{4}-/.test(day) || day.startsWith('0000')}
              tabIndex={day === (date.slice(0, 7) === month ? date : `${month}-01`) ? 0 : -1}
              onClick={() => selectDate(day, true)}
              onKeyDown={(event) => {
                const offsets: Record<string, number> = {
                  ArrowLeft: -1,
                  ArrowRight: 1,
                  ArrowUp: -7,
                  ArrowDown: 7,
                };
                const offset = offsets[event.key];
                if (offset === undefined) return;
                event.preventDefault();
                const next = calendarDate(day);
                next.setUTCDate(next.getUTCDate() + offset);
                selectDate(dateKey(next), true);
              }}
            >
              {Number(day.slice(8))}
            </Button>
          ))}
        </div>
        <div className="lb-date-time-tools">
          <Button size="sm" variant="ghost" onClick={() => selectDate(currentDate)}>
            오늘
          </Button>
          {timeZoneLabel && <span>{timeZoneLabel} 기준</span>}
        </div>
        {mode === 'datetime' && (
          <div className="lb-date-time-clock">
            <TextInput
              label="시 (24시간)"
              showLabel
              type="number"
              min={0}
              max={23}
              value={hour}
              onChange={(event) => setHour(event.target.value)}
            />
            <span aria-hidden="true">:</span>
            <TextInput
              label="분"
              showLabel
              type="number"
              min={0}
              max={59}
              value={minute}
              onChange={(event) => setMinute(event.target.value)}
            />
          </div>
        )}
        <div className="lb-date-time-summary" aria-live="polite">
          {selection
            ? mode === 'date'
              ? dateLabel(date)
              : `${dateLabel(date)} ${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`
            : !date
              ? '달력에서 날짜를 선택하세요.'
              : '시는 0~23, 분은 0~59로 입력하세요.'}
        </div>
      </div>
    </Modal>
  );
}
