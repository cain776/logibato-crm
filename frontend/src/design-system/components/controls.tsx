import { useId, type ComponentPropsWithRef, type ReactNode } from 'react';

/**
 * 공통 버튼임. 높이·여백·글자는 `variant`·`size`로 고르고 화면 CSS에서 다시 정하지 않음.
 * 아이콘만 있는 버튼은 `className="lb-icon-button"`, 여러 줄 문구는 `lb-button--wrap`을 더함.
 */
export function Button({
  variant = 'default',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: ComponentPropsWithRef<'button'> & {
  /** add는 파란 글자의 "추가", danger는 붉은 글자의 "삭제", link는 문장 속 링크 모양 버튼에 씀. 기호(+·−)는 쓰지 않음. */
  variant?: 'default' | 'primary' | 'danger' | 'ghost' | 'add' | 'link';
  /** md는 `--lb-control-height`(36px), sm은 입력칸 안·표 안의 `--lb-control-height-sm`(28px)임. */
  size?: 'md' | 'sm';
}) {
  return (
    <button
      {...props}
      type={type}
      className={`lb-button lb-button--${variant}${size === 'sm' ? ' lb-button--sm' : ''} ${className}`}
    />
  );
}

/**
 * 공통 텍스트 입력임.
 *
 * `error`를 주면 입력에 `aria-invalid`와 문구를 연결하고 문구를 `role="alert"`로 알림.
 * 화면마다 오류 표시를 따로 만들지 않고 이 prop을 사용함. 기준은 `frontend/AGENTS.md`의
 * `폼 상태 관리 기준`임. 클라이언트 검증은 제출 전 안내이고 최종 판정은 서버임.
 */
export function TextInput({
  label,
  leadingLabel,
  showLabel = false,
  showRequired = false,
  error,
  className = '',
  id,
  ...props
}: ComponentPropsWithRef<'input'> & {
  label: string;
  leadingLabel?: string;
  /** 데스크톱에서 항목명을 입력 위에 표시하며, 기존 leadingLabel은 모바일에 남김. */
  showLabel?: boolean;
  /** 데스크톱 상단 항목명 옆에 필수 표시만 추가함. 검증은 required·호출부가 담당함. */
  showRequired?: boolean;
  error?: string;
}) {
  const fieldId = useId();
  const inputId = id ?? fieldId;
  const errorId = `${inputId}-error`;
  // 오류 문구는 label 바깥에 둠. label이 감싸면 문구가 입력의 접근성 이름에 합쳐져
  // "회사명"이 "회사명 회사명을 입력해 주세요."로 읽힘.
  const field = (
    <input
      {...props}
      id={inputId}
      aria-label={label}
      aria-invalid={error ? true : props['aria-invalid']}
      aria-describedby={
        [error ? errorId : undefined, props['aria-describedby']].filter(Boolean).join(' ') ||
        undefined
      }
    />
  );
  const classes = `lb-field ${leadingLabel ? 'lb-field--inline-label' : ''} ${className}${showLabel ? ' lb-field--labeled' : ''}`;
  // 오류 유무와 관계없이 바깥 요소를 같은 div로 둠. 오류가 생길 때 label↔div로 바뀌면 React가 input을
  // 새로 만들어 입력 중 포커스와 스캐너 연속 입력이 끊김. 앞 라벨은 htmlFor로 눌러도 입력에 포커스함.
  return (
    <div className={classes}>
      {showLabel && (
        <label
          htmlFor={inputId}
          className="lb-field-label"
          data-required={showRequired || undefined}
          aria-hidden="true"
        >
          {label}
        </label>
      )}
      {leadingLabel && (
        <label htmlFor={inputId} className="lb-input-label" aria-hidden="true">
          {leadingLabel}
        </label>
      )}
      {field}
      {error && (
        <span role="alert" id={errorId} className="lb-field-error">
          {error}
        </span>
      )}
    </div>
  );
}

export function StatusBadge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'success' | 'danger' | 'info' | 'warning';
}) {
  return <span className={`lb-badge lb-badge--${tone}`}>{children}</span>;
}

export function EmptyState({
  title = '데이터가 없습니다.',
  description,
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="lb-empty">
      <strong>{title}</strong>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}
