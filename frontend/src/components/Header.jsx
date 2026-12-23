import React, { useState } from 'react';
import AccountMenu from './AccountMenu';

export default function Header({
  boardName = 'Whiteboard',
  role = 'OWNER',
  readOnly = false,
  onRenameBoard,
  onBackToBoards,
  onOpenShare,
  onOpenAISummary,
  saveStatus = 'saved',
  onSaveNow,
  onlineUsers = [],
  socketConnected = false
}) {
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleValue, setTitleValue] = useState(boardName);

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

  return (
    <header className="board-header">
      <div className="header-left">
        <button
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
              {boardName} {!readOnly && '✏️'}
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
        {renderStatus()}
        {!readOnly && (
          <button
            className="save-now-btn"
            onClick={onSaveNow}
            title="Save changes immediately"
            disabled={saveStatus === 'saving' || saveStatus === 'saved'}
          >
            Save Now
          </button>
        )}
        {onOpenAISummary && (
          <div className="ai-summary-control">
            <button
              type="button"
              className="ai-summary-btn"
              onClick={onOpenAISummary}
              aria-label="AI Summary"
              aria-describedby="ai-privacy-notice"
            >
              ✨ AI Summary
            </button>
            <span
              id="ai-privacy-notice"
              className="ai-privacy-notice"
              data-testid="ai-privacy-notice"
            >
              Board content is sent to Google and may be used to improve its products. Do not enter private info.
            </span>
          </div>
        )}
        {role === 'OWNER' && onOpenShare && (
          <button
            type="button"
            className="share-btn"
            onClick={onOpenShare}
            aria-label="Share board"
          >
            👥 Share
          </button>
        )}
        <AccountMenu />
      </div>
    </header>
  );
}
