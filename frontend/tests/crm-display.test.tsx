import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import {
  ownerName,
  ownerOptions,
  userName,
  type CompanyView,
  type Settings,
} from '../src/entities/crm/model';
import { pipelineColumns } from '../src/pages/crm/record-columns';
import { column, useClientTable } from '../src/entities/crm/table';
import { CompanyBasicFields, toCompanyDraft } from '../src/features/companies/CompanyForm';

test('업체 분류는 읽기 전용 선택값과 기존 값을 함께 표시하며 기존 선택목록은 변경하지 않음', async () => {
  const user = userEvent.setup();
  const category = Object.freeze(['화주', '파트너']);
  const settings: Settings = {
    updatedAt: '2026-10-27T01:00:00.000Z',
    users: [],
    options: {
      category,
      serviceType: ['Express'],
      route: ['KR-JP'],
      activityType: ['미팅'],
      documentType: ['견적서'],
      source: ['소개'],
    },
  };
  const onChange = vi.fn();
  render(
    <CompanyBasicFields
      draft={{ ...toCompanyDraft(), name: '기존 업체', category: '기존 분류' }}
      settings={settings}
      onChange={onChange}
    />,
  );

  await user.click(screen.getByRole('combobox', { name: '분류' }));
  expect(screen.getByRole('option', { name: '기존 분류' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: '화주' })).toBeInTheDocument();
  await user.click(screen.getByRole('option', { name: '파트너' }));
  expect(onChange).toHaveBeenLastCalledWith({ category: '파트너' });
  expect(settings.options.category).toEqual(['화주', '파트너']);
});

test('중지된 담당자는 새 담당자 선택·업무 표시에서 제외하고 과거 작성자 이름은 보존함', () => {
  const settings = {
    users: [
      { id: 'US-01', name: 'Cain Kim', active: false },
      { id: 'US-02', name: 'Michael', active: true },
      { id: 'US-03', name: 'Colin', active: true },
    ],
  } as Settings;
  expect(ownerOptions(settings).map((option) => option.value)).toEqual(['US-02', 'US-03']);
  expect(ownerName(settings, 'US-01')).toBe('');
  expect(ownerName(settings, 'unknown')).toBe('');
  expect(ownerName(settings, 'US-02')).toBe('Michael');
  expect(userName(settings, 'US-01')).toBe('Cain Kim');
});

test('빈 값은 -로 표시하되 원본·숫자 0·빈 값 마지막 정렬을 유지함', () => {
  type Row = { value: string };
  const columns = [column<Row>('value', '값', 100, (row) => row.value)];
  const blank = { value: '' };
  const zero = { value: '0' };
  expect(columns[0].getText(blank)).toBe('');
  expect(columns[0].getLines?.(blank)).toEqual(['-']);
  expect(columns[0].getLines?.(zero)).toEqual(['0']);
  const { result } = renderHook(() =>
    useClientTable([blank, { value: '20' }, zero], columns, [{ id: 'value', desc: false }]),
  );
  expect(result.current.sorted.map((row) => row.value)).toEqual(['0', '20', '']);
  act(() => result.current.table.onSortingChange([{ id: 'value', desc: true }]));
  expect(result.current.sorted.map((row) => row.value)).toEqual(['20', '0', '']);
});

test('파이프라인 개시 예정은 Est. Start Date를 표시·정렬하고 Creation Date(줄 생성일)와 미정 날짜를 구분함', () => {
  const rows = [
    { id: 'later', expectedStartAt: '2026-11-01', openedAt: '2026-10-26' },
    { id: 'earlier', expectedStartAt: '2026-09-30', openedAt: '2026-10-26' },
    { id: 'unknown', openedAt: '2026-10-26' },
  ] as CompanyView[];
  const columns = pipelineColumns(undefined, '2026-10-26');
  // 안건 시작일과 헷갈리지 않게 파이프라인에는 '시작일' 칸을 두지 않음(2026-10-26).
  expect(columns.some((item) => item.title === '시작일')).toBe(false);
  const start = columns.find((item) => item.title === '개시 예정')!;
  const registered = columns.find((item) => item.title === 'Creation Date')!;
  expect(start.getText(rows[0])).toBe('2026-11-01');
  expect(registered.getText(rows[0])).toBe('2026-10-26');
  expect(start.getText(rows[2])).toBe('');
  const { result } = renderHook(() =>
    useClientTable(rows, columns, [{ id: start.id, desc: false }]),
  );
  expect(result.current.sorted.map((row) => row.id)).toEqual(['earlier', 'later', 'unknown']);
  expect(rows[0].openedAt).toBe('2026-10-26');
});
