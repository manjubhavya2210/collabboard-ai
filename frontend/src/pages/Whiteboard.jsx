import React, { useState, useEffect } from 'react';
import Header from '../components/Header';
import Toolbar from '../components/Toolbar';
import Canvas from '../components/Canvas';
import StickyNote from '../components/StickyNote';
import TaskPanel from '../components/TaskPanel';
import { useBoard } from '../hooks/useBoard';
import { useTasks } from '../hooks/useTasks';
import { exportBoardAsPNG } from '../utils/exportUtils';

export default function Whiteboard({ boardId, onBackToBoards }) {
  const [activeTool, setActiveTool] = useState('pen');
  const [color, setColor] = useState('#000000');
  const [strokeWidth, setStrokeWidth] = useState(2);
  const [isTasksOpen, setIsTasksOpen] = useState(true);

  const {
    board,
    role,
    canEdit,
    loading: boardLoading,
    error: boardError,
    shapes,
    notes,
    saveStatus,
    saveNow,
    addShape,
    clearCanvas,
    addNote,
    updateNote,
    deleteNote,
    undo,
    redo,
    canUndo,
    canRedo,
    updateBoardName
  } = useBoard(boardId);

  const {
    tasks,
    loading: tasksLoading,
    error: tasksError,
    filter,
    setFilter,
    addTask,
    updateTask,
    deleteTask
  } = useTasks(boardId);

  // Keyboard shortcuts (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!canEdit) return;
      if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;

      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const cmdOrCtrl = isMac ? e.metaKey : e.ctrlKey;

      if (cmdOrCtrl && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) {
          if (canRedo) redo();
        } else {
          if (canUndo) undo();
        }
      } else if (cmdOrCtrl && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        if (canRedo) redo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canEdit, undo, redo, canUndo, canRedo]);

  const handleAddStickyNote = () => {
    if (!canEdit) return;
    const newNote = {
      id: Date.now() + Math.random().toString(36).substring(2, 6),
      x: 100 + Math.floor(Math.random() * 80),
      y: 100 + Math.floor(Math.random() * 80),
      width: 190,
      height: 190,
      text: '',
      color: '#fef08a'
    };
    addNote(newNote);
  };

  const handleExportPNG = () => {
    exportBoardAsPNG(board?.name || 'whiteboard', shapes, notes);
  };

  if (boardLoading) {
    return (
      <div className="whiteboard-loading-screen">
        <div className="spinner" />
        <p>Loading board workspace...</p>
      </div>
    );
  }

  if (boardError) {
    return (
      <div className="whiteboard-error-screen">
        <h2>Failed to load board</h2>
        <p>{boardError}</p>
        <button onClick={onBackToBoards} className="back-btn">
          ← Back to Boards
        </button>
      </div>
    );
  }

  return (
    <div className="whiteboard-page" data-testid="whiteboard-page">
      <Header
        boardName={board?.name || 'Untitled Board'}
        role={role}
        readOnly={!canEdit}
        onRenameBoard={updateBoardName}
        onBackToBoards={onBackToBoards}
        saveStatus={saveStatus}
        onSaveNow={saveNow}
      />

      <Toolbar
        activeTool={activeTool}
        onSelectTool={setActiveTool}
        color={color}
        onChangeColor={setColor}
        strokeWidth={strokeWidth}
        onChangeStrokeWidth={setStrokeWidth}
        onUndo={undo}
        onRedo={redo}
        canUndo={canEdit && canUndo}
        canRedo={canEdit && canRedo}
        onClear={clearCanvas}
        onAddNote={handleAddStickyNote}
        onExportPNG={handleExportPNG}
        onToggleTasks={() => setIsTasksOpen((prev) => !prev)}
        tasksCount={tasks.length}
        isTasksOpen={isTasksOpen}
      />

      <div className="whiteboard-workspace">
        <div className="canvas-and-notes-container">
          <Canvas
            shapes={shapes}
            activeTool={activeTool}
            color={color}
            strokeWidth={strokeWidth}
            onCommitShape={addShape}
          />

          {/* Sticky Notes Overlay */}
          <div className="sticky-notes-overlay">
            {notes.map((note) => (
              <StickyNote
                key={note.id}
                note={note}
                onUpdate={updateNote}
                onDelete={deleteNote}
              />
            ))}
          </div>
        </div>

        {/* Task Side Panel */}
        <TaskPanel
          tasks={tasks}
          loading={tasksLoading}
          error={tasksError}
          filter={filter}
          setFilter={setFilter}
          onAddTask={addTask}
          onUpdateTask={updateTask}
          onDeleteTask={deleteTask}
          isOpen={isTasksOpen}
          onClose={() => setIsTasksOpen(false)}
        />
      </div>
    </div>
  );
}
