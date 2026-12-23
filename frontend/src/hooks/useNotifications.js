import { useState, useEffect, useCallback } from 'react';
import { apiFetch, getAuthToken } from '../utils/api';
import * as socketUtils from '../utils/socket';

export function useNotifications({ connectUserSocket = false } = {}) {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchNotifications = useCallback(async () => {
    const token = getAuthToken();
    if (!token) return;

    setLoading(true);
    try {
      const res = await apiFetch('/api/notifications?limit=30');
      if (!res.ok) {
        if (res.status === 404) {
          // Graceful fallback when running against an isolated mock without /api/notifications
          setNotifications([]);
          setUnreadCount(0);
          return;
        }
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to load notifications (${res.status})`);
      }
      const data = await res.json();
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      setUnreadCount(typeof data.unreadCount === 'number' ? data.unreadCount : 0);
      setError('');
    } catch (err) {
      setError(err.message || 'Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  // Listen to live user notifications pushed via either board socket event bridge or user socket
  useEffect(() => {
    const handleIncoming = (payload) => {
      if (!payload?.notification) return;
      setNotifications((prev) => {
        if (prev.some((n) => n.id === payload.notification.id)) {
          return prev;
        }
        return [payload.notification, ...prev].slice(0, 50);
      });
      if (typeof payload.unreadCount === 'number') {
        setUnreadCount(payload.unreadCount);
      } else if (!payload.notification.isRead) {
        setUnreadCount((c) => c + 1);
      }
    };

    const handleBridge = (e) => {
      handleIncoming(e.detail);
    };
    window.addEventListener('collabboard:notification', handleBridge);

    let userSocket = null;
    const token = getAuthToken();
    if (connectUserSocket && token && typeof socketUtils.createUserSocket === 'function') {
      userSocket = socketUtils.createUserSocket(token);
      if (userSocket) {
        userSocket.on('notification:new', handleIncoming);
      }
    }

    return () => {
      window.removeEventListener('collabboard:notification', handleBridge);
      if (userSocket) {
        userSocket.off('notification:new', handleIncoming);
        userSocket.disconnect();
      }
    };
  }, [connectUserSocket]);

  const markAsRead = useCallback(async (notificationId) => {
    if (!notificationId) return;
    try {
      const res = await apiFetch(`/api/notifications/${notificationId}/read`, {
        method: 'PATCH'
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to mark notification as read.');
      }
      const data = await res.json();
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
      );
      if (typeof data.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      } else {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
    } catch (err) {
      setError(err.message);
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    try {
      const res = await apiFetch('/api/notifications/read-all', {
        method: 'PATCH'
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to mark notifications as read.');
      }
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  return {
    notifications,
    unreadCount,
    loading,
    error,
    markAsRead,
    markAllAsRead,
    refreshNotifications: fetchNotifications
  };
}
