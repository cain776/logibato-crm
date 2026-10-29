import { useState, type ReactNode } from 'react';
import { Button, EmptyState } from '../../design-system';
import { ownerName, type CaseView } from '../../entities/crm/model';
import { lineBusinesses } from '../../entities/crm/pipelines';
import { useCases, useCompanies, useSave, useSettings } from '../../entities/crm/queries';
import { api, errorMessage } from '../../shared/api/client';
import { Drawer } from '../../shared/drawer/Drawer';
import { today } from '../../shared/lib/files';
import { useMobile } from '../../shared/lib/media';
import { BottomSheet } from '../../shared/sheet/BottomSheet';
import { CaseForm } from './CaseForm';
import './activity-drawer.css';

/**
 * 활동 한 건을 화면을 옮기지 않고 보는 창임(업무 일정 달력·대시보드 후속 연락에서 엶).
 * 웹은 오른쪽에서 밀려 나오는 창, 휴대폰은 아래에서 올라오는 창임. 맨 위에 다음 연락(완료 버튼)을 두고,
 * 아래는 활동 칸을 보기로 열어 '수정'으로 고침. 전체 활동 이력이 필요하면 '파이프라인에서 보기'로 이동함.
 */
export function ActivityDrawer({
  caseId,
  onClose,
  onOpenPipeline,
  onNotice,
}: {
  caseId: string;
  onClose: () => void;
  onOpenPipeline: (companyId: string, caseId: string) => void;
  onNotice: (message: string) => void;
}) {
  const mobile = useMobile();
  const cases = useCases();
  const companies = useCompanies();
  const settings = useSettings();
  const [dirty, setDirty] = useState(false);
  const item = cases.data?.find((entry) => entry.id === caseId);
  const company = companies.data?.find((entry) => entry.id === item?.companyId);
  const done = useSave((target: CaseView) =>
    api('PUT', `/cases/${encodeURIComponent(target.id)}/next-action`, {
      done: !target.nextActionDone,
      updatedAt: target.updatedAt,
    }),
  );
  const now = today();

  // 입력 중이면 닫거나 옮기기 전에 확인함.
  const leave = (next: () => void) => {
    if (dirty && !window.confirm('저장하지 않은 변경을 버릴까요?')) return;
    next();
  };
  const close = () => leave(onClose);
  const openPipeline = () => item && leave(() => onOpenPipeline(item.companyId, item.id));
  const title = item
    ? [item.companyName, item.business].filter(Boolean).join(' · ') || '활동'
    : '활동';

  function toggleDone(target: CaseView) {
    done.mutate(target, {
      onSuccess: () =>
        onNotice(
          target.nextActionDone
            ? `'${target.nextAction}' 할 일을 다시 열었습니다.`
            : `'${target.nextAction}' 할 일을 완료했습니다.`,
        ),
      onError: (failure) => onNotice(errorMessage(failure)),
    });
  }

  const failure = cases.error ?? companies.error ?? undefined;
  let body: ReactNode;
  if (failure)
    body = (
      <EmptyState
        title="활동을 불러오지 못했습니다."
        description={errorMessage(failure)}
        action={
          <Button
            onClick={() => {
              void cases.refetch();
              void companies.refetch();
            }}
          >
            다시 시도
          </Button>
        }
      />
    );
  else if (cases.isPending || companies.isPending)
    body = <EmptyState title="활동을 불러오고 있습니다." />;
  else if (!item)
    body = (
      <EmptyState
        title="활동을 찾을 수 없습니다."
        description="이미 삭제됐을 수 있습니다. 목록을 다시 확인해주세요."
      />
    );
  else {
    const late = !item.nextActionDone && !!item.nextContactAt && item.nextContactAt < now;
    body = (
      <>
        {item.nextAction && (
          <div
            className="crm-activity-drawer-next"
            data-late={late || undefined}
            data-done={item.nextActionDone || undefined}
          >
            <span>다음 연락</span>
            <p>
              {[
                item.nextContactAt ? `${item.nextContactAt}${late ? ' 지남' : ''}` : '날짜 미정',
                item.nextAction,
                ownerName(settings.data, item.ownerId),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <Button
              size="sm"
              variant={item.nextActionDone ? 'default' : 'primary'}
              disabled={done.isPending || dirty}
              onClick={() => toggleDone(item)}
            >
              {item.nextActionDone ? '완료 취소' : '완료'}
            </Button>
          </div>
        )}
        <CaseForm
          key={item.id}
          companyId={item.companyId}
          businesses={lineBusinesses(company)}
          owners={company?.businessPipelines}
          item={item}
          viewFirst
          onDone={onClose}
          onNotice={onNotice}
          onDirtyChange={setDirty}
        />
      </>
    );
  }

  const pipelineButton = (
    <Button variant="link" disabled={!item} onClick={openPipeline}>
      파이프라인에서 보기
    </Button>
  );
  return mobile ? (
    <BottomSheet
      title={title}
      onClose={close}
      footer={
        <>
          {pipelineButton}
          <Button onClick={close}>닫기</Button>
        </>
      }
    >
      <div className="crm-activity-drawer">{body}</div>
    </BottomSheet>
  ) : (
    <Drawer title={title} actions={pipelineButton} onClose={close}>
      {body}
    </Drawer>
  );
}
