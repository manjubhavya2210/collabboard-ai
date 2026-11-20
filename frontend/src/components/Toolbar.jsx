import React from 'react';
import ColorPicker from './ColorPicker';

const STROKE_WIDTHS = [2, 4, 8, 14];

export default function Toolbar({
  activeTool = 'pen',
  onSelectTool,
  color = '#000000',
  onChangeColor,
  strokeWidth = 2,
  onChangeStrokeWidth,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  onClear,
  onAddNote,
  onExportPNG,
  onToggleTasks,
  tasksCount = 0,
  isTasksOpen = true
}) {
  return (
    <div className="toolbar" data-testid="toolbar">
      {/* Tool Selection */}
      <div className="toolbar-group">
        <button
          className={`toolbar-btn ${activeTool === 'pen' ? 'active' : ''}`}
          onClick={() => onSelectTool('pen')}
          title="Pen (Freehand)"
          aria-label="Pen tool"
        >
          ✏️ Pen
        </button>
        <button
          className={`toolbar-btn ${activeTool === 'line' ? 'active' : ''}`}
          onClick={() => onSelectTool('line')}
          title="Line"
          aria-label="Line tool"
        >
          📏 Line
        </button>
        <button
          className={`toolbar-btn ${activeTool === 'rectangle' ? 'active' : ''}`}
          onClick={() => onSelectTool('rectangle')}
          title="Rectangle"
          aria-label="Rectangle tool"
        >
          ⬜ Rect
        </button>
        <button
          className={`toolbar-btn ${activeTool === 'ellipse' ? 'active' : ''}`}
          onClick={() => onSelectTool('ellipse')}
          title="Ellipse"
          aria-label="Ellipse tool"
        >
          ⚪ Ellipse
        </button>
        <button
          className={`toolbar-btn ${activeTool === 'eraser' ? 'active' : ''}`}
          onClick={() => onSelectTool('eraser')}
          title="Eraser"
          aria-label="Eraser tool"
        >
          🧹 Eraser
        </button>
      </div>

      <div className="toolbar-divider" />

      {/* Stroke Width Selector */}
      <div className="toolbar-group">
        <span className="toolbar-label">Width:</span>
        <div className="stroke-width-options">
          {STROKE_WIDTHS.map((width) => (
            <button
              key={width}
              className={`stroke-btn ${strokeWidth === width ? 'active' : ''}`}
              onClick={() => onChangeStrokeWidth(width)}
              title={`${width}px`}
              aria-label={`Stroke width ${width}px`}
            >
              <span
                className="stroke-indicator"
                style={{ height: `${Math.min(width, 10)}px`, width: '14px' }}
              />
            </button>
          ))}
        </div>
      </div>

      <div className="toolbar-divider" />

      {/* Color Picker */}
      <div className="toolbar-group">
        <ColorPicker color={color} onChange={onChangeColor} />
      </div>

      <div className="toolbar-divider" />

      {/* History & Board Actions */}
      <div className="toolbar-group">
        <button
          className="toolbar-btn"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          ↩️ Undo
        </button>
        <button
          className="toolbar-btn"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
        >
          ↪️ Redo
        </button>
        <button
          className="toolbar-btn toolbar-btn-add-note"
          onClick={onAddNote}
          title="Add Sticky Note"
          aria-label="Add Sticky Note"
        >
          📝 +Note
        </button>
        <button
          className="toolbar-btn toolbar-btn-clear"
          onClick={onClear}
          title="Clear Canvas"
          aria-label="Clear Canvas"
        >
          🗑️ Clear
        </button>
      </div>

      <div className="toolbar-divider" />

      {/* Export & Panels */}
      <div className="toolbar-group">
        <button
          className="toolbar-btn toolbar-btn-export"
          onClick={onExportPNG}
          title="Export board as PNG"
          aria-label="Export as PNG"
        >
          💾 Export PNG
        </button>
        <button
          className={`toolbar-btn toolbar-btn-tasks ${isTasksOpen ? 'active' : ''}`}
          onClick={onToggleTasks}
          title="Toggle Tasks Side Panel"
          aria-label="Toggle Tasks"
        >
          📋 Tasks {tasksCount > 0 ? `(${tasksCount})` : ''}
        </button>
      </div>
    </div>
  );
}
