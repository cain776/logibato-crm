import { useId, type ComponentPropsWithRef } from 'react';
import './text-area.css';

/**
 * 여러 줄 입력임. 공통 디자인 시스템에 같은 부품이 없어 CRM에서만 사용함.
 * 항목명·필수 표시·오류 문구는 공통 TextInput과 같은 클래스를 사용함.
 */
export function TextArea({
  label,
  showLabel = true,
  showRequired = false,
  error,
  className = '',
  rows = 3,
  ...props
}: ComponentPropsWithRef<'textarea'> & {
  label: string;
  showLabel?: boolean;
  showRequired?: boolean;
  error?: string;
}) {
  const id = useId();
  return (
    <div className={`lb-field crm-text-area ${className}`}>
      {showLabel && (
        <label htmlFor={id} className="lb-field-label" data-required={showRequired || undefined}>
          {label}
        </label>
      )}
      <textarea
        {...props}
        id={id}
        rows={rows}
        aria-label={label}
        aria-invalid={error ? true : undefined}
      />
      {error && (
        <span role="alert" className="lb-field-error">
          {error}
        </span>
      )}
    </div>
  );
}
