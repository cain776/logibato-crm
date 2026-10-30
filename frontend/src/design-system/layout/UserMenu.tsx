import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../components/controls';
import { Icon } from '../components/Icon';

export function UserMenu({
  user,
  onProfile,
  onLogout,
  placement = 'header',
  collapsed = false,
  inline = false,
}: {
  user: { name: string; loginId?: string | null; role?: string };
  onProfile?: () => void;
  onLogout?: () => void;
  placement?: 'header' | 'sidebar';
  collapsed?: boolean;
  /** 휴대폰 서랍 아래처럼 펼침 메뉴 없이 이름·권한·내정보·로그아웃을 한 줄로 둠. */
  inline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  // 이름과 권한이 같으면('관리자' 계정 등) 권한은 한 번만 보임.
  const role = user.role && user.role !== user.name ? user.role : undefined;
  // 좁은 서랍 한 줄이라 이름만 보이고 권한은 이름에 마우스·길게 누르기 제목으로 둠(권한은 헤더 사용자 메뉴에도 있음).
  if (inline)
    return (
      <div className="lb-user-menu lb-user-menu--inline">
        <strong title={role ? `${user.name} · ${role}` : user.name}>{user.name}</strong>
        <Button variant="link" size="sm" disabled={!onProfile} onClick={onProfile}>
          내정보
        </Button>
        <Button variant="link" size="sm" disabled={!onLogout} onClick={onLogout}>
          로그아웃
        </Button>
      </div>
    );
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
            {role && <small title={role}>{role}</small>}
          </span>
        )}
        {placement === 'sidebar' && !collapsed && <Icon name="chevron" size="sm" />}
      </Button>
      {open && (
        <div id={id} className="lb-user-dropdown" role="menu" aria-label="사용자 메뉴">
          <div className="lb-user-dropdown-profile" role="presentation">
            <strong>{user.name}</strong>
            {user.loginId && <span>{user.loginId}</span>}
            {role && <small>{role}</small>}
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
