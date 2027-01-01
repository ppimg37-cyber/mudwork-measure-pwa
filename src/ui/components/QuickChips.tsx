export interface ChipOption<T> {
  label: string;
  value: T;
  active?: boolean;
}

interface QuickChipsProps<T> {
  options: ChipOption<T>[];
  onSelect: (value: T) => void;
  ariaLabel?: string;
}

export function QuickChips<T>({ options, onSelect, ariaLabel }: QuickChipsProps<T>) {
  return (
    <div className="chips-row" role="group" aria-label={ariaLabel}>
      {options.map((opt) => (
        <button
          key={opt.label}
          type="button"
          className={`chip ${opt.active ? 'active' : ''}`}
          onClick={() => onSelect(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
