import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Toolbar from '../Toolbar';

describe('Toolbar Component', () => {
  it('renders all tool buttons and controls', () => {
    render(<Toolbar activeTool="pen" />);

    expect(screen.getByRole('button', { name: /pen tool/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /line tool/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /rectangle tool/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ellipse tool/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /eraser tool/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add sticky note/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /export as png/i })).toBeInTheDocument();
  });

  it('calls onSelectTool when clicking a tool button', () => {
    const handleSelect = vi.fn();
    render(<Toolbar activeTool="pen" onSelectTool={handleSelect} />);

    const rectBtn = screen.getByRole('button', { name: /rectangle tool/i });
    fireEvent.click(rectBtn);

    expect(handleSelect).toHaveBeenCalledWith('rectangle');
  });

  it('disables undo and redo buttons when canUndo and canRedo are false', () => {
    render(<Toolbar canUndo={false} canRedo={false} />);

    expect(screen.getByRole('button', { name: /^undo$/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^redo$/i })).toBeDisabled();
  });

  it('triggers onUndo, onRedo, and onClear when buttons are clicked', () => {
    const handleUndo = vi.fn();
    const handleRedo = vi.fn();
    const handleClear = vi.fn();

    render(
      <Toolbar
        canUndo={true}
        canRedo={true}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onClear={handleClear}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /^undo$/i }));
    expect(handleUndo).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /^redo$/i }));
    expect(handleRedo).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /clear canvas/i }));
    expect(handleClear).toHaveBeenCalledTimes(1);
  });

  it('disables editing tools when readOnly is true while keeping export and tasks enabled', () => {
    render(<Toolbar readOnly={true} canUndo={true} canRedo={true} />);

    expect(screen.getByRole('button', { name: /pen tool/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /line tool/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /rectangle tool/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /ellipse tool/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /eraser tool/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^undo$/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^redo$/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /add sticky note/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /clear canvas/i })).toBeDisabled();

    expect(screen.getByRole('button', { name: /export as png/i })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: /toggle tasks/i })).not.toBeDisabled();
  });
});
