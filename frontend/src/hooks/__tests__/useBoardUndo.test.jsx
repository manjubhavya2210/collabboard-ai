import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useBoard } from '../useBoard';
import { setAuthToken, clearAuthToken } from '../../utils/api';

const listeners = {};
const mockSocket = {
  connected: true,
  on: vi.fn((ev, cb) => {
    listeners[ev] = cb;
  }),
  emit: vi.fn((ev, payload, ack) => {
    if (ev === 'board:join' && typeof ack === 'function') {
      ack({ ok: true, state: { shapes: [], notes: [] }, users: [] });
    }
  }),
  disconnect: vi.fn()
};

vi.mock('../../utils/socket', async () => {
  const actual = await vi.importActual('../../utils/socket');
  return {
    ...actual,
    createBoardSocket: vi.fn(() => mockSocket)
  };
});

describe('useBoard local-only undo/redo isolation', () => {
  beforeEach(() => {
    clearAuthToken();
    setAuthToken('jwt-token');
    Object.keys(listeners).forEach((k) => delete listeners[k]);
    vi.restoreAllMocks();
    mockSocket.connected = true;
    mockSocket.on.mockClear();
    mockSocket.emit.mockClear();
  });

  it('undo and redo only affect local actions and preserve remote operations', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ id: 3, name: 'Collab', role: 'OWNER', data: '{}' })
    })));

    const { result } = renderHook(() => useBoard(3));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    act(() => {
      listeners.connect();
    });

    // 0. Remote operation arriving before any local action must NOT enable undo
    act(() => {
      listeners['note:add']({
        id: 'remote-note-op',
        boardId: 3,
        note: { id: 'remote-n1', x: 5, y: 5, text: 'Remote Note' }
      });
    });
    expect(result.current.notes).toHaveLength(1);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);

    // 1. Local user adds local shape
    act(() => {
      result.current.addShape({ id: 'local-s1', type: 'pen', points: [{ x: 1, y: 1 }] });
    });
    expect(result.current.shapes).toHaveLength(1);
    expect(result.current.canUndo).toBe(true);

    // 2. Remote user adds remote shape
    act(() => {
      listeners['shape:add']({
        id: 'remote-op-1',
        boardId: 3,
        shape: { id: 'remote-s2', type: 'rectangle', x: 10, y: 10, width: 50, height: 50 }
      });
    });
    expect(result.current.shapes).toHaveLength(2);

    // 3. Local user clicks Undo -> removes ONLY local-s1; remote-s2 stays!
    act(() => {
      result.current.undo();
    });
    expect(result.current.shapes).toHaveLength(1);
    expect(result.current.shapes[0].id).toBe('remote-s2');
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);

    // 4. Local user clicks Redo -> restores local-s1 alongside remote-s2
    act(() => {
      result.current.redo();
    });
    expect(result.current.shapes).toHaveLength(2);
    expect(result.current.shapes.map((s) => s.id)).toEqual(['remote-s2', 'local-s1']);
  });

  it('reverts and restores a full AI diagram batch in one Undo/Redo action under React StrictMode', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ id: 3, name: 'Diagram Board', role: 'OWNER', data: '{}' })
    })));

    const wrapper = ({ children }) => <React.StrictMode>{children}</React.StrictMode>;
    const { result } = renderHook(() => useBoard(3), { wrapper });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    act(() => {
      listeners.connect();
    });

    const diagramShapes = [
      { id: 'diag-n-1', type: 'rectangle', x: 80, y: 80, width: 170, height: 70, label: 'Client' },
      { id: 'diag-n-2', type: 'ellipse', cx: 360, cy: 115, rx: 85, ry: 35, label: 'API' },
      { id: 'diag-e-1', type: 'line', x1: 250, y1: 115, x2: 275, y2: 115, arrowhead: true }
    ];

    act(() => {
      result.current.addShapesBatch(diagramShapes);
    });

    expect(result.current.shapes).toHaveLength(3);
    expect(result.current.canUndo).toBe(true);
    mockSocket.emit.mockClear();

    // One Undo must remove all 3 diagram shapes and emit exactly 3 shape:remove events (not duplicated in StrictMode)
    act(() => {
      result.current.undo();
    });

    expect(result.current.shapes).toHaveLength(0);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);
    expect(mockSocket.emit.mock.calls.filter(([ev]) => ev === 'shape:remove')).toHaveLength(3);

    mockSocket.emit.mockClear();

    // One Redo must restore all 3 diagram shapes without duplicating them in StrictMode
    act(() => {
      result.current.redo();
    });

    expect(result.current.shapes).toHaveLength(3);
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);
    expect(mockSocket.emit.mock.calls.filter(([ev]) => ev === 'shape:add')).toHaveLength(3);
  });
});
