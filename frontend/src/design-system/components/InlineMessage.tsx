import { createElement, type ComponentPropsWithoutRef } from 'react';

/**
 * 한 줄 상태·오류 문구임. `tone="danger"`는 `role="alert"`, 나머지는 `role="status"`로 알림.
 * 입력 옆에 둘 때는 `as="span"`과 `id`를 주고 입력의 `aria-describedby`로 연결함.
 * 다시 조회 버튼처럼 동작이 붙는 안내는 이 컴포넌트 대신 화면이 직접 구성함.
 */
export function InlineMessage({
  tone = 'danger',
  as = 'p',
  className = '',
  role,
  ...props
}: ComponentPropsWithoutRef<'p'> & {
  tone?: 'danger' | 'info' | 'success' | 'warning';
  as?: 'p' | 'span' | 'div';
}) {
  return createElement(as, {
    ...props,
    role: role ?? (tone === 'danger' ? 'alert' : 'status'),
    className: `lb-inline-message lb-inline-message--${tone} ${className}`.trim(),
  });
}
