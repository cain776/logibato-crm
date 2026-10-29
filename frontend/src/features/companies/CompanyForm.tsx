import { useId, useState, type ReactNode } from 'react';
import { Button, InlineMessage, Modal, MultiSelect, Select, TextInput } from '../../design-system';
import {
  selectionOptions,
  options,
  ownerOptions,
  statusLabels,
  type Company,
  type CompanyStatus,
  type Contact,
  type Settings,
} from '../../entities/crm/model';
import { useSave, useSettings } from '../../entities/crm/queries';
import { api, errorMessage, getCurrentUserId } from '../../shared/api/client';
import { TextArea } from '../../shared/form/TextArea';
import { useMobile } from '../../shared/lib/media';
import { BottomSheet } from '../../shared/sheet/BottomSheet';
import { AddressSearchButton } from './address-search/AddressSearchButton';
import { BrandEditor } from '../../shared/form/BrandEditor';
import { ContactCardsEditor } from './ContactCardsEditor';
import './companies.css';

export type CompanyDraft = {
  name: string;
  /** 업체가 가진 브랜드(저장 값 aliases). 주간 보고 가져오기에서 업체를 찾을 때도 씀. */
  aliases: string[];
  category: string;
  country: string;
  industry: string;
  website: string;
  postalCode: string;
  address: string;
  addressDetail: string;
  services: string[];
  status: CompanyStatus;
  ownerId: string;
  source: string;
  referrer: string;
  competitors: string;
  contacts: Contact[];
  wmsSellerCode: string;
  memo: string;
};

const joinList = (values?: string[]) => (values ?? []).join(', ');
const splitList = (value: string) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

export function toCompanyDraft(company?: Company): CompanyDraft {
  return {
    name: company?.name ?? '',
    aliases: company?.aliases ?? [],
    category: company?.category ?? '',
    country: company?.country ?? '',
    industry: company?.industry ?? '',
    website: company?.website ?? '',
    postalCode: company?.postalCode ?? '',
    address: company?.address ?? '',
    addressDetail: company?.addressDetail ?? '',
    services: company?.services ?? [],
    status: company?.status ?? 'active',
    ownerId: company?.ownerId ?? getCurrentUserId(),
    source: company?.source ?? '',
    referrer: company?.referrer ?? '',
    competitors: joinList(company?.competitors),
    contacts: company?.contacts ?? [],
    wmsSellerCode: company?.wmsSellerCode ?? '',
    memo: company?.memo ?? '',
  };
}

export const toCompanyPayload = (draft: CompanyDraft) => ({
  ...draft,
  competitors: splitList(draft.competitors),
  contacts: draft.contacts.filter((contact) => contact.name.trim()),
});

/** 화면 확인용 필수값 검사임. 최종 판정은 서버가 함. */
export function validateCompany(draft: CompanyDraft): string {
  if (!draft.name.trim()) return '업체명을 입력해주세요.';
  if (!draft.category) return '분류를 선택해주세요.';
  if (!draft.ownerId) return '내부 담당자를 선택해주세요.';
  return '';
}

type Change = (patch: Partial<CompanyDraft>) => void;

/**
 * stacked는 항목명을 칸 위에 두는 팝업용 2열 배치임.
 * rows는 업체 정보 카드의 보기 화면과 같은 왼쪽 항목명(108px) · 오른쪽 칸 · 한 줄 두 항목 배치임.
 */
export type FieldLayout = 'stacked' | 'rows';

function FieldRow({
  layout,
  label,
  required = false,
  wide = false,
  children,
}: {
  layout: FieldLayout;
  label: string;
  required?: boolean;
  wide?: boolean;
  children: ReactNode;
}) {
  if (layout === 'stacked') return children;
  return (
    <div className={`crm-profile-field${wide ? ' crm-profile-field--wide' : ''}`}>
      <span data-required={required || undefined}>{label}</span>
      {children}
    </div>
  );
}

const fieldsClass = (layout: FieldLayout) =>
  layout === 'stacked' ? 'crm-form-grid' : 'crm-profile-fields crm-profile-fields--two-columns';

/** 항목 순서·이름은 업체 정보 카드의 보기 화면과 같음. */
export function CompanyBasicFields({
  draft,
  onChange,
  settings,
  layout = 'stacked',
}: {
  draft: CompanyDraft;
  onChange: Change;
  settings?: Settings;
  layout?: FieldLayout;
}) {
  const stacked = layout === 'stacked';
  // 주소를 고르면 상세주소 칸으로 포커스를 옮김.
  const detailId = useId();
  return (
    <div className={fieldsClass(layout)}>
      <FieldRow layout={layout} label="업체명" required>
        <TextInput
          label="업체명"
          showLabel={stacked}
          showRequired={stacked}
          value={draft.name}
          onChange={(event) => onChange({ name: event.target.value })}
        />
      </FieldRow>
      <FieldRow layout={layout} label="분류" required>
        <Select
          label="분류"
          showLabel={stacked}
          showRequired={stacked}
          value={draft.category}
          placeholder="분류 선택"
          options={selectionOptions(settings, 'category', draft.category)}
          onValueChange={(category) => onChange({ category })}
        />
      </FieldRow>
      <FieldRow layout={layout} label="상태">
        <Select
          label="상태"
          showLabel={stacked}
          value={draft.status}
          options={options(statusLabels)}
          onValueChange={(status) => onChange({ status: status as CompanyStatus })}
        />
      </FieldRow>
      <FieldRow layout={layout} label="국가">
        <TextInput
          label="국가"
          showLabel={stacked}
          placeholder="KR·JP·CN"
          value={draft.country}
          onChange={(event) => onChange({ country: event.target.value })}
        />
      </FieldRow>
      <FieldRow layout={layout} label="업종">
        <TextInput
          label="업종"
          showLabel={stacked}
          value={draft.industry}
          onChange={(event) => onChange({ industry: event.target.value })}
        />
      </FieldRow>
      <FieldRow layout={layout} label="사업">
        <MultiSelect
          label="사업"
          showLabel={stacked}
          values={draft.services}
          options={selectionOptions(settings, 'serviceType')}
          onChange={(services) => onChange({ services })}
          allLabel="선택 안 함"
        />
      </FieldRow>
      <FieldRow layout={layout} label="홈페이지">
        <TextInput
          label="홈페이지"
          showLabel={stacked}
          value={draft.website}
          onChange={(event) => onChange({ website: event.target.value })}
        />
      </FieldRow>
      {/* 브랜드는 주소 위 한 줄 전체를 씀. 추가·삭제로 관리함. */}
      <FieldRow layout={layout} label="브랜드" wide>
        <BrandEditor
          brands={draft.aliases}
          onChange={(aliases) => onChange({ aliases })}
          showLabel={stacked}
          className={stacked ? 'crm-form-wide' : undefined}
        />
      </FieldRow>
      {/* 주소는 관리자·WMS 회사정보와 같이 우편번호(찾기)·기본주소·상세주소로 나눔. 해외 주소는 직접 입력함. */}
      <FieldRow layout={layout} label="우편번호">
        <div className="crm-address-postal">
          <TextInput
            label="우편번호"
            showLabel={stacked}
            inputMode="numeric"
            autoComplete="postal-code"
            value={draft.postalCode}
            onChange={(event) => onChange({ postalCode: event.target.value })}
          />
          <AddressSearchButton
            label="우편번호 찾기"
            detailInputId={detailId}
            onSelect={(selected) =>
              onChange({
                postalCode: selected.postalCode,
                address: selected.address,
                addressDetail: '',
              })
            }
          />
        </div>
      </FieldRow>
      <FieldRow layout={layout} label="기본주소" wide>
        <TextInput
          label="기본주소"
          showLabel={stacked}
          className={stacked ? 'crm-form-wide' : undefined}
          autoComplete="address-line1"
          value={draft.address}
          onChange={(event) => onChange({ address: event.target.value })}
        />
      </FieldRow>
      <FieldRow layout={layout} label="상세주소" wide>
        <TextInput
          id={detailId}
          label="상세주소"
          showLabel={stacked}
          className={stacked ? 'crm-form-wide' : undefined}
          autoComplete="address-line2"
          value={draft.addressDetail}
          onChange={(event) => onChange({ addressDetail: event.target.value })}
        />
      </FieldRow>
    </div>
  );
}

export function CompanySalesFields({
  draft,
  onChange,
  settings,
  layout = 'stacked',
}: {
  draft: CompanyDraft;
  onChange: Change;
  settings?: Settings;
  layout?: FieldLayout;
}) {
  const stacked = layout === 'stacked';
  return (
    <div className={fieldsClass(layout)}>
      <FieldRow layout={layout} label="내부 담당자" required>
        <Select
          label="내부 담당자"
          showLabel={stacked}
          showRequired={stacked}
          value={
            ownerOptions(settings).some((user) => user.value === draft.ownerId) ? draft.ownerId : ''
          }
          placeholder="-"
          options={ownerOptions(settings)}
          onValueChange={(ownerId) => onChange({ ownerId })}
        />
      </FieldRow>
      <FieldRow layout={layout} label="유입 경로">
        <Select
          label="유입 경로"
          showLabel={stacked}
          value={draft.source}
          placeholder="선택 안 함"
          options={[
            { value: '', label: '선택 안 함' },
            ...selectionOptions(settings, 'source', draft.source),
          ]}
          onValueChange={(source) => onChange({ source })}
        />
      </FieldRow>
      <FieldRow layout={layout} label="소개자">
        <TextInput
          label="소개자"
          showLabel={stacked}
          value={draft.referrer}
          onChange={(event) => onChange({ referrer: event.target.value })}
        />
      </FieldRow>
      <FieldRow layout={layout} label="경쟁사">
        <TextInput
          label="경쟁사"
          showLabel={stacked}
          placeholder="쉼표로 구분"
          value={draft.competitors}
          onChange={(event) => onChange({ competitors: event.target.value })}
        />
      </FieldRow>
      <FieldRow layout={layout} label="셀러 코드">
        <TextInput
          label="셀러 코드"
          showLabel={stacked}
          placeholder="운영 전환 시 입력"
          value={draft.wmsSellerCode}
          onChange={(event) => onChange({ wmsSellerCode: event.target.value })}
        />
      </FieldRow>
      <FieldRow layout={layout} label="비고" wide>
        <TextArea
          label="비고"
          showLabel={stacked}
          className={stacked ? 'crm-form-wide' : undefined}
          rows={stacked ? 4 : 3}
          value={draft.memo}
          onChange={(event) => onChange({ memo: event.target.value })}
        />
      </FieldRow>
    </div>
  );
}

/** 상대 담당자 표임. 이름이 빈 행은 저장하지 않음. */
export function ContactsEditor({
  contacts,
  onChange,
}: {
  contacts: Contact[];
  onChange: (contacts: Contact[]) => void;
}) {
  const update = (index: number, patch: Partial<Contact>) =>
    onChange(contacts.map((contact, i) => (i === index ? { ...contact, ...patch } : contact)));
  const fields: [keyof Contact, string][] = [
    ['name', '이름'],
    ['title', '직급'],
    ['email', '이메일'],
    ['phone', '연락처'],
    ['messenger', '메신저'],
  ];
  return (
    <div className="crm-contacts">
      <table className="lb-simple-table">
        <thead>
          <tr>
            {fields.map(([, title]) => (
              <th key={title}>{title}</th>
            ))}
            <th className="crm-col-action">주 담당</th>
            <th className="crm-col-action" aria-label="삭제" />
          </tr>
        </thead>
        <tbody>
          {contacts.map((contact, index) => (
            <tr key={index}>
              {fields.map(([key, title]) => (
                <td key={key}>
                  <TextInput
                    label={`${index + 1}번 담당자 ${title}`}
                    value={(contact[key] as string | undefined) ?? ''}
                    onChange={(event) => update(index, { [key]: event.target.value })}
                  />
                </td>
              ))}
              <td className="crm-col-action">
                <input
                  type="checkbox"
                  aria-label={`${index + 1}번 주 담당`}
                  checked={!!contact.primary}
                  onChange={(event) => update(index, { primary: event.target.checked })}
                />
              </td>
              <td className="crm-col-action">
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => onChange(contacts.filter((_, i) => i !== index))}
                >
                  삭제
                </Button>
              </td>
            </tr>
          ))}
          {!contacts.length && (
            <tr>
              <td colSpan={fields.length + 2} className="crm-empty-row">
                등록된 상대 담당자가 없습니다. 추가를 눌러 입력해주세요.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <Button variant="add" size="sm" onClick={() => onChange([...contacts, { name: '' }])}>
        추가
      </Button>
    </div>
  );
}

/**
 * 업체 등록·수정 팝업임. 저장 후 업체 ID를 돌려줌. 휴대폰에서는 바텀시트로 열고 상대 담당자를 카드로 입력함.
 * 수정은 updatedAt을 함께 보내 다른 사람이 먼저 바꿨으면 서버가 409로 거절함.
 */
export function CompanyDialog({
  item,
  onClose,
  onSaved,
}: {
  item?: Company;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const settings = useSettings();
  const mobile = useMobile();
  const [draft, setDraft] = useState(() => toCompanyDraft(item));
  const [error, setError] = useState('');
  const save = useSave((payload: ReturnType<typeof toCompanyPayload>) =>
    item
      ? api<Company>('PUT', `/companies/${item.id}`, { ...payload, updatedAt: item.updatedAt })
      : api<Company>('POST', '/companies', payload),
  );
  const change = (patch: Partial<CompanyDraft>) =>
    setDraft((previous) => ({ ...previous, ...patch }));
  async function submit() {
    const problem = validateCompany(draft);
    if (problem) return setError(problem);
    try {
      const saved = await save.mutateAsync(toCompanyPayload(draft));
      onSaved(saved.id);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }
  const title = item ? '업체 정보 수정' : '업체 등록';
  const footer = (
    <>
      <Button onClick={onClose}>취소</Button>
      <Button variant="primary" disabled={save.isPending} onClick={() => void submit()}>
        {save.isPending ? '저장 중' : '저장'}
      </Button>
    </>
  );
  const body = (
    <div className="crm-dialog-body">
      <CompanyBasicFields draft={draft} onChange={change} settings={settings.data} />
      <CompanySalesFields draft={draft} onChange={change} settings={settings.data} />
      <div className="crm-dialog-section">
        <span className="lb-field-label">상대 담당자</span>
        {mobile ? (
          <ContactCardsEditor
            contacts={draft.contacts}
            onChange={(contacts) => change({ contacts })}
          />
        ) : (
          <ContactsEditor contacts={draft.contacts} onChange={(contacts) => change({ contacts })} />
        )}
      </div>
      {error && <InlineMessage>{error}</InlineMessage>}
    </div>
  );
  return mobile ? (
    <BottomSheet title={title} footer={footer} onClose={onClose}>
      {body}
    </BottomSheet>
  ) : (
    <Modal title={title} size="xl" onClose={onClose} footer={footer}>
      {body}
    </Modal>
  );
}
