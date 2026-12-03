const boardService = require('../services/boardService');
const { VALID_OP_TYPES } = require('./applyOperation');

function parsePositiveInt(val) {
  if (val === undefined || val === null) return null;
  const parsed = parseInt(val, 10);
  if (isNaN(parsed) || parsed <= 0 || String(parsed) !== String(val)) {
    return null;
  }
  return parsed;
}

function registerSocketHandlers(io, socket, store) {
  const joinedBoards = new Set();

  function sendRejection(ack, message) {
    socket.emit('board:error', { error: message });
    if (typeof ack === 'function') {
      ack({ ok: false, error: message });
    }
  }

  // Join a board room
  socket.on('board:join', async (payload, ack) => {
    try {
      const boardId = parsePositiveInt(payload?.boardId);
      if (!boardId) {
        return sendRejection(ack, 'Invalid boardId.');
      }

      const exists = await boardService.boardExists(boardId);
      if (!exists) {
        return sendRejection(ack, `Board with ID ${boardId} not found.`);
      }

      const membership = await boardService.getBoardMembership(socket.user.id, boardId);
      if (!membership) {
        return sendRejection(ack, 'Access denied. You are not a member of this board.');
      }

      const room = `board:${boardId}`;
      await socket.join(room);
      joinedBoards.add(boardId);

      const joinResult = await store.joinBoard(boardId, socket.id, {
        id: socket.user.id,
        name: socket.user.name,
        email: socket.user.email,
        role: membership.role
      });

      const statePayload = {
        boardId,
        role: membership.role,
        state: joinResult.state,
        revision: joinResult.revision,
        users: joinResult.users
      };

      // Send full current state to the joining client
      socket.emit('board:state', statePayload);
      if (typeof ack === 'function') {
        ack({ ok: true, ...statePayload });
      }

      // Notify room of updated online presence
      io.to(room).emit('presence:update', {
        boardId,
        users: joinResult.users
      });
    } catch (err) {
      sendRejection(ack, err.message || 'Failed to join board.');
    }
  });

  // Leave a board room
  socket.on('board:leave', async (payload, ack) => {
    try {
      const boardId = parsePositiveInt(payload?.boardId);
      if (!boardId) {
        return sendRejection(ack, 'Invalid boardId.');
      }

      const room = `board:${boardId}`;
      await socket.leave(room);
      joinedBoards.delete(boardId);

      const { users } = await store.leaveBoard(boardId, socket.id);
      io.to(room).emit('presence:update', { boardId, users });

      if (typeof ack === 'function') {
        ack({ ok: true, boardId });
      }
    } catch (err) {
      sendRejection(ack, err.message || 'Failed to leave board.');
    }
  });

  // Operation events (shape:add, shape:update, shape:remove, note:add, note:update, note:remove, board:clear)
  for (const eventName of VALID_OP_TYPES) {
    socket.on(eventName, async (payload, ack) => {
      try {
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          return sendRejection(ack, 'Operation payload must be an object.');
        }

        const boardId = parsePositiveInt(payload.boardId);
        if (!boardId) {
          return sendRejection(ack, 'Operation must include a valid boardId.');
        }

        const room = `board:${boardId}`;
        if (!joinedBoards.has(boardId) || !socket.rooms.has(room)) {
          return sendRejection(ack, 'You must join the board room before sending operations.');
        }

        // Verify live membership and role (VIEWER cannot send edits)
        const membership = await boardService.getBoardMembership(socket.user.id, boardId);
        if (!membership) {
          await socket.leave(room);
          joinedBoards.delete(boardId);
          return sendRejection(ack, 'Access denied. You are no longer a member of this board.');
        }

        if (membership.role !== 'OWNER' && membership.role !== 'EDITOR') {
          return sendRejection(ack, 'Forbidden. VIEWER role has read-only access.');
        }

        const op = {
          ...payload,
          type: eventName
        };

        const result = store.applyBoardOperation(boardId, op);

        if (result.duplicate) {
          if (typeof ack === 'function') {
            ack({ ok: true, duplicate: true, revision: result.revision });
          }
          return;
        }

        // Broadcast to other clients in the same board room
        socket.to(room).emit(eventName, {
          ...op,
          boardId,
          userId: socket.user.id,
          revision: result.revision
        });

        if (typeof ack === 'function') {
          ack({ ok: true, duplicate: false, revision: result.revision });
        }
      } catch (err) {
        sendRejection(ack, err.message || 'Failed to apply operation.');
      }
    });
  }

  // Live cursor tracking (ephemeral, no DB persistence)
  socket.on('cursor:move', (payload) => {
    if (!payload || typeof payload !== 'object') return;
    const boardId = parsePositiveInt(payload.boardId);
    if (!boardId || !joinedBoards.has(boardId)) return;
    if (typeof payload.x !== 'number' || typeof payload.y !== 'number' || !Number.isFinite(payload.x) || !Number.isFinite(payload.y)) {
      return;
    }

    const room = `board:${boardId}`;
    if (!socket.rooms.has(room)) return;

    // Always stamp server-authenticated user identity (never trust client userId/name)
    socket.to(room).emit('cursor:move', {
      boardId,
      userId: socket.user.id,
      name: socket.user.name,
      x: payload.x,
      y: payload.y
    });
  });

  // Prevent clients from impersonating server-generated task events
  for (const taskEvent of ['task:created', 'task:updated', 'task:deleted']) {
    socket.on(taskEvent, (_payload, ack) => {
      sendRejection(ack, `Forbidden. '${taskEvent}' is server-generated and cannot be emitted by clients.`);
    });
  }

  // Handle unexpected disconnect / cleanup
  socket.on('disconnect', async () => {
    for (const boardId of joinedBoards) {
      const room = `board:${boardId}`;
      try {
        const { users } = await store.leaveBoard(boardId, socket.id);
        io.to(room).emit('presence:update', { boardId, users });
      } catch (err) {
        console.error(`Error cleaning up board ${boardId} on disconnect:`, err.message);
      }
    }
    joinedBoards.clear();
  });
}

module.exports = {
  registerSocketHandlers
};
