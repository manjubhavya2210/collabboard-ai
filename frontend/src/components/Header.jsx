import React, { useState, useRef, useEffect } from 'react';
import AccountMenu from './AccountMenu';
import NotificationBell from './NotificationBell';

export default function Header({
  boardName = 'Whiteboard',
  role = 'OWNER',
  readOnly = false,
  onRenameBoard,
  onBackToBoards,
  onOpenProfile,
  onNavigateBoard,
  onOpenShare,
  onOpenAISummary,
  onOpenAIGrouping,
  onOpenAITasks,
  onOpenAIDiagram,
  onOpenAIBrainstorm,
  saveStatus = 'saved',
  onSaveNow,
  onlineUsers = [],
  socketConnected = false
}) {
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleValue, setTitleValue] = useState(boardName);
  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const aiMenuRef = useRef(null);

  useEffect(() => {
    if (!aiMenuOpen) return;
    const handleOutside = (e) => {
      if (aiMenuRef.current && !aiMenuRef.current.contains(e.target)) {
        setAiMenuOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setAiMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [aiMenuOpen]);

  const handleTitleSubmit = () => {
    if (titleValue.trim() && titleValue !== boardName) {
      onRenameBoard(titleValue.trim());
    } else {
      setTitleValue(boardName);
    }
    setIsEditingTitle(false);
  };

  const renderStatus = () => {
    if (readOnly) {
      return <span className="save-status readonly">👁️ View Only</span>;
    }
    switch (saveStatus) {
      case 'saving':
        return <span className="save-status saving">⏳ Saving...</span>;
      case 'unsaved':
        return <span className="save-status unsaved">● Unsaved</span>;
      case 'error':
        return (
          <span className="save-status error" onClick={onSaveNow} title="Click to retry">
            ⚠️ Save Failed (Retry)
          </span>
        );
      case 'saved':
      default:
        return <span className="save-status saved">✓ Saved</span>;
    }
  };

  const hasAnyAIAction = Boolean(
    onOpenAISummary || onOpenAIGrouping || onOpenAITasks || onOpenAIDiagram || onOpenAIBrainstorm
  );

  const openAIModal = (handler) => {
    setAiMenuOpen(false);
    if (handler) handler();
  };

  return (
    <header className="board-header">
      <div className="header-left">
        <button
          type="button"
          className="back-btn"
          onClick={onBackToBoards}
          title="Back to all boards"
          aria-label="Back to all boards"
        >
          ← All Boards
        </button>

        <div className="board-title-wrapper">
          {isEditingTitle && !readOnly ? (
            <input
              type="text"
              className="board-title-edit-input"
              value={titleValue}
              onChange={(e) => setTitleValue(e.target.value)}
              onBlur={handleTitleSubmit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleTitleSubmit();
                if (e.key === 'Escape') {
                  setTitleValue(boardName);
                  setIsEditingTitle(false);
                }
              }}
              autoFocus
            />
          ) : (
            <h1
              className="board-title-heading"
              onClick={() => {
                if (readOnly) return;
                setTitleValue(boardName);
                setIsEditingTitle(true);
              }}
              title={readOnly ? boardName : 'Click to rename board'}
            >
              {boardName} {!readOnly && <span className="title-edit-icon" aria-hidden="true">✏️</span>}
            </h1>
          )}
        </div>

        <span className={`role-pill role-${String(role).toLowerCase()}`}>{role}</span>
        <span
          className={`connection-pill ${socketConnected ? 'online' : 'offline'}`}
          title={socketConnected ? 'Real-time sync connected' : 'Real-time sync offline'}
        >
          {socketConnected ? '● Live' : '○ Offline'}
        </span>
      </div>

      <div className="header-right">
        {onlineUsers.length > 0 && (
          <div className="presence-bar" data-testid="presence-bar" title="Online board members">
            {onlineUsers.map((u) => (
              <span key={u.id} className="presence-chip" title={`${u.name} (${u.role})`}>
                <span className="presence-avatar">
                  {u.name ? u.name.charAt(0).toUpperCase() : '?'}
                </span>
                <span className="presence-name">{u.name}</span>
              </span>
            ))}
          </div>
        )}

        <div className="header-save-group">
          {renderStatus()}
          {!readOnly && (
            <button
              type="button"
              className="save-now-btn"
              onClick={onSaveNow}
              title="Save changes immediately"
              disabled={saveStatus === 'saving' || saveStatus === 'saved'}
            >
              Save Now
            </button>
          )}
        </div>

        {hasAnyAIAction && (
          <div className="ai-menu-wrapper" ref={aiMenuRef}>
            <button
              type="button"
              className="ai-assistant-trigger-btn"
              onClick={() => setAiMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={aiMenuOpen}
              aria-label="AI Assistant"
            >
              ✨ AI Assistant <span aria-hidden="true">▾</span>
            </button>

            {aiMenuOpen && (
              <div className="ai-dropdown-menu" role="menu" data-testid="ai-assistant-menu">
                <div className="ai-dropdown-header">Workspace AI Tools</div>

                {onOpenAISummary && (
                  <button
                    type="button"
                    className="ai-dropdown-item"
                    role="menuitem"
                    aria-label="AI Summary"
                    onClick={() => openAIModal(onOpenAISummary)}
                  >
                    <span className="ai-item-title">✨ AI Summary</span>
                    <span className="ai-item-sub">Summarize canvas shapes, notes &amp; tasks</span>
                  </button>
                )}

                {onOpenAIGrouping && (
                  <button
                    type="button"
                    className="ai-dropdown-item"
                    role="menuitem"
                    aria-label="AI Sticky-Note Grouping"
                    onClick={() => openAIModal(onOpenAIGrouping)}
                  >
                    <span className="ai-item-title">🗂️ Group Sticky Notes</span>
                    <span className="ai-item-sub">Cluster related notes into topic groups</span>
                  </button>
                )}

                {onOpenAITasks && (
                  <button
                    type="button"
                    className="ai-dropdown-item"
                    role="menuitem"
                    aria-label="AI Task Generation"
                    onClick={() => openAIModal(onOpenAITasks)}
                  >
                    <span className="ai-item-title">✅ Generate Tasks</span>
                    <span className="ai-item-sub">Extract actionable tasks for review</span>
                  </button>
                )}

                {onOpenAIDiagram && (
                  <button
                    type="button"
                    className="ai-dropdown-item"
                    role="menuitem"
                    aria-label="AI Diagram Generation"
                    onClick={() => openAIModal(onOpenAIDiagram)}
                  >
                    <span className="ai-item-title">🔷 Generate Diagram</span>
                    <span className="ai-item-sub">Turn prompts into flowcharts &amp; architecture</span>
                  </button>
                )}

                {onOpenAIBrainstorm && (
                  <button
                    type="button"
                    className="ai-dropdown-item"
                    role="menuitem"
                    aria-label="AI Brainstorming Assistant"
                    onClick={() => openAIModal(onOpenAIBrainstorm)}
                  >
                    <span className="ai-item-title">💡 Brainstorm Ideas</span>
                    <span className="ai-item-sub">Generate ideas, improvements &amp; sticky notes</span>
                  </button>
                )}

                <p className="ai-dropdown-privacy" data-testid="ai-privacy-notice">
                  Board content is sent to Google Gemini and free-tier content may be used to improve Google&apos;s products. Do not enter private or sensitive information.
                </p>
              </div>
            )}
          </div>
        )}

        {role === 'OWNER' && onOpenShare && (
          <button
            type="button"
            className="share-btn"
            onClick={onOpenShare}
            aria-label="Share board"
          >
            Share
          </button>
        )}

        <NotificationBell onNavigateBoard={onNavigateBoard} />
        <AccountMenu onOpenProfile={onOpenProfile} />
      </div>
    </header>
  );
}
