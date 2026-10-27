/**
 * CSS 변수를 읽지 못하는 Glide Canvas 표와 외부 위젯 설정용 토큰 사본임.
 * 키는 base.css·tokens.css의 변수 이름(-- 제외)이고 값은 원문과 같아야 함.
 * tests/css-tokens.test.ts가 원문 CSS와 값이 어긋나면 실패시킴.
 */
export const cssTokens = {
  'lb-font-size-body': '13px',
  'lb-font-size-caption': '12px',
  'lb-font-weight-regular': '450',
  'lb-font-weight-semibold': '600',
  'lb-color-text-strong': '#18181b',
  'lb-color-text': '#27272a',
  'lb-color-text-secondary': '#52525b',
  'lb-color-text-muted': '#62626c',
  'lb-color-text-disabled': '#a1a1aa',
  'lb-color-text-on-accent': '#ffffff',
  'lb-color-bg': '#ffffff',
  'lb-color-bg-subtle': '#fafafa',
  'lb-color-bg-hover': '#f4f4f5',
  'lb-color-bg-card-header': '#f3f8f7',
  'lb-color-border': '#e4e4e7',
  'lb-color-border-subtle': '#f0f0f2',
  'lb-color-primary': '#0f5c5a',
  'lb-color-primary-soft': '#e8f2f1',
  'lb-color-danger': '#b91c1c',
  'lb-color-danger-bg': '#fef2f2',
  'lb-color-success': '#15803d',
  'lb-color-success-bg': '#f0fdf4',
  'lb-color-info': '#1d4ed8',
  'lb-color-info-bg': '#eff6ff',
  'lb-color-warning': '#b45309',
  'lb-color-warning-bg': '#fffbeb',
} as const;
