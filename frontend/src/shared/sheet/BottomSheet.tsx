import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, Icon } from '../../design-system';
import './bottom-sheet.css';

/**
 * 휴대폰에서 아래에서 올라오는 시트임(필터·등록). 열 때 마운트하며 기본 dialog가 초점을 가두고 뒤 화면을 막음.
 * 바깥 어두운 곳을 누르거나 Esc를 누르면 onClose를 부름. note는 하단 버튼 왼쪽의 보조 문구임.
 */
export function BottomSheet({
  title,
  intro,
  note,
  footer,
  onClose,
  children,
}: {
  title: string;
  intro?: ReactNode;
  note?: ReactNode;
  footer: ReactNode;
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
      className="crm-sheet"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <header className="crm-sheet-header">
        <h2 id={titleId}>{title}</h2>
        <Button
          variant="ghost"
          className="lb-icon-button"
          onClick={onClose}
          aria-label={`${title} 닫기`}
        >
          <Icon name="close" />
        </Button>
      </header>
      {intro && <p className="crm-sheet-intro">{intro}</p>}
      <div className="crm-sheet-body">{children}</div>
      <footer className="crm-sheet-footer">
        <span className="crm-sheet-note">{note}</span>
        {footer}
      </footer>
    </dialog>,
    document.body,
  );
}
