import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../components/controls';
import { Icon } from '../components/Icon';

export function UserMenu({
  user,
  onProfile,
  onLogout,
  placement = 'header',
  collapsed = false,
}: {
  user: { name: string; loginId?: string | null; role?: string };
  onProfile?: () => void;
  onLogout?: () => void;
  placement?: 'header' | 'sidebar';
  collapsed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);
  function choose(action?: () => void) {
    setOpen(false);
    trigger.current?.focus();
    action?.();
  }
  return (
    <div
      className={`lb-user-menu lb-user-menu--${placement} ${collapsed ? 'is-collapsed' : ''}`}
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        // 메뉴가 닫혀 있으면 Esc를 가로채지 않아 모바일 사이드바 닫기 같은 바깥 처리가 동작하게 함.
        if (event.key === 'Escape' && open) {
          event.preventDefault();
          event.stopPropagation();
          choose();
        }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          if (!open) {
            setOpen(true);
            return;
          }
          const items = Array.from(
            root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ??
              [],
          );
          const index = items.indexOf(document.activeElement as HTMLButtonElement);
          const next =
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? items.length - 1
                : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
          items[next]?.focus();
        }
      }}
    >
      <Button
        ref={trigger}
        variant="ghost"
        className={`lb-user lb-user--${placement}`}
        aria-label={`${user.name} 사용자 메뉴`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        <span className="lb-avatar" aria-hidden="true">
          {Array.from(user.name)[0]}
        </span>
        {placement === 'sidebar' && !collapsed && (
          <span className="lb-user-identity">
            <strong title={user.name}>{user.name}</strong>
            {user.role && <small title={user.role}>{user.role}</small>}
          </span>
        )}
        {placement === 'sidebar' && !collapsed && <Icon name="chevron" size="sm" />}
      </Button>
      {open && (
        <div id={id} className="lb-user-dropdown" role="menu" aria-label="사용자 메뉴">
          <div className="lb-user-dropdown-profile" role="presentation">
            <strong>{user.name}</strong>
            {user.loginId && <span>{user.loginId}</span>}
            {user.role && <small>{user.role}</small>}
          </div>
          <Button
            variant="ghost"
            role="menuitem"
            disabled={!onProfile}
            onClick={() => choose(onProfile)}
          >
            내정보
          </Button>
          <Button
            variant="ghost"
            role="menuitem"
            disabled={!onLogout}
            onClick={() => choose(onLogout)}
          >
            로그아웃
          </Button>
        </div>
      )}
    </div>
  );
}
