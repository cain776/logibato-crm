import { useEffect, type RefObject } from 'react';
import { scrollBehavior } from '../lib/media';

/**
 * 펼친 카드([data-open="true"])가 목록 맨 위에 오도록 미끄러지듯 옮김. 동작 줄이기 설정이면 바로 옮김.
 * 펼침 틀(Expand)의 높이 전환이 끝난 뒤 한 번 더 맞춤. 목록 끝 카드는 높이가 다 늘기 전에는 끝까지 올라가지 못함.
 */
export function useRevealOpenCard(
  list: RefObject<HTMLElement | null>,
  openId: string | undefined,
  loading: boolean,
) {
  useEffect(() => {
    const element = list.current;
    if (!openId || !element) return;
    const reveal = () =>
      element
        .querySelector<HTMLElement>('[data-open="true"]')
        ?.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
    reveal();
    const onEnd = (event: TransitionEvent) => {
      if (event.propertyName === 'grid-template-rows') reveal();
    };
    element.addEventListener('transitionend', onEnd);
    return () => element.removeEventListener('transitionend', onEnd);
  }, [list, openId, loading]);
}
