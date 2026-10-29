import { useState, type ReactNode } from 'react';
import {
  Button,
  EmptyState,
  Icon,
  InlineMessage,
  StatusBadge,
  Tabs,
  TextInput,
} from '../../design-system';
import { daysSince, type Settings } from '../../entities/crm/model';
import { useSave } from '../../entities/crm/queries';
import {
  latestVersion,
  priced,
  quoteStatusLabels,
  quoteStatusTone,
  quoteViewStatus,
  type Quote,
  type QuoteHandoverItem,
  type QuoteView,
} from '../../entities/crm/quotes';
import {
  ContractFields,
  HeaderFields,
  VersionFields,
  contractPayload,
  headerPayload,
  toContractDraft,
  toHeaderDraft,
  toVersionDraft,
  validateContract,
  validateVersion,
  versionPayload,
} from '../../features/quotes/QuoteFields';
import { api, errorMessage } from '../../shared/api/client';
import { useDirtyGuard } from '../../shared/lib/dirty-guard';
import { today } from '../../shared/lib/files';
import { ProfileFields, SidePanel } from '../../shared/panel/SidePanel';
import './quotes.css';

type Tab = 'info' | 'contract' | 'handover';
type Editing =
  | {
      kind: 'info';
      header: ReturnType<typeof toHeaderDraft>;
      version: ReturnType<typeof toVersionDraft>;
    }
  | { kind: 'contract'; contract: ReturnType<typeof toContractDraft> };

/**
 * 견적·계약 카드임(기획 12.3). 탭은 견적(구간·물량 · 단가·매출 · 버전 이력) · 계약 · 인계 체크리스트임.
 * 수정은 제자리 입력(취소 · 저장)이며 updatedAt으로 먼저 변경을 409로 막음. 인계 항목은 체크하면 바로 저장함.
 * 상태를 수락·계약으로 바꿔 저장하면 파이프라인을 자동 마감하지 않고, 수주(Won) 마감을 위해 파이프라인을 열지 물음.
 * inline은 휴대폰 카드 안에 넣을 때 카드 틀 없이 그림.
 */
export function QuoteDetail({
  quote,
  settings,
  inline = false,
  onNotice,
  onDirtyChange,
  onOpenLine,
  onNewVersion,
  onDeleted,
}: {
  quote: QuoteView;
  settings?: Settings;
  inline?: boolean;
  onNotice: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  onOpenLine: () => void;
  onNewVersion: () => void;
  onDeleted: () => void;
}) {
  const now = today();
  const [tab, setTab] = useState<Tab>('info');
  const [editing, setEditing] = useState<Editing>();
  const [base, setBase] = useState<Editing>();
  // 수정을 시작한 때의 updatedAt임. 그사이 다시 조회돼도 이 값으로 저장해 다른 사람의 변경(새 버전 포함)을 409로 막음.
  const [editedFrom, setEditedFrom] = useState('');
  const [error, setError] = useState('');
  const [newItem, setNewItem] = useState('');
  const save = useSave((payload: object) =>
    api<Quote>('PUT', `/quotes/${encodeURIComponent(quote.id)}`, payload),
  );
  const saveHandover = useSave((handover: QuoteHandoverItem[]) =>
    api<Quote>('PUT', `/quotes/${encodeURIComponent(quote.id)}/handover`, {
      handover,
      updatedAt: quote.updatedAt,
    }),
  );
  const remove = useSave(() =>
    api('DELETE', `/quotes/${encodeURIComponent(quote.id)}`, { updatedAt: quote.updatedAt }),
  );
  const dirty = !!editing && JSON.stringify(editing) !== JSON.stringify(base);
  useDirtyGuard(dirty, onDirtyChange);

  const version = latestVersion(quote);
  const status = quoteViewStatus(quote, now);
  const line = [quote.companyName, quote.business, quote.service].filter(Boolean).join(' · ');
  const begin = (next: Editing) => {
    setError('');
    setEditedFrom(quote.updatedAt);
    setBase(next);
    setEditing(next);
  };
  const cancel = () => {
    if (dirty && !window.confirm('저장하지 않은 변경을 버릴까요?')) return;
    setEditing(undefined);
    setError('');
  };

  async function submit() {
    if (!editing) return;
    const problem =
      editing.kind === 'info'
        ? validateVersion(editing.version)
        : validateContract(editing.contract);
    if (problem) return setError(problem);
    const header = editing.kind === 'info' ? editing.header : toHeaderDraft(quote);
    if (!header.ownerId) return setError('담당자를 선택해주세요.');
    try {
      await save.mutateAsync({
        companyId: quote.companyId,
        business: quote.business,
        service: quote.service,
        ...headerPayload(header),
        ...(editing.kind === 'info'
          ? { version: versionPayload(editing.version) }
          : { contract: contractPayload(editing.contract) }),
        updatedAt: editedFrom,
      });
      setEditing(undefined);
      onNotice(editing.kind === 'info' ? '견적을 저장했습니다.' : '계약 정보를 저장했습니다.');
      if (
        editing.kind === 'info' &&
        header.status === 'accepted' &&
        quote.status !== 'accepted' &&
        window.confirm(
          '견적을 수락·계약으로 바꿨습니다. 파이프라인에서 수주(Won)로 마감할까요? 파이프라인을 엽니다.',
        )
      )
        onOpenLine();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  function updateHandover(next: QuoteHandoverItem[], onSuccess?: () => void) {
    saveHandover.mutate(next, { onSuccess, onError: (failure) => onNotice(errorMessage(failure)) });
  }

  function destroy() {
    if (!window.confirm(`'${line}' 초안 견적을 삭제할까요? 되돌릴 수 없습니다.`)) return;
    remove.mutate(undefined, {
      onSuccess: () => {
        onNotice('견적을 삭제했습니다.');
        onDeleted();
      },
      onError: (failure) => onNotice(errorMessage(failure)),
    });
  }

  const actions = editing ? (
    <>
      <Button onClick={cancel}>취소</Button>
      <Button variant="primary" disabled={!dirty || save.isPending} onClick={() => void submit()}>
        {save.isPending ? '저장 중' : '저장'}
      </Button>
    </>
  ) : tab === 'info' ? (
    <>
      {quote.status === 'draft' && (
        <Button variant="danger" disabled={remove.isPending} onClick={destroy}>
          삭제
        </Button>
      )}
      <Button onClick={onNewVersion}>새 버전</Button>
      <Button
        variant="primary"
        onClick={() =>
          begin({ kind: 'info', header: toHeaderDraft(quote), version: toVersionDraft(version) })
        }
      >
        수정
      </Button>
    </>
  ) : tab === 'contract' && quote.contract ? (
    <Button
      variant="primary"
      onClick={() => begin({ kind: 'contract', contract: toContractDraft(quote.contract) })}
    >
      수정
    </Button>
  ) : null;

  const badges = (
    <>
      <StatusBadge tone={quoteStatusTone[status]}>
        <span className="crm-side-badge-text">{quoteStatusLabels[status]}</span>
      </StatusBadge>
      <StatusBadge>{`v${version?.version ?? 1}`}</StatusBadge>
      <Button variant="link" onClick={onOpenLine}>
        파이프라인
      </Button>
    </>
  );
  const tabs = (
    <Tabs<Tab>
      label="견적·계약"
      idPrefix={`quote-tab-${quote.id}`}
      panelId={`quote-body-${quote.id}`}
      size="sm"
      value={tab}
      onChange={setTab}
      items={[
        {
          id: 'info',
          label: '견적',
          disabledReason:
            editing?.kind === 'contract' ? '계약 수정을 마친 뒤 볼 수 있습니다.' : undefined,
        },
        {
          id: 'contract',
          label: '계약',
          disabledReason:
            editing?.kind === 'info' ? '견적 수정을 마친 뒤 볼 수 있습니다.' : undefined,
        },
        {
          id: 'handover',
          label: `인계 체크리스트${quote.handover.length ? ` ${quote.handover.filter((item) => item.done).length}/${quote.handover.length}` : ''}`,
          disabledReason: editing ? '수정을 마친 뒤 볼 수 있습니다.' : undefined,
        },
      ]}
    />
  );

  const body: ReactNode = (
    <>
      {error && <InlineMessage>{error}</InlineMessage>}
      {tab === 'info' &&
        (editing?.kind === 'info' ? (
          <>
            <HeaderFields
              draft={editing.header}
              onChange={(patch) =>
                setEditing({ ...editing, header: { ...editing.header, ...patch } })
              }
              settings={settings}
            />
            <h4 className="crm-quote-subhead">{`현재 버전 v${version?.version ?? 1}`}</h4>
            <VersionFields
              draft={editing.version}
              onChange={(patch) =>
                setEditing({ ...editing, version: { ...editing.version, ...patch } })
              }
            />
          </>
        ) : (
          <QuoteInfo quote={quote} />
        ))}
      {tab === 'contract' &&
        (editing?.kind === 'contract' ? (
          <ContractFields
            draft={editing.contract}
            onChange={(patch) =>
              setEditing({ ...editing, contract: { ...editing.contract, ...patch } })
            }
          />
        ) : quote.contract ? (
          <ContractInfo quote={quote} now={now} />
        ) : (
          <EmptyState
            title="아직 계약 전입니다."
            description="견적이 수락되면 체결일·계약기간·갱신일과 계약서 링크를 이곳에 남깁니다."
            action={
              <Button onClick={() => begin({ kind: 'contract', contract: toContractDraft() })}>
                계약 정보 입력
              </Button>
            }
          />
        ))}
      {tab === 'handover' && (
        <section className="crm-quote-handover">
          {quote.handover.length ? (
            <>
              <div className="crm-quote-progress">
                <span>
                  {`${quote.handover.filter((item) => item.done).length} / ${quote.handover.length} 완료`}
                </span>
                <div aria-hidden>
                  <i
                    style={{
                      width: `${Math.round((quote.handover.filter((item) => item.done).length / quote.handover.length) * 100)}%`,
                    }}
                  />
                </div>
              </div>
              <ul>
                {quote.handover.map((item, index) => (
                  <li key={`${item.label}-${index}`} data-done={item.done || undefined}>
                    <label>
                      <input
                        type="checkbox"
                        checked={!!item.done}
                        disabled={saveHandover.isPending}
                        onChange={(event) =>
                          updateHandover(
                            quote.handover.map((entry, i) =>
                              i === index
                                ? {
                                    label: entry.label,
                                    done: event.target.checked,
                                    doneAt: event.target.checked ? now : undefined,
                                  }
                                : entry,
                            ),
                          )
                        }
                      />
                      <span>{item.label}</span>
                    </label>
                    {item.doneAt && <small>{item.doneAt}</small>}
                    <Button
                      variant="ghost"
                      className="lb-icon-button"
                      aria-label={`'${item.label}' 항목 삭제`}
                      disabled={saveHandover.isPending}
                      onClick={() => updateHandover(quote.handover.filter((_, i) => i !== index))}
                    >
                      <Icon name="close" size="sm" />
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="lb-help-text lb-help-text--plain">
              인계 항목이 없습니다. 계약 정보를 처음 저장하면 기본 항목 다섯 개로 시작합니다.
            </p>
          )}
          <form
            className="crm-quote-handover-add"
            onSubmit={(event) => {
              event.preventDefault();
              if (!newItem.trim()) return;
              // 저장에 성공한 뒤에 입력 칸을 비움. 실패하면 적은 항목명을 남김.
              updateHandover([...quote.handover, { label: newItem.trim() }], () => setNewItem(''));
            }}
          >
            <TextInput
              label="인계 항목 추가"
              placeholder="예: 통관 서류 양식 확정"
              value={newItem}
              onChange={(event) => setNewItem(event.target.value)}
            />
            <Button type="submit" disabled={!newItem.trim() || saveHandover.isPending}>
              추가
            </Button>
          </form>
          <span className="crm-muted">운영 개시 예정일 {quote.startAt || '-'}</span>
        </section>
      )}
    </>
  );

  if (inline)
    return (
      <div className="crm-quote-inline">
        <div className="crm-quote-inline-badges">{badges}</div>
        <div className="crm-quote-inline-tabs">{tabs}</div>
        <div id={`quote-body-${quote.id}`} role="tabpanel" className="crm-quote-inline-body">
          {body}
        </div>
        {actions && <div className="crm-quote-inline-actions">{actions}</div>}
      </div>
    );
  return (
    <SidePanel
      label="견적·계약 정보"
      title="견적·계약 정보"
      heading={line}
      badges={badges}
      actions={actions}
      tabs={tabs}
      bodyId={`quote-body-${quote.id}`}
    >
      {body}
    </SidePanel>
  );
}

function QuoteInfo({ quote }: { quote: QuoteView }) {
  const version = latestVersion(quote);
  const margin =
    version?.monthlyProfit !== undefined && version.monthlyRevenue
      ? ` (${Math.round((version.monthlyProfit / version.monthlyRevenue) * 100)}%)`
      : '';
  return (
    <>
      <section className="crm-side-section">
        <h3>구간 · 물량</h3>
        <ProfileFields
          columns={3}
          items={[
            ['사업', quote.business],
            ['서비스', quote.service],
            ['출발 국가', quote.origin],
            ['도착 국가', quote.dest],
            ['예상 월 물량', version?.volume?.toLocaleString('ko-KR')],
            ['과금 단위', version?.unit],
          ]}
        />
      </section>
      <section className="crm-side-section">
        <h3>단가 · 매출</h3>
        <ProfileFields
          columns={3}
          items={[
            ['단가', priced(version?.unitPrice, version?.currency)],
            ['통화', version?.currency],
            ['예상 월 매출', priced(version?.monthlyRevenue, version?.currency)],
            ['예상 월 이익', priced(version?.monthlyProfit, version?.currency) + margin],
            [
              '발송일 · 유효기간',
              version?.sentAt ? `${version.sentAt} ~ ${version.validUntil ?? ''}` : '미발송',
            ],
            ['운영 개시 예정일', quote.startAt],
            ['메모', quote.memo, 'multiline'],
          ]}
        />
      </section>
      <section className="crm-side-section">
        <h3>버전 이력</h3>
        <ul className="crm-quote-versions">
          {[...quote.versions].reverse().map((item) => (
            <li key={item.version} data-current={item === version || undefined}>
              <strong>v{item.version}</strong>
              <span>{item.sentAt || '미발송'}</span>
              <span className="crm-quote-version-note">
                {item.note ||
                  (item === version ? '현재 버전' : item.version === 1 ? '최초 제안' : '')}
              </span>
              <span className="crm-quote-version-price">
                {priced(item.unitPrice, item.currency)}
              </span>
              {item.link ? (
                <a href={item.link} target="_blank" rel="noopener noreferrer">
                  견적서 열기
                </a>
              ) : (
                <span className="crm-muted">링크 없음</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function ContractInfo({ quote, now }: { quote: QuoteView; now: string }) {
  const contract = quote.contract!;
  const left = contract.renewAt ? -(daysSince(contract.renewAt, now) ?? 0) : undefined;
  return (
    <section className="crm-side-section">
      <ProfileFields
        items={[
          ['체결일', contract.signedAt || '서명 대기'],
          [
            '계약기간',
            contract.startsAt || contract.endsAt
              ? `${contract.startsAt ?? ''} ~ ${contract.endsAt ?? ''}`
              : undefined,
          ],
          [
            '갱신일',
            contract.renewAt
              ? `${contract.renewAt}${left !== undefined ? ` (D${left >= 0 ? '-' : '+'}${Math.abs(left)})` : ''}`
              : undefined,
          ],
          ['갱신 알림', contract.renewAt ? '갱신일 60일 전부터 목록·대시보드에 표시' : undefined],
          ['계약 메모', contract.memo, 'multiline'],
        ]}
      />
      {contract.link ? (
        <a
          className="crm-quote-link"
          href={contract.link}
          target="_blank"
          rel="noopener noreferrer"
        >
          계약서 열기
        </a>
      ) : (
        <span className="crm-muted">계약서 링크 없음</span>
      )}
    </section>
  );
}
