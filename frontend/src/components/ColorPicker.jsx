import React from 'react';

const PRESET_COLORS = [
  '#000000', // Black
  '#ef4444', // Red
  '#f97316', // Orange
  '#eab308', // Yellow
  '#10b981', // Green
  '#3b82f6', // Blue
  '#8b5cf6'  // Purple
];

export default function ColorPicker({ color = '#000000', onChange, disabled = false }) {
  return (
    <div className={`color-picker-container ${disabled ? 'disabled' : ''}`} data-testid="color-picker">
      <div className="color-swatches">
        {PRESET_COLORS.map((preset) => (
          <button
            key={preset}
            type="button"
            className={`color-swatch ${color === preset ? 'selected' : ''}`}
            style={{ backgroundColor: preset }}
            onClick={() => !disabled && onChange(preset)}
            disabled={disabled}
            aria-label={`Select color ${preset}`}
          />
        ))}
      </div>
      <label className="color-input-wrapper" title="Custom Color">
        <input
          type="color"
          className="color-native-input"
          value={color}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          aria-label="Custom color picker"
        />
      </label>
    </div>
  );
}
