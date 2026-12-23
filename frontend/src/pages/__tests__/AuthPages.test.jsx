import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AuthProvider } from '../../context/AuthContext';
import LoginPage from '../LoginPage';
import RegisterPage from '../RegisterPage';
import AccountMenu from '../../components/AccountMenu';
import { clearAuthToken, setAuthToken } from '../../utils/api';
import { validateRegistrationForm } from '../../utils/authValidation';

describe('Auth Pages Validation, Password Toggle & AccountMenu', () => {
  beforeEach(() => {
    clearAuthToken();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('toggles password visibility on LoginPage and shows clear validation/auth errors', async () => {
    const mockFetch = vi.fn(async () => ({
      ok: false,
      status: 401,
      json: async () => ({ error: 'Invalid email or password.' })
    }));
    vi.stubGlobal('fetch', mockFetch);

    render(
      <AuthProvider>
        <LoginPage onSwitchToRegister={vi.fn()} />
      </AuthProvider>
    );

    const passwordInput = screen.getByPlaceholderText('Enter your password');
    expect(passwordInput).toHaveAttribute('type', 'password');

    // Toggle password visibility via eye icon button
    const toggleBtn = screen.getByRole('button', { name: /show password/i });
    fireEvent.click(toggleBtn);
    expect(passwordInput).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: /hide password/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /hide password/i }));
    expect(passwordInput).toHaveAttribute('type', 'password');

    // Invalid email validation error
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'invalid-email' }
    });
    fireEvent.change(passwordInput, { target: { value: 'Password1' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/valid email/i);
    expect(mockFetch).not.toHaveBeenCalled();

    // Generic authentication error from backend
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: '  Alice@Example.COM  ' }
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password.');
    });

    // Verifies email was trimmed & lowercased before sending
    const sentBody = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(sentBody.email).toBe('alice@example.com');
  });

  it('validates registration fields (name, email, password complexity, confirmPassword) and handles duplicate email', async () => {
    const mockFetch = vi.fn(async () => ({
      ok: false,
      status: 409,
      json: async () => ({ error: 'Email is already registered.' })
    }));
    vi.stubGlobal('fetch', mockFetch);

    render(
      <AuthProvider>
        <RegisterPage onSwitchToLogin={vi.fn()} />
      </AuthProvider>
    );

    const nameInput = screen.getByPlaceholderText('Alice Smith');
    const emailInput = screen.getByPlaceholderText('you@example.com');
    const passwordInput = screen.getByPlaceholderText('Create a password');
    const confirmInput = screen.getByPlaceholderText('Confirm your password');
    const submitBtn = screen.getByRole('button', { name: /create account/i });

    // Invalid name (too short / digits)
    fireEvent.change(nameInput, { target: { value: 'Jo' } });
    fireEvent.change(emailInput, { target: { value: 'alice@example.com' } });
    fireEvent.change(passwordInput, { target: { value: 'Password1' } });
    fireEvent.change(confirmInput, { target: { value: 'Password1' } });
    fireEvent.click(submitBtn);
    expect(screen.getByRole('alert')).toHaveTextContent(/3–30 characters/i);

    // Password missing number
    fireEvent.change(nameInput, { target: { value: "Mary-Jane O'Connor" } });
    fireEvent.change(passwordInput, { target: { value: 'OnlyLetters' } });
    fireEvent.change(confirmInput, { target: { value: 'OnlyLetters' } });
    fireEvent.click(submitBtn);
    expect(screen.getByRole('alert')).toHaveTextContent(/letter and one number/i);

    // Password mismatch
    fireEvent.change(passwordInput, { target: { value: 'Password1' } });
    fireEvent.change(confirmInput, { target: { value: 'Password2' } });
    fireEvent.click(submitBtn);
    expect(screen.getByRole('alert')).toHaveTextContent(/do not match/i);

    // Valid inputs -> calls API and surfaces duplicate email 409 error
    fireEvent.change(emailInput, { target: { value: '  ALICE@Example.COM ' } });
    fireEvent.change(confirmInput, { target: { value: 'Password1' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Email is already registered.');
    });
    const sentBody = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(sentBody.name).toBe("Mary-Jane O'Connor");
    expect(sentBody.email).toBe('alice@example.com');
  });

  it('validateRegistrationForm accepts valid names with spaces, hyphens, apostrophes and enforces limits', () => {
    expect(
      validateRegistrationForm({
        name: "Jean-Luc O'Brien",
        email: 'jean@starfleet.org',
        password: 'Password1',
        confirmPassword: 'Password1'
      })
    ).toBeNull();

    expect(
      validateRegistrationForm({
        name: 'A'.repeat(31),
        email: 'a@b.com',
        password: 'Password1',
        confirmPassword: 'Password1'
      })
    ).toMatch(/3–30/);
  });

  it('AccountMenu displays only the user name, dropdown Account Settings, and Log Out without exposing email', async () => {
    setAuthToken('jwt-123');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          user: { id: 1, name: 'Alice Smith', email: 'alice.secret@example.com' }
        })
      }))
    );

    const onOpenProfile = vi.fn();

    render(
      <AuthProvider>
        <AccountMenu onOpenProfile={onOpenProfile} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('account-menu')).toBeInTheDocument();
    });

    expect(screen.getByTestId('account-name')).toHaveTextContent('Alice Smith');
    expect(screen.getByTestId('account-menu')).not.toHaveTextContent('alice.secret@example.com');

    // Open dropdown to reveal Account Settings & Log Out
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }));
    expect(screen.getByTestId('account-menu')).not.toHaveTextContent('alice.secret@example.com');
    expect(screen.getByRole('menuitem', { name: /account settings/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /log out/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('menuitem', { name: /account settings/i }));
    expect(onOpenProfile).toHaveBeenCalledTimes(1);
  });
});
