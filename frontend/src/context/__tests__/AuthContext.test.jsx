import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import App from '../../App';
import { setAuthToken, clearAuthToken, apiFetch } from '../../utils/api';
import * as socketUtils from '../../utils/socket';

describe('Auth Flow & Protected Routes', () => {
  beforeEach(() => {
    clearAuthToken();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('redirects unauthenticated user to LoginPage and switches to RegisterPage', () => {
    render(<App />);

    expect(screen.getByTestId('login-page')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /create one/i }));
    expect(screen.getByTestId('register-page')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(screen.getByTestId('login-page')).toBeInTheDocument();
  });

  it('logs in user, persists token in localStorage, shows protected BoardsPage, and logs out', async () => {
    const mockFetch = vi.fn(async (url) => {
      if (url === '/api/auth/login') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            token: 'jwt-token-123',
            user: { id: 1, name: 'Alice', email: 'alice@example.com' }
          })
        };
      }
      if (url === '/api/boards') {
        return {
          ok: true,
          status: 200,
          json: async () => []
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    vi.stubGlobal('fetch', mockFetch);

    render(<App />);

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'alice@example.com' }
    });
    fireEvent.change(screen.getByPlaceholderText('Enter your password'), {
      target: { value: 'password123' }
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByTestId('boards-page')).toBeInTheDocument();
    });

    expect(localStorage.getItem('collabboard_token')).toBe('jwt-token-123');
    expect(screen.getByTestId('account-name')).toHaveTextContent('Alice');
    expect(screen.getByTestId('account-menu')).not.toHaveTextContent('alice@example.com');

    const disconnectSpy = vi.spyOn(socketUtils, 'disconnectActiveSocket');

    // Logout via AccountMenu dropdown returns to LoginPage, clears token, and disconnects active socket
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /log out/i }));
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('login-page')).toBeInTheDocument();
    expect(localStorage.getItem('collabboard_token')).toBeNull();
  });

  it('apiFetch attaches Bearer token and logs out on 401 response', async () => {
    setAuthToken('expired-jwt-token');

    const mockFetch = vi.fn(async (url, opts) => {
      if (url === '/api/auth/me') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ user: { id: 1, name: 'Alice', email: 'alice@example.com' } })
        };
      }
      if (url === '/api/boards') {
        // Simulate 401 token expired on boards fetch
        expect(opts.headers.get('Authorization')).toBe('Bearer expired-jwt-token');
        return {
          ok: false,
          status: 401,
          json: async () => ({ error: 'Token expired' })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    vi.stubGlobal('fetch', mockFetch);

    render(<App />);

    // Should redirect back to login after 401 on /api/boards
    await waitFor(() => {
      expect(screen.getByTestId('login-page')).toBeInTheDocument();
    });

    expect(localStorage.getItem('collabboard_token')).toBeNull();

    // Direct apiFetch test for header attachment
    setAuthToken('fresh-token');
    const okFetch = vi.fn(async () => ({ ok: true, status: 200 }));
    vi.stubGlobal('fetch', okFetch);
    await apiFetch('/api/boards');
    const calledHeaders = okFetch.mock.calls[0][1].headers;
    expect(calledHeaders.get('Authorization')).toBe('Bearer fresh-token');
  });
});
