import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';

export default function Header({
  boardName = 'Whiteboard',
  role = 'OWNER',
  readOnly = false,
  onRenameBoard,
  onBackToBoards,
  saveStatus = 'saved',
  onSaveNow
}) {
  const { user, logout } = useAuth();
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
      </div>

      <div className="header-right">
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
        {user && (
          <span className="user-badge" title={user.email}>
            👤 {user.name}
          </span>
        )}
        <button className="logout-btn" onClick={logout}>
          Log Out
        </button>
      </div>
    </header>
  );
}
