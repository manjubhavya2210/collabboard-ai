import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Whiteboard from '../../pages/Whiteboard';
import { AuthProvider } from '../../context/AuthContext';
import { setAuthToken, clearAuthToken } from '../../utils/api';

const mockSocket = {
  connected: true,
  on: vi.fn(),
  off: vi.fn(),
  emit: vi.fn((event, _payload, ack) => {
    if (event === 'board:join' && typeof ack === 'function') {
      ack({
        ok: true,
        state: { shapes: [], notes: [] },
        users: [{ id: 1, name: 'Alice' }]
      });
    }
  }),
  disconnect: vi.fn()
};

vi.mock('../../utils/socket', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    createBoardSocket: vi.fn(() => mockSocket),
    disconnectActiveSocket: vi.fn()
  };
});

describe('AI Brainstorming Assistant UI & Workflow', () => {
  beforeEach(() => {
    clearAuthToken();
    localStorage.clear();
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

  function setupFetch(role = 'OWNER', brainstormHandler) {
    setAuthToken('jwt-token');
    const fetchMock = vi.fn(async (url, opts) => {
      if (url === '/api/auth/me') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ user: { id: 1, name: 'Alice', email: 'alice@test.com' } })
        };
      }
      if (url === '/api/boards/31') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 31,
            name: 'Product Roadmap',
            role,
            data: JSON.stringify({
              shapes: [],
              notes: [{ id: 'n1', x: 30, y: 30, width: 180, height: 180, text: 'Improve onboarding' }]
            })
          })
        };
      }
      if (url === '/api/boards/31/tasks') {
        return { ok: true, status: 200, json: async () => [] };
      }
      if (url === '/api/boards/31/ai/brainstorm' && opts?.method === 'POST') {
        return brainstormHandler(opts);
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('opens from AI Assistant menu, shows loading, renders ideas, adds selected as sticky notes, and regenerates', async () => {
    let resolveCall;
    let callCount = 0;

    const fetchMock = setupFetch('OWNER', (opts) => {
      callCount += 1;
      const parsedBody = JSON.parse(opts.body);
      if (callCount === 1) {
        expect(parsedBody.focusPrompt).toBe('Focus on mobile users');
        return new Promise((resolve) => {
          resolveCall = resolve;
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          ideas: [{ title: 'Fresh Idea', detail: 'Second pass suggestion' }],
          improvements: [],
          solutions: []
        })
      });
    });

    render(
      <AuthProvider>
        <Whiteboard boardId={31} onBackToBoards={vi.fn()} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('whiteboard-page')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /ai assistant/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /ai brainstorming assistant/i }));

    expect(screen.getByTestId('ai-brainstorm-modal')).toBeInTheDocument();
    expect(screen.getByTestId('ai-brainstorm-privacy-notice')).toHaveTextContent(
      /sent to google gemini.*improve google's products.*private or sensitive information/i
    );

    fireEvent.change(screen.getByLabelText(/optional brainstorming focus/i), {
      target: { value: 'Focus on mobile users' }
    });
    fireEvent.click(screen.getByRole('button', { name: /generate ideas/i }));

    expect(screen.getByTestId('ai-brainstorm-loading')).toBeInTheDocument();

    await act(async () => {
      resolveCall({
        ok: true,
        status: 200,
        json: async () => ({
          ideas: [
            { title: '<script>alert(1)</script>Guided Tour', detail: '3-step interactive walkthrough' }
          ],
          improvements: [
            { title: 'Faster Signup', detail: 'Reduce form fields from 6 to 3' }
          ],
          solutions: [
            { title: 'Offline Draft Mode', detail: 'Cache progress locally' }
          ]
        })
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('ai-brainstorm-content')).toBeInTheDocument();
    });

    // Safe plain-text rendering of special characters
    expect(screen.getByTestId('ai-brainstorm-section-ideas')).toHaveTextContent('<script>alert(1)</script>Guided Tour');
    expect(screen.getByTestId('ai-brainstorm-section-improvements')).toHaveTextContent('Faster Signup');
    expect(screen.getByTestId('ai-brainstorm-section-solutions')).toHaveTextContent('Offline Draft Mode');

    // No sticky notes added yet just from generating
    const preNoteAddCalls = mockSocket.emit.mock.calls.filter(([ev]) => ev === 'note:add');
    expect(preNoteAddCalls).toHaveLength(0);

    // Select one idea and click Add Selected as Sticky Notes
    const checkbox = screen.getByRole('checkbox', { name: /select idea: .*guided tour/i });
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: /add selected as sticky notes \(1\)/i }));

    expect(screen.getByTestId('ai-brainstorm-added-msg')).toHaveTextContent(/added 1 sticky note/i);
    const postNoteAddCalls = mockSocket.emit.mock.calls.filter(([ev]) => ev === 'note:add');
    expect(postNoteAddCalls).toHaveLength(1);
    expect(fetchMock.mock.calls.filter(([u]) => u === '/api/boards/31/ai/brainstorm')).toHaveLength(1);

    // Regenerate
    fireEvent.click(screen.getByRole('button', { name: /brainstorm more/i }));
    await waitFor(() => {
      expect(screen.getByText('Fresh Idea')).toBeInTheDocument();
    });
  });

  it('handles VIEWER read-only mode, error state, and empty suggestions safely', async () => {
    let attempt = 0;
    setupFetch('VIEWER', async () => {
      attempt += 1;
      if (attempt === 1) {
        return {
          ok: false,
          status: 503,
          json: async () => ({ error: 'AI is busy. Please try again later.' })
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ ideas: [], improvements: [], solutions: [] })
      };
    });

    render(
      <AuthProvider>
        <Whiteboard boardId={31} onBackToBoards={vi.fn()} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('whiteboard-page')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /ai assistant/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /ai brainstorming assistant/i }));

    expect(screen.getByTestId('ai-brainstorm-readonly-note')).toHaveTextContent(/view-only access/i);

    fireEvent.click(screen.getByRole('button', { name: /generate ideas/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('AI is busy. Please try again later.');
    });

    fireEvent.click(screen.getByRole('button', { name: /generate ideas/i }));
    await waitFor(() => {
      expect(screen.getByTestId('ai-brainstorm-empty')).toBeInTheDocument();
    });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add selected as sticky notes/i })).not.toBeInTheDocument();
  });
});
