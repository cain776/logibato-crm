import { useState } from 'react';
import { Button, InlineMessage } from '../../design-system';
import {
  ownerName,
  statusLabels,
  type CompanyView,
  type Contact,
  type Settings,
} from '../../entities/crm/model';
import { useSave } from '../../entities/crm/queries';
import {
  CompanyBasicFields,
  CompanySalesFields,
  ContactsEditor,
  toCompanyDraft,
  toCompanyPayload,
  validateCompany,
  type CompanyDraft,
} from '../../features/companies/CompanyForm';
import { ContactCardsEditor } from '../../features/companies/ContactCardsEditor';
import { api, ApiError, errorMessage } from '../../shared/api/client';
import { PanelSection } from '../../shared/panel/SidePanel';

// 업체 정보 오른쪽 카드(웹)와 카드 펼침(모바일)이 함께 쓰는 수정 상태·항목임.

type Editing = { base: CompanyView; draft: CompanyDraft };

/**
 * 업체 정보 제자리 수정임. 저장은 수정을 시작할 때의 updatedAt을 보내므로 그사이 다른 사람이 바꿨으면 409로 거절됨.
 * 409가 나면 '최신 내용 불러오기'로 다른 사람의 변경이 반영된 최신 내용에서 다시 수정을 시작함(입력한 내용은 버림).
 */
export function useCompanyEdit(companyId: string | undefined, onNotice: (message: string) => void) {
  const [editing, setEditing] = useState<Editing>();
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const save = useSave((payload: object) =>
    api('PUT', `/companies/${encodeURIComponent(companyId!)}`, payload),
  );
  const dirty =
    !!editing && JSON.stringify(editing.draft) !== JSON.stringify(toCompanyDraft(editing.base));
  const change = (patch: Partial<CompanyDraft>) =>
    setEditing((previous) => previous && { ...previous, draft: { ...previous.draft, ...patch } });

  function start(company: CompanyView) {
    setError('');
    setConflict(false);
    setEditing({ base: company, draft: toCompanyDraft(company) });
  }

  /** 409 뒤 최신 내용으로 다시 수정함. 다른 사람의 변경을 덮지 않도록 입력한 내용은 버림. */
  function reload(latest: CompanyView) {
    if (!window.confirm('입력한 내용을 버리고 최신 내용으로 다시 수정할까요?')) return;
    start(latest);
  }

  function cancel() {
    if (dirty && !window.confirm('저장하지 않은 변경을 버릴까요?')) return;
    setEditing(undefined);
    setError('');
    setConflict(false);
  }

  async function submit() {
    if (!editing) return;
    const problem = validateCompany(editing.draft);
    if (problem) return setError(problem);
    try {
      await save.mutateAsync({
        ...toCompanyPayload(editing.draft),
        updatedAt: editing.base.updatedAt,
      });
      setEditing(undefined);
      setError('');
      onNotice('업체 정보를 저장했습니다.');
    } catch (failure) {
      setError(errorMessage(failure));
      setConflict(failure instanceof ApiError && failure.status === 409);
    }
  }

  return {
    editing,
    dirty,
    error,
    conflict,
    saving: save.isPending,
    change,
    start,
    reload,
    cancel,
    submit,
  };
}

/**
 * 수정 칸 세 구역(기업 정보·영업 정보·상대 담당자)임.
 * 웹은 항목명 왼쪽(rows)·담당자 표, 휴대폰은 항목명 위(stacked)·담당자 카드임.
 */
export function CompanyEditSections({
  draft,
  error,
  onChange,
  settings,
  mobile = false,
  onReload,
  reloadReady = false,
}: {
  draft: CompanyDraft;
  error: string;
  onChange: (patch: Partial<CompanyDraft>) => void;
  settings?: Settings;
  mobile?: boolean;
  /** 409로 거절됐을 때만 줌. 최신 내용을 다시 불러온 뒤(reloadReady) 누를 수 있음. */
  onReload?: () => void;
  reloadReady?: boolean;
}) {
  const layout = mobile ? 'stacked' : 'rows';
  const contacts = (next: Contact[]) => onChange({ contacts: next });
  return (
    <>
      {error && (
        <InlineMessage>
          {error}{' '}
          {onReload && (
            <Button variant="link" disabled={!reloadReady} onClick={onReload}>
              {reloadReady ? '최신 내용 불러오기' : '최신 내용을 불러오는 중'}
            </Button>
          )}
        </InlineMessage>
      )}
      <PanelSection title="기업 정보">
        <CompanyBasicFields draft={draft} onChange={onChange} settings={settings} layout={layout} />
      </PanelSection>
      <PanelSection title="영업 정보">
        <CompanySalesFields draft={draft} onChange={onChange} settings={settings} layout={layout} />
      </PanelSection>
      <PanelSection title="상대 담당자">
        {mobile ? (
          <ContactCardsEditor contacts={draft.contacts} onChange={contacts} />
        ) : (
          <div className="crm-table-scroll">
            <ContactsEditor contacts={draft.contacts} onChange={contacts} />
          </div>
        )}
      </PanelSection>
    </>
  );
}

/** 기업 정보 읽기 항목임. */
export const companyBasicItems = (company: CompanyView) =>
  [
    ['업체명', company.name],
    ['분류', company.category],
    ['상태', statusLabels[company.status]],
    ['국가', company.country],
    ['업종', company.industry],
    ['사업', company.services.join(' · ')],
    ['홈페이지', company.website],
    ['브랜드', company.aliases.join(' · '), 'wide'],
    ['우편번호', company.postalCode],
    ['기본주소', company.address, 'wide'],
    ['상세주소', company.addressDetail, 'wide'],
  ] as const;

/** 영업 정보 읽기 항목임. */
export const companySalesItems = (company: CompanyView, settings: Settings | undefined) =>
  [
    ['내부 담당자', ownerName(settings, company.ownerId)],
    ['유입 경로', company.source],
    ['소개자', company.referrer],
    ['경쟁사', company.competitors.join(', ')],
    ['셀러 코드', company.wmsSellerCode],
    ['비고', company.memo, 'multiline'],
  ] as const;
