import React, { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../utils/api';

export default function ShareDialog({ boardId, isOpen, onClose, isOwner = false, onMembersChanged }) {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('VIEWER');
  const [submitting, setSubmitting] = useState(false);

  const fetchMembers = useCallback(async () => {
    if (!boardId || !isOpen) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/api/boards/${boardId}/members`);
      const data = await res.json().catch(() => ([]));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load board members.');
      }
      setMembers(data);
      if (onMembersChanged) onMembersChanged(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [boardId, isOpen]);

  useEffect(() => {
    if (isOpen) {
      fetchMembers();
    }
  }, [isOpen, fetchMembers]);

  if (!isOpen) return null;

  const handleInvite = async (e) => {
    e.preventDefault();
    setError('');
    if (!inviteEmail.trim()) {
      setError('Please enter an email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/boards/${boardId}/members`, {
        method: 'POST',
        body: JSON.stringify({
          email: inviteEmail.trim(),
          role: inviteRole
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to invite member.');
      }
      setMembers((prev) => {
        const next = [...prev, data];
        if (onMembersChanged) onMembersChanged(next);
        return next;
      });
      setInviteEmail('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (userId, newRole) => {
    setError('');
    try {
      const res = await apiFetch(`/api/boards/${boardId}/members/${userId}`, {
        method: 'PUT',
        body: JSON.stringify({ role: newRole })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update role.');
      }
      setMembers((prev) => {
        const next = prev.map((m) => (m.userId === userId ? { ...m, role: data.role } : m));
        if (onMembersChanged) onMembersChanged(next);
        return next;
      });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRemove = async (userId) => {
    setError('');
    try {
      const res = await apiFetch(`/api/boards/${boardId}/members/${userId}`, {
        method: 'DELETE'
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to remove member.');
      }
      setMembers((prev) => {
        const next = prev.filter((m) => m.userId !== userId);
        if (onMembersChanged) onMembersChanged(next);
        return next;
      });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Share Board"
      data-testid="share-dialog"
      onClick={onClose}
    >
      <div className="share-modal" onClick={(e) => e.stopPropagation()}>
        <div className="share-modal-header">
          <h2>Share Board</h2>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close share dialog"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="share-error" role="alert">
            {error}
          </div>
        )}

        {isOwner && (
          <form onSubmit={handleInvite} className="share-invite-form">
            <input
              type="email"
              className="share-email-input"
              placeholder="Invite user by email..."
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              aria-label="Invite user email"
              required
            />
            <select
              className="share-role-select"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value)}
              aria-label="Invite role"
            >
              <option value="VIEWER">Viewer</option>
              <option value="EDITOR">Editor</option>
            </select>
            <button type="submit" className="share-invite-btn" disabled={submitting}>
              {submitting ? 'Adding...' : 'Invite'}
            </button>
          </form>
        )}

        <div className="share-members-section">
          <h3>Board Members</h3>
          {loading ? (
            <p className="share-loading">Loading members...</p>
          ) : members.length === 0 ? (
            <p className="share-empty">No members found.</p>
          ) : (
            <ul className="share-members-list">
              {members.map((member) => (
                <li
                  key={member.userId}
                  className="share-member-row"
                  data-testid={`member-row-${member.userId}`}
                >
                  <div className="member-info">
                    <span className="member-name">{member.user?.name || 'User'}</span>
                    <span className="member-email">{member.user?.email}</span>
                  </div>

                  <div className="member-actions">
                    {member.role === 'OWNER' || !isOwner ? (
                      <span className={`role-pill role-${member.role.toLowerCase()}`}>
                        {member.role}
                      </span>
                    ) : (
                      <>
                        <select
                          className="member-role-select"
                          value={member.role}
                          onChange={(e) => handleRoleChange(member.userId, e.target.value)}
                          aria-label={`Role for ${member.user?.email}`}
                        >
                          <option value="VIEWER">VIEWER</option>
                          <option value="EDITOR">EDITOR</option>
                        </select>
                        <button
                          type="button"
                          className="member-remove-btn"
                          onClick={() => handleRemove(member.userId)}
                          aria-label={`Remove ${member.user?.email}`}
                        >
                          Remove
                        </button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
