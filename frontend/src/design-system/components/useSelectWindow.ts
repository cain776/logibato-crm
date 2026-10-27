import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { SelectOption } from './Select';

/** 기존 한 줄 옵션 높이와 같음. 큰 목록도 화면과 주변 몇 줄만 유지함. */
export const SELECT_OPTION_HEIGHT = 32;
export const SELECT_WINDOW_THRESHOLD = 200;
const VISIBLE_ROWS = 9;
const OVERSCAN_ROWS = 6;
const TYPEAHEAD_RESET_MS = 1000; // Radix의 연속 글자 검색 간격을 유지함.

/** Radix의 포커스·선택은 재사용하며 큰 목록의 이동 위치는 전체 검색 결과에서 찾음. */
export function useSelectWindow({
  enabled,
  choices,
  filtered,
  selected,
  onValueChange,
}: {
  enabled: boolean;
  choices: readonly SelectOption[];
  filtered: readonly SelectOption[];
  selected?: SelectOption;
  onValueChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [firstVisible, setFirstVisible] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  const listStart = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<number | undefined>(undefined);
  const logicalFocus = useRef<number | undefined>(undefined);
  const typeahead = useRef({ text: '', at: 0 });
  const start = Math.max(0, Math.min(firstVisible - OVERSCAN_ROWS, filtered.length - VISIBLE_ROWS));
  const end = Math.min(filtered.length, firstVisible + VISIBLE_ROWS + OVERSCAN_ROWS);

  useLayoutEffect(() => {
    if (!enabled || !open) return;
    logicalFocus.current = undefined;
    const index = Math.max(
      0,
      filtered.findIndex((option) => option.value === selected?.value),
    );
    if (viewport.current)
      viewport.current.scrollTop =
        index * SELECT_OPTION_HEIGHT + (listStart.current?.offsetTop ?? 0);
    setFirstVisible(index);
  }, [enabled, open, filtered, selected?.value]);

  useLayoutEffect(() => {
    if (pendingFocus.current === undefined) return;
    const item = viewport.current?.querySelector<HTMLElement>(
      `[data-select-index="${pendingFocus.current}"]`,
    );
    if (item) {
      item.focus({ preventScroll: true });
      pendingFocus.current = undefined;
    }
  });

  function focusOption(index: number) {
    const element = viewport.current;
    if (!element) return;
    // 조회 안내가 목록 위에 있어도 실제 옵션 시작 위치에서 계산함.
    const top = index * SELECT_OPTION_HEIGHT + (listStart.current?.offsetTop ?? 0);
    const height = element.clientHeight || VISIBLE_ROWS * SELECT_OPTION_HEIGHT;
    if (top < element.scrollTop) element.scrollTop = top;
    else if (top + SELECT_OPTION_HEIGHT > element.scrollTop + height)
      element.scrollTop = top + SELECT_OPTION_HEIGHT - height;
    pendingFocus.current = index;
    logicalFocus.current = index;
    setFirstVisible(
      Math.max(
        0,
        Math.floor(
          (element.scrollTop - (listStart.current?.offsetTop ?? 0)) / SELECT_OPTION_HEIGHT,
        ),
      ),
    );
    // 같은 창 안의 이동은 렌더를 기다릴 필요가 없음.
    const item = element.querySelector<HTMLElement>(`[data-select-index="${index}"]`);
    if (item) {
      item.focus({ preventScroll: true });
      pendingFocus.current = undefined;
    }
  }

  function typeaheadIndex(options: readonly SelectOption[], current: number, key: string) {
    if (!options.length) return -1;
    const now = Date.now();
    const text =
      (now - typeahead.current.at < TYPEAHEAD_RESET_MS ? typeahead.current.text : '') + key;
    typeahead.current = { text, at: now };
    const query = [...text].every((letter) => letter === text[0]) ? text[0] : text;
    if (options[current]?.disabled) current = -1;
    for (
      let offset = query.length === 1 && current >= 0 ? 1 : 0;
      offset <= options.length;
      offset++
    ) {
      const index = (Math.max(current, 0) + offset) % options.length;
      const option = options[index];
      if (!option.disabled && option.label.trim().toLowerCase().startsWith(query.toLowerCase()))
        return index === current ? -1 : index;
    }
    return -1;
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>, fromTrigger = false) {
    if (!enabled || event.ctrlKey || event.altKey || event.metaKey) return;
    const target = event.target as HTMLElement;
    if (target.tagName === 'INPUT') return; // Home/End 등 검색칸의 텍스트 편집 키는 유지함.
    const options = fromTrigger ? choices : filtered;
    const current = fromTrigger
      ? options.findIndex((option) => option.value === selected?.value)
      : Number(
          target.closest<HTMLElement>('[data-select-index]')?.dataset.selectIndex ??
            logicalFocus.current ??
            -1,
        );
    let next = -1;
    if (!fromTrigger && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      const step = event.key === 'ArrowUp' || event.key === 'End' ? -1 : 1;
      next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? options.length - 1
            : current < 0
              ? step > 0
                ? 0
                : options.length - 1
              : current + step;
      while (next >= 0 && next < options.length && options[next].disabled) next += step;
      event.preventDefault();
    } else if (
      event.key.length === 1 &&
      (event.key !== ' ' ||
        (typeahead.current.text && Date.now() - typeahead.current.at < TYPEAHEAD_RESET_MS))
    ) {
      next = typeaheadIndex(options, current, event.key);
      event.preventDefault();
    } else return;
    if (next < 0 || next >= options.length) return;
    if (fromTrigger) onValueChange(options[next].value);
    else focusOption(next);
  }

  return {
    open,
    start,
    end,
    viewport,
    listStart,
    onOpenChange(next: boolean) {
      setOpen(next);
      typeahead.current = { text: '', at: 0 };
      pendingFocus.current = undefined;
      logicalFocus.current = undefined;
    },
    onItemKeyDown(event: KeyboardEvent<HTMLDivElement>) {
      // Radix보다 먼저 공백을 연속 글자 검색으로 처리하여 조기 선택을 막음.
      if (
        event.key === ' ' &&
        typeahead.current.text &&
        Date.now() - typeahead.current.at < TYPEAHEAD_RESET_MS
      )
        event.preventDefault();
    },
    onTriggerKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => onKeyDown(event, true),
    onContentKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      // 검색칸의 방향키만 전체 목록으로 이동시킴. 입력 자체의 Home/End는 건드리지 않음.
      if (
        (event.target as HTMLElement).tagName === 'INPUT' &&
        ['ArrowDown', 'ArrowUp'].includes(event.key)
      ) {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        let next = step > 0 ? 0 : filtered.length - 1;
        while (next >= 0 && next < filtered.length && filtered[next].disabled) next += step;
        if (next >= 0 && next < filtered.length) focusOption(next);
      } else onKeyDown(event);
    },
    onScroll() {
      const element = viewport.current;
      if (!enabled || !element) return;
      const first = Math.max(
        0,
        Math.floor(
          (element.scrollTop - (listStart.current?.offsetTop ?? 0)) / SELECT_OPTION_HEIGHT,
        ),
      );
      const focused = document.activeElement as HTMLElement | null;
      const index = focused?.dataset.selectIndex;
      if (index !== undefined && element.contains(focused)) {
        logicalFocus.current = Number(index);
        if (
          Number(index) < first - OVERSCAN_ROWS ||
          Number(index) >= first + VISIBLE_ROWS + OVERSCAN_ROWS
        )
          element.closest<HTMLElement>('[role="listbox"]')?.focus({ preventScroll: true });
      }
      setFirstVisible(first);
    },
  };
}
