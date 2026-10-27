import { DateTimePicker, TextInput } from '../../design-system';
import { today } from '../lib/files';

/**
 * 검색 조건의 날짜 칸임. 관리자 이력·Summary 검색과 같이 데스크톱은 연도까지 다 보이는 날짜 선택(YYYY. MM. DD)을,
 * 모바일은 앞 라벨이 붙은 브라우저 날짜 입력을 씀. 값은 둘 다 YYYY-MM-DD임.
 */
export function FilterDate({
  label,
  leadingLabel,
  value,
  onValueChange,
}: {
  label: string;
  leadingLabel: string;
  value: string;
  onValueChange: (value: string) => void;
}) {
  return window.matchMedia('(min-width: 601px)').matches ? (
    <DateTimePicker
      mode="date"
      label={label}
      showLabel={false}
      placeholder={`${leadingLabel} 선택`}
      value={value}
      today={today()}
      onValueChange={onValueChange}
    />
  ) : (
    <TextInput
      label={label}
      leadingLabel={leadingLabel}
      type="date"
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
    />
  );
}
