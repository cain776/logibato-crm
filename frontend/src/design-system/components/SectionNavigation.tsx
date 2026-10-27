import { useLayoutEffect, useRef } from 'react';
import './section-navigation.css';

/** 상세 팝업의 제목으로 이동함. 마지막 구역도 본문 상단에 놓도록 이동 여백을 관리함. */
export function SectionNavigation({
  idPrefix,
  sections,
  label,
  className = '',
  desktopOnly = false,
}: {
  idPrefix: string;
  sections: readonly string[];
  label: string;
  className?: string;
  desktopOnly?: boolean;
}) {
  const navigation = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const layout = navigation.current?.closest<HTMLElement>('[data-section-layout]');
    const body = layout?.closest('.lb-modal-body');
    if (!layout || !body) return;
    // 목차 이동으로 생긴 여백은 위로 스크롤한 만큼 회수함. 현재 화면은 튀지 않게 유지함.
    const trimSpace = () => {
      const space = parseFloat(layout.style.getPropertyValue('--lb-section-scroll-space')) || 0;
      if (!space) return;
      const naturalEnd = body.scrollHeight - body.clientHeight - space;
      const remaining = Math.max(0, Math.ceil(body.scrollTop - naturalEnd));
      if (remaining < space)
        layout.style.setProperty('--lb-section-scroll-space', `${remaining}px`);
    };
    body.addEventListener('scroll', trimSpace, { passive: true });
    return () => {
      body.removeEventListener('scroll', trimSpace);
      layout.style.removeProperty('--lb-section-scroll-space');
    };
  }, []);
  return (
    <nav
      ref={navigation}
      className={`lb-section-navigation ${className}`.trim()}
      aria-label={label}
      data-desktop-only={desktopOnly || undefined}
    >
      <strong>목차</strong>
      {sections.map((title, index) => (
        <button
          key={title}
          type="button"
          aria-controls={`${idPrefix}-section-${index}`}
          onClick={() => {
            const heading = document.getElementById(`${idPrefix}-section-${index}`);
            if (!heading) return;
            heading.focus({ preventScroll: true });
            const body = heading.closest('.lb-modal-body');
            if (!body) {
              heading.scrollIntoView({ block: 'start', behavior: 'instant' });
              return;
            }
            const desktop = window.matchMedia('(min-width: 601px)').matches;
            const inset = desktop ? parseFloat(getComputedStyle(body).paddingTop) : 8;
            const top =
              body.scrollTop +
              heading.getBoundingClientRect().top -
              body.getBoundingClientRect().top -
              inset;
            const layout = navigation.current?.closest<HTMLElement>('[data-section-layout]');
            if (desktop && layout) {
              const space =
                parseFloat(layout.style.getPropertyValue('--lb-section-scroll-space')) || 0;
              const naturalEnd = body.scrollHeight - body.clientHeight - space;
              const required = Math.max(0, Math.ceil(top - naturalEnd));
              layout.style.setProperty('--lb-section-scroll-space', `${required}px`);
            }
            body.scrollTo({ top, behavior: 'instant' });
          }}
        >
          {title}
        </button>
      ))}
    </nav>
  );
}
