import { Button, StatusBadge } from '../../design-system';
import { useCompanyDetail, useSettings } from '../../entities/crm/queries';
import { errorMessage } from '../../shared/api/client';
import { useDirtyGuard } from '../../shared/lib/dirty-guard';
import {
  CompanyEditSections,
  companyBasicItems,
  companySalesItems,
  useCompanyEdit,
} from './company-detail';
import {
  PanelSection,
  ProfileFields,
  SidePanel,
  SidePanelState,
} from '../../shared/panel/SidePanel';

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
  const edit = useCompanyEdit(companyId, onNotice);
  useDirtyGuard(edit.dirty, onDirtyChange);

  const label = '관리 업체 정보';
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
  return (
    <SidePanel
      label={label}
      title={company.name}
      actions={
        edit.editing ? (
          <>
            <Button onClick={edit.cancel}>취소</Button>
            <Button
              variant="primary"
              disabled={!edit.dirty || edit.saving}
              onClick={() => void edit.submit()}
            >
              {edit.saving ? '저장 중' : '저장'}
            </Button>
          </>
        ) : (
          <Button variant="primary" onClick={() => edit.start(company)}>
            수정
          </Button>
        )
      }
    >
      {edit.editing ? (
        <CompanyEditSections
          draft={edit.editing.draft}
          error={edit.error}
          onChange={edit.change}
          settings={settings.data}
          onReload={edit.conflict ? () => edit.reload(company) : undefined}
          reloadReady={company.updatedAt !== edit.editing.base.updatedAt}
        />
      ) : (
        <>
          <PanelSection title="기업 정보">
            <ProfileFields columns={2} items={companyBasicItems(company)} />
          </PanelSection>
          <PanelSection title="영업 정보">
            <ProfileFields columns={2} items={companySalesItems(company, settings.data)} />
          </PanelSection>
          {!!detail.data.prospects?.length && (
            <PanelSection title="영업 타겟 이관 이력">
              {detail.data.prospects.map((item) => (
                <ProfileFields
                  key={item.id}
                  columns={2}
                  items={[
                    ['브랜드·타겟', item.name],
                    ['샵명', item.shopName],
                    ['컨택일', item.contactedAt],
                    ['원문 이메일', item.email],
                    ['원문 연락처', item.phone],
                    ['컨택 내용', item.contactNote, 'multiline'],
                  ]}
                />
              ))}
            </PanelSection>
          )}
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
