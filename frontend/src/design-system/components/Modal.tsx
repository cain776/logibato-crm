import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './controls';
import { Icon } from './Icon';
import './modal.css';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'wide';

/** Mount when open. Native modal behavior traps focus and makes the background inert. */
export function Modal({
  title,
  children,
  onClose,
  footer,
  size = 'md',
  bodySpacing = 'normal',
  headerSpacing = 'normal',
  headerActions,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  size?: ModalSize;
  /** compact는 본문 위아래 여백만 줄이고, flush는 여백 없이 패널형 본문이 창을 꽉 채움(안쪽 영역이 각자 스크롤함). */
  bodySpacing?: 'normal' | 'compact' | 'flush';
  /** 데스크톱에서 제목의 위아래 여백만 줄임. 본문·하단은 기본 규격을 유지함. */
  headerSpacing?: 'normal' | 'compact';
  headerActions?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const mounted = useRef(false);
  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    mounted.current = true;
    element?.showModal();
    body.current?.setAttribute('data-initial-focus', '');
    body.current?.focus();
    return () => {
      mounted.current = false;
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      className="lb-modal"
      data-size={size}
      data-body-spacing={bodySpacing}
      data-header-spacing={headerSpacing}
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const items = [
          ...event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
          ),
        ].filter((element) => element.getClientRects().length > 0);
        const first = items[0];
        const last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
      onCancel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        onClose();
      }}
      onClose={(event) => {
        event.stopPropagation();
        // Esc를 연달아 누르면 브라우저가 취소할 수 없는 cancel을 보내 대화상자를 직접 닫음. 화면이 아직
        // 떠 있으면 다시 열어 저장 중 닫기 방지를 유지하고, 닫을지는 onClose로 부모가 정함.
        const element = dialog.current;
        if (!mounted.current || !element || element.open) return;
        element.showModal();
        onClose();
      }}
    >
      <header className="lb-modal-header">
        <h2 id={titleId}>{title}</h2>
        <div className="lb-modal-header-actions">
          {headerActions}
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
      <div
        ref={body}
        className="lb-modal-body"
        tabIndex={0}
        role="region"
        aria-label={`${title} 본문`}
        onBlur={(event) => event.currentTarget.removeAttribute('data-initial-focus')}
      >
        {children}
      </div>
      <footer className="lb-modal-footer">
        {footer ?? <Button onClick={onClose}>닫기</Button>}
      </footer>
    </dialog>,
    document.body,
  );
}
