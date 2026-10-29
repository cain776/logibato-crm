import { useState } from 'react';
import { Button, InlineMessage, Modal, Select, TextInput } from '../../design-system';
import { ownerOptions } from '../../entities/crm/model';
import {
  prospectFields,
  prospectGroupLabels,
  prospectStatusLabels,
  type Prospect,
} from '../../entities/crm/prospects';
import { useSave, useSettings } from '../../entities/crm/queries';
import { api, errorMessage } from '../../shared/api/client';
import { TextArea } from '../../shared/form/TextArea';
import { BrandEditor } from '../../shared/form/BrandEditor';
import './prospect-form.css';

export function ProspectDialog({
  item,
  onClose,
  onSaved,
}: {
  item?: Prospect;
  onClose: () => void;
  onSaved: (item: Prospect) => void;
}) {
  const settings = useSettings();
  const [draft, setDraft] = useState(() => ({
    name: item?.name ?? '',
    aliases: item?.aliases ?? [],
    group: item?.group ?? 'primary',
    status: item?.status ?? 'pending',
    ...item,
  }));
  const [aliases, setAliases] = useState(item?.aliases ?? []);
  const [error, setError] = useState('');
  const [updatedAt] = useState(item?.updatedAt);
  const save = useSave((value: unknown) =>
    api<Prospect>(
      item ? 'PUT' : 'POST',
      item ? `/prospects/${encodeURIComponent(item.id)}` : '/prospects',
      value,
    ),
  );
  const change = (key: string, value: string) =>
    setDraft((current) => ({ ...current, [key]: value }));
  async function submit() {
    if (!draft.name.trim()) return setError('법인·업체명을 입력해주세요.');
    try {
      const saved = await save.mutateAsync({
        ...draft,
        aliases,
        updatedAt,
      });
      onSaved(saved);
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }
  return (
    <Modal
      title={item ? '타겟 업체 수정' : '타겟 업체 등록'}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button disabled={save.isPending} onClick={onClose}>
            취소
          </Button>
          <Button
            variant="primary"
            disabled={save.isPending || settings.isPending || !!settings.error}
            onClick={() => void submit()}
          >
            {save.isPending ? '저장 중' : '저장'}
          </Button>
        </>
      }
    >
      <div className="crm-prospect-form">
        <TextInput
          label="법인·업체명"
          showLabel
          value={draft.name}
          maxLength={200}
          onChange={(event) => change('name', event.target.value)}
        />
        <BrandEditor brands={aliases} onChange={setAliases} showLabel />
        <div className="crm-prospect-form-grid">
          <Select
            label="대상 구분"
            value={draft.group}
            options={Object.entries(prospectGroupLabels).map(([value, label]) => ({
              value,
              label,
            }))}
            onValueChange={(value) => change('group', value)}
          />
          <Select
            label="우선순위"
            value={draft.priority ?? ''}
            options={[
              { value: '', label: '미지정' },
              ...['A', 'B', 'C'].map((value) => ({ value, label: value })),
            ]}
            onValueChange={(value) => change('priority', value)}
          />
          <Select
            label="컨택 상태"
            value={draft.status}
            options={Object.entries(prospectStatusLabels)
              .filter(([value]) => value !== 'converted')
              .map(([value, label]) => ({ value, label }))}
            onValueChange={(value) => change('status', value)}
          />
          <Select
            label="담당자"
            value={draft.ownerId ?? ''}
            options={[{ value: '', label: '미정' }, ...ownerOptions(settings.data)]}
            onValueChange={(value) => change('ownerId', value)}
          />
          {prospectFields
            .filter(([key]) => key !== 'insight' && key !== 'address' && key !== 'legalName')
            .map(([key, label]) => (
              <TextInput
                key={key}
                label={label}
                showLabel
                value={draft[key] ?? ''}
                onChange={(event) => change(key, event.target.value)}
              />
            ))}
        </div>
        <TextArea
          label="주소"
          value={draft.address ?? ''}
          onChange={(event) => change('address', event.target.value)}
        />
        <TextArea
          label="원문 영업 인사이트"
          value={draft.insight ?? ''}
          onChange={(event) => change('insight', event.target.value)}
        />
        <TextArea
          label="영업 메모"
          value={draft.memo ?? ''}
          maxLength={5000}
          onChange={(event) => change('memo', event.target.value)}
        />
        {settings.error && <InlineMessage>{errorMessage(settings.error)}</InlineMessage>}
        {error && <InlineMessage>{error}</InlineMessage>}
      </div>
    </Modal>
  );
}
