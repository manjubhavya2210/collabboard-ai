import React, { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../utils/api';

const ACTION_BADGES = {
  BOARD_CREATED: { label: 'Created', cls: 'act-teal' },
  BOARD_UPDATED: { label: 'Updated', cls: 'act-blue' },
  BOARD_SHARED: { label: 'Shared', cls: 'act-indigo' },
  MEMBER_ROLE_CHANGED: { label: 'Role', cls: 'act-indigo' },
  MEMBER_REMOVED: { label: 'Member', cls: 'act-muted' },
  NOTE_CREATED: { label: 'Note +', cls: 'act-amber' },
  NOTE_UPDATED: { label: 'Note Edit', cls: 'act-amber' },
  NOTE_DELETED: { label: 'Note -', cls: 'act-muted' },
  SHAPE_ADDED: { label: 'Drawing', cls: 'act-blue' },
  AI_CONTENT_INSERTED: { label: 'AI Insert', cls: 'act-indigo' },
  BOARD_CLEARED: { label: 'Cleared', cls: 'act-danger' },
  TASK_CREATED: { label: 'Task +', cls: 'act-teal' },
  TASK_ASSIGNED: { label: 'Assigned', cls: 'act-blue' },
  TASK_UPDATED: { label: 'Task Edit', cls: 'act-blue' },
  TASK_COMPLETED: { label: 'Completed', cls: 'act-teal' },
  TASK_DELETED: { label: 'Task -', cls: 'act-danger' }
};

export default function ActivityPanel({ boardId, socket = null }) {
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);

  const loadActivities = useCallback(async (offset = 0, append = false) => {
    if (!boardId) return;
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError('');

    try {
      const res = await apiFetch(`/api/boards/${boardId}/activity?limit=25&offset=${offset}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 404) {
          setActivities([]);
          setHasMore(false);
          return;
        }
        throw new Error(data.error || `Failed to load activity (${res.status})`);
      }

      const items = Array.isArray(data.activities) ? data.activities : [];
      setActivities((prev) => {
        if (!append) return items;
        const existingIds = new Set(prev.map((a) => a.id));
        const merged = [...prev];
        for (const item of items) {
          if (!existingIds.has(item.id)) merged.push(item);
        }
        return merged;
      });
      setHasMore(Boolean(data.hasMore));
      setTotal(typeof data.total === 'number' ? data.total : items.length);
    } catch (err) {
      setError(err.message || 'Failed to load board activity.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [boardId]);

  useEffect(() => {
    loadActivities(0, false);
  }, [loadActivities]);

  useEffect(() => {
    if (!socket || !boardId) return;

    const handleActivity = (payload) => {
      if (Number(payload?.boardId) !== Number(boardId) || !payload.activity) return;
      setActivities((prev) => {
        if (prev.some((a) => a.id === payload.activity.id)) return prev;
        return [payload.activity, ...prev];
      });
      setTotal((t) => t + 1);
    };

    socket.on('board:activity', handleActivity);
    return () => {
      socket.off('board:activity', handleActivity);
    };
  }, [socket, boardId]);

  return (
    <div className="activity-panel-body" data-testid="activity-panel">
      <div className="activity-panel-subheader">
        <span>{total} recorded {total === 1 ? 'event' : 'events'}</span>
        <button
          type="button"
          className="activity-refresh-link"
          onClick={() => loadActivities(0, false)}
        >
          Refresh
        </button>
      </div>

      {error && (
        <div className="task-error-msg" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <p className="task-empty-text">Loading board activity...</p>
      ) : activities.length === 0 ? (
        <p className="task-empty-text" data-testid="activity-empty">
          No activity recorded for this board yet.
        </p>
      ) : (
        <ul className="activity-timeline-list" data-testid="activity-list">
          {activities.map((item) => {
            const meta = ACTION_BADGES[item.actionType] || {
              label: item.actionType,
              cls: 'act-muted'
            };
            return (
              <li key={item.id} className="activity-timeline-item" data-testid={`activity-item-${item.id}`}>
                <div className="activity-item-top">
                  <span className={`activity-badge ${meta.cls}`}>{meta.label}</span>
                  <span className="activity-time">
                    {new Date(item.createdAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </span>
                </div>
                <p className="activity-desc">
                  <strong>{item.user?.name || 'System'}</strong> — {item.description}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      {hasMore && (
        <button
          type="button"
          className="activity-load-more-btn"
          onClick={() => loadActivities(activities.length, true)}
          disabled={loadingMore}
        >
          {loadingMore ? 'Loading...' : 'Load Older Activity'}
        </button>
      )}
    </div>
  );
}
