import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './controls';
import { Icon } from './Icon';

export function parseKeywords(value: string) {
  return [
    ...new Set(
      value
        .split(/[\s,]+/)
        .map((word) => word.trim())
        .filter(Boolean),
    ),
  ];
}

export const DEFAULT_MAX_KEYWORDS = 100;
export const MAX_KEYWORD_LENGTH = 10000;
export function validateKeywords(value: string, maxKeywords = DEFAULT_MAX_KEYWORDS) {
  if (value.length > MAX_KEYWORD_LENGTH)
    return `검색어는 최대 ${MAX_KEYWORD_LENGTH.toLocaleString('ko-KR')}자까지 입력할 수 있습니다.`;
  return parseKeywords(value).length > maxKeywords
    ? `검색어는 최대 ${maxKeywords}개까지 입력할 수 있습니다.`
    : '';
}

export function KeywordSearch({
  value,
  onChange,
  label = '검색 키워드',
  maxKeywords = DEFAULT_MAX_KEYWORDS,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  maxKeywords?: number;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const id = useId();
  const keywords = parseKeywords(draft);
  const normalizedDraft = keywords.join(', ');
  const draftError =
    validateKeywords(draft, maxKeywords) || validateKeywords(normalizedDraft, maxKeywords);
  const error = validateKeywords(value, maxKeywords);
  useEffect(() => {
    input.current?.setCustomValidity(error);
  }, [error]);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  useLayoutEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const anchor = container.current?.getBoundingClientRect();
      const panel = popover.current?.getBoundingClientRect();
      if (!anchor || !panel) return;
      const left = Math.max(
        8,
        Math.min(anchor.right - panel.width, window.innerWidth - panel.width - 8),
      );
      const below = anchor.bottom + 6;
      const top = Math.max(
        8,
        Math.min(
          below + panel.height <= window.innerHeight - 8 ? below : anchor.top - panel.height - 6,
          window.innerHeight - panel.height - 8,
        ),
      );
      setPosition((previous) =>
        previous.top === top && previous.left === left ? previous : { top, left },
      );
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(updatePosition);
    if (popover.current) observer?.observe(popover.current);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      observer?.disconnect();
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    textarea.current?.focus();
    const dismiss = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !container.current?.contains(event.target) &&
        !popover.current?.contains(event.target)
      )
        setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);
  return (
    <div
      className="lb-keyword"
      ref={container}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          close();
        }
      }}
    >
      <label className="lb-search-input">
        <Icon name="search" size="sm" />
        <span className="sr-only">{label}</span>
        <input
          ref={input}
          aria-invalid={!!error}
          title={error || undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="키워드를 입력하세요"
        />
      </label>
      <Button
        ref={trigger}
        className="lb-icon-button"
        aria-label="다중 키워드 입력"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setDraft(value);
          setOpen(!open);
        }}
      >
        <Icon name="list" />
      </Button>
      {open &&
        createPortal(
          <div
            ref={popover}
            style={position}
            id={id}
            className="lb-keyword-popover"
            role="dialog"
            aria-label="다중 키워드 입력 창"
            onKeyDown={(event) => {
              if (event.key !== 'Tab') return;
              // 창은 본문 끝에 붙어 Tab이 페이지 밖으로 빠짐. 처음·끝에서 벗어나면 닫고 여는 버튼 기준으로 이동함.
              const items = [
                ...event.currentTarget.querySelectorAll<HTMLElement>(
                  'button:not(:disabled), textarea:not(:disabled), input:not(:disabled)',
                ),
              ].sort((a, b) =>
                // 표준은 문서 순서를 보장하지만 일부 구현(jsdom)은 선택자 순서로 돌려주므로 문서 순서로 맞춤.
                a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
              );
              if (event.shiftKey && document.activeElement === items[0]) {
                event.preventDefault();
                close();
              } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
                // 기본 Tab을 막지 않고 버튼에 먼저 포커스를 주면 브라우저가 버튼 다음 요소로 옮김.
                setOpen(false);
                trigger.current?.focus();
              }
            }}
          >
            <div className="lb-popover-heading">
              <strong>다중 키워드 입력</strong>
              <Button
                variant="ghost"
                className="lb-icon-button"
                aria-label="다중 키워드 닫기"
                onClick={close}
              >
                <Icon name="close" size="sm" />
              </Button>
            </div>
            <p id={`${id}-help`}>줄바꿈·쉼표·공백으로 구분, 최대 {maxKeywords}개</p>
            <textarea
              ref={textarea}
              aria-label="다중 검색어"
              aria-describedby={`${id}-help`}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={6}
            />
            <div className="lb-popover-footer">
              <span role={draftError ? 'alert' : undefined}>
                {keywords.length}개 키워드{draftError && ` · ${draftError}`}
              </span>
              <Button variant="ghost" onClick={() => setDraft('')}>
                지우기
              </Button>
              <Button
                variant="primary"
                disabled={!!draftError}
                onClick={() => {
                  onChange(normalizedDraft);
                  close();
                }}
              >
                입력
              </Button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
