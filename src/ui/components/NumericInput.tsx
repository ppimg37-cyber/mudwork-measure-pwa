import { useEffect, useId, useState } from 'react';
import type { Unit } from '../../domain/types';

interface NumericInputProps {
  label?: string;
  value: number | undefined;
  onChange: (value: number) => void;
  unitLabel?: string;
  placeholder?: string;
  allowEmpty?: boolean;
  onChangeOptional?: (value: number | undefined) => void;
  min?: number;
}

export function NumericInput({
  label,
  value,
  onChange,
  unitLabel,
  placeholder = '0',
  allowEmpty = false,
  onChangeOptional,
}: NumericInputProps) {
  const id = useId();
  const [text, setText] = useState<string>(() =>
    value === undefined || Number.isNaN(value) ? '' : String(Number(value.toFixed(4))),
  );
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (focused) return;
    if (value === undefined || Number.isNaN(value)) {
      setText('');
    } else {
      setText(String(Number(value.toFixed(4))));
    }
  }, [value, focused]);

  const handleChange = (raw: string) => {
    // Allow digits, one decimal point, empty string
    const cleaned = raw.replace(/[^0-9.]/g, '');
    setText(cleaned);
    if (cleaned === '') {
      if (allowEmpty && onChangeOptional) {
        onChangeOptional(undefined);
      } else {
        onChange(0);
      }
      return;
    }
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed) && parsed >= 0) {
      if (allowEmpty && onChangeOptional) {
        onChangeOptional(parsed);
      } else {
        onChange(parsed);
      }
    }
  };

  return (
    <div className="field">
      {label && <label htmlFor={id}>{label}</label>}
      <div className="input-with-unit">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={text}
          placeholder={placeholder}
          onFocus={(e) => {
            setFocused(true);
            e.currentTarget.select();
          }}
          onBlur={() => {
            setFocused(false);
            if (text === '' && !allowEmpty) {
              setText('0');
            }
          }}
          onChange={(e) => handleChange(e.target.value)}
        />
        {unitLabel && <span className="input-unit-tag">{unitLabel}</span>}
      </div>
    </div>
  );
}

interface LengthInputProps {
  label?: string;
  meters: number;
  unit: Unit;
  onChangeMeters: (meters: number) => void;
  placeholder?: string;
}

/**
 * Displays and edits internal meter lengths in either cm (default) or m.
 */
export function LengthInput({
  label,
  meters,
  unit,
  onChangeMeters,
  placeholder,
}: LengthInputProps) {
  const displayValue = unit === 'cm' ? Number((meters * 100).toFixed(2)) : Number(meters.toFixed(3));
  return (
    <NumericInput
      label={label}
      value={displayValue}
      unitLabel={unit}
      placeholder={placeholder}
      onChange={(val) => {
        onChangeMeters(unit === 'cm' ? val / 100 : val);
      }}
    />
  );
}
