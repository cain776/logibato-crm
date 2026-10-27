import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import type { SelectOption } from './Select';

/** Checkbox selection using the shared select styling; empty values mean all. */
export function MultiSelect({
  label,
  showLabel = false,
  showRequired = false,
  searchable = false,
  disabled = false,
  values,
  options,
  onChange,
  allLabel = '전체',
  className = '',
  children,
}: {
  label: string;
  /** 데스크톱에서 선택박스 위에 항목명을 표시함. 접근성 이름은 label을 유지함. */
  showLabel?: boolean;
  /** 데스크톱 상단 항목명 옆 필수 표시임. 최소 선택 수 검증은 호출부가 담당함. */
  showRequired?: boolean;
  /** 이름으로 선택지를 좁히며 검색 중에도 기존 선택을 유지함. */
  searchable?: boolean;
  disabled?: boolean;
  values: string[];
  options: readonly SelectOption[];
  onChange: (values: string[]) => void;
  allLabel?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState({ top: 0, left: 0, width: 180 });
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const selected = options.filter((option) => values.includes(option.value));
  const keyword = search.trim().toLowerCase();
  const filtered = options.filter(
    (option) => !keyword || option.label.toLowerCase().includes(keyword),
  );
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  useEffect(() => {
    if (disabled) setOpen(false);
    if (!open) setSearch('');
    if (!open || !trigger.current) return;
    const rect = trigger.current.getBoundingClientRect();
    const width = rect.width;
    setPosition({
      top: Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 330)),
      left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      width,
    });
    panel.current?.querySelector<HTMLInputElement>('input')?.focus();
    const dismiss = (event: PointerEvent) => {
      if (
        !panel.current?.contains(event.target as Node) &&
        !trigger.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    const resize = () => setOpen(false);
    document.addEventListener('pointerdown', dismiss);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('resize', resize);
    };
  }, [open, disabled]);
  return (
    <div className={`lb-field lb-select ${className}`}>
      {showLabel && (
        <label
          htmlFor={`${id}-trigger`}
          className="lb-field-label"
          data-required={showRequired || undefined}
          aria-hidden="true"
        >
          {label}
        </label>
      )}
      <button
        type="button"
        disabled={disabled}
        id={showLabel ? `${id}-trigger` : undefined}
        ref={trigger}
        className="lb-select-trigger"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-state={open ? 'open' : 'closed'}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span title={selected.map((option) => option.label).join(', ')}>
          {selected.length === 0
            ? allLabel
            : selected.length === 1
              ? selected[0].label
              : `${selected[0].label} 외 ${selected.length - 1}개`}
        </span>
        <span className="lb-select-chevron">
          <Icon name="chevron" size="sm" />
        </span>
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            id={id}
            role="dialog"
            aria-label={label}
            className="lb-multiselect-panel"
            style={position}
            onMouseDown={(event) => {
              const target = event.target;
              // 모달 안의 label 빈 공간을 누르면 바깥 dialog로 포커스가 옮겨 목록이 먼저 닫힘.
              // 클릭의 기본 label 동작으로 체크박스를 한 번만 토글할 때까지 포커스를 유지함.
              if (
                event.button === 0 &&
                target instanceof Element &&
                target.closest('label')?.querySelector('input[type="checkbox"]') &&
                !target.closest('input, button, a, select, textarea')
              )
                event.preventDefault();
            }}
            onBlur={(event) => {
              if (
                event.relatedTarget &&
                !event.currentTarget.contains(event.relatedTarget) &&
                event.relatedTarget !== trigger.current
              )
                setOpen(false);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                close();
                return;
              }
              if (event.key !== 'Tab') return;
              // 목록은 본문 끝에 붙어 있어 Tab이 페이지 밖이나 엉뚱한 요소로 빠짐. 처음·끝에서 벗어나면 닫고
              // 여는 버튼 기준으로 이동함.
              const items = [
                ...event.currentTarget.querySelectorAll<HTMLElement>(
                  'input:not(:disabled), button:not(:disabled), [tabindex]:not([tabindex="-1"])',
                ),
              ].sort((a, b) =>
                // 표준은 문서 순서를 보장하지만 일부 구현(jsdom)은 선택자 순서로 돌려주므로 문서 순서로 맞춤.
                a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
              );
              const leavingForward = !event.shiftKey && document.activeElement === items.at(-1);
              const leavingBackward = event.shiftKey && document.activeElement === items[0];
              if (leavingBackward) {
                event.preventDefault();
                close();
              } else if (leavingForward) {
                // 기본 Tab 동작을 막지 않고 버튼에 먼저 포커스를 주면 브라우저가 버튼 다음 요소로 옮김.
                setOpen(false);
                trigger.current?.focus();
              }
            }}
          >
            {searchable && (
              <div className="lb-select-search">
                <Icon name="search" size="sm" />
                <input
                  aria-label={`${label} 검색`}
                  placeholder="검색"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            )}
            <label>
              <input type="checkbox" checked={values.length === 0} onChange={() => onChange([])} />
              {allLabel}
            </label>
            {filtered.map((option) => (
              <label key={option.value}>
                <input
                  type="checkbox"
                  disabled={option.disabled}
                  checked={values.includes(option.value)}
                  onChange={() =>
                    onChange(
                      values.includes(option.value)
                        ? values.filter((value) => value !== option.value)
                        : [...values, option.value],
                    )
                  }
                />
                {option.label}
              </label>
            ))}
            {keyword && !filtered.length && (
              <div className="lb-select-empty" role="status">
                검색 결과가 없습니다.
              </div>
            )}
            {children && <div className="lb-multiselect-extra">{children}</div>}
          </div>,
          trigger.current?.closest('dialog') ?? document.body,
        )}
    </div>
  );
}
