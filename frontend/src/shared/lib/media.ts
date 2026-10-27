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
