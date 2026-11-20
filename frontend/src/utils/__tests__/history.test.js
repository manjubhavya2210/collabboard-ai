import { describe, it, expect } from 'vitest';
import {
  createHistory,
  pushState,
  undo,
  redo,
  canUndo,
  canRedo,
  clearHistory
} from '../history';

describe('history.js pure logic module', () => {
  it('creates initial history with empty stacks', () => {
    const initial = { shapes: [{ id: 1, type: 'pen' }], notes: [] };
    const h = createHistory(initial);

    expect(h.present).toEqual(initial);
    expect(h.undoStack).toEqual([]);
    expect(h.redoStack).toEqual([]);
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
  });

  it('pushes new state, updates present, and appends to undoStack', () => {
    const state0 = { shapes: [], notes: [] };
    let h = createHistory(state0);

    const state1 = { shapes: [{ id: 1, type: 'line' }], notes: [] };
    h = pushState(h, state1);

    expect(h.present).toEqual(state1);
    expect(h.undoStack).toHaveLength(1);
    expect(h.undoStack[0]).toEqual(state0);
    expect(canUndo(h)).toBe(true);
    expect(canRedo(h)).toBe(false);
  });

  it('undo reverts present to previous state and adds to redoStack', () => {
    const state0 = { shapes: [], notes: [] };
    const state1 = { shapes: [{ id: 1 }], notes: [] };
    const state2 = { shapes: [{ id: 1 }, { id: 2 }], notes: [] };

    let h = createHistory(state0);
    h = pushState(h, state1);
    h = pushState(h, state2);

    expect(canUndo(h)).toBe(true);
    h = undo(h);

    expect(h.present).toEqual(state1);
    expect(h.undoStack).toHaveLength(1);
    expect(h.undoStack[0]).toEqual(state0);
    expect(h.redoStack).toHaveLength(1);
    expect(h.redoStack[0]).toEqual(state2);
    expect(canRedo(h)).toBe(true);

    h = undo(h);
    expect(h.present).toEqual(state0);
    expect(h.undoStack).toHaveLength(0);
    expect(canUndo(h)).toBe(false);
  });

  it('redo restores future state and updates undoStack', () => {
    const state0 = { shapes: [] };
    const state1 = { shapes: [{ id: 1 }] };

    let h = createHistory(state0);
    h = pushState(h, state1);
    h = undo(h);

    expect(h.present).toEqual(state0);
    expect(canRedo(h)).toBe(true);

    h = redo(h);
    expect(h.present).toEqual(state1);
    expect(canRedo(h)).toBe(false);
    expect(canUndo(h)).toBe(true);
  });

  it('pushing a new action clears the redo stack', () => {
    const state0 = { step: 0 };
    const state1 = { step: 1 };
    const state2 = { step: 2 };
    const alternativeState = { step: 'branched' };

    let h = createHistory(state0);
    h = pushState(h, state1);
    h = pushState(h, state2);

    h = undo(h); // Reverts to state1, redoStack has [state2]
    expect(canRedo(h)).toBe(true);
    expect(h.redoStack).toHaveLength(1);

    // New action performed while redoStack is non-empty
    h = pushState(h, alternativeState);

    expect(h.present).toEqual(alternativeState);
    expect(h.redoStack).toEqual([]);
    expect(canRedo(h)).toBe(false);
  });

  it('handles empty stack edge cases safely', () => {
    const state = { shapes: ['circle'] };
    let h = createHistory(state);

    // Undo on empty undoStack returns state unchanged
    const afterEmptyUndo = undo(h);
    expect(afterEmptyUndo.present).toEqual(state);
    expect(afterEmptyUndo.undoStack).toEqual([]);
    expect(afterEmptyUndo.redoStack).toEqual([]);

    // Redo on empty redoStack returns state unchanged
    const afterEmptyRedo = redo(h);
    expect(afterEmptyRedo.present).toEqual(state);
    expect(afterEmptyRedo.undoStack).toEqual([]);
    expect(afterEmptyRedo.redoStack).toEqual([]);
  });

  it('guarantees state immutability via deep cloning', () => {
    const initial = { shapes: [{ id: 1, points: [{ x: 10, y: 20 }] }], notes: [] };
    let h = createHistory(initial);

    // Mutate the outside object
    initial.shapes[0].points[0].x = 999;
    expect(h.present.shapes[0].points[0].x).toBe(10);

    const newState = { shapes: [{ id: 2, points: [] }], notes: [] };
    h = pushState(h, newState);
    newState.shapes[0].id = 888;
    expect(h.present.shapes[0].id).toBe(2);
  });

  it('clearHistory resets stacks to clean state', () => {
    let h = createHistory({ val: 1 });
    h = pushState(h, { val: 2 });
    h = pushState(h, { val: 3 });
    h = undo(h);

    h = clearHistory(h, { val: 'reset' });
    expect(h.present).toEqual({ val: 'reset' });
    expect(h.undoStack).toEqual([]);
    expect(h.redoStack).toEqual([]);
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
  });
});
