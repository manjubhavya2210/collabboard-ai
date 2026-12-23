import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Whiteboard from '../Whiteboard';
import { AuthProvider } from '../../context/AuthContext';
import { setAuthToken, clearAuthToken } from '../../utils/api';

const listeners = {};
const mockSocket = {
  connected: true,
  on: vi.fn((ev, cb) => {
    listeners[ev] = cb;
  }),
  off: vi.fn((ev) => {
    delete listeners[ev];
  }),
  emit: vi.fn((ev, _payload, ack) => {
    if (ev === 'board:join' && typeof ack === 'function') {
      ack({
        ok: true,
        state: { shapes: [], notes: [] },
        users: [
          { id: 1, name: 'Alice', role: 'OWNER' },
          { id: 2, name: 'Bob', role: 'VIEWER' }
        ]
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

describe('Whiteboard Phase 4 Real-Time Collaboration UI', () => {
  beforeEach(() => {
    clearAuthToken();
    localStorage.clear();
    Object.keys(listeners).forEach((k) => delete listeners[k]);
    vi.restoreAllMocks();
    mockSocket.connected = true;
    mockSocket.on.mockClear();
    mockSocket.off.mockClear();
    mockSocket.emit.mockClear();
    mockSocket.disconnect.mockClear();

    global.ResizeObserver = class {
      observe() {}
      disconnect() {}
    };
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
      clearRect: vi.fn(),
      scale: vi.fn(),
      resetTransform: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      strokeRect: vi.fn()
    }));
  });

  function stubApi(role = 'OWNER') {
    setAuthToken('jwt-token');
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (url === '/api/auth/me') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ user: { id: 1, name: 'Alice', email: 'alice@test.com' } })
        };
      }
      if (url === '/api/boards/9') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 9, name: 'Realtime Board', role, data: '{}' })
        };
      }
      if (url === '/api/boards/9/tasks') {
        return { ok: true, status: 200, json: async () => [] };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }));
  }

  it('displays presence, live cursors, remote notes/tasks, and reconnecting banner on disconnect', async () => {
    stubApi('OWNER');

    render(
      <AuthProvider>
        <Whiteboard boardId={9} onBackToBoards={vi.fn()} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('whiteboard-page')).toBeInTheDocument();
    });

    act(() => {
      listeners.connect();
    });

    // Online presence rendered in header
    expect(screen.getByTestId('presence-bar')).toHaveTextContent('Alice');
    expect(screen.getByTestId('presence-bar')).toHaveTextContent('Bob');
    expect(screen.getByText('● Live')).toBeInTheDocument();

    // Remote cursor, note, and task arrive
    act(() => {
      listeners['cursor:move']({ boardId: 9, userId: 2, name: 'Bob', x: 80, y: 120 });
      listeners['note:add']({
        id: 'op-note-1',
        boardId: 9,
        note: { id: 'n-remote', x: 40, y: 40, text: 'Synced Sticky Note' }
      });
      listeners['task:created']({
        boardId: 9,
        task: { id: 55, boardId: 9, title: 'Synced Task', status: 'TODO', priority: 'HIGH' }
      });
    });

    expect(screen.getByDisplayValue('Synced Sticky Note')).toBeInTheDocument();
    expect(screen.getByText('Synced Task')).toBeInTheDocument();
    expect(screen.getByText('Bob', { selector: '.remote-cursor-label' })).toBeInTheDocument();

    // Simulate disconnect -> reconnecting banner shown
    act(() => {
      mockSocket.connected = false;
      listeners.disconnect();
    });
    expect(screen.getByTestId('reconnecting-banner')).toHaveTextContent(/reconnecting/i);

    // Simulate reconnect -> banner clears
    act(() => {
      mockSocket.connected = true;
      listeners.connect();
    });
    expect(screen.queryByTestId('reconnecting-banner')).not.toBeInTheDocument();
  });

  it('VIEWER receives live updates while editing controls remain disabled', async () => {
    stubApi('VIEWER');

    render(
      <AuthProvider>
        <Whiteboard boardId={9} onBackToBoards={vi.fn()} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('whiteboard-page')).toBeInTheDocument();
    });

    act(() => {
      listeners.connect();
    });

    // Toolbar drawing tools are disabled for VIEWER
    expect(screen.getByRole('button', { name: /pen tool/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /add sticky note/i })).toBeDisabled();
    expect(screen.getByText('👁️ View Only')).toBeInTheDocument();

    // VIEWER still receives remote note & task updates
    act(() => {
      listeners['note:add']({
        id: 'op-v-note',
        boardId: 9,
        note: { id: 'n-v', x: 20, y: 20, text: 'Owner Note' }
      });
      listeners['task:created']({
        boardId: 9,
        task: { id: 77, boardId: 9, title: 'Owner Task', status: 'IN_PROGRESS', priority: 'MEDIUM' }
      });
    });

    const noteTextarea = screen.getByDisplayValue('Owner Note');
    expect(noteTextarea).toHaveAttribute('readonly');
    expect(screen.getByText('Owner Task')).toBeInTheDocument();
  });

  it('updates role and permissions immediately without page refresh on EDITOR <-> VIEWER and reconnect', async () => {
    setAuthToken('jwt-token');
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (url === '/api/auth/me') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ user: { id: 1, name: 'Bob', email: 'bob@test.com' } })
        };
      }
      if (url === '/api/boards/9') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 9,
            name: 'Realtime Board',
            role: 'EDITOR',
            data: JSON.stringify({
              shapes: [],
              notes: [{ id: 'n1', x: 20, y: 20, text: 'Collab Idea' }]
            })
          })
        };
      }
      if (url === '/api/boards/9/tasks') {
        return { ok: true, status: 200, json: async () => [] };
      }
      if (url === '/api/boards/9/ai/generate-diagram') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            title: 'Flow',
            style: 'flowchart',
            layout: 'horizontal',
            nodeCount: 1,
            edgeCount: 0,
            shapes: [{ id: 'd1', type: 'rectangle', x: 80, y: 80, width: 170, height: 70, label: 'Start' }]
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }));

    render(
      <AuthProvider>
        <Whiteboard boardId={9} onBackToBoards={vi.fn()} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('whiteboard-page')).toBeInTheDocument();
    });

    mockSocket.emit.mockImplementationOnce((ev, _payload, ack) => {
      if (ev === 'board:join' && typeof ack === 'function') {
        ack({
          ok: true,
          role: 'EDITOR',
          state: { shapes: [], notes: [{ id: 'n1', x: 20, y: 20, text: 'Collab Idea' }] },
          users: [
            { id: 1, name: 'Bob', role: 'EDITOR' },
            { id: 2, name: 'Alice', role: 'OWNER' }
          ]
        });
      }
    });

    act(() => {
      listeners.connect();
    });

    // Initially EDITOR: editing tools & diagram preview modal open
    expect(screen.getByRole('button', { name: /pen tool/i })).not.toBeDisabled();
    expect(screen.getByPlaceholderText('New task title...')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Collab Idea')).not.toHaveAttribute('readonly');

    // Open Diagram modal & generate preview so we also verify live button toggle inside modal
    fireEvent.click(screen.getByRole('button', { name: /ai assistant/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /ai diagram generation/i }));
    fireEvent.change(screen.getByLabelText(/describe the diagram/i), {
      target: { value: 'Simple start diagram' }
    });
    fireEvent.click(screen.getByRole('button', { name: /generate diagram/i }));
    await waitFor(() => {
      expect(screen.getByTestId('ai-diagram-preview')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /insert onto board/i })).not.toBeDisabled();

    // Real-time demotion EDITOR -> VIEWER (without page refresh!)
    act(() => {
      listeners['board:role_updated']({ boardId: 9, userId: 1, role: 'VIEWER' });
    });

    expect(screen.getByRole('button', { name: /pen tool/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /add sticky note/i })).toBeDisabled();
    expect(screen.getByText('👁️ View Only')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('New task title...')).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('Collab Idea')).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: /insert onto board/i })).toBeDisabled();

    // Real-time promotion VIEWER -> EDITOR (without page refresh!)
    act(() => {
      listeners['board:role_updated']({ boardId: 9, userId: 1, role: 'EDITOR' });
    });

    expect(screen.getByRole('button', { name: /pen tool/i })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: /add sticky note/i })).not.toBeDisabled();
    expect(screen.getByPlaceholderText('New task title...')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Collab Idea')).not.toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: /insert onto board/i })).not.toBeDisabled();

    // Role changed while disconnected -> reconnect sync via board:join ack updates UI
    mockSocket.emit.mockImplementationOnce((ev, _payload, ack) => {
      if (ev === 'board:join' && typeof ack === 'function') {
        ack({
          ok: true,
          role: 'VIEWER',
          state: { shapes: [], notes: [{ id: 'n1', x: 20, y: 20, text: 'Collab Idea' }] },
          users: [{ id: 1, name: 'Bob', role: 'VIEWER' }]
        });
      }
    });

    act(() => {
      mockSocket.connected = false;
      listeners.disconnect();
      mockSocket.connected = true;
      listeners.connect();
    });

    expect(screen.getByText('👁️ View Only')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /pen tool/i })).toBeDisabled();
  });
});
