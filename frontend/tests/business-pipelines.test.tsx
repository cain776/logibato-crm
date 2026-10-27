import { act, render, renderHook, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import type { CaseView, CompanyView } from '../src/entities/crm/model';
import { pipelineForCase, pipelineRows } from '../src/entities/crm/pipelines';
import { sheetRow } from '../src/entities/crm/pipeline-sheet';
import { column, useClientTable } from '../src/entities/crm/table';
import {
  PipelineFields,
  toPipelineDraft,
  toPipelinePayload,
  validatePipeline,
} from '../src/features/pipeline/PipelineFields';

const company = {
  id: 'CO-1',
  name: '콘스탄트',
  services: ['Fulfillment', 'Express'],
  ownerId: 'US-1',
  openCaseCount: 2,
  businessPipelines: [
    {
      business: 'Fulfillment',
      stage: 'closed',
      closeOutcome: 'lost',
      probability: 15,
      routes: ['KR WH'],
      expectedVolume: 'TBU',
      openCaseCount: 0,
    },
    {
      business: 'Express',
      stage: 'negotiation',
      probability: 70,
      routes: ['KR-JP'],
      expectedVolume: '300/Day',
      openCaseCount: 2,
    },
  ],
} as CompanyView;

test('같은 업체의 사업별 행은 ID·단계·확률·물량·서비스·내려받기 값을 각각 유지함', () => {
  const rows = pipelineRows([company]);
  expect(rows).toHaveLength(2);
  expect(new Set(rows.map((row) => row.rowId)).size).toBe(2);
  expect(rows.map((row) => row.id)).toEqual(['CO-1', 'CO-1']);
  expect(sheetRow(rows[0]).slice(4, 9)).toEqual([
    '15%',
    '실주(Lost)',
    'Fulfillment',
    'KR WH',
    'TBU',
  ]);
  expect(sheetRow(rows[1]).slice(4, 9)).toEqual([
    '70%',
    'In Negotiation',
    'Express',
    'KR-JP',
    '300/Day',
  ]);
  expect(pipelineForCase(company, { business: 'Express' } as CaseView)?.probability).toBe(70);
  expect(pipelineForCase(company, {} as CaseView)).toBeUndefined();
});

test('CRM 목록의 공통 기본 페이지는 200건이며 201번째 행은 다음 페이지에 있음', () => {
  const rows = Array.from({ length: 205 }, (_, index) => ({ id: index }));
  const columns = [column<(typeof rows)[number]>('id', 'ID', 60, (row) => String(row.id))];
  const { result } = renderHook(() => useClientTable(rows, columns, [], { numbered: true }));
  expect(result.current.table.rows).toHaveLength(200);
  act(() => {
    result.current.table.pagination && result.current.table.pagination.onPageChange(1);
  });
  expect(result.current.table.rows.map((row) => row.id)).toEqual([200, 201, 202, 203, 204]);
  expect(result.current.table.columns[0].getText(result.current.table.rows[0])).toBe('201');
});

test('연결 안건이 없는 사업에 업체 전체 진행 상황·다음 할 일·건수를 섞어 표시하지 않음', () => {
  const rows = pipelineRows([
    {
      ...company,
      lastSummary: '업체 전체 내용',
      lastUpdatedAt: '2026-10-26',
      nextAction: '다른 사업의 할 일',
      nextActionAt: '2026-10-30',
      openCaseCount: 3,
      businessPipelines: [
        { business: 'B2B', stage: 'contact', openCaseCount: 0 },
        {
          business: 'Fulfillment',
          stage: 'contact',
          openCaseCount: 1,
          lastSummary: '풀필 안건',
          lastUpdatedAt: '2026-10-25',
        },
      ],
    },
  ]);
  expect(rows[0].lastSummary).toBeUndefined();
  expect(rows[0].lastUpdatedAt).toBeUndefined();
  expect(rows[0].nextAction).toBeUndefined();
  expect(rows[0].nextActionAt).toBeUndefined();
  expect(rows[0].openCaseCount).toBe(0);
  expect(sheetRow(rows[0])[11]).toBe('');
  expect(rows[1].lastSummary).toBe('풀필 안건');
});

test('실주는 마감일만으로 입력·검증·저장할 수 있고 사유를 요구하거나 전송하지 않음', () => {
  const draft = toPipelineDraft({
    ...company,
    stage: 'closed',
    closeOutcome: 'lost',
    closedAt: '2026-10-26',
  });
  render(<PipelineFields business="Express" service="KR-JP" draft={draft} onChange={() => {}} />);
  expect(screen.getByLabelText('마감일')).toHaveValue('2026-10-26');
  expect(screen.queryByLabelText('사유')).not.toBeInTheDocument();
  expect(validatePipeline(draft)).toBe('');
  const payload = toPipelinePayload(draft);
  expect(payload).toMatchObject({ stage: 'closed', closeOutcome: 'lost', closedAt: '2026-10-26' });
  expect(payload).not.toHaveProperty('closeReason');
  expect(validatePipeline({ ...draft, closedAt: '' })).toBe('마감일을 입력해주세요.');
});
