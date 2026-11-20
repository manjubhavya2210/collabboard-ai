import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import StatusBadge from '../StatusBadge';

describe('StatusBadge Component', () => {
  it('renders status badges with human-readable labels and proper css classes', () => {
    const { rerender } = render(<StatusBadge type="status" value="TODO" />);
    expect(screen.getByText('To Do')).toBeInTheDocument();
    expect(screen.getByTestId('badge-status-todo')).toHaveClass('badge-status-todo');

    rerender(<StatusBadge type="status" value="IN_PROGRESS" />);
    expect(screen.getByText('In Progress')).toBeInTheDocument();
    expect(screen.getByTestId('badge-status-in-progress')).toHaveClass('badge-status-in-progress');

    rerender(<StatusBadge type="status" value="DONE" />);
    expect(screen.getByText('Done')).toBeInTheDocument();
    expect(screen.getByTestId('badge-status-done')).toHaveClass('badge-status-done');
  });

  it('renders priority badges with uppercase labels and classes', () => {
    const { rerender } = render(<StatusBadge type="priority" value="HIGH" />);
    expect(screen.getByText('HIGH')).toBeInTheDocument();
    expect(screen.getByTestId('badge-priority-high')).toHaveClass('badge-priority-high');

    rerender(<StatusBadge type="priority" value="MEDIUM" />);
    expect(screen.getByText('MEDIUM')).toBeInTheDocument();
    expect(screen.getByTestId('badge-priority-medium')).toHaveClass('badge-priority-medium');

    rerender(<StatusBadge type="priority" value="LOW" />);
    expect(screen.getByText('LOW')).toBeInTheDocument();
    expect(screen.getByTestId('badge-priority-low')).toHaveClass('badge-priority-low');
  });
});
