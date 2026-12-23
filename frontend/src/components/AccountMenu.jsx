import React from 'react';
import { useAuth } from '../context/AuthContext';

export default function AccountMenu() {
  const { user, logout } = useAuth();

  if (!user) return null;

  return (
    <div className="user-menu" data-testid="account-menu">
      <span className="user-badge" data-testid="account-name">
        👤 {user.name}
      </span>
      <button type="button" className="logout-btn" onClick={logout}>
        Log Out
      </button>
    </div>
  );
}
