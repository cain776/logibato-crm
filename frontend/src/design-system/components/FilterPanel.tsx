import { useId, type FormEventHandler, type ReactNode } from 'react';
import { usePanelExpanded } from './panel-state';
import { Button } from './controls';
import { Icon } from './Icon';
import { CardHeader } from './CardHeader';
import { Card } from './Card';
import type { InfoTipContent } from './InfoTip';

/** 검색 필드 사이에 두면 뒤 필드부터 다음 줄로 넘긴다. 줄 구분은 화면이 정하고 배치·간격은 공통으로 맞춘다. */
export function FilterBreak() {
  return <span className="lb-filter-break" aria-hidden="true" />;
}

export function FilterPanel({
  children,
  onSearch,
  onReset,
  title = '검색 조건',
  titleHelp,
  busy = false,
  collapsible = true,
}: {
  children: ReactNode;
  onSearch: FormEventHandler<HTMLFormElement>;
  onReset: () => void;
  title?: string;
  titleHelp?: InfoTipContent;
  busy?: boolean;
  collapsible?: boolean;
}) {
  const [open, setOpen] = usePanelExpanded(true);
  const id = useId();
  return (
    <Card aria-label={title}>
      <CardHeader title={title} titleHelp={titleHelp}>
        {collapsible && (
          <Button
            variant="ghost"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-controls={id}
          >
            {open ? '접기' : '펼치기'}
            <Icon name="chevron" size="sm" className={open ? 'rotate-180' : ''} />
          </Button>
        )}
      </CardHeader>
      <form id={id} hidden={collapsible && !open} onSubmit={onSearch} noValidate>
        <div className="lb-filter-fields">
          {children}
          <div className="lb-filter-actions">
            <Button onClick={onReset} disabled={busy}>
              초기화
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? '조회 중' : '조회'}
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
