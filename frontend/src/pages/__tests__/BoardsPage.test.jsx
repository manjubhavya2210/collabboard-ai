import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import BoardsPage from '../BoardsPage';
import { AuthProvider } from '../../context/AuthContext';
import { setAuthToken, clearAuthToken } from '../../utils/api';

describe('BoardsPage My Boards & Shared with Me', () => {
  beforeEach(() => {
    clearAuthToken();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('separates My Boards and Shared with Me sections', async () => {
    setAuthToken('jwt-123');

    const mockFetch = vi.fn(async (url) => {
      if (url === '/api/auth/me') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ user: { id: 1, name: 'Alice', email: 'alice@test.com' } })
        };
      }
      if (url === '/api/boards') {
        return {
          ok: true,
          status: 200,
          json: async () => [
            { id: 1, name: 'My Personal Board', role: 'OWNER', tasks: [], createdAt: '2026-12-01' }
          ]
        };
      }
      if (url === '/api/boards/shared') {
        return {
          ok: true,
          status: 200,
          json: async () => [
            {
              id: 2,
              name: 'Bob Design Board',
              role: 'VIEWER',
              tasks: [],
              owner: { id: 2, name: 'Bob', email: 'bob@test.com' },
              createdAt: '2026-12-01'
            }
          ]
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    vi.stubGlobal('fetch', mockFetch);

    render(
      <AuthProvider>
        <BoardsPage onSelectBoard={vi.fn()} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('My Personal Board')).toBeInTheDocument();
      expect(screen.getByText('Bob Design Board')).toBeInTheDocument();
    });

    const mySection = screen.getByTestId('my-boards-section');
    const sharedSection = screen.getByTestId('shared-boards-section');

    expect(mySection).toHaveTextContent('My Personal Board');
    expect(mySection).not.toHaveTextContent('Bob Design Board');

    expect(sharedSection).toHaveTextContent('Bob Design Board');
    expect(sharedSection).toHaveTextContent('VIEWER');
    expect(sharedSection).toHaveTextContent('Shared by Bob');
  });

  it('filters boards by search query and creates a new board from the SaaS dashboard', async () => {
    setAuthToken('jwt-123');
    let createdCount = 0;

    const mockFetch = vi.fn(async (url, opts) => {
      if (url === '/api/auth/me') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ user: { id: 1, name: 'Alice', email: 'alice@test.com' } })
        };
      }
      if (url === '/api/boards' && (!opts || !opts.method || opts.method === 'GET')) {
        return {
          ok: true,
          status: 200,
          json: async () => [
            { id: 1, name: 'Architecture Plan', role: 'OWNER', tasks: [{ id: 10 }], createdAt: '2026-12-01' },
            { id: 2, name: 'Marketing Sprint', role: 'OWNER', tasks: [], createdAt: '2026-12-02' }
          ]
        };
      }
      if (url === '/api/boards/shared') {
        return { ok: true, status: 200, json: async () => [] };
      }
      if (url === '/api/boards' && opts?.method === 'POST') {
        createdCount += 1;
        return {
          ok: true,
          status: 201,
          json: async () => ({
            id: 99,
            name: 'Launch Checklist',
            role: 'OWNER',
            tasks: [],
            createdAt: '2026-12-23'
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    vi.stubGlobal('fetch', mockFetch);

    render(
      <AuthProvider>
        <BoardsPage onSelectBoard={vi.fn()} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Architecture Plan')).toBeInTheDocument();
      expect(screen.getByText('Marketing Sprint')).toBeInTheDocument();
    });

    // Search filter narrows down cards
    const searchInput = screen.getByLabelText(/filter boards/i);
    fireEvent.change(searchInput, { target: { value: 'Marketing' } });
    expect(screen.queryByText('Architecture Plan')).not.toBeInTheDocument();
    expect(screen.getByText('Marketing Sprint')).toBeInTheDocument();

    // Clear search and create a new board
    fireEvent.change(searchInput, { target: { value: '' } });
    fireEvent.change(screen.getByPlaceholderText(/Q1 Roadmap/i), {
      target: { value: 'Launch Checklist' }
    });
    fireEvent.click(screen.getByRole('button', { name: /\+ create board/i }));

    await waitFor(() => {
      expect(screen.getByText('Launch Checklist')).toBeInTheDocument();
    });
    expect(createdCount).toBe(1);
  });
});
