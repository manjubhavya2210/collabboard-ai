import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import StickyNote from '../StickyNote';

describe('StickyNote Component', () => {
  const mockNote = {
    id: 'note-1',
    x: 50,
    y: 100,
    width: 200,
    height: 200,
    text: 'Meeting notes',
    color: '#fef08a'
  };

  it('renders note content and background color', () => {
    render(<StickyNote note={mockNote} onUpdate={vi.fn()} onDelete={vi.fn()} />);

    const textarea = screen.getByRole('textbox', { name: /sticky note content/i });
    expect(textarea).toHaveValue('Meeting notes');

    const noteEl = screen.getByTestId('sticky-note-note-1');
    expect(noteEl).toHaveStyle({ left: '50px', top: '100px' });
  });

  it('triggers onUpdate when editing note text', () => {
    const handleUpdate = vi.fn();
    render(<StickyNote note={mockNote} onUpdate={handleUpdate} onDelete={vi.fn()} />);

    const textarea = screen.getByRole('textbox', { name: /sticky note content/i });
    fireEvent.change(textarea, { target: { value: 'Updated task list' } });

    expect(handleUpdate).toHaveBeenCalledWith('note-1', { text: 'Updated task list' });
  });

  it('triggers onUpdate when clicking a color swatch', () => {
    const handleUpdate = vi.fn();
    render(<StickyNote note={mockNote} onUpdate={handleUpdate} onDelete={vi.fn()} />);

    const pinkColorBtn = screen.getByRole('button', { name: /set note color to pink/i });
    fireEvent.click(pinkColorBtn);

    expect(handleUpdate).toHaveBeenCalledWith('note-1', { color: '#fbcfe8' });
  });

  it('triggers onDelete when clicking the delete button', () => {
    const handleDelete = vi.fn();
    render(<StickyNote note={mockNote} onUpdate={vi.fn()} onDelete={handleDelete} />);

    const deleteBtn = screen.getByRole('button', { name: /delete sticky note/i });
    fireEvent.click(deleteBtn);

    expect(handleDelete).toHaveBeenCalledWith('note-1');
  });
});
