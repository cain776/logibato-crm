import { useEffect, useState } from 'react';
import { Button, InlineMessage, StatusBadge } from '../../design-system';
import { statusLabels, ownerName, type CompanyView } from '../../entities/crm/model';
import { useCompanyDetail, useSave, useSettings } from '../../entities/crm/queries';
import {
  CompanyBasicFields,
  CompanySalesFields,
  ContactsEditor,
  toCompanyDraft,
  toCompanyPayload,
  validateCompany,
  type CompanyDraft,
} from '../../features/companies/CompanyForm';
import { api, errorMessage } from '../../shared/api/client';
import { PanelSection, ProfileFields, SidePanel, SidePanelState } from './SidePanel';

type Editing = { base: CompanyView; draft: CompanyDraft };

/**
 * 업체 정보 오른쪽 카드임. 업체 기본 정보만 보여주며 제목줄의 수정 → 저장으로 이 자리에서 고침.
 * 저장은 수정을 시작할 때의 updatedAt을 보내므로 그사이 다른 사람이 바꿨으면 409로 거절됨.
 * 저장하지 않은 변경 여부는 onDirtyChange로 알려 목록에서 다른 업체로 옮기기 전에 확인하게 함.
 */
export function CompanyPanel({
  companyId,
  onNotice,
  onDirtyChange,
}: {
  companyId?: string;
  onNotice: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const settings = useSettings();
  const detail = useCompanyDetail(companyId);
  const [editing, setEditing] = useState<Editing>();
  const [error, setError] = useState('');
  const save = useSave((payload: object) => api('PUT', `/companies/${companyId}`, payload));
  const dirty =
    !!editing && JSON.stringify(editing.draft) !== JSON.stringify(toCompanyDraft(editing.base));

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const label = '업체 정보';
  if (!companyId)
    return (
      <SidePanelState
        label={label}
        message="목록에서 업체를 선택해주세요."
        description="행을 누르면 업체 기본 정보를 이곳에 보여줍니다."
      />
    );
  if (detail.isPending)
    return <SidePanelState label={label} message="업체 정보를 불러오고 있습니다." />;
  if (detail.isError)
    return (
      <SidePanelState
        label={label}
        message="업체 정보를 불러오지 못했습니다."
        description={errorMessage(detail.error)}
        onRetry={() => void detail.refetch()}
      />
    );

  const { company } = detail.data;
  const change = (patch: Partial<CompanyDraft>) =>
    setEditing((previous) => previous && { ...previous, draft: { ...previous.draft, ...patch } });

  function cancel() {
    if (dirty && !window.confirm('저장하지 않은 변경을 버릴까요?')) return;
    setEditing(undefined);
    setError('');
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
    }
  }

  return (
    <SidePanel
      label={label}
      title={company.name}
      actions={
        editing ? (
          <>
            <Button onClick={cancel}>취소</Button>
            <Button
              variant="primary"
              disabled={!dirty || save.isPending}
              onClick={() => void submit()}
            >
              {save.isPending ? '저장 중' : '저장'}
            </Button>
          </>
        ) : (
          <Button
            variant="primary"
            onClick={() => {
              setError('');
              setEditing({ base: company, draft: toCompanyDraft(company) });
            }}
          >
            수정
          </Button>
        )
      }
    >
      {editing ? (
        <>
          {error && <InlineMessage>{error}</InlineMessage>}
          {/* 수정도 보기와 같은 항목명 왼쪽 · 한 줄 두 항목 배치로 입력함. */}
          <PanelSection title="기업 정보">
            <CompanyBasicFields
              draft={editing.draft}
              onChange={change}
              settings={settings.data}
              layout="rows"
            />
          </PanelSection>
          <PanelSection title="영업 정보">
            <CompanySalesFields
              draft={editing.draft}
              onChange={change}
              settings={settings.data}
              layout="rows"
            />
          </PanelSection>
          <PanelSection title="상대 담당자">
            <div className="crm-table-scroll">
              <ContactsEditor
                contacts={editing.draft.contacts}
                onChange={(contacts) => change({ contacts })}
              />
            </div>
          </PanelSection>
        </>
      ) : (
        <>
          <PanelSection title="기업 정보">
            <ProfileFields
              columns={2}
              items={[
                ['업체명', company.name],
                ['분류', company.category],
                ['상태', statusLabels[company.status]],
                ['별칭', company.aliases.join(', ')],
                ['국가', company.country],
                ['업종', company.industry],
                ['사업', company.services.join(' · ')],
                ['홈페이지', company.website],
                ['우편번호', company.postalCode],
                ['기본주소', company.address, 'wide'],
                ['상세주소', company.addressDetail, 'wide'],
              ]}
            />
          </PanelSection>
          <PanelSection title="영업 정보">
            <ProfileFields
              columns={2}
              items={[
                ['내부 담당자', ownerName(settings.data, company.ownerId)],
                ['유입 경로', company.source],
                ['소개자', company.referrer],
                ['경쟁사', company.competitors.join(', ')],
                ['셀러 코드', company.wmsSellerCode],
                ['비고', company.memo, 'multiline'],
              ]}
            />
          </PanelSection>
          {/* 담당자가 없어도 표 머리는 유지하고 빈 목록 안내를 표 안에 둠. */}
          <PanelSection title="상대 담당자">
            <table className="lb-simple-table">
              <thead>
                <tr>
                  <th>이름</th>
                  <th>이메일</th>
                  <th>연락처</th>
                  <th>메신저</th>
                </tr>
              </thead>
              <tbody>
                {company.contacts.map((contact, index) => (
                  <tr key={index}>
                    <td>
                      {[contact.name, contact.title].filter(Boolean).join(' ')}{' '}
                      {contact.primary && <StatusBadge tone="info">주 담당</StatusBadge>}
                    </td>
                    <td>{contact.email}</td>
                    <td>{contact.phone}</td>
                    <td>{contact.messenger}</td>
                  </tr>
                ))}
                {!company.contacts.length && (
                  <tr>
                    <td colSpan={4} className="crm-empty-row">
                      등록된 상대 담당자가 없습니다.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </PanelSection>
        </>
      )}
    </SidePanel>
  );
}
