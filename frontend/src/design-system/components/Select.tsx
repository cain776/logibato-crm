import {
  forwardRef,
  useCallback,
  useId,
  useMemo,
  useState,
  type CSSProperties,
  type FocusEventHandler,
  type ReactNode,
} from 'react';
import * as Primitive from '@radix-ui/react-select';
import { Icon } from './Icon';
import { SELECT_OPTION_HEIGHT, SELECT_WINDOW_THRESHOLD, useSelectWindow } from './useSelectWindow';

export type SelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
  iconSrc?: string;
  /** 기존 모바일 표현을 유지하며 데스크톱에만 로고를 추가할 때 사용함. */
  desktopIconSrc?: string;
};
/**
 * 검색·조건 줄의 고정 너비. standard 데스크톱 136px(모바일 150px) · large 200px · xlarge 240px.
 * 가장 긴 선택지가 들어가는 가장 작은 단계를 고른다. 폼·팝업처럼 칸을 채우는 곳은 지정하지 않는다.
 */
export type SelectWidth = 'standard' | 'large' | 'xlarge';
export type SelectProps = {
  width?: SelectWidth;
  /** 데스크톱에서만 width와 같은 너비 단계를 적용함. 기존 모바일의 width·가변 배치는 유지함. */
  desktopWidth?: SelectWidth;
  /** 데스크톱 선택값 정렬임. 기본은 왼쪽이며 기존 모바일 표현은 유지함. */
  desktopValueAlign?: 'left' | 'center';
  label: string;
  /** 데스크톱에서 선택박스 위에 항목명을 표시함. 접근성 이름은 label을 유지함. */
  showLabel?: boolean;
  /** 데스크톱 상단 항목명 옆 필수 표시임. 필수 선택 검증은 호출부가 담당함. */
  showRequired?: boolean;
  /** 데스크톱에서 빈 값의 안쪽 라벨을 포커스·열림·선택 시 위쪽 테두리로 올림. */
  floatingLabel?: boolean;
  value: string;
  onValueChange: (value: string) => void;
  options: readonly SelectOption[];
  placeholder?: string;
  error?: string;
  id?: string;
  name?: string;
  disabled?: boolean;
  className?: string;
  onBlur?: FocusEventHandler<HTMLButtonElement>;
  /** 스캐너 등 다음 입력으로 포커스를 넘길 때 사용함. 생략하면 선택 버튼으로 복귀함. */
  onCloseAutoFocus?: (event: Event) => void;
  triggerContent?: ReactNode;
  /** 선택지가 많을 때 목록 위에 검색칸을 두고 이름으로 좁힌다. */
  searchable?: boolean;
  searchPlaceholder?: string;
  /** 외부 검색을 연결하면 전달받은 options를 그대로 표시함. 조회·지연·취소는 호출부 책임임. */
  onSearchChange?: (query: string) => void;
  onOpenChange?: (open: boolean) => void;
  searchMessage?: string;
  /** 버튼에 마우스를 올리면 보이는 안내임. 비활성 사유를 알릴 때 씀. */
  title?: string;
};

function OptionLabel({ option }: { option: SelectOption }) {
  return (
    <span className="lb-select-option-label">
      {(option.iconSrc || option.desktopIconSrc) && (
        <img
          src={option.iconSrc ?? option.desktopIconSrc}
          alt=""
          className={`lb-select-option-icon${option.iconSrc ? '' : ' lb-select-option-icon--desktop'}`}
        />
      )}
      <span className="lb-select-option-text">{option.label}</span>
    </span>
  );
}

/** 검색칸에서 목록 이동·선택·닫기에 쓰는 키. 나머지 글자는 Radix 첫 글자 이동으로 넘기지 않음. */
const SEARCH_NAVIGATION_KEYS = ['Escape', 'ArrowDown', 'ArrowUp', 'Enter', 'Tab'];

/** The sole application select. RHF uses Controller; no synthetic DOM change events. */
export const Select = forwardRef<HTMLButtonElement, SelectProps>(function Select(
  {
    label,
    showLabel = false,
    showRequired = false,
    floatingLabel = false,
    value,
    onValueChange,
    options,
    placeholder,
    error,
    id,
    name,
    disabled,
    className = '',
    width,
    desktopWidth,
    desktopValueAlign = 'left',
    onBlur,
    onCloseAutoFocus,
    triggerContent,
    searchable = false,
    searchPlaceholder,
    onSearchChange,
    onOpenChange,
    searchMessage,
    title,
  },
  ref,
) {
  const generated = useId();
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const [query, setQuery] = useState('');
  // 목록이 열리면 Radix가 선택 항목에 포커스를 준 뒤 검색칸으로 옮김.
  const focusSearch = useCallback((element: HTMLInputElement | null) => {
    if (element) requestAnimationFrame(() => element.focus());
  }, []);
  const keyword = query.trim().toLocaleLowerCase('ko-KR');
  const matches = (option: SelectOption) =>
    !!onSearchChange || !keyword || option.label.toLocaleLowerCase('ko-KR').includes(keyword);
  const attachTrigger = useCallback(
    (element: HTMLButtonElement | null) => {
      if (typeof ref === 'function') ref(element);
      else if (ref) ref.current = element;
      if (element) setPortalContainer(element.closest('dialog'));
    },
    [ref],
  );
  const fieldId = id ?? generated;
  const choices = useMemo(
    () =>
      placeholder !== undefined && !options.some((option) => option.value === '')
        ? [{ value: '', label: placeholder }, ...options]
        : options,
    [options, placeholder],
  );
  // Radix reserves the empty string. Encode UI values only; form/parent values remain unchanged.
  const encode = (item: string) => `option:${item}`;
  const selected = choices.find((option) => option.value === value);
  const windowed =
    choices.length >= SELECT_WINDOW_THRESHOLD && window.matchMedia('(min-width: 601px)').matches;
  const filtered = useMemo(
    () =>
      onSearchChange || !keyword
        ? choices
        : choices.filter((option) => option.label.toLocaleLowerCase('ko-KR').includes(keyword)),
    [choices, keyword, onSearchChange],
  );
  const selectWindow = useSelectWindow({
    enabled: windowed,
    choices,
    filtered,
    selected,
    onValueChange,
  });
  const rendered = windowed
    ? selectWindow.open
      ? filtered
          .slice(selectWindow.start, selectWindow.end)
          .map((option, at) => ({ option, index: selectWindow.start + at, hidden: false }))
      : selected
        ? [{ option: selected, index: -1, hidden: false }]
        : []
    : choices.map((option, index) => ({ option, index, hidden: !matches(option) }));
  // 선택 항목은 검색·스크롤 창 밖에서도 Radix의 native 폼값 등록을 유지함.
  if (
    windowed &&
    selectWindow.open &&
    selected &&
    !rendered.some(({ option }) => option.value === selected.value)
  )
    rendered.push({ option: selected, index: -1, hidden: true });
  const selectedContent = windowed && selected ? <OptionLabel option={selected} /> : undefined;
  return (
    <div
      className={`lb-field lb-select ${width ? `lb-select-${width}` : ''} ${desktopValueAlign === 'center' ? 'lb-select--center-desktop' : ''} ${floatingLabel ? 'lb-select--floating-label' : ''} ${className}`}
      data-desktop-width={desktopWidth}
    >
      {showLabel && (
        <label
          htmlFor={fieldId}
          className="lb-field-label"
          data-required={showRequired || undefined}
          aria-hidden="true"
        >
          {label}
        </label>
      )}
      <Primitive.Root
        open={selectWindow.open}
        value={selected ? encode(value) : ''}
        disabled={disabled}
        onOpenChange={(open) => {
          selectWindow.onOpenChange(open);
          onOpenChange?.(open);
          if (!open) {
            setQuery('');
            onSearchChange?.('');
          }
        }}
        onValueChange={(encoded) => {
          const next = choices.find((option) => encode(option.value) === encoded);
          if (next && !next.disabled) onValueChange(next.value);
        }}
      >
        <Primitive.Trigger
          ref={attachTrigger}
          id={fieldId}
          className="lb-select-trigger"
          data-has-icons={choices.some((option) => option.iconSrc || option.desktopIconSrc)}
          data-filled={floatingLabel ? !!selected && value !== '' : undefined}
          title={title}
          aria-label={label}
          aria-invalid={!!error}
          aria-describedby={error ? `${fieldId}-error` : undefined}
          onBlur={onBlur}
          onKeyDown={windowed ? selectWindow.onTriggerKeyDown : undefined}
        >
          {triggerContent === undefined ? (
            floatingLabel ? (
              <span className="lb-select-floating-value">
                <Primitive.Value placeholder={placeholder ?? '선택'}>
                  {selectedContent}
                </Primitive.Value>
              </span>
            ) : (
              <Primitive.Value placeholder={placeholder ?? '선택'}>
                {selectedContent}
              </Primitive.Value>
            )
          ) : (
            <>
              {triggerContent}
              <span className="sr-only">
                <Primitive.Value placeholder={label}>{selectedContent}</Primitive.Value>
              </span>
            </>
          )}
          {floatingLabel && (
            <span className="lb-select-floating-label" aria-hidden="true">
              {label}
            </span>
          )}
          <Primitive.Icon className="lb-select-chevron">
            <Icon name="chevron" size="sm" />
          </Primitive.Icon>
        </Primitive.Trigger>
        <Primitive.Portal container={portalContainer}>
          <Primitive.Content
            className={`lb-select-content${searchable ? ' lb-select-content-searchable' : ''}${windowed ? ' lb-select-content-virtual' : ''}`}
            style={
              windowed
                ? ({ '--lb-select-option-height': `${SELECT_OPTION_HEIGHT}px` } as CSSProperties)
                : undefined
            }
            onKeyDown={windowed ? selectWindow.onContentKeyDown : undefined}
            position="popper"
            onCloseAutoFocus={onCloseAutoFocus}
            sideOffset={4}
            collisionPadding={8}
            align="start"
          >
            {searchable && (
              <div className="lb-select-search">
                <Icon name="search" size="sm" />
                <input
                  ref={focusSearch}
                  aria-label={`${label} 검색`}
                  placeholder={searchPlaceholder ?? '검색'}
                  value={query}
                  maxLength={onSearchChange ? 100 : undefined}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    onSearchChange?.(event.target.value);
                  }}
                  onKeyDown={(event) => {
                    if (!SEARCH_NAVIGATION_KEYS.includes(event.key)) event.stopPropagation();
                  }}
                />
              </div>
            )}
            {/* 검색으로 목록이 줄면 Radix 스크롤 버튼이 이전 상태로 남으므로 검색 중에는 그리지 않음. */}
            {!keyword && !windowed && (
              <Primitive.ScrollUpButton className="lb-select-scroll">
                <Icon name="chevron" size="sm" className="rotate-180" />
              </Primitive.ScrollUpButton>
            )}
            <Primitive.Viewport
              className="lb-select-viewport"
              ref={selectWindow.viewport}
              onScroll={windowed ? selectWindow.onScroll : undefined}
            >
              {searchMessage && (
                <div className="lb-select-empty" role="status">
                  {searchMessage}
                </div>
              )}
              {choices.length === 0 && <div className="lb-select-empty">선택 가능한 항목 없음</div>}
              {searchable && keyword && choices.length > 0 && !choices.some(matches) && (
                <div className="lb-select-empty">검색 결과 없음</div>
              )}
              {windowed && selectWindow.open && (
                <div
                  ref={selectWindow.listStart}
                  aria-hidden="true"
                  style={{ height: selectWindow.start * SELECT_OPTION_HEIGHT }}
                />
              )}
              {rendered.map(({ option, index, hidden }) => (
                <Primitive.Item
                  key={option.value}
                  className={`lb-select-option${hidden ? ' lb-select-option-hidden' : ''}`}
                  data-select-index={index >= 0 ? index : undefined}
                  aria-posinset={windowed && index >= 0 ? index + 1 : undefined}
                  aria-setsize={windowed && index >= 0 ? filtered.length : undefined}
                  value={encode(option.value)}
                  title={option.label}
                  disabled={option.disabled}
                  onKeyDown={windowed ? selectWindow.onItemKeyDown : undefined}
                  // 검색 중 마우스가 목록 위를 지나도 포커스를 검색칸에 남김.
                  onPointerMove={searchable ? (event) => event.preventDefault() : undefined}
                >
                  <Primitive.ItemText>
                    <OptionLabel option={option} />
                  </Primitive.ItemText>
                  <Primitive.ItemIndicator className="lb-select-check">
                    <Icon name="check" size="sm" />
                  </Primitive.ItemIndicator>
                </Primitive.Item>
              ))}
              {windowed && selectWindow.open && (
                <div
                  aria-hidden="true"
                  style={{ height: (filtered.length - selectWindow.end) * SELECT_OPTION_HEIGHT }}
                />
              )}
            </Primitive.Viewport>
            {!keyword && !windowed && (
              <Primitive.ScrollDownButton className="lb-select-scroll">
                <Icon name="chevron" size="sm" />
              </Primitive.ScrollDownButton>
            )}
          </Primitive.Content>
        </Primitive.Portal>
      </Primitive.Root>
      {name && <input type="hidden" name={name} value={value} disabled={disabled} />}
      {error && (
        <span role="alert" id={`${fieldId}-error`} className="lb-field-error">
          {error}
        </span>
      )}
    </div>
  );
});

/** 메뉴 화면의 셀러 선택에 standard 너비를 적용함. */
export const SellerSelect = forwardRef<HTMLButtonElement, Omit<SelectProps, 'width'>>(
  function SellerSelect(props, ref) {
    return <Select ref={ref} {...props} width="standard" />;
  },
);
