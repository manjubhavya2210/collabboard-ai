import { useState, useEffect, useRef, useCallback } from 'react';
import { apiFetch } from '../utils/api';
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
  const [history, setHistory] = useState(() => createHistory({ shapes: [], notes: [] }));
  const [saveStatus, setSaveStatus] = useState('saved'); // 'saved' | 'saving' | 'unsaved' | 'error'

  const debounceTimerRef = useRef(null);
  const isInitialLoadRef = useRef(true);
  const presentRef = useRef(history.present);
  const canEditRef = useRef(true);
  presentRef.current = history.present;
  canEditRef.current = board?.role !== 'VIEWER';

  // Load board from backend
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

      setHistory(clearHistory(createHistory(parsed), parsed));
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

  // Persist to backend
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

  // 2-Second Debounced Autosave on state changes
  useEffect(() => {
    if (isInitialLoadRef.current) {
      isInitialLoadRef.current = false;
      return;
    }

    if (!canEditRef.current) {
      return;
    }

    setSaveStatus('unsaved');
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      saveToBackend(presentRef.current);
    }, 2000);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        if (canEditRef.current) {
          saveToBackend(presentRef.current);
        }
      }
    };
  }, [history.present, saveToBackend]);

  // Manual immediate save
  const saveNow = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    saveToBackend(presentRef.current);
  }, [saveToBackend]);

  // Actions
  const addShape = useCallback((shape) => {
    if (!canEditRef.current) return;
    setHistory((prev) => {
      const nextPresent = {
        ...prev.present,
        shapes: [...(prev.present.shapes || []), shape]
      };
      return pushState(prev, nextPresent);
    });
  }, []);

  const clearCanvas = useCallback(() => {
    if (!canEditRef.current) return;
    setHistory((prev) => {
      const nextPresent = {
        ...prev.present,
        shapes: []
      };
      return pushState(prev, nextPresent);
    });
  }, []);

  const addNote = useCallback((note) => {
    if (!canEditRef.current) return;
    setHistory((prev) => {
      const nextPresent = {
        ...prev.present,
        notes: [...(prev.present.notes || []), note]
      };
      return pushState(prev, nextPresent);
    });
  }, []);

  const updateNote = useCallback((noteId, updates) => {
    if (!canEditRef.current) return;
    setHistory((prev) => {
      const nextNotes = (prev.present.notes || []).map((n) =>
        n.id === noteId ? { ...n, ...updates } : n
      );
      const nextPresent = {
        ...prev.present,
        notes: nextNotes
      };
      return pushState(prev, nextPresent);
    });
  }, []);

  const deleteNote = useCallback((noteId) => {
    if (!canEditRef.current) return;
    setHistory((prev) => {
      const nextNotes = (prev.present.notes || []).filter((n) => n.id !== noteId);
      const nextPresent = {
        ...prev.present,
        notes: nextNotes
      };
      return pushState(prev, nextPresent);
    });
  }, []);

  const undo = useCallback(() => {
    if (!canEditRef.current) return;
    setHistory((prev) => historyUndo(prev));
  }, []);

  const redo = useCallback(() => {
    if (!canEditRef.current) return;
    setHistory((prev) => historyRedo(prev));
  }, []);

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
    canEdit: board?.role !== 'VIEWER',
    loading,
    error,
    shapes: history.present.shapes || [],
    notes: history.present.notes || [],
    saveStatus,
    saveNow,
    addShape,
    clearCanvas,
    addNote,
    updateNote,
    deleteNote,
    undo,
    redo,
    canUndo: historyCanUndo(history),
    canRedo: historyCanRedo(history),
    updateBoardName,
    refreshBoard: fetchBoard
  };
}
