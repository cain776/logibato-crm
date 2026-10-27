import { useImperativeHandle, useLayoutEffect, useRef, type ComponentProps } from 'react';
import { TextInput } from './controls';

/** 부동소수점 변환 없이 정수부에만 쉼표를 넣어 입력 중 소수점·끝자리 0을 보존함. */
export function formatNumberText(value: string) {
  if (!/^[+-]?\d*(?:\.\d*)?$/.test(value)) return value;
  const [integer, fraction] = value.split('.');
  return (
    integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction === undefined ? '' : `.${fraction}`)
  );
}

type NumberInputProps = Omit<
  ComponentProps<typeof TextInput>,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max' | 'step'
> & {
  value: string;
  onValueChange: (value: string) => void;
  min?: number;
  max?: number;
};

function setNumberValidity(input: HTMLInputElement, raw: string, min?: number, max?: number) {
  const number = Number(raw);
  let message = '';
  if (
    raw &&
    (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw) || !Number.isFinite(number))
  )
    message = '숫자를 입력하세요.';
  else if (raw && min !== undefined && number < min)
    message = `${formatNumberText(String(min))} 이상 입력하세요.`;
  else if (raw && max !== undefined && number > max)
    message = `${formatNumberText(String(max))} 이하로 입력하세요.`;
  input.setCustomValidity(message);
}

/** 표시에는 쉼표를 쓰고 호출부에는 쉼표 없는 숫자 문자열을 전달함. */
export function NumberInput({
  value,
  onValueChange,
  min,
  max,
  onBlur,
  ref,
  ...props
}: NumberInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => inputRef.current!, []);
  const desktop = window.matchMedia('(min-width: 601px)').matches;
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    if (desktop) setNumberValidity(input, value, min, max);
    else input.setCustomValidity('');
  }, [value, min, max, desktop]);
  const pendingCaret = useRef<{ input: HTMLInputElement; position: number } | undefined>(undefined);
  useLayoutEffect(() => {
    const pending = pendingCaret.current;
    if (pending && document.activeElement === pending.input)
      pending.input.setSelectionRange(pending.position, pending.position);
    pendingCaret.current = undefined;
  }, [value]);
  // 모바일 작업 보류 기준에 따라 기존 숫자 입력과 키보드 동작을 보존함.
  if (!desktop)
    return (
      <TextInput
        {...props}
        ref={inputRef}
        type="number"
        step="any"
        min={min}
        max={max}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        onBlur={onBlur}
      />
    );
  return (
    <TextInput
      {...props}
      ref={inputRef}
      type="text"
      inputMode="decimal"
      value={formatNumberText(value)}
      onChange={(event) => {
        const input = event.currentTarget;
        const raw = input.value.replaceAll(',', '');
        // 숫자를 조용히 바꾸지 않으며 부호·소수점·지수 입력 중간 상태를 허용함.
        if (!/^[+-]?\d*(?:\.\d*)?(?:[eE][+-]?\d*)?$/.test(raw)) return;
        const beforeCaret = input.value
          .slice(0, input.selectionStart ?? input.value.length)
          .replaceAll(',', '').length;
        const formatted = formatNumberText(raw);
        let caret = 0;
        let remaining = beforeCaret;
        while (caret < formatted.length && remaining > 0) {
          if (formatted[caret] !== ',') remaining--;
          caret++;
        }
        if (
          raw === value &&
          (event.nativeEvent as InputEvent).inputType === 'deleteContentForward' &&
          formatted[caret] === ','
        )
          caret++;
        setNumberValidity(input, raw, min, max);
        if (raw === value) {
          input.value = formatted;
          input.setSelectionRange(caret, caret);
        } else pendingCaret.current = { input, position: caret };
        onValueChange(raw);
      }}
      onBlur={(event) => {
        setNumberValidity(event.currentTarget, value, min, max);
        onBlur?.(event);
      }}
    />
  );
}
