import type { SVGProps } from 'react';

const paths = {
  calendar: ['M3 5h18v16H3z', 'M3 10h18M7 3v4M17 3v4'],
  clock: ['M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z', 'M12 7v5l3 2'],
  store: ['m4 9 1-5h14l1 5', 'M4 9v11h16V9', 'M4 9a4 4 0 0 0 8 0 4 4 0 0 0 8 0', 'M10 20v-6h4v6'],
  eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z', 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'],
  eyeOff: [
    'M3 3l18 18',
    'M10.6 5.1A12 12 0 0 1 12 5c6.5 0 10 7 10 7a20 20 0 0 1-3 3.8',
    'M6.2 6.2A20 20 0 0 0 2 12s3.5 7 10 7a12 12 0 0 0 5.8-1.8',
    'M10 10a3 3 0 0 0 4 4',
  ],
  globe: [
    'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    'M3 12h18',
    'M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z',
  ],
  panel: ['M3 3h18v18H3z', 'M9 3v18'],
  menu: ['M4 6h16M4 12h16M4 18h16'],
  chevron: ['m6 9 6 6 6-6'],
  check: ['m5 12 4 4L19 6'],
  plus: ['M12 5v14M5 12h14'],
  left: ['m15 18-6-6 6-6'],
  right: ['m9 18 6-6-6-6'],
  return: ['m8 3-5 5 5 5', 'M3 8h11a7 7 0 0 1 0 14h-3'],
  search: ['M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z', 'm21 21-4.3-4.3'],
  list: ['M8 6h13M8 12h13M8 18h13', 'M3 6h.01M3 12h.01M3 18h.01'],
  close: ['m6 6 12 12M6 18 18 6'],
  trash: ['M3 6h18', 'M9 6V3h6v3', 'M5 6l1 15h12l1-15', 'M10 10v7M14 10v7'],
  home: ['M3 3h7v9H3z', 'M14 3h7v5h-7z', 'M14 12h7v9h-7z', 'M3 16h7v5H3z'],
  cart: ['M3 3h2l3 12h11l2-8H6', 'M9 21h.01M19 21h.01'],
  box: ['m3 7 9-5 9 5v10l-9 5-9-5Z', 'm3 7 9 5 9-5M12 12v10'],
  truck: [
    'M2 6h12v12H2z',
    'M14 10h4l4 4v4h-8',
    'M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
    'M18 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  ],
  archive: ['M3 3h18v5H3z', 'M5 8v13h14V8M10 12h4'],
  center: ['M3 21h18M5 21V7l8-4v18M19 21V11l-6-4'],
  settings: ['M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M10 15v6'],
  gear: [
    'M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1Z',
    'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  ],
  book: ['M12 7v14M3 3h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5v15h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3H3Z'],
  help: [
    'M9.1 9a3 3 0 1 1 4.8 2.4c-1.2.8-1.9 1.3-1.9 2.6',
    'M12 18h.01',
    'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  ],
  info: ['M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z', 'M12 11v6', 'M12 7h.01'],
  questionMark: ['M7.5 7.5a4.5 4.5 0 1 1 7.2 3.6C13 12.2 12 13 12 15', 'M12 19h.01'],
  fullscreen: ['M8 3H3v5M16 3h5v5M21 16v5h-5M8 21H3v-5'],
  fullscreenExit: ['M3 8h5V3M21 8h-5V3M16 21v-5h5M8 21v-5H3'],
  more: ['M5 12h.01M12 12h.01M19 12h.01'],
  download: ['M12 3v12m-5-5 5 5 5-5', 'M5 17v4h14v-4'],
  print: ['M6 9V3h12v6', 'M6 17H3V9h18v8h-3', 'M6 14h12v7H6z', 'M17 12h.01'],
  upload: ['M12 16V4m-5 5 5-5 5 5', 'M4 17v4h16v-4'],
  shield: ['M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z'],
  star: ['m12 3.6 2.6 5.3 5.9.9-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L4.5 9.8l5.9-.9Z'],
} as const;

export type IconName = keyof typeof paths;
/**
 * 아이콘 크기 사다리임. sm 14px는 28px 작은 버튼·입력칸 안·표 도구 줄·사이드바 보조 아이콘,
 * md 16px(기본)는 36px 버튼·메뉴 그룹·팝업 닫기, lg 20px는 40px 원형 배지 안, xl 24px는 안내 타일·배너 같은 큰 자리임.
 */
export type IconSize = 'sm' | 'md' | 'lg' | 'xl';
const iconSizePx: Record<IconSize, number> = { sm: 14, md: 16, lg: 20, xl: 24 };
export function Icon({
  name,
  size = 'md',
  ...props
}: SVGProps<SVGSVGElement> & {
  name: IconName;
  // TODO: 숫자는 배송요율 화면(다른 개발자 작업 중, 2026-09-15)이 정리되면 없앰. 새 코드는 이름만 씀.
  size?: IconSize | number;
}) {
  const px = typeof size === 'number' ? size : iconSizePx[size];
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {paths[name].map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
