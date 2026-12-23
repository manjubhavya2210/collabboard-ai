import React, { useState, useEffect } from 'react';
import Header from '../components/Header';
import Toolbar from '../components/Toolbar';
import Canvas from '../components/Canvas';
import StickyNote from '../components/StickyNote';
import TaskPanel from '../components/TaskPanel';
import ShareDialog from '../components/ShareDialog';
import AISummaryModal from '../components/AISummaryModal';
import AIGroupNotesModal from '../components/AIGroupNotesModal';
import AIGenerateTasksModal from '../components/AIGenerateTasksModal';
import AIDiagramModal from '../components/AIDiagramModal';
import AIBrainstormModal from '../components/AIBrainstormModal';
import KanbanBoardModal from '../components/KanbanBoardModal';
import { useBoard } from '../hooks/useBoard';
import { useTasks } from '../hooks/useTasks';
import { exportBoardAsPNG } from '../utils/exportUtils';

const CURSOR_COLORS = ['#ef4444', '#10b981', '#8b5cf6', '#f97316', '#ec4899', '#0ea5e9'];

export default function Whiteboard({ boardId, onBackToBoards, onOpenProfile, onNavigateBoard }) {
  const [activeTool, setActiveTool] = useState('pen');
  const [color, setColor] = useState('#000000');
  const [strokeWidth, setStrokeWidth] = useState(2);
  const [isTasksOpen, setIsTasksOpen] = useState(true);
  const [isKanbanOpen, setIsKanbanOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isAISummaryOpen, setIsAISummaryOpen] = useState(false);
  const [isAIGroupingOpen, setIsAIGroupingOpen] = useState(false);
  const [isAITasksOpen, setIsAITasksOpen] = useState(false);
  const [isAIDiagramOpen, setIsAIDiagramOpen] = useState(false);
  const [isAIBrainstormOpen, setIsAIBrainstormOpen] = useState(false);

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
    addShapesBatch,
    clearCanvas,
    addNote,
    updateNote,
    deleteNote,
    undo,
    redo,
    canUndo,
    canRedo,
    updateBoardName,
    setBoardMembers,
    onlineUsers,
    remoteCursors,
    emitCursorMove,
    socketConnected,
    connectionStatus,
    socket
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
  } = useTasks(boardId, socket);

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
        onOpenProfile={onOpenProfile}
        onNavigateBoard={onNavigateBoard}
        onOpenShare={() => setIsShareOpen(true)}
        onOpenAISummary={() => setIsAISummaryOpen(true)}
        onOpenAIGrouping={() => setIsAIGroupingOpen(true)}
        onOpenAITasks={() => setIsAITasksOpen(true)}
        onOpenAIDiagram={() => setIsAIDiagramOpen(true)}
        onOpenAIBrainstorm={() => setIsAIBrainstormOpen(true)}
        saveStatus={saveStatus}
        onSaveNow={saveNow}
        onlineUsers={onlineUsers}
        socketConnected={socketConnected}
      />

      {connectionStatus === 'reconnecting' && (
        <div className="reconnecting-banner" role="status" data-testid="reconnecting-banner">
          ⏳ Connection lost. Reconnecting to live collaboration...
        </div>
      )}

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
        readOnly={!canEdit}
      />

      <div className="whiteboard-workspace">
        <div className="canvas-and-notes-container">
          <Canvas
            shapes={shapes}
            activeTool={activeTool}
            color={color}
            strokeWidth={strokeWidth}
            onCommitShape={addShape}
            onCursorMove={emitCursorMove}
            readOnly={!canEdit}
          />

          {/* Sticky Notes Overlay */}
          <div className="sticky-notes-overlay">
            {notes.map((note) => (
              <StickyNote
                key={note.id}
                note={note}
                onUpdate={updateNote}
                onDelete={deleteNote}
                readOnly={!canEdit}
              />
            ))}
          </div>

          {/* Live Remote Cursors Overlay */}
          <div className="remote-cursors-overlay" aria-hidden="true">
            {Object.values(remoteCursors).map((cursor) => {
              const cursorColor = CURSOR_COLORS[cursor.userId % CURSOR_COLORS.length];
              return (
                <div
                  key={cursor.userId}
                  className="remote-cursor"
                  style={{
                    transform: `translate(${cursor.x}px, ${cursor.y}px)`
                  }}
                >
                  <span
                    className="remote-cursor-pointer"
                    style={{ borderBottomColor: cursorColor }}
                  />
                  <span
                    className="remote-cursor-label"
                    style={{ backgroundColor: cursorColor }}
                  >
                    {cursor.name}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Task & Activity Side Panel */}
        <TaskPanel
          boardId={boardId}
          socket={socket}
          members={board?.members || []}
          tasks={tasks}
          loading={tasksLoading}
          error={tasksError}
          filter={filter}
          setFilter={setFilter}
          onAddTask={addTask}
          onUpdateTask={updateTask}
          onDeleteTask={deleteTask}
          onOpenKanban={() => setIsKanbanOpen(true)}
          isOpen={isTasksOpen}
          onClose={() => setIsTasksOpen(false)}
          readOnly={!canEdit}
        />
      </div>

      <ShareDialog
        boardId={boardId}
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
        isOwner={role === 'OWNER'}
        onMembersChanged={setBoardMembers}
      />

      <KanbanBoardModal
        isOpen={isKanbanOpen}
        onClose={() => setIsKanbanOpen(false)}
        tasks={tasks}
        members={board?.members || []}
        onUpdateTask={updateTask}
        onAddTask={addTask}
        onDeleteTask={deleteTask}
        readOnly={!canEdit}
      />

      <AISummaryModal
        boardId={boardId}
        isOpen={isAISummaryOpen}
        onClose={() => setIsAISummaryOpen(false)}
      />

      <AIGroupNotesModal
        boardId={boardId}
        notes={notes}
        isOpen={isAIGroupingOpen}
        onClose={() => setIsAIGroupingOpen(false)}
      />

      <AIGenerateTasksModal
        boardId={boardId}
        notes={notes}
        shapes={shapes}
        tasks={tasks}
        readOnly={!canEdit}
        onAddTask={addTask}
        isOpen={isAITasksOpen}
        onClose={() => setIsAITasksOpen(false)}
      />

      <AIDiagramModal
        boardId={boardId}
        readOnly={!canEdit}
        onInsertShapes={addShapesBatch}
        isOpen={isAIDiagramOpen}
        onClose={() => setIsAIDiagramOpen(false)}
      />

      <AIBrainstormModal
        boardId={boardId}
        readOnly={!canEdit}
        onAddNote={addNote}
        isOpen={isAIBrainstormOpen}
        onClose={() => setIsAIBrainstormOpen(false)}
      />
    </div>
  );
}
