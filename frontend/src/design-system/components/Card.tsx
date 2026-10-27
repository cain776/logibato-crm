import { createElement, type ComponentPropsWithRef } from 'react';

/**
 * 공통 카드 면임. `.lb-card`의 테두리·모서리·그림자를 그리며 제목은 `CardHeader`로 둠.
 * 화면은 `className`으로 배치(높이·flex·grid)만 더하고 카드 모양을 다시 정하지 않음.
 */
export function Card({
  as = 'section',
  layout,
  sectionTone,
  className = '',
  ...props
}: ComponentPropsWithRef<'section'> & {
  as?: 'section' | 'div' | 'article' | 'aside';
  /** 데스크톱에서 form은 좌측 제목 열, section은 외곽 없는 상단 제목·구분선을 사용함. */
  layout?: 'form' | 'section';
  /** section 배치의 데스크톱 제목·본문을 옅은 회색 면으로 구분함. */
  sectionTone?: 'subtle';
}) {
  return createElement(as, {
    ...props,
    'data-layout': layout,
    'data-section-tone': sectionTone,
    className: `lb-card ${className}`.trim(),
  });
}
