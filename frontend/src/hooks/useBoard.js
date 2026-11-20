import { useState, useEffect, useRef, useCallback } from 'react';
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
  presentRef.current = history.present;

  // Load board from backend
  const fetchBoard = useCallback(async () => {
    if (!boardId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/boards/${boardId}`);
      if (!res.ok) {
        throw new Error(`Failed to load board (${res.status})`);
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
    if (!boardId) return;
    setSaveStatus('saving');
    try {
      const res = await fetch(`/api/boards/${boardId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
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
        // Flush any pending unsaved changes immediately on unmount
        saveToBackend(presentRef.current);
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
    setHistory((prev) => {
      const nextPresent = {
        ...prev.present,
        shapes: [...(prev.present.shapes || []), shape]
      };
      return pushState(prev, nextPresent);
    });
  }, []);

  const clearCanvas = useCallback(() => {
    setHistory((prev) => {
      const nextPresent = {
        ...prev.present,
        shapes: [] // Notes preserved or canvas cleared
      };
      return pushState(prev, nextPresent);
    });
  }, []);

  const addNote = useCallback((note) => {
    setHistory((prev) => {
      const nextPresent = {
        ...prev.present,
        notes: [...(prev.present.notes || []), note]
      };
      return pushState(prev, nextPresent);
    });
  }, []);

  const updateNote = useCallback((noteId, updates) => {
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
    setHistory((prev) => historyUndo(prev));
  }, []);

  const redo = useCallback(() => {
    setHistory((prev) => historyRedo(prev));
  }, []);

  const updateBoardName = useCallback(async (newName) => {
    if (!boardId || !newName.trim()) return;
    try {
      const res = await fetch(`/api/boards/${boardId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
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
