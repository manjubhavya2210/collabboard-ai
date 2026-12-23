import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ProfilePage from '../ProfilePage';
import { AuthProvider } from '../../context/AuthContext';
import { setAuthToken, clearAuthToken } from '../../utils/api';

describe('ProfilePage Account Management', () => {
  beforeEach(() => {
    clearAuthToken();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  function setupAuthFetch(extraHandlers = {}) {
    setAuthToken('jwt-initial-token');
    const mockFetch = vi.fn(async (url, opts = {}) => {
      if (url === '/api/auth/me') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            user: {
              id: 1,
              name: 'Alice Smith',
              email: 'alice@example.com',
              createdAt: '2026-12-01T00:00:00.000Z'
            }
          })
        };
      }
      const key = `${opts.method || 'GET'} ${url}`;
      if (extraHandlers[key]) {
        return extraHandlers[key](opts);
      }
      return { ok: false, status: 404, json: async () => ({ error: 'Not found' }) };
    });
    vi.stubGlobal('fetch', mockFetch);
    return mockFetch;
  }

  it('displays read-only email and updates display name', async () => {
    setupAuthFetch({
      'PATCH /api/users/me': async (opts) => {
        const body = JSON.parse(opts.body);
        expect(body).toEqual({ name: 'Alice Johnson' });
        return {
          ok: true,
          status: 200,
          json: async () => ({
            user: {
              id: 1,
              name: 'Alice Johnson',
              email: 'alice@example.com',
              createdAt: '2026-12-01T00:00:00.000Z'
            }
          })
        };
      }
    });

    render(
      <AuthProvider>
        <ProfilePage onBackToBoards={vi.fn()} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('profile-email-display')).toHaveTextContent('alice@example.com');
      expect(screen.getByLabelText(/display name/i)).toHaveValue('Alice Smith');
    });

    const emailInput = screen.getByLabelText('Registered email');
    expect(emailInput).toBeDisabled();
    expect(emailInput).toHaveAttribute('readonly');

    const nameInput = screen.getByLabelText(/display name/i);
    fireEvent.change(nameInput, { target: { value: 'Al' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/3–30 characters/i);

    fireEvent.change(nameInput, { target: { value: 'Alice Johnson' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/display name updated/i);
    });
    expect(screen.getByTestId('account-name')).toHaveTextContent('Alice Johnson');
  });

  it('validates password change and updates JWT session on success', async () => {
    setupAuthFetch({
      'PUT /api/users/me/password': async (opts) => {
        const body = JSON.parse(opts.body);
        expect(body.currentPassword).toBe('OldPass123');
        expect(body.newPassword).toBe('NewPass456');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            message: 'Password updated successfully',
            token: 'jwt-rotated-v2',
            user: {
              id: 1,
              name: 'Alice Smith',
              email: 'alice@example.com'
            }
          })
        };
      }
    });

    render(
      <AuthProvider>
        <ProfilePage onBackToBoards={vi.fn()} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('profile-page')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText('Enter current password'), {
      target: { value: 'OldPass123' }
    });
    fireEvent.change(screen.getByPlaceholderText('8–64 chars, letters & numbers'), {
      target: { value: 'NewPass456' }
    });
    fireEvent.change(screen.getByPlaceholderText('Re-enter new password'), {
      target: { value: 'Mismatch1' }
    });

    fireEvent.click(screen.getByRole('button', { name: /change password/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/do not match/i);

    fireEvent.change(screen.getByPlaceholderText('Re-enter new password'), {
      target: { value: 'NewPass456' }
    });
    fireEvent.click(screen.getByRole('button', { name: /change password/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/password changed/i);
    });
    expect(localStorage.getItem('collabboard_token')).toBe('jwt-rotated-v2');
  });

  it('requires DELETE confirmation and password before deleting account and clearing session', async () => {
    const fetchMock = setupAuthFetch({
      'DELETE /api/users/me': async (opts) => {
        const body = JSON.parse(opts.body);
        expect(body).toEqual({ password: 'MyPassword1', confirmation: 'DELETE' });
        return {
          ok: true,
          status: 200,
          json: async () => ({ message: 'Account deleted permanently' })
        };
      }
    });

    render(
      <AuthProvider>
        <ProfilePage onBackToBoards={vi.fn()} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('profile-page')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText('Verify your password'), {
      target: { value: 'MyPassword1' }
    });
    fireEvent.change(screen.getByPlaceholderText('DELETE'), {
      target: { value: 'delete' }
    });

    fireEvent.click(screen.getByRole('button', { name: /delete my account/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/type DELETE in uppercase/i);

    fireEvent.change(screen.getByPlaceholderText('DELETE'), {
      target: { value: 'DELETE' }
    });
    fireEvent.click(screen.getByRole('button', { name: /delete my account/i }));

    await waitFor(() => {
      expect(localStorage.getItem('collabboard_token')).toBeNull();
    });
    expect(
      fetchMock.mock.calls.some(([u, o]) => u === '/api/users/me' && o?.method === 'DELETE')
    ).toBe(true);
  });
});
