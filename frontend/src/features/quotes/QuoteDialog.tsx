import { useState, type ReactNode } from 'react';
import { Button, InlineMessage, Modal, Select } from '../../design-system';
import type { CompanyView } from '../../entities/crm/model';
import { useSave, useSettings } from '../../entities/crm/queries';
import type { Quote, QuoteView } from '../../entities/crm/quotes';
import { api, errorMessage, getCurrentUserId } from '../../shared/api/client';
import { useMobile } from '../../shared/lib/media';
import { BottomSheet } from '../../shared/sheet/BottomSheet';
import {
  Field,
  HeaderFields,
  VersionFields,
  headerPayload,
  nextVersionDraft,
  toHeaderDraft,
  toVersionDraft,
  validateVersion,
  versionPayload,
} from './QuoteFields';

/** 휴대폰은 바텀시트, 웹은 팝업으로 엶. */
function Frame({
  title,
  footer,
  onClose,
  children,
}: {
  title: string;
  footer: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  return useMobile() ? (
    <BottomSheet title={title} footer={footer} onClose={onClose}>
      {children}
    </BottomSheet>
  ) : (
    <Modal title={title} size="lg" onClose={onClose} footer={footer}>
      {children}
    </Modal>
  );
}

/**
 * 견적 등록 창임(기획 12.3). 파이프라인 줄(업체 · 사업 · 서비스)을 고르고 첫 버전(v1)을 함께 적음.
 * 업체를 고르면 그 업체의 파이프라인 줄에서 사업·서비스를 고르며, 담당자는 그 줄의 담당자로 채움.
 */
export function QuoteCreateDialog({
  companies,
  initial,
  onClose,
  onSaved,
}: {
  companies: readonly CompanyView[];
  initial?: { companyId?: string; business?: string; service?: string };
  onClose: () => void;
  onSaved: (quote: Quote) => void;
}) {
  const settings = useSettings();
  const [line, setLine] = useState({
    companyId: initial?.companyId ?? '',
    business: initial?.business ?? '',
    service: initial?.service ?? '',
  });
  const [header, setHeader] = useState(() => toHeaderDraft(undefined, getCurrentUserId()));
  const [version, setVersion] = useState(() => toVersionDraft());
  const [error, setError] = useState('');
  const save = useSave((payload: object) => api<Quote>('POST', '/quotes', payload));
  const company = companies.find((item) => item.id === line.companyId);
  const lines = company?.businessPipelines ?? [];
  // 견적은 파이프라인 줄에 붙으므로 줄이 있는 업체·사업만 고름(서버도 확인함).
  const businesses = [...new Set(lines.map((item) => item.business))];
  const lined = companies.filter((item) => item.businessPipelines?.length);
  const services = lines
    .filter((item) => item.business === line.business && item.service)
    .map((item) => item.service!);

  async function submit() {
    if (!line.companyId) return setError('업체를 선택해주세요.');
    if (!line.business) return setError('사업을 선택해주세요.');
    if (!header.ownerId) return setError('담당자를 선택해주세요.');
    const problem = validateVersion(version);
    if (problem) return setError(problem);
    try {
      const saved = await save.mutateAsync({
        ...line,
        service: line.service || undefined,
        ...headerPayload(header),
        version: versionPayload(version),
      });
      onSaved(saved);
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return (
    <Frame
      title="견적 등록"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" disabled={save.isPending} onClick={() => void submit()}>
            {save.isPending ? '저장 중' : '등록'}
          </Button>
        </>
      }
    >
      <div className="crm-quote-form">
        <div className="crm-profile-fields crm-profile-fields--three-columns crm-quote-grid">
          <Field label="업체" required>
            <Select
              label="업체"
              searchable
              value={line.companyId}
              placeholder="업체 선택"
              options={lined.map((item) => ({ value: item.id, label: item.name }))}
              onValueChange={(companyId) => {
                const picked = companies.find((item) => item.id === companyId);
                const first = picked?.businessPipelines?.[0];
                setLine({
                  companyId,
                  business: first?.business ?? '',
                  service: first?.service ?? '',
                });
                const ownerId = first?.ownerId ?? picked?.ownerId;
                if (ownerId) setHeader((previous) => ({ ...previous, ownerId }));
              }}
            />
          </Field>
          <Field label="사업" required>
            <Select
              label="사업"
              value={line.business}
              placeholder="사업 선택"
              options={businesses.map((value) => ({ value, label: value }))}
              onValueChange={(business) =>
                setLine({
                  ...line,
                  business,
                  service: lines.find((item) => item.business === business)?.service ?? '',
                })
              }
            />
          </Field>
          <Field label="서비스">
            <Select
              label="서비스"
              value={line.service}
              placeholder="-"
              disabled={!services.length}
              options={services.map((value) => ({ value, label: value }))}
              onValueChange={(service) => setLine({ ...line, service })}
            />
          </Field>
        </div>
        <HeaderFields
          draft={header}
          onChange={(patch) => setHeader({ ...header, ...patch })}
          settings={settings.data}
        />
        <h4 className="crm-quote-subhead">v1</h4>
        <VersionFields draft={version} onChange={(patch) => setVersion({ ...version, ...patch })} />
        {error && <InlineMessage>{error}</InlineMessage>}
      </div>
    </Frame>
  );
}

/** 새 버전 창임. 현재 버전 값을 복사해 시작하고(발송일·유효기간·링크·메모는 비움) 다음 번호로 더함. */
export function QuoteVersionDialog({
  quote,
  onClose,
  onSaved,
}: {
  quote: QuoteView;
  onClose: () => void;
  onSaved: (quote: Quote) => void;
}) {
  const [version, setVersion] = useState(() => nextVersionDraft(quote));
  const [error, setError] = useState('');
  const save = useSave((payload: object) =>
    api<Quote>('POST', `/quotes/${encodeURIComponent(quote.id)}/versions`, payload),
  );
  const number = quote.versions.length + 1;

  async function submit() {
    const problem = validateVersion(version);
    if (problem) return setError(problem);
    try {
      const saved = await save.mutateAsync({
        ...versionPayload(version),
        updatedAt: quote.updatedAt,
      });
      onSaved(saved);
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return (
    <Frame
      title={`새 버전 v${number} · ${quote.companyName ?? ''}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" disabled={save.isPending} onClick={() => void submit()}>
            {save.isPending ? '저장 중' : `v${number} 등록`}
          </Button>
        </>
      }
    >
      <div className="crm-quote-form">
        <p className="lb-help-text lb-help-text--plain">
          현재 버전(v{number - 1}) 값을 복사했습니다. 바뀐 조건만 고치고 발송일·유효기간을 새로
          적어주세요.
        </p>
        <VersionFields draft={version} onChange={(patch) => setVersion({ ...version, ...patch })} />
        {error && <InlineMessage>{error}</InlineMessage>}
      </div>
    </Frame>
  );
}
