import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../utils/api';
import PasswordInput from '../components/PasswordInput';
import AccountMenu from '../components/AccountMenu';
import { validateName, validateRegistrationPassword } from '../utils/authValidation';

function getInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

export default function ProfilePage({ onBackToBoards }) {
  const { user, updateUser, refreshSession, logout } = useAuth();

  // Profile info state
  const [name, setName] = useState(user?.name || '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  // Delete account state
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    if (user?.name) {
      setName(user.name);
    }
  }, [user?.name]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileError('');
    setProfileSuccess('');

    const nameErr = validateName(name);
    if (nameErr) {
      setProfileError(nameErr);
      return;
    }

    setProfileSaving(true);
    try {
      const res = await apiFetch('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update display name.');
      }
      if (data.user) {
        updateUser(data.user);
      }
      setProfileSuccess('Display name updated successfully.');
    } catch (err) {
      setProfileError(err.message || 'Failed to update profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (!currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }

    const pwErr = validateRegistrationPassword(newPassword);
    if (pwErr) {
      setPasswordError(pwErr);
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setPasswordSaving(true);
    try {
      const res = await apiFetch('/api/users/me/password', {
        method: 'PUT',
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmNewPassword
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update password.');
      }
      if (data.token && data.user) {
        refreshSession(data.token, data.user);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordSuccess('Password changed. Earlier sessions on other devices have been signed out.');
    } catch (err) {
      setPasswordError(err.message || 'Failed to update password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    setDeleteError('');

    if (!deletePassword) {
      setDeleteError('Please enter your password to confirm deletion.');
      return;
    }
    if (deleteConfirmText !== 'DELETE') {
      setDeleteError('Please type DELETE in uppercase to confirm account deletion.');
      return;
    }

    setDeletingAccount(true);
    try {
      const res = await apiFetch('/api/users/me', {
        method: 'DELETE',
        body: JSON.stringify({
          password: deletePassword,
          confirmation: deleteConfirmText
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete account.');
      }
      logout();
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete account.');
      setDeletingAccount(false);
    }
  };

  return (
    <div className="dashboard-shell" data-testid="profile-page">
      <header className="saas-navbar">
        <div className="saas-navbar-inner">
          <div className="navbar-brand-group">
            <button
              type="button"
              className="back-btn"
              onClick={onBackToBoards}
              aria-label="Back to boards"
            >
              ← Back to Boards
            </button>
            <div className="brand-title-block">
              <span className="brand-logo-mark" aria-hidden="true">C</span>
              <div>
                <h1 className="navbar-title">My Profile &amp; Account</h1>
                <p className="navbar-subtitle">Manage your identity, password, and workspace account</p>
              </div>
            </div>
          </div>
          <AccountMenu />
        </div>
      </header>

      <main className="profile-main">
        {/* Identity Summary Banner */}
        <section className="profile-hero-card">
          <div className="profile-hero-avatar" aria-hidden="true">
            {getInitials(user?.name)}
          </div>
          <div className="profile-hero-info">
            <h2>{user?.name || 'User'}</h2>
            <p className="profile-hero-email" data-testid="profile-email-display">
              {user?.email || ''}
            </p>
            {user?.createdAt && (
              <span className="profile-member-since">
                Member since {new Date(user.createdAt).toLocaleDateString()}
              </span>
            )}
          </div>
        </section>

        <div className="profile-grid">
          {/* Edit Display Name */}
          <section className="profile-card" aria-labelledby="profile-info-heading">
            <div className="profile-card-header">
              <h3 id="profile-info-heading">Profile Details</h3>
              <p>Update your display name shown to board collaborators.</p>
            </div>

            {profileError && (
              <div className="profile-alert error" role="alert">
                {profileError}
              </div>
            )}
            {profileSuccess && (
              <div className="profile-alert success" role="status">
                {profileSuccess}
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="profile-form" noValidate>
              <label className="auth-label">
                Display Name
                <input
                  type="text"
                  className="auth-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  minLength={3}
                  maxLength={30}
                  required
                />
              </label>

              <label className="auth-label">
                Registered Email (Read-only)
                <input
                  type="email"
                  className="auth-input profile-readonly-input"
                  value={user?.email || ''}
                  readOnly
                  disabled
                  aria-label="Registered email"
                />
              </label>

              <div className="profile-form-actions">
                <button
                  type="submit"
                  className="saas-primary-btn"
                  disabled={profileSaving}
                >
                  {profileSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </section>

          {/* Change Password */}
          <section className="profile-card" aria-labelledby="profile-security-heading">
            <div className="profile-card-header">
              <h3 id="profile-security-heading">Password &amp; Security</h3>
              <p>Changing your password automatically signs out older sessions.</p>
            </div>

            {passwordError && (
              <div className="profile-alert error" role="alert">
                {passwordError}
              </div>
            )}
            {passwordSuccess && (
              <div className="profile-alert success" role="status">
                {passwordSuccess}
              </div>
            )}

            <form onSubmit={handleChangePassword} className="profile-form" noValidate>
              <label className="auth-label">
                Current Password
                <PasswordInput
                  placeholder="Enter current password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </label>

              <label className="auth-label">
                New Password
                <PasswordInput
                  placeholder="8–64 chars, letters & numbers"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </label>

              <label className="auth-label">
                Confirm New Password
                <PasswordInput
                  placeholder="Re-enter new password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </label>

              <div className="profile-form-actions">
                <button
                  type="submit"
                  className="saas-primary-btn"
                  disabled={passwordSaving}
                >
                  {passwordSaving ? 'Updating Password...' : 'Change Password'}
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Danger Zone: Account Deletion */}
        <section
          className="profile-card profile-danger-card"
          aria-labelledby="profile-danger-heading"
        >
          <div className="profile-card-header">
            <h3 id="profile-danger-heading">Danger Zone — Delete Account</h3>
            <p>
              Permanently deletes your account, boards you own, and all tasks on those boards.
              This action cannot be undone.
            </p>
          </div>

          {deleteError && (
            <div className="profile-alert error" role="alert">
              {deleteError}
            </div>
          )}

          <form onSubmit={handleDeleteAccount} className="profile-danger-form" noValidate>
            <div className="profile-danger-fields">
              <label className="auth-label">
                Current Password
                <PasswordInput
                  placeholder="Verify your password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </label>

              <label className="auth-label">
                Type DELETE to confirm
                <input
                  type="text"
                  className="auth-input"
                  placeholder="DELETE"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  required
                />
              </label>
            </div>

            <div className="profile-form-actions">
              <button
                type="submit"
                className="danger-solid-btn"
                disabled={deletingAccount}
              >
                {deletingAccount ? 'Deleting Account...' : 'Delete My Account'}
              </button>
            </div>
          </form>
        </section>
      </main>
    </div>
  );
}
