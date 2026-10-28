import { useState } from 'react';
import { Button, InlineMessage, Modal, TextInput } from '../../design-system';
import { useSave } from '../../entities/crm/queries';
import type { Target } from '../../entities/crm/reports';
import { api, errorMessage } from '../../shared/api/client';
import './target.css';

/**
 * 분기 수주 건수 목표 입력 창임(기획 13.2). 처음 저장하면 만들고, 이미 있으면 수정 기준을 보내 먼저 변경을 409로 막음.
 * 0으로 두면 목표 없음으로 보임.
 */
export function TargetDialog({
  quarter,
  target,
  onClose,
  onSaved,
}: {
  quarter: string;
  target?: Target;
  onClose: () => void;
  onSaved: (target: Target) => void;
}) {
  const [value, setValue] = useState(target ? String(target.wonCount) : '');
  const [error, setError] = useState('');
  // 창을 연 때의 수정 기준임. 그사이 다시 조회돼도 이 값으로 저장해 다른 사람의 변경을 409로 막음.
  const [openedFrom] = useState(target?.updatedAt);
  const save = useSave((wonCount: number) =>
    api<Target>('PUT', `/targets/${encodeURIComponent(quarter)}`, {
      wonCount,
      updatedAt: openedFrom,
    }),
  );

  async function submit() {
    const wonCount = Number(value.trim());
    if (!value.trim() || !Number.isInteger(wonCount) || wonCount < 0)
      return setError('수주 건수 목표는 0 이상의 정수로 입력해주세요.');
    try {
      onSaved(await save.mutateAsync(wonCount));
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return (
    <Modal
      title={`${quarter} 목표 설정`}
      size="sm"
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
      <div className="crm-target-form">
        <TextInput
          label="팀 수주 건수 목표"
          showLabel
          value={value}
          inputMode="numeric"
          placeholder="예: 12"
          onChange={(event) => setValue(event.target.value)}
        />
        <p className="lb-help-text lb-help-text--plain">
          분기 동안 수주(Won)로 마감할 파이프라인 줄 수입니다. 마감일 기준으로 셉니다.
        </p>
        {error && <InlineMessage>{error}</InlineMessage>}
      </div>
    </Modal>
  );
}
