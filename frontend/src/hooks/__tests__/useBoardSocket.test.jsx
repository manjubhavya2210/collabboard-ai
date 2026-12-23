import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useBoardSocket, applyBoardOperation } from '../useBoardSocket';
import { setAuthToken, clearAuthToken } from '../../utils/api';

const mockListeners = {};
const mockSocket = {
  connected: true,
  on: vi.fn((event, cb) => {
    mockListeners[event] = cb;
  }),
  emit: vi.fn((event, payload, ack) => {
    if (event === 'board:join' && typeof ack === 'function') {
      ack({
        ok: true,
        state: { shapes: [{ id: 's-sync', type: 'line' }], notes: [] },
        users: [{ id: 1, name: 'Alice', role: 'OWNER' }]
      });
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

describe('useBoardSocket hook', () => {
  beforeEach(() => {
    clearAuthToken();
    setAuthToken('jwt-token');
    Object.keys(mockListeners).forEach((k) => delete mockListeners[k]);
    mockSocket.connected = true;
    mockSocket.on.mockClear();
    mockSocket.emit.mockClear();
    mockSocket.disconnect.mockClear();
  });

  it('connects, joins board, handles reconnect with full resync, and prevents echo', () => {
    const onFullStateSync = vi.fn();
    const onRemoteOperation = vi.fn();

    const { result } = renderHook(() =>
      useBoardSocket({
        boardId: 7,
        canEdit: true,
        onFullStateSync,
        onRemoteOperation
      })
    );

    // Trigger connect
    act(() => {
      mockListeners.connect();
    });

    expect(result.current.connectionStatus).toBe('connected');
    expect(onFullStateSync).toHaveBeenCalledWith({
      shapes: [{ id: 's-sync', type: 'line' }],
      notes: []
    });
    expect(result.current.onlineUsers).toHaveLength(1);

    // Send operation and verify echo with same op.id is ignored
    let sentOk;
    act(() => {
      sentOk = result.current.sendOperation('shape:add', {
        shape: { id: 's1', type: 'pen', points: [] }
      });
    });
    expect(sentOk).toBe(true);
    const emittedOp = mockSocket.emit.mock.calls.find((c) => c[0] === 'shape:add')[1];
    expect(emittedOp.id).toBeTruthy();

    // Simulate echo back with same op.id -> must be ignored
    act(() => {
      mockListeners['shape:add']({ ...emittedOp });
    });
    expect(onRemoteOperation).not.toHaveBeenCalled();

    // Simulate remote op from another client -> must be applied
    act(() => {
      mockListeners['shape:add']({
        id: 'remote-op-1',
        boardId: 7,
        shape: { id: 's-remote', type: 'rectangle' }
      });
    });
    expect(onRemoteOperation).toHaveBeenCalledTimes(1);

    // Simulate disconnect -> reconnecting state
    act(() => {
      mockSocket.connected = false;
      mockListeners.disconnect();
    });
    expect(result.current.connectionStatus).toBe('reconnecting');

    // Simulate reconnect -> re-joins and resyncs
    act(() => {
      mockSocket.connected = true;
      mockListeners.connect();
    });
    expect(result.current.connectionStatus).toBe('connected');
    expect(onFullStateSync).toHaveBeenCalledTimes(2);
  });

  it('invokes onRoleUpdated on board:role_updated events and reconnect ack', () => {
    const onRoleUpdated = vi.fn();

    renderHook(() =>
      useBoardSocket({
        boardId: 7,
        canEdit: true,
        onRoleUpdated
      })
    );

    mockSocket.emit.mockImplementation((ev, _payload, ack) => {
      if (ev === 'board:join' && typeof ack === 'function') {
        ack({ ok: true, role: 'EDITOR', state: { shapes: [], notes: [] }, users: [] });
      }
    });

    act(() => {
      mockListeners.connect();
    });
    expect(onRoleUpdated).toHaveBeenLastCalledWith('EDITOR');

    act(() => {
      mockListeners['board:role_updated']({ boardId: 7, userId: 2, role: 'VIEWER' });
    });
    expect(onRoleUpdated).toHaveBeenLastCalledWith('VIEWER');

    // Reconnect after role changed while offline
    mockSocket.emit.mockImplementation((ev, _payload, ack) => {
      if (ev === 'board:join' && typeof ack === 'function') {
        ack({ ok: true, role: 'EDITOR', state: { shapes: [], notes: [] }, users: [] });
      }
    });

    act(() => {
      mockSocket.connected = false;
      mockListeners.disconnect();
      mockSocket.connected = true;
      mockListeners.connect();
    });
    expect(onRoleUpdated).toHaveBeenLastCalledWith('EDITOR');
  });

  it('prevents VIEWER from sending edit operations while allowing receives', () => {
    const onRemoteOperation = vi.fn();

    const { result } = renderHook(() =>
      useBoardSocket({
        boardId: 7,
        canEdit: false,
        onRemoteOperation
      })
    );

    act(() => {
      mockListeners.connect();
    });

    let sentOk;
    act(() => {
      sentOk = result.current.sendOperation('note:add', { note: { id: 'n1', text: 'Hack' } });
    });
    expect(sentOk).toBe(false);
    expect(mockSocket.emit.mock.calls.some((c) => c[0] === 'note:add')).toBe(false);

    // Still receives remote updates
    act(() => {
      mockListeners['note:add']({
        id: 'remote-note-op',
        boardId: 7,
        note: { id: 'n2', text: 'From Owner' }
      });
    });
    expect(onRemoteOperation).toHaveBeenCalledTimes(1);
  });

  it('applyBoardOperation handles all remote operation types and resolves LWW conflicts', () => {
    let state = { shapes: [], notes: [] };

    // shape:add
    state = applyBoardOperation(state, {
      type: 'shape:add',
      shape: { id: 's1', type: 'rectangle', x: 10, y: 20, width: 50, height: 30 }
    });
    expect(state.shapes).toHaveLength(1);

    // shape:update
    state = applyBoardOperation(state, {
      type: 'shape:update',
      shapeId: 's1',
      updates: { x: 99, color: '#ef4444' }
    });
    expect(state.shapes[0]).toMatchObject({ id: 's1', x: 99, color: '#ef4444' });

    // note:add
    state = applyBoardOperation(state, {
      type: 'note:add',
      timestamp: 1000,
      note: { id: 'n1', text: 'Initial' }
    });
    expect(state.notes).toHaveLength(1);

    // note:update (LWW: newer wins, stale loses)
    state = applyBoardOperation(state, {
      type: 'note:update',
      noteId: 'n1',
      timestamp: 2000,
      updates: { text: 'Newer' }
    });
    expect(state.notes[0].text).toBe('Newer');

    state = applyBoardOperation(state, {
      type: 'note:update',
      noteId: 'n1',
      timestamp: 1500,
      updates: { text: 'Stale' }
    });
    expect(state.notes[0].text).toBe('Newer');

    // board:clear clears shapes while keeping notes
    state = applyBoardOperation(state, { type: 'board:clear' });
    expect(state.shapes).toEqual([]);
    expect(state.notes).toHaveLength(1);

    // shape:remove & note:remove
    state = applyBoardOperation(state, {
      type: 'shape:add',
      shape: { id: 's2', type: 'line' }
    });
    state = applyBoardOperation(state, { type: 'shape:remove', shapeId: 's2' });
    expect(state.shapes).toHaveLength(0);

    state = applyBoardOperation(state, { type: 'note:remove', noteId: 'n1' });
    expect(state.notes).toHaveLength(0);

    // Unknown operation leaves state unchanged
    const beforeUnknown = state;
    expect(applyBoardOperation(state, { type: 'unknown:op' })).toBe(beforeUnknown);
  });

  it('tracks live cursors, prunes offline cursors on presence:update, and emits board:leave on unmount', () => {
    const { result, unmount } = renderHook(() =>
      useBoardSocket({
        boardId: 7,
        canEdit: true
      })
    );

    act(() => {
      mockListeners.connect();
    });

    // Remote user joins and moves cursor
    act(() => {
      mockListeners['presence:update']({
        boardId: 7,
        users: [
          { id: 1, name: 'Alice', role: 'OWNER' },
          { id: 2, name: 'Bob', role: 'EDITOR' }
        ]
      });
      mockListeners['cursor:move']({
        boardId: 7,
        userId: 2,
        name: 'Bob',
        x: 120,
        y: 240
      });
    });

    expect(result.current.onlineUsers).toHaveLength(2);
    expect(result.current.remoteCursors[2]).toMatchObject({
      userId: 2,
      name: 'Bob',
      x: 120,
      y: 240
    });

    // Bob leaves -> presence updates and Bob's cursor is removed
    act(() => {
      mockListeners['presence:update']({
        boardId: 7,
        users: [{ id: 1, name: 'Alice', role: 'OWNER' }]
      });
    });

    expect(result.current.onlineUsers).toHaveLength(1);
    expect(result.current.remoteCursors[2]).toBeUndefined();

    // Unmount emits board:leave and disconnects
    unmount();
    expect(mockSocket.emit).toHaveBeenCalledWith('board:leave', { boardId: 7 });
    expect(mockSocket.disconnect).toHaveBeenCalled();
  });

  it('sets connectionStatus to reconnecting on transient connect_error and disconnected on auth error', () => {
    const { result } = renderHook(() =>
      useBoardSocket({
        boardId: 7,
        canEdit: true
      })
    );

    act(() => {
      mockListeners.connect_error(new Error('xhr poll error'));
    });
    expect(result.current.connectionStatus).toBe('reconnecting');

    act(() => {
      mockListeners.connect_error(new Error('Authentication error: Token expired'));
    });
    expect(result.current.connectionStatus).toBe('disconnected');
  });
});
