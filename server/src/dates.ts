// 한국 날짜·ISO 주차 계산임. 날짜는 한국 시각 기준 YYYY-MM-DD 글자로 다룸.

/** 한국 시각의 오늘(YYYY-MM-DD)임. */
export function today(now = new Date()): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

const toUtc = (date: string) => new Date(`${date}T00:00:00Z`);
const toDate = (value: Date) => value.toISOString().slice(0, 10);

export function addDays(date: string, days: number): string {
  const value = toUtc(date);
  value.setUTCDate(value.getUTCDate() + days);
  return toDate(value);
}

/** 해당 날짜가 속한 주의 월요일임. */
export function weekStart(date: string): string {
  const day = toUtc(date).getUTCDay() || 7;
  return addDays(date, 1 - day);
}

/** ISO 8601 주차 `2026-W44`임. */
export function isoWeek(date: string): string {
  const thursday = addDays(weekStart(date), 3);
  const year = thursday.slice(0, 4);
  const firstThursday = addDays(weekStart(`${year}-01-04`), 3);
  const week =
    Math.round((toUtc(thursday).getTime() - toUtc(firstThursday).getTime()) / 604_800_000) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** 주차의 월요일임. 형식이 맞지 않으면 undefined임. */
export function weekMonday(week: string): string | undefined {
  const match = /^(\d{4})-W(\d{2})$/.exec(week);
  if (!match) return undefined;
  const firstMonday = weekStart(`${match[1]}-01-04`);
  return addDays(firstMonday, (Number(match[2]) - 1) * 7);
}

export function shiftWeek(week: string, delta: number): string {
  const monday = weekMonday(week);
  return monday ? isoWeek(addDays(monday, delta * 7)) : week;
}
