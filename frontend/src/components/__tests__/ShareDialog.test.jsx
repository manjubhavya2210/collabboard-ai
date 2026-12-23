import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ShareDialog from '../ShareDialog';
import { setAuthToken, clearAuthToken } from '../../utils/api';

describe('ShareDialog Component', () => {
  beforeEach(() => {
    clearAuthToken();
    setAuthToken('owner-jwt');
    vi.restoreAllMocks();
  });

  it('loads members, invites by email, handles errors, updates role, and removes member', async () => {
    const mockFetch = vi.fn(async (url, opts) => {
      if (url === '/api/boards/10/members' && (!opts?.method || opts.method === 'GET')) {
        return {
          ok: true,
          status: 200,
          json: async () => [
            { id: 1, userId: 1, boardId: 10, role: 'OWNER', user: { id: 1, name: 'Alice', email: 'alice@test.com' } },
            { id: 2, userId: 2, boardId: 10, role: 'VIEWER', user: { id: 2, name: 'Bob', email: 'bob@test.com' } }
          ]
        };
      }
      if (url === '/api/boards/10/members' && opts.method === 'POST') {
        const body = JSON.parse(opts.body);
        if (body.email === 'missing@test.com') {
          return {
            ok: false,
            status: 404,
            json: async () => ({ error: "No user found with email 'missing@test.com'." })
          };
        }
        return {
          ok: true,
          status: 201,
          json: async () => ({
            id: 3,
            userId: 3,
            boardId: 10,
            role: body.role,
            user: { id: 3, name: 'Charlie', email: body.email }
          })
        };
      }
      if (url === '/api/boards/10/members/2' && opts.method === 'PUT') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 2, userId: 2, boardId: 10, role: 'EDITOR' })
        };
      }
      if (url === '/api/boards/10/members/2' && opts.method === 'DELETE') {
        return { ok: true, status: 204, json: async () => ({}) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    vi.stubGlobal('fetch', mockFetch);

    render(<ShareDialog boardId={10} isOpen={true} onClose={vi.fn()} isOwner={true} />);

    // Initial members loaded
    await waitFor(() => {
      expect(screen.getByText('alice@test.com')).toBeInTheDocument();
      expect(screen.getByText('bob@test.com')).toBeInTheDocument();
    });

    // Invite non-existent email shows error
    fireEvent.change(screen.getByLabelText(/invite user email/i), {
      target: { value: 'missing@test.com' }
    });
    fireEvent.click(screen.getByRole('button', { name: /invite/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/no user found/i);
    });

    // Invite valid user
    fireEvent.change(screen.getByLabelText(/invite user email/i), {
      target: { value: 'charlie@test.com' }
    });
    fireEvent.change(screen.getByLabelText(/invite role/i), {
      target: { value: 'EDITOR' }
    });
    fireEvent.click(screen.getByRole('button', { name: /invite/i }));

    await waitFor(() => {
      expect(screen.getByText('charlie@test.com')).toBeInTheDocument();
    });

    // Change Bob's role to EDITOR
    fireEvent.change(screen.getByLabelText('Role for bob@test.com'), {
      target: { value: 'EDITOR' }
    });
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/boards/10/members/2',
        expect.objectContaining({ method: 'PUT' })
      );
    });

    // Remove Bob
    fireEvent.click(screen.getByRole('button', { name: 'Remove bob@test.com' }));
    await waitFor(() => {
      expect(screen.queryByText('bob@test.com')).not.toBeInTheDocument();
    });
  });
});
