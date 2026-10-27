import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './Icon';
import './context-menu.css';

export type ContextMenuItem = {
  id: string;
  label: string;
  onSelect?: () => void;
  icon?: IconName;
  disabledReason?: string;
  separatorBefore?: boolean;
  tone?: 'danger';
};

export type ContextMenuProps = {
  anchor: { x: number; y: number };
  items: readonly ContextMenuItem[];
  onClose: () => void;
  label?: string;
  returnFocus?: HTMLElement | null;
};

const VIEWPORT_INSET = 8;

/** 열린 동안만 마운트함. 명령·선택 범위·비활성 이유는 호출부가 소유함. */
export function ContextMenu({
  anchor,
  items,
  onClose,
  label = '행 작업',
  returnFocus,
}: ContextMenuProps) {
  const menu = useRef<HTMLDivElement>(null);
  const latest = useRef({ onClose });
  latest.current = { onClose };
  const opener = useRef(returnFocus ?? document.activeElement);
  const restoreFocus = useRef(true);
  const descriptionPrefix = useId();
  const [position, setPosition] = useState(anchor);
  const desktop = window.matchMedia('(min-width: 601px)').matches;

  useLayoutEffect(() => {
    if (!desktop) return;
    const element = menu.current;
    if (!element) return;
    const bounds = element.getBoundingClientRect();
    setPosition({
      x: Math.max(
        VIEWPORT_INSET,
        Math.min(anchor.x, window.innerWidth - bounds.width - VIEWPORT_INSET),
      ),
      y: Math.max(
        VIEWPORT_INSET,
        Math.min(anchor.y, window.innerHeight - bounds.height - VIEWPORT_INSET),
      ),
    });
  }, [anchor.x, anchor.y, items, desktop]);

  useLayoutEffect(() => {
    if (!desktop) return;
    const element = menu.current;
    const first =
      element?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ??
      element?.querySelector<HTMLElement>('[role="menuitem"]');
    (first ?? element)?.focus({ preventScroll: true });
    return () => {
      const target = opener.current;
      if (restoreFocus.current && target instanceof HTMLElement && target.isConnected)
        target.focus({ preventScroll: true });
    };
  }, [desktop]);

  useEffect(() => {
    if (!desktop) {
      latest.current.onClose();
      return;
    }
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) {
        restoreFocus.current = false;
        latest.current.onClose();
      }
    };
    const scroll = (event: Event) => {
      if (event.target instanceof Node && menu.current?.contains(event.target)) return;
      latest.current.onClose();
    };
    const resize = () => latest.current.onClose();
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', resize);
    };
  }, [desktop]);

  if (!desktop) return null;
  return createPortal(
    <div
      ref={menu}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      className="lb-context-menu"
      style={{ left: position.x, top: position.y }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
          return;
        }
        if (event.key === 'Tab') {
          onClose();
          return;
        }
        const buttons = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
        const index = buttons.indexOf(document.activeElement as HTMLElement);
        let next: number | undefined;
        if (event.key === 'ArrowDown') next = (index + 1) % buttons.length;
        if (event.key === 'ArrowUp') next = (index - 1 + buttons.length) % buttons.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = buttons.length - 1;
        if (next !== undefined) {
          event.preventDefault();
          buttons[next]?.focus();
        }
      }}
    >
      <div className="lb-context-menu-heading">{label}</div>
      {items.map((item, index) => {
        const reason =
          item.disabledReason ?? (!item.onSelect ? '현재 사용할 수 없습니다.' : undefined);
        const descriptionId = `${descriptionPrefix}-${index}`;
        return (
          <div key={item.id}>
            {item.separatorBefore && <div role="separator" className="lb-context-menu-separator" />}
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              aria-label={item.label}
              aria-disabled={!!reason}
              aria-describedby={reason ? descriptionId : undefined}
              className="lb-context-menu-item"
              data-tone={item.tone}
              onClick={() => {
                if (reason) return;
                onClose();
                item.onSelect?.();
              }}
            >
              {item.icon && <Icon name={item.icon} size="sm" />}
              <span className="lb-context-menu-copy">
                <span>{item.label}</span>
                {reason && (
                  <span id={descriptionId} className="lb-context-menu-reason">
                    {reason}
                  </span>
                )}
              </span>
            </button>
          </div>
        );
      })}
    </div>,
    // 모달 안의 트리거로 연 경우 같은 top layer 안에서 표시함.
    returnFocus?.closest('dialog') ?? document.body,
  );
}
