const boardService = require('../services/boardService');
const { recordActivity, shouldLogThrottledEvent } = require('../services/activityService');
const { notifyMentionedBoardMembers } = require('../services/notificationService');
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
  const userRoom = `user:${socket.user.id}`;
  socket.join(userRoom);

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

        // Persist meaningful board activity and @mention notifications asynchronously
        (async () => {
          try {
            if (eventName === 'note:add') {
              const isAiNote = String(op.note?.id || '').startsWith('ai-idea-');
              await recordActivity(
                {
                  boardId,
                  userId: socket.user.id,
                  actionType: isAiNote ? 'AI_CONTENT_INSERTED' : 'NOTE_CREATED',
                  description: isAiNote
                    ? 'Added AI brainstorming sticky note'
                    : 'Added a sticky note',
                  entityId: op.note?.id ? String(op.note.id) : null
                },
                io
              );
              if (typeof op.note?.text === 'string' && op.note.text.includes('@')) {
                const board = await boardService.getBoardById(boardId);
                await notifyMentionedBoardMembers(
                  {
                    boardId,
                    boardName: board?.name,
                    actorId: socket.user.id,
                    actorName: socket.user.name,
                    text: op.note.text,
                    entityKey: `note-${op.note?.id || Date.now()}`
                  },
                  io
                );
              }
            } else if (eventName === 'note:update') {
              const hasTextEdit = op.updates?.text !== undefined;
              const hasColorEdit = op.updates?.color !== undefined;
              if (hasTextEdit || hasColorEdit) {
                const key = `note-edit:${boardId}:${op.noteId || 'x'}:${hasTextEdit ? 'text' : 'color'}`;
                if (shouldLogThrottledEvent(key, 3500)) {
                  await recordActivity(
                    {
                      boardId,
                      userId: socket.user.id,
                      actionType: 'NOTE_UPDATED',
                      description: hasTextEdit
                        ? 'Edited sticky note content'
                        : 'Changed sticky note color',
                      entityId: op.noteId ? String(op.noteId) : null
                    },
                    io
                  );
                }
                if (hasTextEdit && typeof op.updates.text === 'string' && op.updates.text.includes('@')) {
                  const board = await boardService.getBoardById(boardId);
                  await notifyMentionedBoardMembers(
                    {
                      boardId,
                      boardName: board?.name,
                      actorId: socket.user.id,
                      actorName: socket.user.name,
                      text: op.updates.text,
                      entityKey: `note-${op.noteId}`
                    },
                    io
                  );
                }
              }
            } else if (eventName === 'note:remove') {
              await recordActivity(
                {
                  boardId,
                  userId: socket.user.id,
                  actionType: 'NOTE_DELETED',
                  description: 'Deleted a sticky note',
                  entityId: op.noteId ? String(op.noteId) : null
                },
                io
              );
            } else if (eventName === 'shape:add') {
              const isAiDiagram = String(op.shape?.id || '').startsWith('diag-');
              const throttleKey = isAiDiagram
                ? `ai-diag:${boardId}:${socket.user.id}`
                : `shape-add:${boardId}:${socket.user.id}`;
              if (shouldLogThrottledEvent(throttleKey, 3000)) {
                await recordActivity(
                  {
                    boardId,
                    userId: socket.user.id,
                    actionType: isAiDiagram ? 'AI_CONTENT_INSERTED' : 'SHAPE_ADDED',
                    description: isAiDiagram
                      ? 'Inserted AI-generated diagram onto the board'
                      : 'Added drawing shapes to the canvas',
                    entityId: op.shape?.id ? String(op.shape.id) : null
                  },
                  io
                );
              }
            } else if (eventName === 'board:clear') {
              await recordActivity(
                {
                  boardId,
                  userId: socket.user.id,
                  actionType: 'BOARD_CLEARED',
                  description: 'Cleared canvas drawings',
                  entityId: String(boardId)
                },
                io
              );
            }
          } catch (actErr) {
            console.error(`Socket activity logging error on board ${boardId}:`, actErr.message);
          }
        })();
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
