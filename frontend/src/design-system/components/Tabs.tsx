import type { KeyboardEvent } from 'react';

export type TabItem<T extends string> = { id: T; label: string; disabledReason?: string };
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
  panelId,
  idPrefix,
  size = 'md',
}: {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  panelId: string;
  idPrefix: string;
  size?: 'md' | 'sm';
}) {
  function navigate(event: KeyboardEvent<HTMLButtonElement>, id: T) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const enabled = items.filter((item) => !item.disabledReason);
    const position = enabled.findIndex((item) => item.id === id);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? enabled.length - 1
          : (position + (event.key === 'ArrowRight' ? 1 : -1) + enabled.length) % enabled.length;
    const item = enabled[next];
    if (item) {
      onChange(item.id);
      event.currentTarget.parentElement
        ?.querySelector<HTMLButtonElement>(
          `[data-tab-index="${items.findIndex((tab) => tab.id === item.id)}"]`,
        )
        ?.focus();
    }
  }
  return (
    <div
      className={`lb-tabs${size === 'sm' ? ' lb-tabs--sm' : ''}`}
      role="tablist"
      aria-label={label}
    >
      {items.map((item, i) => (
        <button
          key={item.id}
          type="button"
          id={`${idPrefix}-${item.id}`}
          data-tab-index={i}
          role="tab"
          aria-selected={item.id === value}
          aria-controls={panelId}
          tabIndex={item.id === value ? 0 : -1}
          disabled={!!item.disabledReason}
          title={item.disabledReason}
          onClick={() => onChange(item.id)}
          onKeyDown={(event) => navigate(event, item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
