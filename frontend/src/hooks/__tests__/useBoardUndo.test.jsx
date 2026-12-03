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
});
