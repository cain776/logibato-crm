import './toggle.css';

/** 달력 툴바의 가벼운 선택 묶음임(디자인 'CRM 개편'). 고른 칸은 연한 초록 알약임. 대시보드·실적·예측도 씀. */
export function Toggle({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="crm-toggle" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
