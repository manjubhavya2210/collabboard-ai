import React, { useState, useRef } from 'react';

const NOTE_COLORS = [
  { name: 'Yellow', bg: '#fef08a' },
  { name: 'Pink', bg: '#fbcfe8' },
  { name: 'Blue', bg: '#bae6fd' },
  { name: 'Green', bg: '#bbf7d0' },
  { name: 'Orange', bg: '#fed7aa' }
];

export default function StickyNote({ note, onUpdate, onDelete, readOnly = false }) {
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ mouseX: 0, mouseY: 0, noteX: 0, noteY: 0 });

  const handlePointerDown = (e) => {
    if (readOnly) return;
    // Only drag from note header
    if (e.target.closest('.sticky-note-header')) {
      e.preventDefault();
      setIsDragging(true);
      dragStartRef.current = {
        mouseX: e.clientX,
        mouseY: e.clientY,
        noteX: note.x || 0,
        noteY: note.y || 0
      };

      const handlePointerMove = (moveEvent) => {
        const deltaX = moveEvent.clientX - dragStartRef.current.mouseX;
        const deltaY = moveEvent.clientY - dragStartRef.current.mouseY;
        const newX = Math.max(0, dragStartRef.current.noteX + deltaX);
        const newY = Math.max(0, dragStartRef.current.noteY + deltaY);
        onUpdate(note.id, { x: Math.round(newX), y: Math.round(newY) });
      };

      const handlePointerUp = () => {
        setIsDragging(false);
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
      };

      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
    }
  };

  return (
    <div
      className={`sticky-note ${isDragging ? 'dragging' : ''} ${readOnly ? 'sticky-note-readonly' : ''}`}
      style={{
        left: `${note.x}px`,
        top: `${note.y}px`,
        width: `${note.width || 180}px`,
        height: `${note.height || 180}px`,
        backgroundColor: note.color || '#fef08a'
      }}
      data-testid={`sticky-note-${note.id}`}
    >
      <div
        className="sticky-note-header"
        onPointerDown={handlePointerDown}
      >
        <div className="sticky-color-swatches">
          {!readOnly && NOTE_COLORS.map((c) => (
            <button
              key={c.bg}
              className={`note-color-dot ${note.color === c.bg ? 'active' : ''}`}
              style={{ backgroundColor: c.bg }}
              onClick={() => onUpdate(note.id, { color: c.bg })}
              title={`Color ${c.name}`}
              aria-label={`Set note color to ${c.name}`}
            />
          ))}
        </div>
        {!readOnly && (
          <button
            className="sticky-note-delete"
            onClick={() => onDelete(note.id)}
            title="Delete note"
            aria-label="Delete sticky note"
          >
            ✕
          </button>
        )}
      </div>

      <textarea
        className="sticky-note-text"
        placeholder={readOnly ? '' : 'Type note...'}
        value={note.text || ''}
        onChange={(e) => !readOnly && onUpdate(note.id, { text: e.target.value })}
        readOnly={readOnly}
        aria-label="Sticky note content"
      />
    </div>
  );
}
