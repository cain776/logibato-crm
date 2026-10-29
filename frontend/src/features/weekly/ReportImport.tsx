import { useState } from 'react';
import {
  Button,
  Card,
  CardHeader,
  InlineMessage,
  Select,
  StatusBadge,
  TextInput,
} from '../../design-system';
import {
  selectionOptions,
  sectionLabels,
  weekLabel,
  type ParseResult,
  type ParsedRow,
  type Section,
} from '../../entities/crm/model';
import { useCases, useCompanies, useSave, useSettings } from '../../entities/crm/queries';
import { api, errorMessage } from '../../shared/api/client';
import { TextArea } from '../../shared/form/TextArea';
import './weekly.css';

const NEW = '__new';
const NO_CASE = '__none';

type Row = ParsedRow & { include: boolean; newCompanyCategory: string };

/**
 * 주간 보고 원문 가져오기임. 서버가 업체·안건·유형을 제안하고, 담당자가 행별로 확인한 뒤 저장함.
 * 모든 줄은 안건의 진행 업데이트가 되며 안건을 고르지 않으면 업체명으로 새 안건을 만듦.
 * 'Case closed' 같은 마감 표현은 안내만 하고, 마감은 파이프라인의 안건 마감에서 함. 미리보기 확인 없이 저장하지 않음.
 */
export function ReportImport({
  week,
  onImported,
}: {
  week: string;
  onImported: (message: string, week: string) => void;
}) {
  const settings = useSettings();
  const companies = useCompanies();
  const cases = useCases();
  const [rawText, setRawText] = useState('');
  const [targetWeek, setTargetWeek] = useState(week);
  const [result, setResult] = useState<ParseResult>();
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState('');
  const [parsing, setParsing] = useState(false);
  const save = useSave((payload: object) =>
    api<{ activityCount: number; companyCount: number }>('POST', '/weekly/import', payload),
  );

  async function preview() {
    if (!rawText.trim()) return setError('주간 보고 원문을 붙여넣어주세요.');
    setError('');
    setParsing(true);
    try {
      const parsed = await api<ParseResult>('POST', '/weekly/parse', {
        rawText,
        week: targetWeek || undefined,
      });
      setResult(parsed);
      setTargetWeek(parsed.thisWeek);
      setRows(
        parsed.rows.map((row) => ({
          ...row,
          include: !row.duplicate,
          newCompanyCategory: row.companyId ? '' : '화주',
        })),
      );
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setParsing(false);
    }
  }

  const update = (index: number, patch: Partial<Row>) =>
    setRows((previous) =>
      previous.map((row) => (row.index === index ? { ...row, ...patch } : row)),
    );

  async function submit() {
    if (!result) return;
    const selected = rows.filter((row) => row.include);
    if (!selected.length) return setError('가져올 행을 하나 이상 선택해주세요.');
    if (lookupFailure || !lookupReady) return;
    try {
      const saved = await save.mutateAsync({
        thisWeek: importWeek,
        department: result.department,
        rawText,
        rows: selected.map((row) => ({
          section: row.section,
          name: row.name,
          summary: row.summary,
          type: row.type,
          companyId: row.companyId,
          newCompanyCategory: row.companyId ? undefined : row.newCompanyCategory,
          caseId: row.companyId ? row.caseId : undefined,
        })),
      });
      setResult(undefined);
      setRows([]);
      setRawText('');
      onImported(
        `진행 업데이트 ${saved.activityCount}건을 저장했습니다.${saved.companyCount ? ` 신규 업체 ${saved.companyCount}개를 등록했습니다.` : ''}`,
        importWeek,
      );
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  const caseOptions = (row: Row) =>
    (cases.data ?? [])
      .filter((entry) => entry.companyId === row.companyId && entry.status === 'open')
      .map((entry) => ({ value: entry.id, label: entry.title }));
  const included = rows.filter((row) => row.include).length;
  // 주차 칸을 비워도 미리보기의 주차로 보이고 저장함(빈 주차로 날짜를 계산하면 화면이 깨짐).
  const importWeek = targetWeek || result?.thisWeek || '';
  // 업체·활동 목록을 못 불러오면 행마다 '신규 업체'·'새 활동'만 보여 중복 등록되므로 저장을 막음.
  const lookupFailure = companies.error ?? cases.error;
  const lookupReady = !!companies.data && !!cases.data;

  return (
    <div className="crm-weekly-import">
      <Card aria-label="원문 붙여넣기">
        <CardHeader title="원문 붙여넣기">
          <div className="crm-inline-actions">
            <TextInput
              label="이번 주차"
              leadingLabel="이번 주차"
              type="week"
              value={targetWeek}
              onChange={(event) => setTargetWeek(event.target.value)}
            />
            <Button variant="primary" disabled={parsing} onClick={() => void preview()}>
              {parsing ? '분석 중' : '미리보기'}
            </Button>
          </div>
        </CardHeader>
        <div className="crm-card-body">
          <TextArea
            label="주간 보고 원문"
            showLabel={false}
            rows={result ? 4 : 14}
            placeholder={
              'Dept.\nLast Week (1019-1023)  Key Updates / Issues\nThis Week (1026-1030)  Key Plans\nSales\n업체명: 내용\n…'
            }
            value={rawText}
            onChange={(event) => setRawText(event.target.value)}
          />
          <p className="lb-help-text lb-help-text--plain">
            한 줄에 &lsquo;업체명: 내용&rsquo; 형식입니다. 지난주 줄 뒤에 이번 주 줄이 이어지며,
            같은 업체가 다시 나오거나 &lsquo;---&rsquo; 줄이 있으면 이번 주로 나눕니다. 주차는
            머리글의 날짜를 우선 사용합니다.
          </p>
        </div>
      </Card>
      {result && (
        <Card aria-label="가져오기 미리보기" className="crm-weekly-preview">
          <CardHeader title={`미리보기 · ${result.department} · ${weekLabel(importWeek)}`}>
            <div className="crm-inline-actions">
              <span className="crm-muted">
                {included}/{rows.length}행 선택 · 신규 업체{' '}
                {rows.filter((row) => row.include && !row.companyId).length}행
              </span>
              <Button onClick={() => setResult(undefined)}>다시 입력</Button>
              <Button
                variant="primary"
                disabled={save.isPending || !!lookupFailure || !lookupReady}
                onClick={() => void submit()}
              >
                {save.isPending ? '저장 중' : '저장'}
              </Button>
            </div>
          </CardHeader>
          <div className="crm-table-scroll">
            <table className="lb-simple-table crm-preview-table">
              <thead>
                <tr>
                  <th className="crm-col-check">포함</th>
                  <th className="crm-col-section">구분</th>
                  <th className="crm-col-company">업체</th>
                  <th className="crm-col-case">활동</th>
                  <th className="crm-col-type">유형</th>
                  <th>Progress</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.index} className={row.include ? '' : 'is-excluded'}>
                    <td className="crm-col-check">
                      <input
                        type="checkbox"
                        aria-label={`${row.index + 1}행 포함`}
                        checked={row.include}
                        onChange={(event) => update(row.index, { include: event.target.checked })}
                      />
                    </td>
                    <td>
                      <Select
                        label={`${row.index + 1}행 구분`}
                        value={row.section}
                        options={[
                          { value: 'lastWeek', label: sectionLabels.lastWeek },
                          { value: 'thisWeek', label: sectionLabels.thisWeek },
                        ]}
                        onValueChange={(section) =>
                          update(row.index, { section: section as Section })
                        }
                      />
                    </td>
                    <td>
                      <div className="crm-preview-company">
                        <Select
                          label={`${row.index + 1}행 업체`}
                          searchable
                          value={row.companyId ?? NEW}
                          options={[
                            { value: NEW, label: `신규: ${row.name}` },
                            ...(companies.data ?? []).map((company) => ({
                              value: company.id,
                              label: company.name,
                            })),
                          ]}
                          onValueChange={(value) => {
                            const companyId = value === NEW ? undefined : value;
                            const first = (cases.data ?? []).find(
                              (entry) => entry.companyId === companyId && entry.status === 'open',
                            );
                            update(row.index, { companyId, caseId: first?.id });
                          }}
                        />
                        {!row.companyId && (
                          <Select
                            label={`${row.index + 1}행 신규 업체 분류`}
                            value={row.newCompanyCategory}
                            options={selectionOptions(
                              settings.data,
                              'category',
                              row.newCompanyCategory,
                            )}
                            onValueChange={(newCompanyCategory) =>
                              update(row.index, { newCompanyCategory })
                            }
                          />
                        )}
                        <span className="crm-preview-badges">
                          {row.duplicate && <StatusBadge tone="danger">중복</StatusBadge>}
                          {row.matchedBy === 'alias' && (
                            <StatusBadge tone="info">브랜드</StatusBadge>
                          )}
                          {!row.companyId && <StatusBadge>신규</StatusBadge>}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className="crm-preview-company">
                        <Select
                          label={`${row.index + 1}행 활동`}
                          disabled={!row.companyId}
                          value={row.caseId ?? NO_CASE}
                          options={[
                            { value: NO_CASE, label: '새 활동 만들기' },
                            ...caseOptions(row),
                          ]}
                          onValueChange={(value) =>
                            update(row.index, { caseId: value === NO_CASE ? undefined : value })
                          }
                        />
                        {row.closingHint && (
                          <StatusBadge tone="info">마감 표현 · 파이프라인에서 마감</StatusBadge>
                        )}
                      </div>
                    </td>
                    <td>
                      <Select
                        label={`${row.index + 1}행 유형`}
                        value={row.type}
                        options={selectionOptions(settings.data, 'activityType', row.type)}
                        onValueChange={(type) => update(row.index, { type })}
                      />
                    </td>
                    <td className="crm-preview-summary">{row.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {lookupFailure && (
            <InlineMessage>
              {`업체·활동 목록을 불러오지 못해 저장할 수 없습니다. ${errorMessage(lookupFailure)}`}{' '}
              <Button
                variant="link"
                onClick={() => {
                  void companies.refetch();
                  void cases.refetch();
                }}
              >
                다시 시도
              </Button>
            </InlineMessage>
          )}
          {result.skipped.length > 0 && (
            <p className="lb-help-text">형식이 맞지 않아 제외한 줄: {result.skipped.join(' / ')}</p>
          )}
        </Card>
      )}
      {error && <InlineMessage>{error}</InlineMessage>}
    </div>
  );
}
