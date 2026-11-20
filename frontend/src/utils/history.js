/**
 * Pure JavaScript undo/redo history manager.
 * No React dependencies.
 */

function clone(state) {
  return JSON.parse(JSON.stringify(state));
}

export function createHistory(initialState = { shapes: [], notes: [] }) {
  return {
    undoStack: [],
    redoStack: [],
    present: clone(initialState),
    maxHistory: 50
  };
}

export function pushState(history, nextState) {
  const currentPresent = clone(history.present);
  const newUndoStack = [...history.undoStack, currentPresent];

  if (newUndoStack.length > history.maxHistory) {
    newUndoStack.shift();
  }

  return {
    ...history,
    undoStack: newUndoStack,
    redoStack: [], // Pushing a new action always clears redo stack
    present: clone(nextState)
  };
}

export function undo(history) {
  if (history.undoStack.length === 0) {
    return history;
  }

  const previous = history.undoStack[history.undoStack.length - 1];
  const newUndoStack = history.undoStack.slice(0, -1);
  const newRedoStack = [clone(history.present), ...history.redoStack];

  return {
    ...history,
    undoStack: newUndoStack,
    redoStack: newRedoStack,
    present: clone(previous)
  };
}

export function redo(history) {
  if (history.redoStack.length === 0) {
    return history;
  }

  const next = history.redoStack[0];
  const newRedoStack = history.redoStack.slice(1);
  const newUndoStack = [...history.undoStack, clone(history.present)];

  return {
    ...history,
    undoStack: newUndoStack,
    redoStack: newRedoStack,
    present: clone(next)
  };
}

export function canUndo(history) {
  return Boolean(history && history.undoStack && history.undoStack.length > 0);
}

export function canRedo(history) {
  return Boolean(history && history.redoStack && history.redoStack.length > 0);
}

export function clearHistory(history, newInitialState = { shapes: [], notes: [] }) {
  return {
    ...history,
    undoStack: [],
    redoStack: [],
    present: clone(newInitialState)
  };
}
