import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from './controls';
import { Icon } from './Icon';
import './info-tip.css';

// 아이콘과 툴팁 사이로 포인터를 옮길 시간을 줌. 표시는 지연하지 않음.
const CLOSE_DELAY_MS = 120;
const VIEWPORT_MARGIN = 8;
const ANCHOR_GAP = 6;
const DESKTOP_QUERY = '(min-width: 601px)';

export type InfoTipContent = string | readonly { title: string; text: string }[];

export function InfoTip({ label, content }: { label: string; content: InfoTipContent }) {
  const sections = typeof content === 'string' ? [{ title: label, text: content }] : content;
  const description =
    typeof content === 'string'
      ? content
      : content.map((section) => `${section.title}: ${section.text}`).join('\n\n');
  const id = useId();
  const wrapper = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const tooltip = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [mode, setMode] = useState<'closed' | 'preview' | 'pinned'>('closed');
  const open = mode !== 'closed';
  function cancelClose() {
    clearTimeout(timer.current);
  }
  function show() {
    cancelClose();
    setMode((current) => (current === 'pinned' ? current : 'preview'));
  }
  function close() {
    cancelClose();
    setMode('closed');
  }
  function togglePinned() {
    // 모바일 도움말은 기존 hover·포커스 동작을 보존함.
    if (!window.matchMedia(DESKTOP_QUERY).matches) return;
    cancelClose();
    setMode((current) => (current === 'pinned' ? 'closed' : 'pinned'));
  }
  function hideLater() {
    cancelClose();
    timer.current = setTimeout(() => {
      if (!wrapper.current?.matches(':hover') && !trigger.current?.matches(':focus-visible'))
        setMode((current) => (current === 'pinned' ? current : 'closed'));
    }, CLOSE_DELAY_MS);
  }
  useEffect(() => () => clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    const panel = tooltip.current;
    if (!open || !panel) return;
    // Native top layer keeps the tooltip above a modal and outside its scroll clipping.
    panel.showPopover();
    function position() {
      const anchor = trigger.current?.getBoundingClientRect();
      if (!anchor || !panel) return;
      const box = panel.getBoundingClientRect();
      const left = Math.max(
        VIEWPORT_MARGIN,
        Math.min(anchor.left, window.innerWidth - box.width - VIEWPORT_MARGIN),
      );
      const below = anchor.bottom + ANCHOR_GAP;
      const top = Math.max(
        VIEWPORT_MARGIN,
        Math.min(
          below + box.height <= window.innerHeight - VIEWPORT_MARGIN
            ? below
            : anchor.top - box.height - ANCHOR_GAP,
          window.innerHeight - box.height - VIEWPORT_MARGIN,
        ),
      );
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }
    function scroll(event: Event) {
      if (!panel?.contains(event.target as Node)) {
        position();
        setMode((current) => (current === 'pinned' ? current : 'closed'));
      }
    }
    function outside(event: PointerEvent) {
      if (
        window.matchMedia(DESKTOP_QUERY).matches &&
        !wrapper.current?.contains(event.target as Node)
      )
        close();
    }
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', scroll, true);
    document.addEventListener('keydown', escape, true);
    document.addEventListener('pointerdown', outside, true);
    return () => {
      panel.hidePopover();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', scroll, true);
      document.removeEventListener('keydown', escape, true);
      document.removeEventListener('pointerdown', outside, true);
    };
  }, [open, content, label]);
  return (
    <span ref={wrapper} className="lb-info-tip" onMouseEnter={show} onMouseLeave={hideLater}>
      <Button
        ref={trigger}
        variant="ghost"
        size="sm"
        className="lb-icon-button lb-info-tip-trigger"
        aria-label={`${label} 안내`}
        aria-description={description}
        aria-describedby={open ? id : undefined}
        aria-controls={id}
        aria-pressed={mode === 'pinned'}
        onClick={togglePinned}
        onFocus={() => {
          if (trigger.current?.matches(':focus-visible')) show();
        }}
        onBlur={hideLater}
      >
        <Icon name="info" size="sm" className="lb-info-tip-mobile-icon" />
        <Icon name="questionMark" size="sm" className="lb-info-tip-desktop-icon" />
      </Button>
      <span ref={tooltip} id={id} role="tooltip" popover="manual" className="lb-info-tooltip">
        {sections.map((section, index) => (
          <span key={`${section.title}-${index}`} className="lb-info-tooltip-section">
            <span className="lb-info-tooltip-index" aria-hidden="true">
              {index + 1}
            </span>
            <span className="lb-info-tooltip-copy">
              <strong className="lb-info-tooltip-title">{section.title}</strong>
              <span>{section.text}</span>
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}
