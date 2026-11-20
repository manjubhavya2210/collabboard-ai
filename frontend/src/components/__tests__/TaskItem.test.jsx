import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TaskItem from '../TaskItem';

describe('TaskItem Component', () => {
  const mockTask = {
    id: 42,
    title: 'Deploy to staging',
    status: 'IN_PROGRESS',
    priority: 'HIGH'
  };

  it('renders task title, priority, and status', () => {
    render(<TaskItem task={mockTask} onUpdate={vi.fn()} onDelete={vi.fn()} />);

    expect(screen.getByText('Deploy to staging')).toBeInTheDocument();
    expect(screen.getAllByText('In Progress').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('HIGH')).toBeInTheDocument();
  });

  it('triggers onUpdate when selecting a different status', () => {
    const handleUpdate = vi.fn();
    render(<TaskItem task={mockTask} onUpdate={handleUpdate} onDelete={vi.fn()} />);

    const statusSelect = screen.getByLabelText(/change status/i);
    fireEvent.change(statusSelect, { target: { value: 'DONE' } });

    expect(handleUpdate).toHaveBeenCalledWith(42, { status: 'DONE' });
  });

  it('triggers onUpdate when selecting a different priority', () => {
    const handleUpdate = vi.fn();
    render(<TaskItem task={mockTask} onUpdate={handleUpdate} onDelete={vi.fn()} />);

    const prioritySelect = screen.getByLabelText(/change priority/i);
    fireEvent.change(prioritySelect, { target: { value: 'LOW' } });

    expect(handleUpdate).toHaveBeenCalledWith(42, { priority: 'LOW' });
  });

  it('triggers onDelete when clicking delete button', () => {
    const handleDelete = vi.fn();
    render(<TaskItem task={mockTask} onUpdate={vi.fn()} onDelete={handleDelete} />);

    const deleteBtn = screen.getByRole('button', { name: /delete task/i });
    fireEvent.click(deleteBtn);

    expect(handleDelete).toHaveBeenCalledWith(42);
  });
});
