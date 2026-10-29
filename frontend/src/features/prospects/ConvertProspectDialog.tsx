import { useState } from 'react';
import { Button, InlineMessage, Modal, Select, TextInput } from '../../design-system';
import { ownerOptions, type CompanyView } from '../../entities/crm/model';
import { legalNameKey, prospectNameKey, type Prospect } from '../../entities/crm/prospects';
import { useCompanies, useSave, useSettings } from '../../entities/crm/queries';
import { api, errorMessage, getCurrentUserId } from '../../shared/api/client';
import { TextArea } from '../../shared/form/TextArea';
import { BrandEditor } from '../../shared/form/BrandEditor';
import { today } from '../../shared/lib/files';
import './prospect-form.css';

export type ConvertResult = { prospect: Prospect; company: CompanyView };
export function ConvertProspectDialog({
  item,
  onClose,
  onSaved,
}: {
  item: Prospect;
  onClose: () => void;
  onSaved: (result: ConvertResult) => void;
}) {
  const settings = useSettings();
  const companies = useCompanies();
  const [updatedAt] = useState(item.updatedAt);
  const [snapshot] = useState(companies.data ?? []);
  const keys = [item.legalName, item.name, ...item.aliases]
    .filter((v): v is string => !!v)
    .map(prospectNameKey);
  const matches = snapshot.filter(
    (row) =>
      legalNameKey(row.name) === legalNameKey(item.name) ||
      [row.name, ...row.aliases].some((value) => keys.includes(prospectNameKey(value))),
  );
  const [mode, setMode] = useState(matches.length ? 'existing' : 'new');
  const [companyId, setCompanyId] = useState(matches[0]?.id ?? '');
  const [name, setName] = useState(item.legalName || item.name);
  const [aliases, setAliases] = useState([...new Set(item.aliases)]);
  const [ownerId, setOwnerId] = useState(item.ownerId || getCurrentUserId());
  const [contactedAt, setContactedAt] = useState(today());
  const [contactNote, setContactNote] = useState('');
  const [error, setError] = useState('');
  const save = useSave((body: unknown) =>
    api<ConvertResult>('POST', `/prospects/${encodeURIComponent(item.id)}/convert`, body),
  );
  async function submit() {
    if (!contactedAt || !contactNote.trim())
      return setError('실제 컨택일과 컨택 내용을 입력해주세요.');
    const company = snapshot.find((row) => row.id === companyId);
    if (mode === 'existing' && !company) return setError('연결할 관리 업체를 선택해주세요.');
    if (mode === 'new' && (!name.trim() || !ownerId))
      return setError('관리 업체명과 담당자를 입력해주세요.');
    try {
      const result = await save.mutateAsync({
        updatedAt,
        contactedAt,
        contactNote,
        ...(mode === 'existing'
          ? { companyId, companyUpdatedAt: company!.updatedAt, aliases }
          : {
              name,
              ownerId,
              aliases,
            }),
      });
      onSaved(result);
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }
  return (
    <Modal
      title="관리 업체로 이관"
      size="md"
      onClose={onClose}
      footer={
        <>
          <Button disabled={save.isPending} onClick={onClose}>
            취소
          </Button>
          <Button
            variant="primary"
            disabled={
              save.isPending ||
              companies.isPending ||
              settings.isPending ||
              !!companies.error ||
              !!settings.error
            }
            onClick={() => void submit()}
          >
            {save.isPending ? '이관 중' : '컨택 완료 · 관리 업체로 이관'}
          </Button>
        </>
      }
    >
      <div className="crm-prospect-form">
        <strong>
          {item.name} · {item.shopName}
        </strong>
        <Select
          label="이관 방식"
          value={mode}
          options={[
            { value: 'new', label: '새 관리 업체로 등록' },
            { value: 'existing', label: '기존 관리 업체에 연결' },
          ]}
          onValueChange={setMode}
        />
        {matches.length > 0 && (
          <p className="crm-prospect-form-note">
            이름·브랜드가 같은 관리 업체 {matches.length}곳이 있습니다. 연결할 업체를 확인해주세요.
          </p>
        )}
        {mode === 'existing' ? (
          <>
            <Select
              label="기존 관리 업체"
              value={companyId}
              options={[
                { value: '', label: '업체 선택' },
                ...snapshot.map((row) => ({ value: row.id, label: row.name })),
              ]}
              onValueChange={setCompanyId}
            />
            <p className="crm-prospect-form-note">
              선택한 업체에 브랜드와 타겟 이관 출처를 추가합니다. 연락처·주소 등 기존 정보는
              유지하며 원문은 타겟 상세에서 확인할 수 있습니다.
            </p>
          </>
        ) : (
          <>
            <TextInput
              label="관리 업체명"
              showLabel
              value={name}
              maxLength={100}
              onChange={(event) => setName(event.target.value)}
            />
            <Select
              label="담당자"
              value={ownerId}
              options={[{ value: '', label: '담당자 선택' }, ...ownerOptions(settings.data)]}
              onValueChange={setOwnerId}
            />
            <p className="crm-prospect-form-note">
              분류는 화주, 유입 경로는 아웃바운드로 등록하며 연락처·주소·영업 메모를 함께
              가져옵니다. 사업·서비스는 관리 업체에서 확인 후 등록합니다.
            </p>
          </>
        )}
        <BrandEditor brands={aliases} onChange={setAliases} showLabel />
        <TextInput
          label="실제 컨택일"
          showLabel
          type="date"
          value={contactedAt}
          onChange={(event) => setContactedAt(event.target.value)}
        />
        <TextArea
          label="컨택 내용"
          placeholder="예: 물류 담당자와 통화하여 일본 배송 견적 요청을 받음"
          value={contactNote}
          maxLength={2000}
          onChange={(event) => setContactNote(event.target.value)}
        />
        {(companies.error || settings.error) && (
          <InlineMessage>{errorMessage(companies.error || settings.error)}</InlineMessage>
        )}
        {error && <InlineMessage>{error}</InlineMessage>}
      </div>
    </Modal>
  );
}
