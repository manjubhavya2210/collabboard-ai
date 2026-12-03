const { applyOperation, validateOperation } = require('../src/socket/applyOperation');
const { BoardStateStore } = require('../src/socket/boardStateStore');

describe('applyOperation pure unit tests', () => {
  test('shape:add appends shape without mutating input state', () => {
    const initial = { shapes: [], notes: [] };
    const shape = { id: 's1', type: 'rectangle', x: 10, y: 20, width: 50, height: 40 };

    const next = applyOperation(initial, { id: 'op-1', type: 'shape:add', shape });

    expect(initial.shapes).toHaveLength(0);
    expect(next.shapes).toHaveLength(1);
    expect(next.shapes[0]).toEqual(shape);
  });

  test('shape:add is idempotent for same shape.id', () => {
    const initial = { shapes: [{ id: 's1', type: 'line', x1: 0, y1: 0, x2: 10, y2: 10 }], notes: [] };
    const updatedShape = { id: 's1', type: 'line', x1: 0, y1: 0, x2: 99, y2: 99 };

    const next = applyOperation(initial, { id: 'op-2', type: 'shape:add', shape: updatedShape });
    expect(next.shapes).toHaveLength(1);
    expect(next.shapes[0].x2).toBe(99);
  });

  test('shape:update updates target shape and preserves id', () => {
    const initial = {
      shapes: [
        { id: 's1', type: 'rectangle', x: 10, y: 10, width: 20, height: 20 },
        { id: 's2', type: 'ellipse', cx: 50, cy: 50, rx: 10, ry: 10 }
      ],
      notes: []
    };

    const next = applyOperation(initial, {
      id: 'op-3',
      type: 'shape:update',
      shapeId: 's1',
      updates: { id: 'hacked', x: 100, color: '#ef4444' }
    });

    expect(next.shapes[0]).toMatchObject({ id: 's1', x: 100, color: '#ef4444' });
    expect(next.shapes[1].id).toBe('s2');
  });

  test('shape:remove deletes matching shape', () => {
    const initial = {
      shapes: [{ id: 's1', type: 'pen', points: [] }, { id: 's2', type: 'pen', points: [] }],
      notes: []
    };

    const next = applyOperation(initial, { id: 'op-4', type: 'shape:remove', shapeId: 's1' });
    expect(next.shapes).toHaveLength(1);
    expect(next.shapes[0].id).toBe('s2');
  });

  test('note:add, note:update, and note:remove manage sticky notes', () => {
    let state = { shapes: [], notes: [] };
    const note = { id: 'n1', x: 50, y: 60, text: 'Hello', color: '#fef08a' };

    state = applyOperation(state, { id: 'op-5', type: 'note:add', note });
    expect(state.notes).toHaveLength(1);

    state = applyOperation(state, {
      id: 'op-6',
      type: 'note:update',
      noteId: 'n1',
      updates: { text: 'Updated note', x: 120 }
    });
    expect(state.notes[0]).toMatchObject({ id: 'n1', text: 'Updated note', x: 120 });

    state = applyOperation(state, { id: 'op-7', type: 'note:remove', noteId: 'n1' });
    expect(state.notes).toHaveLength(0);
  });

  test('board:clear removes all shapes while preserving notes', () => {
    const initial = {
      shapes: [{ id: 's1', type: 'pen', points: [] }],
      notes: [{ id: 'n1', text: 'Keep me' }]
    };

    const next = applyOperation(initial, { id: 'op-8', type: 'board:clear' });
    expect(next.shapes).toEqual([]);
    expect(next.notes).toHaveLength(1);
  });

  test('validateOperation rejects malformed payloads', () => {
    expect(() => validateOperation(null)).toThrow(/object/i);
    expect(() => validateOperation({ type: 'shape:add' })).toThrow(/unique id/i);
    expect(() => validateOperation({ id: 'op-1', type: 'unknown:op' })).toThrow(/unsupported/i);
    expect(() => validateOperation({ id: 'op-1', type: 'shape:add', shape: { id: 's1', type: 'star' } })).toThrow(/shape type/i);
    expect(() => validateOperation({ id: 'op-1', type: 'note:update', noteId: 'n1', updates: null })).toThrow(/updates/i);
  });

  test('LWW by timestamp ignores stale updates on the same item and accepts newer updates', () => {
    let state = { shapes: [], notes: [] };
    state = applyOperation(state, {
      id: 'op-n1',
      type: 'note:add',
      timestamp: 1000,
      note: { id: 'n1', x: 10, y: 10, text: 'Initial' }
    });

    // Newer update arrives first (t=2000)
    state = applyOperation(state, {
      id: 'op-n2',
      type: 'note:update',
      timestamp: 2000,
      noteId: 'n1',
      updates: { text: 'Newer edit' }
    });
    expect(state.notes[0].text).toBe('Newer edit');

    // Stale concurrent update arrives late (t=1500) -> ignored
    state = applyOperation(state, {
      id: 'op-n3',
      type: 'note:update',
      timestamp: 1500,
      noteId: 'n1',
      updates: { text: 'Stale edit' }
    });
    expect(state.notes[0].text).toBe('Newer edit');
  });

  test('note:update and shape:update strip reserved updatedAt and id keys from updates', () => {
    let state = {
      shapes: [{ id: 's1', type: 'rectangle', x: 0, updatedAt: 1000 }],
      notes: [{ id: 'n1', text: 'Safe', updatedAt: 1000 }]
    };

    state = applyOperation(state, {
      id: 'op-sec-1',
      type: 'note:update',
      timestamp: 2000,
      noteId: 'n1',
      updates: { id: 'evil', updatedAt: 9999999999999, text: 'Updated' }
    });
    expect(state.notes[0].id).toBe('n1');
    expect(state.notes[0].updatedAt).toBe(2000);
    expect(state.notes[0].text).toBe('Updated');
  });

  test('BoardStateStore ignores duplicate operation ids', () => {
    const store = new BoardStateStore(null);
    store.boards.set(1, {
      boardId: 1,
      state: { shapes: [], notes: [] },
      revision: 0,
      persistedRevision: 0,
      isWriting: false,
      activeWritePromise: null,
      debounceTimer: null,
      retryTimer: null,
      retryCount: 0,
      users: new Map(),
      seenOps: [],
      seenOpSet: new Set()
    });

    const first = store.applyBoardOperation(1, {
      id: 'dup-op-1',
      type: 'shape:add',
      shape: { id: 's-dup', type: 'pen', points: [{ x: 1, y: 1 }] }
    });
    expect(first.duplicate).toBe(false);
    expect(first.revision).toBe(1);
    expect(first.state.shapes).toHaveLength(1);

    // Same operation id re-submitted -> marked duplicate and not re-applied
    const second = store.applyBoardOperation(1, {
      id: 'dup-op-1',
      type: 'shape:add',
      shape: { id: 's-dup', type: 'pen', points: [{ x: 1, y: 1 }] }
    });
    expect(second.duplicate).toBe(true);
    expect(second.revision).toBe(1);
    expect(second.state.shapes).toHaveLength(1);

    clearTimeout(store.boards.get(1).debounceTimer);
  });
});
