import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, Icon } from '../../design-system';
import './drawer.css';

/**
 * 화면 오른쪽에서 밀려 나오는 창임(웹). 목록·달력을 그대로 둔 채 한 건을 보고 고칠 때 씀.
 * 바깥(어두운 배경)을 누르거나 Esc를 누르면 onClose를 부르며, 닫을지는 부르는 쪽이 정함(저장하지 않은 변경 확인 등).
 * 공통 디자인 부품에 옆 창이 없어 CRM에 두며 모양은 공통 토큰만 씀. 휴대폰은 BottomSheet를 씀.
 */
export function Drawer({
  title,
  actions,
  onClose,
  children,
}: {
  title: string;
  /** 제목줄 오른쪽(닫기 앞)의 버튼들임. */
  actions?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      className="crm-drawer"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <header className="crm-drawer-header">
        <h2 id={titleId}>{title}</h2>
        <div className="crm-drawer-actions">
          {actions}
          <Button
            variant="ghost"
            className="lb-icon-button"
            onClick={onClose}
            aria-label={`${title} 닫기`}
          >
            <Icon name="close" />
          </Button>
        </div>
      </header>
      <div className="crm-drawer-body">{children}</div>
    </dialog>,
    document.body,
  );
}
