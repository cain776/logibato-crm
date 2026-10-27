import type { ReactNode } from 'react';
import { Button } from './controls';
import { Select, type SelectOption } from './Select';

export type ToolbarAction = {
  id: string;
  label: string;
  scope: 'selection' | 'all' | 'utility';
  variant?: 'default' | 'danger' | 'primary' | 'ghost';
  onClick?: () => void;
  options?: readonly SelectOption[];
  onSelect?: (value: string) => void;
  disabledReason?: string;
};
export function ActionToolbar({
  summary,
  selectedCount,
  actions,
  leadingActions,
  grouped = true,
  busy = false,
}: {
  summary: ReactNode;
  selectedCount: number;
  actions: readonly ToolbarAction[];
  /** 메뉴 트리거처럼 호출부가 이벤트·접근성·비활성을 소유하는 작업을 오른쪽 앞에 둠. */
  leadingActions?: ReactNode;
  /** false면 그룹 문구·구분선을 생략하고 기능 버튼을 같은 간격으로 배치함. */
  grouped?: boolean;
  busy?: boolean;
}) {
  return (
    <div className={`lb-action-toolbar${grouped ? '' : ' lb-action-toolbar--ungrouped'}`}>
      <div className="lb-table-summary">
        {summary}
        {selectedCount > 0 && (
          <span className="lb-selection-count" role="status">
            {selectedCount}건 선택
          </span>
        )}
      </div>
      <div className="lb-table-actions">
        {leadingActions}
        {(['selection', 'all', 'utility'] as const).map((scope) => {
          const group = actions.filter((action) => action.scope === scope);
          if (!group.length) return null;
          const label =
            scope === 'selection' ? '개별 처리' : scope === 'all' ? '전체 처리' : '목록 도구';
          return (
            <div key={scope} className="lb-action-group" role="group" aria-label={label}>
              {grouped && scope !== 'utility' && (
                <span className="lb-action-group-label">{label}</span>
              )}
              {group.map((action) => {
                const reason =
                  action.disabledReason ??
                  (!action.onClick && !action.onSelect
                    ? '현재 사용할 수 없습니다.'
                    : action.scope === 'selection' && selectedCount === 0
                      ? '행을 선택해야 함.'
                      : undefined);
                if (action.options)
                  return (
                    <Select
                      key={action.id}
                      label={action.label}
                      value=""
                      triggerContent={action.label}
                      options={action.options}
                      disabled={busy || !!reason}
                      title={reason}
                      onValueChange={(value) => action.onSelect?.(value)}
                    />
                  );
                return (
                  <Button
                    key={action.id}
                    variant={action.variant}
                    disabled={busy || !!reason}
                    title={reason}
                    onClick={action.onClick}
                  >
                    {action.label}
                  </Button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
