import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AISummaryModal from '../AISummaryModal';
import Whiteboard from '../../pages/Whiteboard';
import { AuthProvider } from '../../context/AuthContext';
import { setAuthToken, clearAuthToken } from '../../utils/api';

const mockSocket = {
  connected: true,
  on: vi.fn(),
  off: vi.fn(),
  emit: vi.fn((ev, _payload, ack) => {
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

describe('AISummaryModal & Whiteboard AI Summary Integration', () => {
  beforeEach(() => {
    clearAuthToken();
    setAuthToken('jwt-token');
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

  it('opens AI Summary modal from Whiteboard header and closes on close button', async () => {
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
        if (url === '/api/boards/12') {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 12, name: 'Product Board', role: 'VIEWER', data: '{}' })
          };
        }
        if (url === '/api/boards/12/tasks') {
          return { ok: true, status: 200, json: async () => [] };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      })
    );

    render(
      <AuthProvider>
        <Whiteboard boardId={12} onBackToBoards={vi.fn()} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('whiteboard-page')).toBeInTheDocument();
    });

    // Open AI Assistant menu first to inspect privacy notice and launch AI Summary
    fireEvent.click(screen.getByRole('button', { name: /ai assistant/i }));
    expect(screen.getByTestId('ai-privacy-notice')).toHaveTextContent(
      /sent to google gemini.*improve google's products.*private or sensitive information/i
    );
    fireEvent.click(screen.getByRole('menuitem', { name: /ai summary/i }));

    expect(screen.getByTestId('ai-summary-modal')).toBeInTheDocument();
    expect(screen.getByTestId('ai-modal-privacy-notice')).toHaveTextContent(
      /sent to google gemini.*improve google's products.*private or sensitive information/i
    );

    fireEvent.click(screen.getByRole('button', { name: /close ai summary/i }));
    expect(screen.queryByTestId('ai-summary-modal')).not.toBeInTheDocument();
  });

  it('shows loading state, renders structured AI summary, and supports regeneration', async () => {
    let resolveFirst;
    const firstResponsePromise = new Promise((resolve) => {
      resolveFirst = resolve;
    });

    const mockFetch = vi
      .fn()
      .mockImplementationOnce(() => firstResponsePromise)
      .mockImplementationOnce(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          summary: 'Regenerated executive summary.',
          keyIdeas: ['Launch MVP on Friday'],
          completedTasks: ['Setup auth'],
          pendingTasks: ['Deploy staging'],
          suggestedNextSteps: ['Run smoke tests']
        })
      }));

    vi.stubGlobal('fetch', mockFetch);

    render(<AISummaryModal boardId={12} isOpen={true} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /generate summary/i }));

    // Loading state visible while request is in flight
    expect(screen.getByTestId('ai-summary-loading')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /generating/i })).toBeDisabled();

    // Resolve first API response
    await act(async () => {
      resolveFirst({
        ok: true,
        status: 200,
        json: async () => ({
          summary: 'Initial board summary.',
          keyIdeas: ['Sticky note idea A'],
          completedTasks: ['Done task 1'],
          pendingTasks: ['Pending task 2'],
          suggestedNextSteps: ['Review PR']
        })
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('ai-summary-content')).toBeInTheDocument();
    });

    expect(screen.getByText('Initial board summary.')).toBeInTheDocument();
    expect(screen.getByText('Sticky note idea A')).toBeInTheDocument();
    expect(screen.getByText('Done task 1')).toBeInTheDocument();
    expect(screen.getByText('Pending task 2')).toBeInTheDocument();
    expect(screen.getByText('Review PR')).toBeInTheDocument();

    // Regenerate summary
    const regenBtn = screen.getByRole('button', { name: /regenerate summary/i });
    fireEvent.click(regenBtn);

    await waitFor(() => {
      expect(screen.getByText('Regenerated executive summary.')).toBeInTheDocument();
    });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch).toHaveBeenLastCalledWith(
      '/api/boards/12/ai/summary',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('displays clear error message when AI quota is busy or API returns an error', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        json: async () => ({
          error: 'AI is busy. Please try again later.'
        })
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({
          error: 'Board has no content to summarize. Add shapes, sticky notes, or tasks first.'
        })
      });

    vi.stubGlobal('fetch', mockFetch);

    render(<AISummaryModal boardId={12} isOpen={true} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /generate summary/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/ai is busy\. please try again later/i);
    });
    expect(screen.queryByTestId('ai-summary-content')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /generate summary/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/no content to summarize/i);
    });
  });
});
