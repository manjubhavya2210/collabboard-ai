import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

function getInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

export default function AccountMenu({ onOpenProfile }) {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    const handleEscape = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  if (!user) return null;

  return (
    <div className="user-menu" data-testid="account-menu" ref={containerRef}>
      <button
        type="button"
        className="account-trigger-btn"
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label="Account menu"
      >
        <span className="account-avatar" aria-hidden="true">
          {getInitials(user.name)}
        </span>
        <span className="account-name-text" data-testid="account-name">
          {user.name}
        </span>
        <span className="account-chevron" aria-hidden="true">▾</span>
      </button>

      {menuOpen && (
        <div className="account-dropdown" role="menu" data-testid="account-dropdown">
          {onOpenProfile && (
            <button
              type="button"
              className="account-dropdown-item"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onOpenProfile();
              }}
            >
              <span>Account Settings</span>
            </button>
          )}
          <button
            type="button"
            className="account-dropdown-item danger"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              logout();
            }}
          >
            <span>Log Out</span>
          </button>
        </div>
      )}
    </div>
  );
}
