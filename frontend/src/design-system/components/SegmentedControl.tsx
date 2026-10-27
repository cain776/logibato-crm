import { Button } from './controls';
import './segmented-control.css';

/** 한 값을 고르는 작은 버튼 묶음임. 선택 상태와 비활성은 공통 Button으로 표시함. */
export function SegmentedControl({
  label,
  value,
  options,
  onValueChange,
  disabled = false,
  showLabel = false,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string; disabled?: boolean }[];
  onValueChange: (value: string) => void;
  disabled?: boolean;
  showLabel?: boolean;
}) {
  return (
    <div className="lb-segmented-field">
      {showLabel && (
        <span className="lb-field-label" aria-hidden="true">
          {label}
        </span>
      )}
      <div className="lb-segmented" role="group" aria-label={label}>
        {options.map((option) => (
          <Button
            key={option.value}
            size="sm"
            variant={option.value === value ? 'primary' : 'ghost'}
            aria-pressed={option.value === value}
            disabled={disabled || option.disabled}
            onClick={() => onValueChange(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
