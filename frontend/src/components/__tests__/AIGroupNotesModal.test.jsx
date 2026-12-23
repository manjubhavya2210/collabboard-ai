import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AIGroupNotesModal from '../AIGroupNotesModal';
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
          notes: [
            { id: 'n1', x: 20, y: 20, text: 'Improve login security', color: '#fef08a' },
            { id: 'n2', x: 40, y: 40, text: 'Add password reset', color: '#fef08a' },
            { id: 'n3', x: 60, y: 60, text: 'Design dashboard', color: '#bae6fd' },
            { id: 'n4', x: 80, y: 80, text: 'Add dashboard analytics', color: '#bae6fd' },
            { id: 'n5', x: 100, y: 100, text: 'Buy snacks', color: '#bbf7d0' }
          ]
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

const SAMPLE_NOTES = [
  { id: 'n1', x: 20, y: 20, text: 'Improve login security', color: '#fef08a' },
  { id: 'n2', x: 40, y: 40, text: 'Add password reset', color: '#fef08a' },
  { id: 'n3', x: 60, y: 60, text: 'Design dashboard', color: '#bae6fd' },
  { id: 'n4', x: 80, y: 80, text: 'Add dashboard analytics', color: '#bae6fd' },
  { id: 'n5', x: 100, y: 100, text: 'Buy snacks', color: '#bbf7d0' }
];

describe('AIGroupNotesModal & Whiteboard V3.2 Grouping Integration', () => {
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

  it('opens AI grouping modal from Whiteboard header, displays privacy notice, and closes cleanly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (url === '/api/auth/me') {
          return {
            ok: true,
            status: 200,
            json: async () => ({ user: { id: 1, name: 'Alice', email: 'alice@test.com' } })
          };
        }
        if (url === '/api/boards/15') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: 15,
              name: 'Planning Board',
              role: 'EDITOR',
              data: JSON.stringify({ shapes: [], notes: SAMPLE_NOTES })
            })
          };
        }
        if (url === '/api/boards/15/tasks') {
          return { ok: true, status: 200, json: async () => [] };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      })
    );

    render(
      <AuthProvider>
        <Whiteboard boardId={15} onBackToBoards={vi.fn()} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('whiteboard-page')).toBeInTheDocument();
    });

    // Open AI Assistant menu first to inspect privacy notice and launch AI Sticky-Note Grouping
    fireEvent.click(screen.getByRole('button', { name: /ai assistant/i }));
    expect(screen.getByTestId('ai-privacy-notice')).toHaveTextContent(
      /sent to google gemini.*improve google's products.*private or sensitive information/i
    );
    fireEvent.click(screen.getByRole('menuitem', { name: /ai sticky-note grouping/i }));

    expect(screen.getByTestId('ai-grouping-modal')).toBeInTheDocument();
    expect(screen.getByTestId('ai-grouping-privacy-notice')).toHaveTextContent(
      /sent to google gemini.*improve google's products.*private or sensitive information/i
    );

    fireEvent.click(screen.getByRole('button', { name: /close ai grouping/i }));
    expect(screen.queryByTestId('ai-grouping-modal')).not.toBeInTheDocument();
  });

  it('shows loading state, renders groups & ungrouped notes, and supports regeneration', async () => {
    let resolveFirst;
    const firstPromise = new Promise((resolve) => {
      resolveFirst = resolve;
    });

    const mockFetch = vi
      .fn()
      .mockImplementationOnce(() => firstPromise)
      .mockImplementationOnce(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          groups: [
            {
              id: 'group-1',
              name: 'Refreshed Security & Dashboard',
              description: 'Regenerated merged topic suggestion.',
              noteIds: ['n1', 'n2', 'n3', 'n4']
            }
          ],
          ungroupedNoteIds: ['n5']
        })
      }));

    vi.stubGlobal('fetch', mockFetch);

    render(
      <AIGroupNotesModal
        boardId={15}
        notes={SAMPLE_NOTES}
        isOpen={true}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /generate groups/i }));

    expect(screen.getByTestId('ai-grouping-loading')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^grouping\.\.\.$/i })).toBeDisabled();

    await act(async () => {
      resolveFirst({
        ok: true,
        status: 200,
        json: async () => ({
          groups: [
            {
              id: 'group-1',
              name: 'Authentication and Security',
              description: 'Notes about login hardening.',
              noteIds: ['n1', 'n2']
            },
            {
              id: 'group-2',
              name: 'Dashboard Improvements',
              description: 'Notes about dashboard UI.',
              noteIds: ['n3', 'n4']
            }
          ],
          ungroupedNoteIds: ['n5']
        })
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('ai-grouping-content')).toBeInTheDocument();
    });

    expect(screen.getByText('Authentication and Security')).toBeInTheDocument();
    expect(screen.getByText('Notes about login hardening.')).toBeInTheDocument();
    expect(screen.getByText('Dashboard Improvements')).toBeInTheDocument();
    expect(screen.getByText('Improve login security')).toBeInTheDocument();
    expect(screen.getByTestId('ai-group-ungrouped')).toHaveTextContent('Buy snacks');

    // Regenerate suggestions
    fireEvent.click(screen.getByRole('button', { name: /regenerate groups/i }));

    await waitFor(() => {
      expect(screen.getByText('Refreshed Security & Dashboard')).toBeInTheDocument();
    });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch).toHaveBeenLastCalledWith(
      '/api/boards/15/ai/group-sticky-notes',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('displays error message cleanly on failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 429,
        json: async () => ({ error: 'AI is busy. Please try again later.' })
      }))
    );

    render(
      <AIGroupNotesModal
        boardId={15}
        notes={SAMPLE_NOTES}
        isOpen={true}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /generate groups/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/ai is busy\. please try again later/i);
    });
    expect(screen.queryByTestId('ai-grouping-content')).not.toBeInTheDocument();
  });

  it('detects board note edits/deletions while results are open without modifying sticky notes', async () => {
    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/auth/me') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ user: { id: 1, name: 'Alice', email: 'alice@test.com' } })
        };
      }
      if (url === '/api/boards/15') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 15,
            name: 'Live Board',
            role: 'OWNER',
            data: JSON.stringify({ shapes: [], notes: SAMPLE_NOTES })
          })
        };
      }
      if (url === '/api/boards/15/tasks') {
        return { ok: true, status: 200, json: async () => [] };
      }
      if (url === '/api/boards/15/ai/group-sticky-notes') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            groups: [
              {
                id: 'group-1',
                name: 'Auth',
                description: 'Security items',
                noteIds: ['n1', 'n2']
              }
            ],
            ungroupedNoteIds: ['n3', 'n4', 'n5']
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    vi.stubGlobal('fetch', fetchMock);

    render(
      <AuthProvider>
        <Whiteboard boardId={15} onBackToBoards={vi.fn()} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('whiteboard-page')).toBeInTheDocument();
    });

    act(() => {
      listeners.connect();
    });

    // Open grouping modal and generate groups
    fireEvent.click(screen.getByRole('button', { name: /ai assistant/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /ai sticky-note grouping/i }));
    fireEvent.click(screen.getByRole('button', { name: /generate groups/i }));

    await waitFor(() => {
      expect(screen.getByTestId('ai-grouping-content')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('ai-group-stale-banner')).not.toBeInTheDocument();

    // Verify generating groups did NOT emit any socket mutations or PUT /api/boards/15 saves
    const emittedEvents = mockSocket.emit.mock.calls.map(([ev]) => ev);
    expect(emittedEvents).not.toContain('note:update');
    expect(emittedEvents).not.toContain('note:remove');
    expect(fetchMock.mock.calls.some(([u, opts]) => u === '/api/boards/15' && opts?.method === 'PUT')).toBe(false);

    // Sticky notes on the board keep their exact original positions and text
    const noteEl = screen.getByTestId('sticky-note-n1');
    expect(noteEl.style.left).toBe('20px');
    expect(noteEl.style.top).toBe('20px');

    // Simulate collaborator editing a sticky note over Socket.io while results are open
    act(() => {
      listeners['note:update']({
        id: 'op-remote-edit',
        boardId: 15,
        noteId: 'n1',
        updates: { text: 'Updated login security requirement' },
        timestamp: Date.now()
      });
    });

    expect(screen.getByTestId('ai-group-stale-banner')).toHaveTextContent(
      /sticky notes have changed.*regenerate groups/i
    );

    // Simulate collaborator deleting another sticky note
    act(() => {
      listeners['note:remove']({
        id: 'op-remote-del',
        boardId: 15,
        noteId: 'n5',
        timestamp: Date.now()
      });
    });

    expect(screen.getByTestId('ai-group-stale-banner')).toBeInTheDocument();
  });
});
