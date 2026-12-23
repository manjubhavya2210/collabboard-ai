import React, { useState, useRef, useEffect } from 'react';
import { useNotifications } from '../hooks/useNotifications';

const TYPE_LABELS = {
  BOARD_SHARED: 'Board Shared',
  ROLE_CHANGED: 'Role Updated',
  TASK_ASSIGNED: 'Task Assigned',
  TASK_UPDATED: 'Task Update',
  MENTION: 'Mention'
};

export default function NotificationBell({ onNavigateBoard, connectUserSocket = false }) {
  const [open, setOpen] = useState(false);
  const [filterMode, setFilterMode] = useState('ALL'); // 'ALL' | 'UNREAD'
  const containerRef = useRef(null);

  const {
    notifications,
    unreadCount,
    loading,
    error,
    markAsRead,
    markAllAsRead,
    refreshNotifications
  } = useNotifications({ connectUserSocket });

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const handleNotificationClick = async (notif) => {
    if (!notif.isRead) {
      await markAsRead(notif.id);
    }
    setOpen(false);
    if (notif.boardId && onNavigateBoard) {
      onNavigateBoard(notif.boardId, notif.taskId || null);
    }
  };

  const displayed =
    filterMode === 'UNREAD'
      ? notifications.filter((n) => !n.isRead)
      : notifications;

  return (
    <div className="notification-bell-wrapper" ref={containerRef} data-testid="notification-bell-wrapper">
      <button
        type="button"
        className="notification-bell-btn"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) refreshNotifications();
        }}
        aria-label="Notifications"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Notifications"
      >
        <span aria-hidden="true">🔔</span>
        {unreadCount > 0 && (
          <span className="notification-unread-badge" data-testid="notification-unread-badge">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="notification-dropdown"
          role="menu"
          data-testid="notification-dropdown"
        >
          <div className="notification-dropdown-header">
            <div className="notification-dropdown-title-row">
              <h3>Notifications</h3>
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="notif-mark-all-btn"
                  onClick={markAllAsRead}
                >
                  Mark all read
                </button>
              )}
            </div>
            <div className="notification-filter-tabs">
              <button
                type="button"
                className={`notif-tab-btn ${filterMode === 'ALL' ? 'active' : ''}`}
                onClick={() => setFilterMode('ALL')}
              >
                All ({notifications.length})
              </button>
              <button
                type="button"
                className={`notif-tab-btn ${filterMode === 'UNREAD' ? 'active' : ''}`}
                onClick={() => setFilterMode('UNREAD')}
              >
                Unread ({unreadCount})
              </button>
            </div>
          </div>

          <div className="notification-list">
            {error && (
              <div className="notif-error-banner" role="alert">
                {error}
              </div>
            )}

            {loading && notifications.length === 0 ? (
              <p className="notif-empty-state">Loading notifications...</p>
            ) : displayed.length === 0 ? (
              <p className="notif-empty-state" data-testid="notification-empty-state">
                {filterMode === 'UNREAD'
                  ? 'No unread notifications.'
                  : 'No notifications yet.'}
              </p>
            ) : (
              displayed.map((notif) => (
                <div
                  key={notif.id}
                  className={`notification-item ${notif.isRead ? 'read' : 'unread'}`}
                  data-testid={`notification-item-${notif.id}`}
                >
                  <button
                    type="button"
                    className="notification-item-main"
                    onClick={() => handleNotificationClick(notif)}
                  >
                    <div className="notification-item-top">
                      <span className={`notif-type-tag notif-type-${String(notif.type).toLowerCase()}`}>
                        {TYPE_LABELS[notif.type] || notif.type}
                      </span>
                      <span className="notif-time">
                        {new Date(notif.createdAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </span>
                    </div>
                    <p className="notification-item-message">{notif.message}</p>
                    {notif.board?.name && (
                      <span className="notification-item-board">
                        Board: {notif.board.name}
                      </span>
                    )}
                  </button>
                  {!notif.isRead && (
                    <button
                      type="button"
                      className="notif-single-read-btn"
                      onClick={() => markAsRead(notif.id)}
                      title="Mark as read"
                      aria-label={`Mark notification ${notif.id} as read`}
                    >
                      ✓
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
