import { useEffect, useState } from 'react';

/** 공통 셸과 같은 휴대폰 분기점(600px 이하)임. */
const mobileQuery = '(max-width: 600px)';

/** 휴대폰 폭이면 true임. 화면 폭이 바뀌면 다시 그림. */
export function useMobile() {
  const [mobile, setMobile] = useState(() => window.matchMedia(mobileQuery).matches);
  useEffect(() => {
    const media = window.matchMedia(mobileQuery);
    const update = () => setMobile(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return mobile;
}

/** 시스템 '동작 줄이기' 설정이면 true임. 화면 전환 애니메이션을 걸지 않을 때 봄. */
export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** 스크롤 이동 방식임. 동작 줄이기 설정이면 바로 옮기고, 아니면 미끄러지듯 옮김. */
export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}

/** 라우터 이동에 View Transition(크로스페이드)을 걸지 정함. 휴대폰이고 동작 줄이기 설정이 아닐 때만 켬. */
export function wantsViewTransition() {
  return window.matchMedia(mobileQuery).matches && !prefersReducedMotion();
}
