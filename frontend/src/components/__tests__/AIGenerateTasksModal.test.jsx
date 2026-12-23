import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AIGenerateTasksModal from '../AIGenerateTasksModal';
import Whiteboard from '../../pages/Whiteboard';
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
        state: {
          shapes: [],
          notes: [{ id: 'n1', x: 10, y: 10, text: 'Build login page and unit tests' }]
        },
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

describe('AIGenerateTasksModal & Whiteboard V3.3 Task Generation Integration', () => {
  beforeEach(() => {
    clearAuthToken();
    setAuthToken('jwt-token');
    localStorage.clear();
    Object.keys(listeners).forEach((k) => delete listeners[k]);
    vi.restoreAllMocks();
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
      restore: vi.fn()
    }));
  });

  it('opens from Whiteboard header, shows loading, adds suggested task via task API, and detects stale board changes', async () => {
    let resolveGenerate;
    const generatePromise = new Promise((resolve) => {
      resolveGenerate = resolve;
    });

    const fetchMock = vi.fn(async (url, opts) => {
      if (url === '/api/auth/me') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ user: { id: 1, name: 'Alice', email: 'alice@test.com' } })
        };
      }
      if (url === '/api/boards/21') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 21,
            name: 'Sprint Board',
            role: 'EDITOR',
            data: JSON.stringify({
              shapes: [],
              notes: [{ id: 'n1', x: 10, y: 10, text: 'Build login page and unit tests' }]
            })
          })
        };
      }
      if (url === '/api/boards/21/tasks' && (!opts || !opts.method || opts.method === 'GET')) {
        return {
          ok: true,
          status: 200,
          json: async () => [
            { id: 100, boardId: 21, title: 'Existing board task', status: 'TODO', priority: 'LOW' }
          ]
        };
      }
      if (url === '/api/boards/21/ai/generate-tasks') {
        return generatePromise;
      }
      if (url === '/api/boards/21/tasks' && opts?.method === 'POST') {
        const body = JSON.parse(opts.body);
        return {
          ok: true,
          status: 201,
          json: async () => ({
            id: 101,
            boardId: 21,
            title: body.title,
            priority: body.priority,
            status: 'TODO'
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    vi.stubGlobal('fetch', fetchMock);

    render(
      <AuthProvider>
        <Whiteboard boardId={21} onBackToBoards={vi.fn()} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('whiteboard-page')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /ai assistant/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /ai task generation/i }));
    expect(screen.getByTestId('ai-tasks-modal')).toBeInTheDocument();
    expect(screen.getByTestId('ai-tasks-privacy-notice')).toHaveTextContent(
      /sent to google gemini.*improve google's products.*private or sensitive information/i
    );

    fireEvent.click(screen.getByRole('button', { name: /generate tasks/i }));

    expect(screen.getByTestId('ai-tasks-loading')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^generating tasks\.\.\.$/i })).toBeDisabled();

    await act(async () => {
      resolveGenerate({
        ok: true,
        status: 200,
        json: async () => ({
          suggestedTasks: [
            {
              title: 'Implement login form validation <script>alert(1)</script>',
              priority: 'HIGH',
              reason: 'From sticky note'
            }
          ]
        })
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('ai-tasks-list')).toBeInTheDocument();
    });

    // No automatic POST /tasks until user clicks Add Task
    expect(fetchMock.mock.calls.some(([u, o]) => u === '/api/boards/21/tasks' && o?.method === 'POST')).toBe(false);

    // Plain-text rendering (no raw script tag executed)
    expect(
      screen.getByText('Implement login form validation <script>alert(1)</script>')
    ).toBeInTheDocument();

    // Change priority to MEDIUM before adding
    fireEvent.change(
      screen.getByLabelText('Priority for Implement login form validation <script>alert(1)</script>'),
      { target: { value: 'MEDIUM' } }
    );

    const addBtn = screen.getByRole('button', { name: /\+ add task/i });
    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /✓ added/i })).toBeDisabled();
    });

    const postCall = fetchMock.mock.calls.find(
      ([u, o]) => u === '/api/boards/21/tasks' && o?.method === 'POST'
    );
    expect(postCall).toBeTruthy();
    expect(JSON.parse(postCall[1].body)).toEqual({
      title: 'Implement login form validation <script>alert(1)</script>',
      priority: 'MEDIUM',
      status: 'TODO'
    });

    // Simulate collaborator modifying a sticky note -> triggers stale warning banner
    act(() => {
      listeners['note:update']({
        id: 'op-note-edit',
        boardId: 21,
        noteId: 'n1',
        updates: { text: 'Updated brainstorming note' },
        timestamp: Date.now()
      });
    });

    expect(screen.getByTestId('ai-tasks-stale-banner')).toHaveTextContent(/regenerate tasks/i);

    // Close modal
    fireEvent.click(screen.getByRole('button', { name: /close ai task generation/i }));
    expect(screen.queryByTestId('ai-tasks-modal')).not.toBeInTheDocument();
  });

  it('allows VIEWER to preview and regenerate suggestions while disabling Add Task buttons', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          suggestedTasks: [
            { title: 'Review Q4 metrics', priority: 'LOW', reason: 'Board overview' }
          ]
        })
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ suggestedTasks: [] })
      });

    vi.stubGlobal('fetch', fetchMock);
    const onAddTask = vi.fn();

    render(
      <AIGenerateTasksModal
        boardId={21}
        notes={[{ id: 'n1', text: 'Q4 metrics review' }]}
        shapes={[]}
        tasks={[]}
        readOnly={true}
        onAddTask={onAddTask}
        isOpen={true}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByTestId('ai-tasks-readonly-note')).toHaveTextContent(
      /view-only access.*only owners and editors can add tasks/i
    );

    fireEvent.click(screen.getByRole('button', { name: /generate tasks/i }));

    await waitFor(() => {
      expect(screen.getByText('Review Q4 metrics')).toBeInTheDocument();
    });

    const addBtn = screen.getByRole('button', { name: /\+ add task/i });
    expect(addBtn).toBeDisabled();
    fireEvent.click(addBtn);
    expect(onAddTask).not.toHaveBeenCalled();

    // Regenerate returns empty suggestions -> shows empty state
    fireEvent.click(screen.getByRole('button', { name: /regenerate tasks/i }));
    await waitFor(() => {
      expect(screen.getByTestId('ai-tasks-empty')).toBeInTheDocument();
    });
  });

  it('displays clear error message on rate limit or API error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 429,
        json: async () => ({ error: 'AI is busy. Please try again later.' })
      }))
    );

    render(
      <AIGenerateTasksModal
        boardId={21}
        notes={[{ id: 'n1', text: 'Note 1' }]}
        isOpen={true}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /generate tasks/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/ai is busy\. please try again later/i);
    });
    expect(screen.queryByTestId('ai-tasks-content')).not.toBeInTheDocument();
  });
});
