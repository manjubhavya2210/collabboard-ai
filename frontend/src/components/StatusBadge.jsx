import React from 'react';

/**
 * Reusable Status & Priority Badge
 */
export default function StatusBadge({ type = 'status', value = 'TODO' }) {
  const normalizedValue = String(value || '').toUpperCase();

  const getLabel = () => {
    switch (normalizedValue) {
      case 'IN_PROGRESS':
        return 'In Progress';
      case 'TODO':
        return 'To Do';
      case 'DONE':
        return 'Done';
      default:
        return normalizedValue;
    }
  };

  const normalizedKey = normalizedValue.toLowerCase().replace('_', '-');
  const cssClass = `badge badge-${type} badge-${type}-${normalizedKey}`;

  return (
    <span className={cssClass} data-testid={`badge-${type}-${normalizedKey}`}>
      {getLabel()}
    </span>
  );
}
