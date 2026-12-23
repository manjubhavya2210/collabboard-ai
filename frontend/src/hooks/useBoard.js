import { useState, useEffect, useRef, useCallback } from 'react';
import { apiFetch } from '../utils/api';
import { useBoardSocket, applyBoardOperation } from './useBoardSocket';
import {
  createHistory,
  pushState,
  undo as historyUndo,
  redo as historyRedo,
  canUndo as historyCanUndo,
  canRedo as historyCanRedo,
  clearHistory
} from '../utils/history';

export function useBoard(boardId) {
  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [boardState, setBoardState] = useState({ shapes: [], notes: [] });
  // Local-only undo/redo history (stores only this user's own { redoOp, undoOp } actions;
  // remote operations are applied directly to boardState and never touch localHistory)
  const [localHistory, setLocalHistory] = useState(() => createHistory([]));
  const [saveStatus, setSaveStatus] = useState('saved'); // 'saved' | 'saving' | 'unsaved' | 'error'

  const debounceTimerRef = useRef(null);
  const isInitialLoadRef = useRef(true);
  const skipNextAutosaveRef = useRef(false);
  const boardStateRef = useRef(boardState);
  const canEditRef = useRef(true);
  const socketConnectedRef = useRef(false);

  const canEdit = Boolean(board && board.role !== 'VIEWER');
  boardStateRef.current = boardState;
  canEditRef.current = canEdit;

  // Load board metadata and initial snapshot from REST
  const fetchBoard = useCallback(async () => {
    if (!boardId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/boards/${boardId}`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to load board (${res.status})`);
      }
      const data = await res.json();
      setBoard(data);

      let parsed = { shapes: [], notes: [] };
      if (data.data) {
        try {
          const parsedData = typeof data.data === 'string' ? JSON.parse(data.data) : data.data;
          parsed = {
            shapes: Array.isArray(parsedData.shapes) ? parsedData.shapes : [],
            notes: Array.isArray(parsedData.notes) ? parsedData.notes : []
          };
        } catch (e) {
          console.warn('Could not parse board data JSON, fallback to empty:', e);
        }
      }

      skipNextAutosaveRef.current = true;
      setBoardState(parsed);
      setLocalHistory(clearHistory(createHistory([]), []));
      setSaveStatus('saved');
      isInitialLoadRef.current = true;
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [boardId]);

  useEffect(() => {
    fetchBoard();
  }, [fetchBoard]);

  const handleFullStateSync = useCallback((remoteState) => {
    skipNextAutosaveRef.current = true;
    setBoardState({
      shapes: Array.isArray(remoteState?.shapes) ? remoteState.shapes : [],
      notes: Array.isArray(remoteState?.notes) ? remoteState.notes : []
    });
    setSaveStatus('saved');
  }, []);

  const handleRemoteOperation = useCallback((op) => {
    // Apply remote operation to boardState WITHOUT pushing to localHistory
    skipNextAutosaveRef.current = true;
    setBoardState((prev) => applyBoardOperation(prev, op));
  }, []);

  const handlePersisted = useCallback(() => {
    setSaveStatus('saved');
  }, []);

  const handlePersistError = useCallback(() => {
    setSaveStatus('error');
  }, []);

  const {
    socket,
    socketConnected,
    connectionStatus,
    onlineUsers,
    remoteCursors,
    sendOperation,
    emitCursorMove
  } = useBoardSocket({
    boardId,
    canEdit,
    onFullStateSync: handleFullStateSync,
    onRemoteOperation: handleRemoteOperation,
    onPersisted: handlePersisted,
    onPersistError: handlePersistError
  });

  socketConnectedRef.current = socketConnected;

  // Persist to backend via REST (fallback when socket is disconnected or manual save)
  const saveToBackend = useCallback(async (stateToSave) => {
    if (!boardId || !canEditRef.current) return;
    setSaveStatus('saving');
    try {
      const res = await apiFetch(`/api/boards/${boardId}`, {
        method: 'PUT',
        body: JSON.stringify({ data: JSON.stringify(stateToSave) })
      });
      if (!res.ok) {
        throw new Error('Save failed');
      }
      setSaveStatus('saved');
    } catch (err) {
      console.error('Autosave error:', err);
      setSaveStatus('error');
    }
  }, [boardId]);

  // 2-Second Debounced REST Autosave fallback when editing offline / without active socket
  useEffect(() => {
    if (isInitialLoadRef.current) {
      isInitialLoadRef.current = false;
      return;
    }

    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      return;
    }

    if (!board || !canEditRef.current || socketConnectedRef.current) {
      return;
    }

    setSaveStatus('unsaved');
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      saveToBackend(boardStateRef.current);
    }, 2000);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        if (canEditRef.current && !socketConnectedRef.current) {
          saveToBackend(boardStateRef.current);
        }
      }
    };
  }, [boardState, saveToBackend]);

  const saveNow = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    saveToBackend(boardStateRef.current);
  }, [saveToBackend]);

  const executeOpAndSend = useCallback((op) => {
    if (op.type === 'shapes:restore') {
      const shapesToRestore = op.shapes || [];
      setBoardState((prev) => ({
        ...prev,
        shapes: [...(prev.shapes || []), ...shapesToRestore]
      }));
      for (const s of shapesToRestore) {
        if (sendOperation('shape:add', { shape: s })) {
          skipNextAutosaveRef.current = true;
          setSaveStatus('unsaved');
        }
      }
      return;
    }

    const { type, ...payload } = op;
    const sent = sendOperation(type, payload);
    if (sent) {
      skipNextAutosaveRef.current = true;
      setSaveStatus('unsaved');
    }
    setBoardState((prev) => applyBoardOperation(prev, { ...op, timestamp: Date.now() }));
  }, [sendOperation]);

  // Local Actions (each sends an operation and pushes onto local-only undo stack)
  const addShape = useCallback((shape) => {
    if (!canEditRef.current) return;
    const redoOp = { type: 'shape:add', shape };
    const undoOp = { type: 'shape:remove', shapeId: shape.id };

    executeOpAndSend(redoOp);
    setLocalHistory((prev) => pushState(prev, [...prev.present, { redoOp, undoOp }]));
  }, [executeOpAndSend]);

  const clearCanvas = useCallback(() => {
    if (!canEditRef.current) return;
    const previousShapes = boardStateRef.current.shapes || [];
    if (previousShapes.length === 0) return;
    const redoOp = { type: 'board:clear' };
    const undoOp = { type: 'shapes:restore', shapes: previousShapes };

    executeOpAndSend(redoOp);
    setLocalHistory((prev) => pushState(prev, [...prev.present, { redoOp, undoOp }]));
  }, [executeOpAndSend]);

  const addNote = useCallback((note) => {
    if (!canEditRef.current) return;
    const redoOp = { type: 'note:add', note };
    const undoOp = { type: 'note:remove', noteId: note.id };

    executeOpAndSend(redoOp);
    setLocalHistory((prev) => pushState(prev, [...prev.present, { redoOp, undoOp }]));
  }, [executeOpAndSend]);

  const updateNote = useCallback((noteId, updates) => {
    if (!canEditRef.current) return;
    const existingNote = (boardStateRef.current.notes || []).find((n) => n.id === noteId);
    const prevFields = {};
    if (existingNote) {
      for (const key of Object.keys(updates)) {
        prevFields[key] = existingNote[key];
      }
    }

    const redoOp = { type: 'note:update', noteId, updates };
    const undoOp = { type: 'note:update', noteId, updates: prevFields };

    executeOpAndSend(redoOp);
    setLocalHistory((prev) => pushState(prev, [...prev.present, { redoOp, undoOp }]));
  }, [executeOpAndSend]);

  const deleteNote = useCallback((noteId) => {
    if (!canEditRef.current) return;
    const existingNote = (boardStateRef.current.notes || []).find((n) => n.id === noteId);
    const redoOp = { type: 'note:remove', noteId };
    const undoOp = existingNote
      ? { type: 'note:add', note: existingNote }
      : { type: 'note:remove', noteId };

    executeOpAndSend(redoOp);
    setLocalHistory((prev) => pushState(prev, [...prev.present, { redoOp, undoOp }]));
  }, [executeOpAndSend]);

  // Undo & Redo affect ONLY local user's own operations
  const undo = useCallback(() => {
    if (!canEditRef.current) return;
    setLocalHistory((prev) => {
      if (!historyCanUndo(prev)) return prev;
      const lastAction = prev.present[prev.present.length - 1];
      const next = historyUndo(prev);
      if (lastAction?.undoOp) {
        executeOpAndSend(lastAction.undoOp);
      }
      return next;
    });
  }, [executeOpAndSend]);

  const redo = useCallback(() => {
    if (!canEditRef.current) return;
    setLocalHistory((prev) => {
      if (!historyCanRedo(prev)) return prev;
      const next = historyRedo(prev);
      const redoneAction = next.present[next.present.length - 1];
      if (redoneAction?.redoOp) {
        executeOpAndSend(redoneAction.redoOp);
      }
      return next;
    });
  }, [executeOpAndSend]);

  const updateBoardName = useCallback(async (newName) => {
    if (!boardId || !newName.trim() || !canEditRef.current) return;
    try {
      const res = await apiFetch(`/api/boards/${boardId}`, {
        method: 'PUT',
        body: JSON.stringify({ name: newName.trim() })
      });
      if (res.ok) {
        const updated = await res.json();
        setBoard((prev) => ({ ...prev, name: updated.name }));
      }
    } catch (err) {
      console.error('Failed to rename board:', err);
    }
  }, [boardId]);

  return {
    board,
    role: board?.role || 'OWNER',
    canEdit,
    loading,
    error,
    shapes: boardState.shapes || [],
    notes: boardState.notes || [],
    saveStatus,
    saveNow,
    addShape,
    clearCanvas,
    addNote,
    updateNote,
    deleteNote,
    undo,
    redo,
    canUndo: historyCanUndo(localHistory),
    canRedo: historyCanRedo(localHistory),
    updateBoardName,
    refreshBoard: fetchBoard,
    onlineUsers,
    remoteCursors,
    emitCursorMove,
    socketConnected,
    connectionStatus,
    socket
  };
}
