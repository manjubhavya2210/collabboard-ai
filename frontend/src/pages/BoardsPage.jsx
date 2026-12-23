import React, { useState, useEffect } from 'react';
import { apiFetch } from '../utils/api';
import AccountMenu from '../components/AccountMenu';
import NotificationBell from '../components/NotificationBell';
import TemplatePickerModal from '../components/TemplatePickerModal';
import AnalyticsDashboard from '../components/AnalyticsDashboard';

export default function BoardsPage({ onSelectBoard, onOpenProfile }) {
  const [myBoards, setMyBoards] = useState([]);
  const [sharedBoards, setSharedBoards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [newBoardName, setNewBoardName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [renamingId, setRenamingId] = useState(null);
  const [renamingText, setRenamingText] = useState('');
  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
  const [analyticsRefresh, setAnalyticsRefresh] = useState(0);

  const fetchBoards = async () => {
    setLoading(true);
    setError(null);
    try {
      const [allRes, sharedRes] = await Promise.all([
        apiFetch('/api/boards'),
        apiFetch('/api/boards/shared')
      ]);

      if (!allRes.ok) {
        const errData = await allRes.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to load boards (${allRes.status})`);
      }

      const allData = await allRes.json();
      const owned = allData.filter((b) => (b.role || 'OWNER') === 'OWNER');
      setMyBoards(owned);

      if (sharedRes && sharedRes.ok) {
        const sharedData = await sharedRes.json();
        setSharedBoards(sharedData);
      } else {
        setSharedBoards(allData.filter((b) => b.role && b.role !== 'OWNER'));
      }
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
        setMyBoards((prev) => [created, ...prev]);
        onSelectBoard(created.id);
      } else {
        const errData = await res.json().catch(() => ({}));
        setError(errData.error || 'Failed to create board.');
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (id, e) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this board?')) return;
    try {
      const res = await apiFetch(`/api/boards/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setMyBoards((prev) => prev.filter((b) => b.id !== id));
        setAnalyticsRefresh((c) => c + 1);
      } else {
        const errData = await res.json().catch(() => ({}));
        setError(errData.error || 'Failed to delete board.');
      }
    } catch (err) {
      setError(err.message);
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
        const nextName = renamingText.trim();
        setMyBoards((prev) =>
          prev.map((b) => (b.id === id ? { ...b, name: nextName } : b))
        );
        setSharedBoards((prev) =>
          prev.map((b) => (b.id === id ? { ...b, name: nextName } : b))
        );
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setRenamingId(null);
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredMyBoards = normalizedQuery
    ? myBoards.filter((b) => b.name.toLowerCase().includes(normalizedQuery))
    : myBoards;
  const filteredSharedBoards = normalizedQuery
    ? sharedBoards.filter(
        (b) =>
          b.name.toLowerCase().includes(normalizedQuery) ||
          (b.owner?.name || '').toLowerCase().includes(normalizedQuery)
      )
    : sharedBoards;

  const renderBoardCard = (b, isSharedSection = false) => {
    const role = b.role || 'OWNER';
    const canModify = role === 'OWNER' || role === 'EDITOR';
    const canDelete = role === 'OWNER';
    const taskCount = b.tasks ? b.tasks.length : 0;

    return (
      <article
        key={b.id}
        className={`board-grid-card ${isSharedSection ? 'board-card-shared' : 'board-card-owned'}`}
        onClick={() => onSelectBoard(b.id)}
        data-testid={`board-card-${b.id}`}
      >
        <div className="board-card-accent" aria-hidden="true" />
        <div className="board-card-body">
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
                  type="button"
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

          <div className="board-card-meta">
            <span className="board-meta-chip">
              {taskCount} {taskCount === 1 ? 'task' : 'tasks'}
            </span>
            <span className="board-meta-date">
              Updated {new Date(b.updatedAt || b.createdAt).toLocaleDateString()}
            </span>
            {isSharedSection && b.owner && (
              <p className="board-shared-owner">
                Shared by {b.owner.name || b.owner.email}
              </p>
            )}
          </div>
        </div>

        <div className="board-card-actions">
          <div className="board-card-action-group">
            {canModify && (
              <button
                type="button"
                className="card-action-btn rename-btn"
                onClick={(e) => handleStartRename(b, e)}
                title="Rename board"
              >
                Rename
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                className="card-action-btn delete-btn"
                onClick={(e) => handleDelete(b.id, e)}
                title="Delete board"
              >
                Delete
              </button>
            )}
            {!canModify && (
              <span className="readonly-hint">Read-only access</span>
            )}
          </div>
          <span className="board-open-cue" aria-hidden="true">
            Open →
          </span>
        </div>
      </article>
    );
  };

  return (
    <div className="dashboard-shell" data-testid="boards-page">
      <header className="saas-navbar">
        <div className="saas-navbar-inner">
          <div className="brand-title-block">
            <span className="brand-logo-mark" aria-hidden="true">C</span>
            <div>
              <h1 className="navbar-title">CollabBoard AI</h1>
              <p className="navbar-subtitle">Visual Workspace &amp; AI Collaboration</p>
            </div>
          </div>

          <div className="navbar-actions-group">
            <NotificationBell
              onNavigateBoard={(boardId) => onSelectBoard(boardId)}
              connectUserSocket
            />
            <AccountMenu onOpenProfile={onOpenProfile} />
          </div>
        </div>
      </header>

      <main className="boards-page">
        <section className="dashboard-hero-card">
          <div className="dashboard-hero-header">
            <div>
              <h2>Create a New Board</h2>
              <p className="dashboard-hero-desc">
                Start from a blank canvas or launch a ready-made template for projects, sprints, or study plans.
              </p>
            </div>
            <div className="dashboard-stats-strip">
              <div className="dashboard-stat-pill">
                <span className="stat-number">{myBoards.length}</span>
                <span className="stat-label">My Boards</span>
              </div>
              <div className="dashboard-stat-pill teal">
                <span className="stat-number">{sharedBoards.length}</span>
                <span className="stat-label">Shared</span>
              </div>
            </div>
          </div>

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
            <button
              type="button"
              className="template-open-btn"
              onClick={() => setIsTemplatesOpen(true)}
            >
              📋 Use Template
            </button>
          </form>
        </section>

        <AnalyticsDashboard refreshTrigger={analyticsRefresh} />

        <div className="dashboard-toolbar-row">
          <input
            type="search"
            className="dashboard-search-input"
            placeholder="Filter boards by name or owner..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Filter boards"
          />
          <button
            type="button"
            className="refresh-btn"
            onClick={fetchBoards}
            title="Refresh boards"
          >
            ↻ Refresh
          </button>
        </div>

        {error && (
          <div className="error-alert" role="alert">
            <span>{error}</span>
            <button type="button" onClick={fetchBoards} className="retry-btn">
              Retry
            </button>
          </div>
        )}

        <section className="boards-list-section" data-testid="my-boards-section">
          <div className="boards-section-header">
            <div className="section-heading-group">
              <h2>My Boards</h2>
              <span className="section-count-badge">{filteredMyBoards.length}</span>
            </div>
          </div>

          {loading ? (
            <div className="loading-state">
              <div className="spinner" />
              <p>Loading your boards...</p>
            </div>
          ) : filteredMyBoards.length === 0 ? (
            <div className="empty-state dashboard-empty-card">
              <h3>{normalizedQuery ? 'No matching boards' : 'No boards yet'}</h3>
              <p>
                {normalizedQuery
                  ? 'Try clearing your filter query.'
                  : 'Create your first board above to launch a whiteboard.'}
              </p>
            </div>
          ) : (
            <div className="boards-grid">
              {filteredMyBoards.map((b) => renderBoardCard(b, false))}
            </div>
          )}
        </section>

        <section className="boards-list-section shared-boards-section" data-testid="shared-boards-section">
          <div className="boards-section-header">
            <div className="section-heading-group">
              <h2>Shared with Me</h2>
              <span className="section-count-badge">{filteredSharedBoards.length}</span>
            </div>
          </div>

          {loading ? (
            <div className="loading-state">
              <p>Loading shared boards...</p>
            </div>
          ) : filteredSharedBoards.length === 0 ? (
            <div className="empty-state dashboard-empty-card">
              <h3>{normalizedQuery ? 'No matching shared boards' : 'Nothing shared with you yet'}</h3>
              <p>
                {normalizedQuery
                  ? 'Try another search term.'
                  : 'Boards shared with you by teammates will appear here.'}
              </p>
            </div>
          ) : (
            <div className="boards-grid">
              {filteredSharedBoards.map((b) => renderBoardCard(b, true))}
            </div>
          )}
        </section>
      </main>

      <TemplatePickerModal
        isOpen={isTemplatesOpen}
        onClose={() => setIsTemplatesOpen(false)}
        onBoardCreated={(createdBoard) => {
          setIsTemplatesOpen(false);
          setMyBoards((prev) => [createdBoard, ...prev]);
          setAnalyticsRefresh((c) => c + 1);
          onSelectBoard(createdBoard.id);
        }}
      />
    </div>
  );
}
