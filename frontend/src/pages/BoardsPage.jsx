import React, { useState, useEffect } from 'react';
import { apiFetch } from '../utils/api';
import { useAuth } from '../context/AuthContext';

export default function BoardsPage({ onSelectBoard }) {
  const { user, logout } = useAuth();
  const [boards, setBoards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [newBoardName, setNewBoardName] = useState('');
  const [renamingId, setRenamingId] = useState(null);
  const [renamingText, setRenamingText] = useState('');

  const fetchBoards = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/boards');
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to load boards (${res.status})`);
      }
      const data = await res.json();
      setBoards(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBoards();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newBoardName.trim()) return;

    try {
      const res = await apiFetch('/api/boards', {
        method: 'POST',
        body: JSON.stringify({ name: newBoardName.trim(), data: '{}' })
      });
      if (res.ok) {
        const created = await res.json();
        setNewBoardName('');
        setBoards((prev) => [created, ...prev]);
        onSelectBoard(created.id);
      }
    } catch (err) {
      console.error('Failed to create board:', err);
    }
  };

  const handleDelete = async (id, e) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this board?')) return;
    try {
      const res = await apiFetch(`/api/boards/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setBoards((prev) => prev.filter((b) => b.id !== id));
      } else {
        const errData = await res.json().catch(() => ({}));
        setError(errData.error || 'Failed to delete board.');
      }
    } catch (err) {
      console.error('Failed to delete board:', err);
    }
  };

  const handleStartRename = (board, e) => {
    e.stopPropagation();
    setRenamingId(board.id);
    setRenamingText(board.name);
  };

  const handleSaveRename = async (id, e) => {
    e.stopPropagation();
    if (!renamingText.trim()) {
      setRenamingId(null);
      return;
    }
    try {
      const res = await apiFetch(`/api/boards/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: renamingText.trim() })
      });
      if (res.ok) {
        setBoards((prev) =>
          prev.map((b) => (b.id === id ? { ...b, name: renamingText.trim() } : b))
        );
      }
    } catch (err) {
      console.error('Failed to rename board:', err);
    } finally {
      setRenamingId(null);
    }
  };

  return (
    <div className="boards-page" data-testid="boards-page">
      <header className="boards-page-header boards-header-row">
        <div className="logo-section">
          <h1>CollabBoard AI</h1>
          <p className="subtitle">Whiteboard &amp; Task Workspace</p>
        </div>

        <div className="user-menu">
          <span className="user-badge" title={user?.email}>
            👤 {user?.name || user?.email}
          </span>
          <button type="button" className="logout-btn" onClick={logout}>
            Log Out
          </button>
        </div>
      </header>

      <main className="boards-page-content">
        <section className="create-board-card">
          <h2>Create a New Board</h2>
          <form onSubmit={handleCreate} className="create-board-form">
            <input
              type="text"
              placeholder="E.g. Q1 Roadmap, Architecture Diagram..."
              value={newBoardName}
              onChange={(e) => setNewBoardName(e.target.value)}
              className="create-board-input"
            />
            <button type="submit" className="create-board-submit-btn">
              + Create Board
            </button>
          </form>
        </section>

        <section className="boards-list-section">
          <div className="boards-section-header">
            <h2>Your Boards</h2>
            <button className="refresh-btn" onClick={fetchBoards} title="Refresh boards">
              🔄 Refresh
            </button>
          </div>

          {error && (
            <div className="error-alert">
              <span>{error}</span>
              <button onClick={fetchBoards} className="retry-btn">
                Retry
              </button>
            </div>
          )}

          {loading ? (
            <div className="loading-state">
              <div className="spinner" />
              <p>Loading your boards...</p>
            </div>
          ) : boards.length === 0 ? (
            <div className="empty-state">
              <p>No boards found. Create your first board above to get started!</p>
            </div>
          ) : (
            <div className="boards-grid">
              {boards.map((b) => {
                const role = b.role || 'OWNER';
                const canModify = role === 'OWNER' || role === 'EDITOR';
                const canDelete = role === 'OWNER';

                return (
                  <div
                    key={b.id}
                    className="board-grid-card"
                    onClick={() => onSelectBoard(b.id)}
                    data-testid={`board-card-${b.id}`}
                  >
                    <div className="board-card-top">
                      {renamingId === b.id ? (
                        <div className="rename-form" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="text"
                            value={renamingText}
                            onChange={(e) => setRenamingText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveRename(b.id, e);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            autoFocus
                            className="rename-input"
                          />
                          <button
                            className="save-rename-btn"
                            onClick={(e) => handleSaveRename(b.id, e)}
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <div className="board-card-title-row">
                          <h3 className="board-card-title">{b.name}</h3>
                          <span className={`role-pill role-${role.toLowerCase()}`}>{role}</span>
                        </div>
                      )}
                    </div>

                    <p className="board-card-meta">
                      Tasks: {b.tasks ? b.tasks.length : 0} &bull; Updated:{' '}
                      {new Date(b.updatedAt || b.createdAt).toLocaleDateString()}
                    </p>

                    <div className="board-card-actions">
                      {canModify && (
                        <button
                          className="card-action-btn rename-btn"
                          onClick={(e) => handleStartRename(b, e)}
                          title="Rename board"
                        >
                          ✏️ Rename
                        </button>
                      )}
                      {canDelete && (
                        <button
                          className="card-action-btn delete-btn"
                          onClick={(e) => handleDelete(b.id, e)}
                          title="Delete board"
                        >
                          🗑️ Delete
                        </button>
                      )}
                      {!canModify && (
                        <span className="readonly-hint">Read-only access</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
