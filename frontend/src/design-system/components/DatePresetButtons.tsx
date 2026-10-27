import { Button } from './controls';

export type DatePreset = 'previousMonth' | 'currentMonth' | 'today';

export const datePresets: readonly { value: DatePreset; label: string }[] = [
  { value: 'previousMonth', label: '전월' },
  { value: 'currentMonth', label: '당월' },
  { value: 'today', label: '오늘' },
];

/**
 * 날짜 검색의 빠른 기간 버튼. 모든 메뉴가 전월·당월·오늘만 제공한다.
 * 기간 계산 기준(한국시간·로컬 날짜)은 화면마다 다르므로 선택값만 넘기고 계산은 호출 화면이 한다.
 */
export function DatePresetButtons({
  onSelect,
  disabled = false,
}: {
  onSelect: (preset: DatePreset) => void;
  disabled?: boolean;
}) {
  return (
    <div className="lb-date-presets" role="group" aria-label="빠른 기간 선택">
      {datePresets.map((preset) => (
        <Button key={preset.value} disabled={disabled} onClick={() => onSelect(preset.value)}>
          {preset.label}
        </Button>
      ))}
    </div>
  );
}
