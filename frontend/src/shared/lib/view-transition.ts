import { flushSync } from 'react-dom';
import { prefersReducedMotion } from './media';

/**
 * 화면이 통째로 바뀌는 상태 변경을 브라우저 View Transition(이전 화면 → 새 화면 크로스페이드)으로 감쌈.
 * 지원하지 않는 브라우저이거나 동작 줄이기 설정이면 바로 바꿈. 라우터 이동은 navigate의 viewTransition 옵션이 같은 일을 함.
 */
export function transitionView(update: () => void) {
  if (typeof document.startViewTransition !== 'function' || prefersReducedMotion()) {
    update();
    return;
  }
  document.startViewTransition(() => flushSync(update));
}
