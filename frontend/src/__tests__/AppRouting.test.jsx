import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import App, { getBoardIdFromPath } from '../App';
import { setAuthToken, clearAuthToken } from '../utils/api';

const mockSocket = {
  connected: true,
  on: vi.fn(),
  off: vi.fn(),
  emit: vi.fn((event, _payload, ack) => {
    if (event === 'board:join' && typeof ack === 'function') {
      ack({ ok: true, state: { shapes: [], notes: [] }, users: [] });
    }
  }),
  disconnect: vi.fn()
};

vi.mock('../utils/socket', async () => {
  const actual = await vi.importActual('../utils/socket');
  return {
    ...actual,
    createBoardSocket: vi.fn(() => mockSocket)
  };
});

describe('App URL routing & board refresh persistence', () => {
  beforeEach(() => {
    clearAuthToken();
    localStorage.clear();
    window.history.replaceState({}, '', '/');
    vi.restoreAllMocks();
    mockSocket.on.mockClear();
    mockSocket.off.mockClear();
    mockSocket.emit.mockClear();
    mockSocket.disconnect.mockClear();

    // Minimal canvas / ResizeObserver stubs for Whiteboard rendering in jsdom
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

  function setupAuthenticatedFetch(boardId = 7, boardName = 'Sprint Board') {
    setAuthToken('valid-jwt-token');
    const mockFetch = vi.fn(async (url) => {
      if (url === '/api/auth/me') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ user: { id: 1, name: 'Alice', email: 'alice@example.com' } })
        };
      }
      if (url === '/api/boards') {
        return {
          ok: true,
          status: 200,
          json: async () => [
            { id: boardId, name: boardName, role: 'OWNER', tasks: [], createdAt: '2026-12-01' }
          ]
        };
      }
      if (url === '/api/boards/shared') {
        return { ok: true, status: 200, json: async () => [] };
      }
      if (url === `/api/boards/${boardId}`) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: boardId,
            name: boardName,
            role: 'OWNER',
            data: JSON.stringify({ shapes: [], notes: [] })
          })
        };
      }
      if (url === `/api/boards/${boardId}/tasks`) {
        return { ok: true, status: 200, json: async () => [] };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });
    vi.stubGlobal('fetch', mockFetch);
    return mockFetch;
  }

  it('getBoardIdFromPath parses valid /boards/:id URLs and rejects invalid paths', () => {
    expect(getBoardIdFromPath('/')).toBeNull();
    expect(getBoardIdFromPath('/boards')).toBeNull();
    expect(getBoardIdFromPath('/boards/abc')).toBeNull();
    expect(getBoardIdFromPath('/boards/0')).toBeNull();
    expect(getBoardIdFromPath('/boards/42')).toBe(42);
    expect(getBoardIdFromPath('/boards/42/')).toBe(42);
  });

  it('updates URL to /boards/:id on open, returns to / on Back to Boards, and supports browser Back/Forward', async () => {
    setupAuthenticatedFetch(7, 'Sprint Board');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('board-card-7')).toBeInTheDocument();
    });

    // Open board -> URL updates to /boards/7
    fireEvent.click(screen.getByTestId('board-card-7'));
    await waitFor(() => {
      expect(screen.getByTestId('whiteboard-page')).toBeInTheDocument();
    });
    expect(window.location.pathname).toBe('/boards/7');

    // Click "← All Boards" -> returns to dashboard and URL becomes /
    fireEvent.click(screen.getByRole('button', { name: /back to all boards/i }));
    await waitFor(() => {
      expect(screen.getByTestId('boards-page')).toBeInTheDocument();
    });
    expect(window.location.pathname).toBe('/');

    // Simulate browser Back to /boards/7
    act(() => {
      window.history.pushState({ boardId: 7 }, '', '/boards/7');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('whiteboard-page')).toBeInTheDocument();
    });

    // Simulate browser Back to /
    act(() => {
      window.history.pushState({}, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('boards-page')).toBeInTheDocument();
    });
  });

  it('reopens the same board when refreshing at /boards/:id and clears URL on logout', async () => {
    setupAuthenticatedFetch(7, 'Sprint Board');
    window.history.replaceState({}, '', '/boards/7');

    render(<App />);

    // First shows auth check spinner, then reopens Whiteboard for board 7
    await waitFor(() => {
      expect(screen.getByTestId('whiteboard-page')).toBeInTheDocument();
    });
    expect(window.location.pathname).toBe('/boards/7');
    expect(screen.getByText(/Sprint Board/)).toBeInTheDocument();

    // Logout via AccountMenu resets URL to / and shows LoginPage
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /log out/i }));
    await waitFor(() => {
      expect(screen.getByTestId('login-page')).toBeInTheDocument();
    });
    expect(window.location.pathname).toBe('/');
  });

  it('navigates to /profile via Account Settings and returns to / on Back to Boards', async () => {
    setupAuthenticatedFetch(7, 'Sprint Board');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('boards-page')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /account menu/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /account settings/i }));

    await waitFor(() => {
      expect(screen.getByTestId('profile-page')).toBeInTheDocument();
    });
    expect(window.location.pathname).toBe('/profile');

    fireEvent.click(screen.getByRole('button', { name: /back to boards/i }));
    await waitFor(() => {
      expect(screen.getByTestId('boards-page')).toBeInTheDocument();
    });
    expect(window.location.pathname).toBe('/');
  });
});
