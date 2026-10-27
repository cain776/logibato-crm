import { useState } from 'react';
import {
  Button,
  FilePicker,
  InlineMessage,
  Modal,
  SegmentedControl,
  Select,
  TextInput,
} from '../../design-system';
import { selectionOptions, type DocumentRecord } from '../../entities/crm/model';
import { useCases, useCompanies, useSave, useSettings } from '../../entities/crm/queries';
import { api, errorMessage, uploadFile } from '../../shared/api/client';
import { TextArea } from '../../shared/form/TextArea';
import { formatBytes } from '../../shared/lib/files';
import './documents.css';

const MAX_SIZE = 20 * 1024 * 1024;
const ACCEPT = '.pdf,.xlsx,.xls,.csv,.docx,.doc,.pptx,.ppt,.png,.jpg,.jpeg,.txt,.zip';
const COMMON = '__common';
const NO_CASE = '__none';

/** 자료 등록(파일·링크)·정보 수정 팝업임. 등록한 파일 자체는 바꾸지 않고 새로 등록함. */
export function DocumentEditor({
  companyId,
  item,
  onClose,
}: {
  companyId?: string;
  item?: DocumentRecord;
  onClose: () => void;
}) {
  const settings = useSettings();
  const companies = useCompanies();
  const cases = useCases();
  const [storage, setStorage] = useState<'file' | 'link'>(item?.storage ?? 'file');
  const [file, setFile] = useState<File>();
  const [draft, setDraft] = useState({
    companyId: item?.companyId ?? companyId ?? '',
    caseId: item?.caseId ?? '',
    title: item?.title ?? '',
    type: item?.type ?? '',
    version: item?.version ?? '',
    url: item?.url ?? '',
    sentAt: item?.sentAt ?? '',
    sentTo: item?.sentTo ?? '',
    memo: item?.memo ?? '',
  });
  const [error, setError] = useState('');
  const change = (patch: Partial<typeof draft>) =>
    setDraft((previous) => ({ ...previous, ...patch }));
  const save = useSave(async () => {
    const meta = {
      ...draft,
      companyId: draft.companyId || undefined,
      caseId: draft.caseId || undefined,
    };
    if (item) return api('PUT', `/documents/${item.id}`, { ...meta, updatedAt: item.updatedAt });
    if (storage === 'link') return api('POST', '/documents', meta);
    return uploadFile('/documents/file', file!, meta);
  });
  const companyCases = (cases.data ?? []).filter((entry) => entry.companyId === draft.companyId);

  async function submit() {
    if (!draft.title.trim()) return setError('제목을 입력해주세요.');
    if (!draft.type) return setError('자료 유형을 선택해주세요.');
    if (!item && storage === 'file' && !file) return setError('파일을 선택해주세요.');
    if (storage === 'link' && !/^https?:\/\//.test(draft.url))
      return setError('http로 시작하는 링크를 입력해주세요.');
    try {
      await save.mutateAsync(undefined);
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return (
    <Modal
      title={item ? '자료 정보 수정' : '자료 등록'}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" disabled={save.isPending} onClick={() => void submit()}>
            {save.isPending ? '저장 중' : '저장'}
          </Button>
        </>
      }
    >
      <div className="crm-document-grid">
        {!item && (
          <SegmentedControl
            label="저장 방식"
            showLabel
            value={storage}
            options={[
              { value: 'file', label: '파일 업로드' },
              { value: 'link', label: '외부 링크' },
            ]}
            onValueChange={(value) => setStorage(value as 'file' | 'link')}
          />
        )}
        {storage === 'file' && !item && (
          <div className="crm-document-wide">
            <FilePicker
              label="첨부 파일"
              accept={ACCEPT}
              fileName={file ? `${file.name} (${formatBytes(file.size)})` : undefined}
              emptyText="20MB 이하 · pdf·xlsx·docx·pptx·이미지"
              onChange={(event) => {
                const next = event.target.files?.[0];
                if (next && next.size > MAX_SIZE)
                  return setError('20MB 이하 파일만 등록할 수 있습니다.');
                setError('');
                setFile(next);
                if (next && !draft.title) change({ title: next.name.replace(/\.[^.]+$/, '') });
              }}
            />
          </div>
        )}
        {storage === 'link' && (
          <TextInput
            label="링크"
            showLabel
            showRequired
            className="crm-document-wide"
            placeholder="https://"
            value={draft.url}
            onChange={(event) => change({ url: event.target.value })}
          />
        )}
        <TextInput
          label="제목"
          showLabel
          showRequired
          value={draft.title}
          onChange={(event) => change({ title: event.target.value })}
        />
        <Select
          label="자료 유형"
          showLabel
          showRequired
          value={draft.type}
          placeholder="유형 선택"
          options={selectionOptions(settings.data, 'documentType', draft.type)}
          onValueChange={(type) => change({ type })}
        />
        <Select
          label="업체"
          showLabel
          searchable
          disabled={!!companyId}
          value={draft.companyId || COMMON}
          options={[
            { value: COMMON, label: '공용 자료' },
            ...(companies.data ?? []).map((company) => ({
              value: company.id,
              label: company.name,
            })),
          ]}
          onValueChange={(value) =>
            change({ companyId: value === COMMON ? '' : value, caseId: '' })
          }
        />
        <Select
          label="안건"
          showLabel
          disabled={!draft.companyId}
          value={draft.caseId || NO_CASE}
          options={[
            { value: NO_CASE, label: '연결 안 함' },
            ...companyCases.map((entry) => ({ value: entry.id, label: entry.title })),
          ]}
          onValueChange={(value) => change({ caseId: value === NO_CASE ? '' : value })}
        />
        <TextInput
          label="버전"
          showLabel
          placeholder="예: v2"
          value={draft.version}
          onChange={(event) => change({ version: event.target.value })}
        />
        <TextInput
          label="전달일"
          showLabel
          type="date"
          value={draft.sentAt}
          onChange={(event) => change({ sentAt: event.target.value })}
        />
        <TextInput
          label="전달 대상"
          showLabel
          className="crm-document-wide"
          value={draft.sentTo}
          onChange={(event) => change({ sentTo: event.target.value })}
        />
        <TextArea
          label="메모"
          className="crm-document-wide"
          rows={2}
          value={draft.memo}
          onChange={(event) => change({ memo: event.target.value })}
        />
      </div>
      {error && <InlineMessage>{error}</InlineMessage>}
    </Modal>
  );
}
