import { useEffect, useState, type ReactNode } from 'react';
import { Button, InlineMessage, SegmentedControl, Select, TextInput } from '../../design-system';
import {
  caseStatusLabels,
  options,
  ownerOptions,
  selectionOptions,
  type Case,
  type CaseStatus,
} from '../../entities/crm/model';
import { useSave, useSettings } from '../../entities/crm/queries';
import { api, errorMessage, getCurrentUserId } from '../../shared/api/client';
import { today } from '../../shared/lib/files';
import { TextArea } from '../../shared/form/TextArea';
import { useDirtyGuard } from '../../shared/lib/dirty-guard';
import './case-form.css';

/** 항목명을 칸 위에 두는 3열 배치 한 칸임(파이프라인 정보와 같은 모양). */
function Field({
  label,
  required,
  wide,
  span2,
  children,
}: {
  label: string;
  required?: boolean;
  wide?: boolean;
  span2?: boolean;
  children: ReactNode;
}) {
  const extra = wide ? ' crm-profile-field--wide' : span2 ? ' crm-profile-field--span-2' : '';
  return (
    <div className={`crm-profile-field${extra}`}>
      <span data-required={required || undefined}>{label}</span>
      {children}
    </div>
  );
}

const toDraft = (
  item?: Case,
  initialBusiness = '',
  initialOwnerId = getCurrentUserId(),
  initialService = '',
) => ({
  business: item?.business ?? initialBusiness,
  service: item?.service ?? initialService,
  title: item?.title ?? '',
  content: item?.content ?? '',
  type: item?.type ?? '',
  status: item?.status ?? ('open' as CaseStatus),
  ownerId: item?.ownerId ?? initialOwnerId,
  nextAction: item?.nextAction ?? '',
  nextContactAt: item?.nextContactAt ?? '',
  nextActionDone: !!item?.nextActionDone,
  // 시작일은 정확한 날이 아니라 처음 등록한 날임. 새 활동은 오늘로 시작함.
  startedAt: item ? (item.startedAt ?? '') : today(),
  nextActionAt: item?.nextActionAt ?? '',
});

/**
 * 활동 기록(v0.12, 예전 안건) 한 장을 목록 자리에서 바로 등록·수정하는 칸임(기획 11.2).
 * 제목 · 유형 · 상태 · 담당자 · 시작일 · 종료일 · 내용과, 별도 구역의 다음 할 일 하나(할 일 · 다음 연락일 · 완료)를 가짐.
 * 수정 기준(base)은 칸을 연 순간의 활동임. 그사이 목록이 다시 조회돼도 이 updatedAt으로 저장·삭제하므로
 * 다른 사람이 먼저 바꿨으면 409로 거절됨. 저장하지 않은 변경은 onDirtyChange로 알림.
 * viewFirst면 있는 활동을 잠긴 칸(보기)으로 열고, 아래 '수정'을 눌러야 그 자리에서 입력할 수 있음.
 * 이때 수정 기준은 '수정'을 누른 순간의 활동이며, 저장·취소하면 다시 보기로 돌아감(웹 활동·일정 카드·파이프라인 활동 탭).
 */
export function CaseForm({
  companyId,
  businesses = [],
  initialBusiness,
  initialService,
  initialOwnerId,
  owners = [],
  item,
  viewFirst = false,
  onDone,
  onNotice,
  onDirtyChange,
}: {
  companyId: string;
  businesses?: readonly string[];
  initialBusiness?: string;
  /** 서비스별로 나눈 줄에서 등록하면 그 서비스임. */
  initialService?: string;
  initialOwnerId?: string;
  /** 업체의 사업별(서비스별) 줄. 담당자 기본값과 서비스 선택지로 씀. */
  owners?: readonly { business: string; service?: string; ownerId?: string }[];
  item?: Case;
  /** 있는 활동을 보기(잠긴 칸)로 열고 '수정'으로 입력을 시작함. */
  viewFirst?: boolean;
  /** 삭제했을 때(viewFirst가 아니면 저장·취소 때도) 부름. */
  onDone: () => void;
  onNotice: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const settings = useSettings();
  const [base, setBase] = useState(item);
  const [locked, setLocked] = useState(viewFirst && !!item);
  const [baseBusiness] = useState(
    () => initialBusiness ?? (businesses.length === 1 ? businesses[0] : ''),
  );
  const [baseOwner] = useState(() => initialOwnerId ?? getCurrentUserId());
  // 사업에 서비스별 줄이 있으면 그 사업의 서비스 중 하나를 고름. 처음 값은 등록한 줄의 서비스(없으면 첫 줄)임.
  const servicesOf = (business: string) =>
    owners
      .filter((line) => line.business === business && line.service)
      .map((line) => line.service!);
  const [baseService] = useState(() => initialService ?? servicesOf(baseBusiness)[0] ?? '');
  const [draft, setDraft] = useState(() => toDraft(base, baseBusiness, baseOwner, baseService));
  const [error, setError] = useState('');
  const save = useSave((payload: object) =>
    base
      ? api<Case>('PUT', `/cases/${encodeURIComponent(base.id)}`, payload)
      : api<Case>('POST', '/cases', payload),
  );
  const remove = useSave(() =>
    api('DELETE', `/cases/${encodeURIComponent(base!.id)}`, { updatedAt: base!.updatedAt }),
  );
  const dirty =
    JSON.stringify(draft) !== JSON.stringify(toDraft(base, baseBusiness, baseOwner, baseService));
  const serviceChoices = [
    ...new Set([...servicesOf(draft.business), draft.service].filter(Boolean)),
  ];
  const change = (patch: Partial<typeof draft>) =>
    setDraft((previous) => ({ ...previous, ...patch }));
  useDirtyGuard(dirty, onDirtyChange);
  // 보기 상태에서는 다시 조회된 최신 값을 보여주고, 그 값을 다음 수정의 기준으로 둠.
  useEffect(() => {
    if (!locked || !item) return;
    setBase(item);
    setDraft(toDraft(item, baseBusiness, baseOwner, baseService));
  }, [locked, item, baseBusiness, baseOwner, baseService]);

  function cancel() {
    if (dirty && !window.confirm('저장하지 않은 변경을 버릴까요?')) return;
    if (!viewFirst || !base) return onDone();
    setDraft(toDraft(base, baseBusiness, baseOwner, baseService));
    setError('');
    setLocked(true);
  }

  async function submit() {
    if (!draft.title.trim()) return setError('제목을 입력해주세요.');
    // 비운 시작일은 서버가 저장된 값으로 둠. 저장된 것처럼 보이지 않게 미리 알림.
    if (base?.startedAt && !draft.startedAt) return setError('시작일은 비울 수 없습니다.');
    if (draft.startedAt && draft.nextActionAt && draft.nextActionAt < draft.startedAt)
      return setError('종료일은 시작일보다 빠를 수 없습니다.');
    try {
      await save.mutateAsync({
        companyId,
        business: draft.business || undefined,
        service: draft.service || undefined,
        title: draft.title,
        content: draft.content || undefined,
        type: draft.type || undefined,
        status: draft.status,
        ownerId: draft.ownerId,
        nextAction: draft.nextAction || undefined,
        nextContactAt: draft.nextContactAt || undefined,
        // 할 일·다음 연락일을 바꾸면 서버가 완료를 풂.
        nextActionDone: draft.nextActionDone || undefined,
        startedAt: draft.startedAt || undefined,
        nextActionAt: draft.nextActionAt || undefined,
        // 종료한 날은 처음 종료할 때 서버가 오늘로 채우고, 이미 종료된 활동은 그대로 둠.
        resolvedAt: draft.status === 'resolved' ? base?.resolvedAt : undefined,
        weeklyCheck: base?.weeklyCheck,
        updatedAt: base?.updatedAt,
      });
      onNotice(base ? '활동을 저장했습니다.' : '활동을 등록했습니다.');
      onDirtyChange(false);
      if (viewFirst && base) setLocked(true);
      else onDone();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  async function destroy() {
    if (
      !base ||
      !window.confirm(`'${base.title}' 활동을 삭제할까요? 삭제한 활동은 되돌릴 수 없습니다.`)
    )
      return;
    try {
      await remove.mutateAsync(undefined);
      onNotice('활동을 삭제했습니다.');
      onDirtyChange(false);
      onDone();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  const busy = save.isPending || remove.isPending;
  // 설정의 활동 유형 선택값에 지금 값(예전 값)을 더해 고른 값이 사라지지 않게 함.
  const typeOptions = [
    ...selectionOptions(settings.data, 'activityType'),
    ...(draft.type &&
    !selectionOptions(settings.data, 'activityType').some((o) => o.value === draft.type)
      ? [{ value: draft.type, label: draft.type }]
      : []),
  ];
  return (
    <div className="crm-case-form" data-locked={locked || undefined}>
      {/* 보기 상태에서는 칸 묶음을 통째로 잠금(fieldset disabled). 배치는 입력 상태와 같음. */}
      <fieldset className="crm-case-fieldset" disabled={locked}>
        {/* 사업 · (서비스) · 제목을 한 줄에 3:7로 둠. 서비스별 줄이 있는 사업이면 서비스 칸이 사이에 들어감. */}
        <div
          className="crm-profile-fields crm-profile-fields--three-columns crm-case-row crm-case-row--title"
          data-service={serviceChoices.length > 0 || undefined}
        >
          <Field label="사업">
            <Select
              label="사업"
              value={draft.business}
              options={[
                { value: '', label: '-' },
                ...[...new Set([...businesses, draft.business].filter(Boolean))].map((value) => ({
                  value,
                  label: value,
                })),
              ]}
              onValueChange={(business) => {
                const service = servicesOf(business)[0] ?? '';
                const ownerId = owners.find(
                  (profile) => profile.business === business && (profile.service ?? '') === service,
                )?.ownerId;
                change({
                  business,
                  service,
                  ...(ownerOptions(settings.data).some((owner) => owner.value === ownerId)
                    ? { ownerId: ownerId! }
                    : {}),
                });
              }}
            />
          </Field>
          {serviceChoices.length > 0 && (
            <Field label="서비스">
              <Select
                label="서비스"
                value={draft.service}
                options={serviceChoices.map((value) => ({ value, label: value }))}
                onValueChange={(service) => {
                  const ownerId = owners.find(
                    (profile) => profile.business === draft.business && profile.service === service,
                  )?.ownerId;
                  change({
                    service,
                    ...(ownerOptions(settings.data).some((owner) => owner.value === ownerId)
                      ? { ownerId: ownerId! }
                      : {}),
                  });
                }}
              />
            </Field>
          )}
          <Field label="제목" required>
            <TextInput
              label="제목"
              placeholder="예: 견적 회신 확인, 시스템 연동 이슈"
              value={draft.title}
              onChange={(event) => change({ title: event.target.value })}
            />
          </Field>
        </div>
        <div className="crm-profile-fields crm-profile-fields--three-columns crm-case-row">
          <Field label="유형">
            <Select
              label="유형"
              value={draft.type}
              placeholder="-"
              options={typeOptions}
              onValueChange={(type) => change({ type })}
            />
          </Field>
          <Field label="상태">
            <SegmentedControl
              label="상태"
              value={draft.status}
              options={options(caseStatusLabels)}
              onValueChange={(status) => change({ status: status as CaseStatus })}
            />
          </Field>
        </div>
        {/* 시작일 · 종료일 · 담당자를 한 줄에 둠. */}
        <div className="crm-profile-fields crm-profile-fields--three-columns crm-case-row">
          <Field label="시작일">
            <TextInput
              label="시작일"
              type="date"
              value={draft.startedAt}
              onChange={(event) => change({ startedAt: event.target.value })}
            />
          </Field>
          <Field label="종료일">
            <TextInput
              label="종료일"
              type="date"
              min={draft.startedAt || undefined}
              value={draft.nextActionAt}
              onChange={(event) => change({ nextActionAt: event.target.value })}
            />
          </Field>
          <Field label="담당자">
            <Select
              label="담당자"
              value={
                ownerOptions(settings.data).some((user) => user.value === draft.ownerId)
                  ? draft.ownerId
                  : ''
              }
              placeholder="-"
              options={ownerOptions(settings.data)}
              onValueChange={(ownerId) => change({ ownerId })}
            />
          </Field>
        </div>
        <div className="crm-profile-fields crm-profile-fields--three-columns crm-case-row">
          <Field label="내용" wide>
            <TextArea
              label="내용"
              showLabel={false}
              rows={4}
              placeholder="통화·미팅에서 오간 내용, 고객 반응, 합의 사항"
              value={draft.content}
              onChange={(event) => change({ content: event.target.value })}
            />
          </Field>
        </div>
        {/* Next contact: 다음 할 일은 활동마다 하나이며 별도 구역에 둠(기획 11.1). 끝내면 완료를 체크함. */}
        <section className="crm-case-next" aria-label="Next contact">
          <h4>Next contact</h4>
          <div className="crm-profile-fields crm-profile-fields--three-columns">
            <Field label="Next action" span2>
              <TextInput
                label="Next action"
                placeholder="e.g. 견적 회신 확인 전화"
                value={draft.nextAction}
                onChange={(event) =>
                  change({
                    nextAction: event.target.value,
                    ...(event.target.value ? {} : { nextActionDone: false }),
                  })
                }
              />
            </Field>
            <Field label="Next contact date">
              <TextInput
                label="Next contact date"
                type="date"
                value={draft.nextContactAt}
                onChange={(event) => change({ nextContactAt: event.target.value })}
              />
            </Field>
          </div>
          <label className="crm-case-next-done">
            <input
              type="checkbox"
              checked={draft.nextActionDone}
              disabled={!draft.nextAction}
              onChange={(event) => change({ nextActionDone: event.target.checked })}
            />
            Done
          </label>
        </section>
      </fieldset>
      {error && <InlineMessage>{error}</InlineMessage>}
      {locked ? (
        <div className="crm-case-form-actions">
          <span className="crm-case-form-spacer" />
          <Button
            variant="primary"
            onClick={() => {
              setError('');
              setLocked(false);
            }}
          >
            수정
          </Button>
        </div>
      ) : (
        <div className="crm-case-form-actions">
          {base && (
            <Button variant="danger" disabled={busy} onClick={() => void destroy()}>
              삭제
            </Button>
          )}
          <span className="crm-case-form-spacer" />
          <Button onClick={cancel} disabled={busy}>
            취소
          </Button>
          <Button
            variant="primary"
            disabled={busy || (!!base && !dirty)}
            onClick={() => void submit()}
          >
            {save.isPending ? '저장 중' : '저장'}
          </Button>
        </div>
      )}
    </div>
  );
}
