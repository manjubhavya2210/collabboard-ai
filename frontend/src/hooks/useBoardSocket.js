import { useState, useEffect, useRef, useCallback } from 'react';
import { getAuthToken } from '../utils/api';
import { createBoardSocket, generateOpId } from '../utils/socket';

const MAX_SEEN_OPS = 500;

/**
 * Conflict Resolution (Version 2 - Last-Write-Wins by Timestamp):
 * When concurrent remote and local edits target the *same* item (e.g., two users dragging
 * or typing in the same sticky note, or updating the same shape), conflicts are resolved
 * using Last-Write-Wins (LWW) based on `op.timestamp`:
 *   - Every outgoing operation is stamped with `timestamp: Date.now()`.
 *   - If an incoming remote update has a `timestamp` older than the item's local
 *     `updatedAt`, the stale update is ignored; otherwise the incoming update wins and
 *     updates `updatedAt`.
 *   - Edits to different items (different IDs) commute cleanly without conflict.
 */
function sanitizeUpdates(updates) {
  if (!updates || typeof updates !== 'object') return {};
  const blockedKeys = new Set(['id', 'updatedAt', '__proto__', 'constructor', 'prototype']);
  const safe = {};
  for (const [key, val] of Object.entries(updates)) {
    if (!blockedKeys.has(key)) {
      safe[key] = val;
    }
  }
  return safe;
}

export function applyBoardOperation(state, op) {
  const shapes = Array.isArray(state?.shapes) ? state.shapes : [];
  const notes = Array.isArray(state?.notes) ? state.notes : [];
  const opTimestamp = typeof op.timestamp === 'number' && Number.isFinite(op.timestamp) ? op.timestamp : null;

  switch (op.type) {
    case 'shape:add': {
      if (!op.shape?.id) return state;
      const exists = shapes.some((s) => s.id === op.shape.id);
      const nextShape = opTimestamp ? { ...op.shape, updatedAt: opTimestamp } : op.shape;
      return {
        shapes: exists
          ? shapes.map((s) => (s.id === op.shape.id ? nextShape : s))
          : [...shapes, nextShape],
        notes
      };
    }
    case 'shape:update': {
      const safeUpdates = sanitizeUpdates(op.updates);
      return {
        shapes: shapes.map((s) => {
          if (s.id !== op.shapeId) return s;
          if (opTimestamp !== null && typeof s.updatedAt === 'number' && opTimestamp < s.updatedAt) {
            return s; // LWW: ignore stale update
          }
          return {
            ...s,
            ...safeUpdates,
            id: s.id,
            ...(opTimestamp !== null ? { updatedAt: opTimestamp } : {})
          };
        }),
        notes
      };
    }
    case 'shape:remove': {
      return {
        shapes: shapes.filter((s) => s.id !== op.shapeId),
        notes
      };
    }
    case 'note:add': {
      if (!op.note?.id) return state;
      const exists = notes.some((n) => n.id === op.note.id);
      const nextNote = opTimestamp ? { ...op.note, updatedAt: opTimestamp } : op.note;
      return {
        shapes,
        notes: exists
          ? notes.map((n) => (n.id === op.note.id ? nextNote : n))
          : [...notes, nextNote]
      };
    }
    case 'note:update': {
      const safeUpdates = sanitizeUpdates(op.updates);
      return {
        shapes,
        notes: notes.map((n) => {
          if (n.id !== op.noteId) return n;
          if (opTimestamp !== null && typeof n.updatedAt === 'number' && opTimestamp < n.updatedAt) {
            return n; // LWW: ignore stale update
          }
          return {
            ...n,
            ...safeUpdates,
            id: n.id,
            ...(opTimestamp !== null ? { updatedAt: opTimestamp } : {})
          };
        })
      };
    }
    case 'note:remove': {
      return {
        shapes,
        notes: notes.filter((n) => n.id !== op.noteId)
      };
    }
    case 'board:clear': {
      return { shapes: [], notes };
    }
    default:
      return state;
  }
}

/**
 * Custom hook encapsulating Socket.io connection, room join/rejoin, presence,
 * live cursors, echo prevention via operation IDs, and remote state/task callbacks.
 */
export function useBoardSocket({
  boardId,
  canEdit = true,
  onFullStateSync,
  onRoleUpdated,
  onRemoteOperation,
  onPersisted,
  onPersistError,
  onTaskEvent
}) {
  const [connectionStatus, setConnectionStatus] = useState('connecting'); // 'connecting' | 'connected' | 'reconnecting'
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [remoteCursors, setRemoteCursors] = useState({});
  const [socketInstance, setSocketInstance] = useState(null);

  const socketRef = useRef(null);
  const hasConnectedOnceRef = useRef(false);
  const seenOpIdsRef = useRef(new Set());
  const seenOpQueueRef = useRef([]);
  const canEditRef = useRef(canEdit);
  canEditRef.current = canEdit;

  // Keep latest callbacks in refs to avoid reconnecting socket when callbacks change
  const callbacksRef = useRef({
    onFullStateSync,
    onRoleUpdated,
    onRemoteOperation,
    onPersisted,
    onPersistError,
    onTaskEvent
  });
  callbacksRef.current = {
    onFullStateSync,
    onRoleUpdated,
    onRemoteOperation,
    onPersisted,
    onPersistError,
    onTaskEvent
  };

  const recordSeenOpId = useCallback((opId) => {
    if (!opId) return;
    if (!seenOpIdsRef.current.has(opId)) {
      seenOpIdsRef.current.add(opId);
      seenOpQueueRef.current.push(opId);
      if (seenOpQueueRef.current.length > MAX_SEEN_OPS) {
        const oldest = seenOpQueueRef.current.shift();
        seenOpIdsRef.current.delete(oldest);
      }
    }
  }, []);

  useEffect(() => {
    const token = getAuthToken();
    if (!boardId || !token) {
      setConnectionStatus('disconnected');
      return;
    }

    const socket = createBoardSocket(token, boardId);
    if (!socket) {
      setConnectionStatus('disconnected');
      return;
    }

    socketRef.current = socket;
    setSocketInstance(socket);
    hasConnectedOnceRef.current = false;
    setConnectionStatus('connecting');

    const joinAndSync = () => {
      socket.emit('board:join', { boardId }, (ack) => {
        if (ack?.ok) {
          if (ack.state && typeof callbacksRef.current.onFullStateSync === 'function') {
            callbacksRef.current.onFullStateSync(ack.state);
          }
          if (typeof ack.role === 'string' && typeof callbacksRef.current.onRoleUpdated === 'function') {
            callbacksRef.current.onRoleUpdated(ack.role);
          }
          if (Array.isArray(ack.users)) {
            setOnlineUsers(ack.users);
          }
        }
      });
    };

    socket.on('connect', () => {
      hasConnectedOnceRef.current = true;
      setConnectionStatus('connected');
      joinAndSync();
    });

    socket.on('disconnect', () => {
      if (hasConnectedOnceRef.current) {
        setConnectionStatus('reconnecting');
      } else {
        setConnectionStatus('disconnected');
      }
    });

    socket.on('connect_error', (err) => {
      if (err?.message && /authentication error|authorization error/i.test(err.message)) {
        setConnectionStatus('disconnected');
        return;
      }
      setConnectionStatus('reconnecting');
    });

    socket.on('presence:update', (payload) => {
      if (Number(payload?.boardId) === Number(boardId) && Array.isArray(payload.users)) {
        setOnlineUsers(payload.users);
        const onlineIds = new Set(payload.users.map((u) => u.id));
        setRemoteCursors((prev) => {
          const next = {};
          for (const [uid, cursor] of Object.entries(prev)) {
            if (onlineIds.has(Number(uid))) {
              next[uid] = cursor;
            }
          }
          return next;
        });
      }
    });

    socket.on('board:persisted', (payload) => {
      if (Number(payload?.boardId) === Number(boardId) && typeof callbacksRef.current.onPersisted === 'function') {
        callbacksRef.current.onPersisted(payload);
      }
    });

    socket.on('board:persist_error', (payload) => {
      if (Number(payload?.boardId) === Number(boardId) && typeof callbacksRef.current.onPersistError === 'function') {
        callbacksRef.current.onPersistError(payload);
      }
    });

    socket.on('board:role_updated', (payload) => {
      if (
        Number(payload?.boardId) === Number(boardId) &&
        typeof payload.role === 'string' &&
        typeof callbacksRef.current.onRoleUpdated === 'function'
      ) {
        callbacksRef.current.onRoleUpdated(payload.role);
      }
    });

    socket.on('cursor:move', (payload) => {
      if (Number(payload?.boardId) !== Number(boardId) || !payload.userId) return;
      setRemoteCursors((prev) => ({
        ...prev,
        [payload.userId]: {
          userId: payload.userId,
          name: payload.name || 'User',
          x: payload.x,
          y: payload.y,
          updatedAt: Date.now()
        }
      }));
    });

    const opEvents = [
      'shape:add',
      'shape:update',
      'shape:remove',
      'note:add',
      'note:update',
      'note:remove',
      'board:clear'
    ];

    for (const ev of opEvents) {
      socket.on(ev, (payload) => {
        if (!payload || Number(payload.boardId) !== Number(boardId)) return;
        // Echo prevention: skip any operation originated by this client
        if (payload.id && seenOpIdsRef.current.has(payload.id)) {
          return;
        }
        if (payload.id) {
          recordSeenOpId(payload.id);
        }
        if (typeof callbacksRef.current.onRemoteOperation === 'function') {
          callbacksRef.current.onRemoteOperation({ ...payload, type: ev });
        }
      });
    }

    for (const taskEv of ['task:created', 'task:updated', 'task:deleted']) {
      socket.on(taskEv, (payload) => {
        if (!payload || Number(payload.boardId) !== Number(boardId)) return;
        if (typeof callbacksRef.current.onTaskEvent === 'function') {
          callbacksRef.current.onTaskEvent(taskEv, payload);
        }
      });
    }

    socket.on('notification:new', (payload) => {
      if (typeof window !== 'undefined' && payload) {
        window.dispatchEvent(new CustomEvent('collabboard:notification', { detail: payload }));
      }
    });

    return () => {
      if (socket.connected) {
        socket.emit('board:leave', { boardId });
      }
      socket.disconnect();
      socketRef.current = null;
      setSocketInstance(null);
      setConnectionStatus('disconnected');
      setOnlineUsers([]);
      setRemoteCursors({});
    };
  }, [boardId, recordSeenOpId]);

  const sendOperation = useCallback((eventName, payload = {}) => {
    // VIEWER role cannot send edit operations
    if (!canEditRef.current) return false;
    const socket = socketRef.current;
    if (!socket || !socket.connected) return false;

    const op = {
      id: generateOpId(),
      boardId,
      timestamp: Date.now(),
      ...payload
    };

    recordSeenOpId(op.id);
    socket.emit(eventName, op, (ack) => {
      if (ack && !ack.ok) {
        console.warn(`Operation ${eventName} rejected:`, ack.error);
      }
    });
    return true;
  }, [boardId, recordSeenOpId]);

  const emitCursorMove = useCallback((x, y) => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) return;
    socket.emit('cursor:move', { boardId, x, y });
  }, [boardId]);

  return {
    socket: socketInstance,
    socketConnected: connectionStatus === 'connected',
    connectionStatus,
    onlineUsers,
    remoteCursors,
    sendOperation,
    emitCursorMove
  };
}
