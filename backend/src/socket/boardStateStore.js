const boardService = require('../services/boardService');
const { applyOperation } = require('./applyOperation');

const DEBOUNCE_MS = 2000;
const MAX_SEEN_OPS = 500;
const MAX_RETRY_ATTEMPTS = 3;

function parseBoardData(rawData) {
  if (!rawData) return { shapes: [], notes: [] };
  try {
    const parsed = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
    return {
      shapes: Array.isArray(parsed?.shapes) ? parsed.shapes : [],
      notes: Array.isArray(parsed?.notes) ? parsed.notes : []
    };
  } catch {
    return { shapes: [], notes: [] };
  }
}

class BoardStateStore {
  constructor(io) {
    this.io = io;
    this.boards = new Map();
  }

  async ensureLoaded(boardId) {
    let entry = this.boards.get(boardId);
    if (entry) return entry;

    const board = await boardService.getBoardById(boardId);
    if (!board) {
      return null;
    }

    entry = {
      boardId,
      state: parseBoardData(board.data),
      revision: 0,
      persistedRevision: 0,
      isWriting: false,
      activeWritePromise: null,
      debounceTimer: null,
      retryTimer: null,
      retryCount: 0,
      users: new Map(), // socketId -> { id, name, email, role }
      seenOps: [],
      seenOpSet: new Set()
    };

    this.boards.set(boardId, entry);
    return entry;
  }

  async joinBoard(boardId, socketId, userInfo) {
    const entry = await this.ensureLoaded(boardId);
    if (!entry) return null;

    entry.users.set(socketId, userInfo);
    return {
      state: entry.state,
      revision: entry.revision,
      users: this.getPresenceList(boardId)
    };
  }

  getPresenceList(boardId) {
    const entry = this.boards.get(boardId);
    if (!entry) return [];

    // Deduplicate by userId so a user with multiple tabs appears cleanly with their connections
    const byUser = new Map();
    for (const userInfo of entry.users.values()) {
      if (!byUser.has(userInfo.id)) {
        byUser.set(userInfo.id, {
          id: userInfo.id,
          name: userInfo.name,
          email: userInfo.email,
          role: userInfo.role
        });
      }
    }
    return Array.from(byUser.values());
  }

  /**
   * Updates cached role for all active socket sessions of a user on a board
   * and returns matching socket IDs plus updated presence list.
   */
  updateMemberRole(boardId, userId, role) {
    const entry = this.boards.get(boardId);
    if (!entry) {
      return { socketIds: [], users: [] };
    }

    const socketIds = [];
    for (const [socketId, userInfo] of entry.users.entries()) {
      if (userInfo.id === userId) {
        entry.users.set(socketId, { ...userInfo, role });
        socketIds.push(socketId);
      }
    }

    return {
      socketIds,
      users: this.getPresenceList(boardId)
    };
  }

  /**
   * Updates cached display name for a user across all loaded active boards.
   * Returns boardIds whose presence lists changed.
   */
  updateUserDisplayName(userId, name) {
    const updatedBoards = [];
    for (const [boardId, entry] of this.boards.entries()) {
      let touched = false;
      for (const [socketId, userInfo] of entry.users.entries()) {
        if (userInfo.id === userId) {
          entry.users.set(socketId, { ...userInfo, name });
          touched = true;
        }
      }
      if (touched) {
        updatedBoards.push({
          boardId,
          users: this.getPresenceList(boardId)
        });
      }
    }
    return updatedBoards;
  }

  /**
   * Clears pending timers and evicts a deleted board from in-memory cache
   * so background flushes do not attempt to persist to deleted DB records.
   */
  evictBoard(boardId) {
    const entry = this.boards.get(boardId);
    if (!entry) return;
    if (entry.debounceTimer) {
      clearTimeout(entry.debounceTimer);
      entry.debounceTimer = null;
    }
    if (entry.retryTimer) {
      clearTimeout(entry.retryTimer);
      entry.retryTimer = null;
    }
    entry.users.clear();
    this.boards.delete(boardId);
  }

  applyBoardOperation(boardId, op) {
    const entry = this.boards.get(boardId);
    if (!entry) {
      const err = new Error(`Board ${boardId} is not loaded in active session.`);
      err.code = 'BOARD_NOT_LOADED';
      throw err;
    }

    if (entry.seenOpSet.has(op.id)) {
      return {
        duplicate: true,
        state: entry.state,
        revision: entry.revision
      };
    }

    const nextState = applyOperation(entry.state, op);

    entry.seenOpSet.add(op.id);
    entry.seenOps.push(op.id);
    if (entry.seenOps.length > MAX_SEEN_OPS) {
      const oldest = entry.seenOps.shift();
      entry.seenOpSet.delete(oldest);
    }

    entry.state = nextState;
    entry.revision += 1;
    entry.retryCount = 0;

    this.schedulePersist(boardId);

    return {
      duplicate: false,
      state: entry.state,
      revision: entry.revision
    };
  }

  /**
   * Synchronizes cache when a board is updated via REST PUT /api/boards/:id
   * so REST and Socket views do not drift.
   */
  syncFromExternalUpdate(boardId, newData) {
    const entry = this.boards.get(boardId);
    if (!entry) return;
    entry.state = parseBoardData(newData);
    entry.revision += 1;
    entry.persistedRevision = entry.revision;
  }

  schedulePersist(boardId) {
    const entry = this.boards.get(boardId);
    if (!entry) return;

    if (entry.debounceTimer) {
      clearTimeout(entry.debounceTimer);
    }
    if (entry.retryTimer) {
      clearTimeout(entry.retryTimer);
      entry.retryTimer = null;
    }

    entry.debounceTimer = setTimeout(() => {
      entry.debounceTimer = null;
      this.flushBoard(boardId).catch(() => {});
    }, DEBOUNCE_MS);
  }

  async flushBoard(boardId) {
    const entry = this.boards.get(boardId);
    if (!entry) return { ok: true };

    if (entry.debounceTimer) {
      clearTimeout(entry.debounceTimer);
      entry.debounceTimer = null;
    }
    if (entry.retryTimer) {
      clearTimeout(entry.retryTimer);
      entry.retryTimer = null;
    }

    if (entry.persistedRevision >= entry.revision) {
      return { ok: true, persistedRevision: entry.persistedRevision };
    }

    // Serialize concurrent writes per board so older snapshots never overwrite newer state
    if (entry.isWriting && entry.activeWritePromise) {
      return entry.activeWritePromise;
    }

    entry.isWriting = true;
    const room = `board:${boardId}`;

    const writePromise = (async () => {
      try {
        while (entry.persistedRevision < entry.revision) {
          const targetRevision = entry.revision;
          const serialized = JSON.stringify(entry.state);

          await boardService.updateBoard(boardId, { data: serialized });

          // Acknowledge persistence ONLY after DB confirms write
          entry.persistedRevision = targetRevision;
          entry.retryCount = 0;

          if (this.io) {
            this.io.to(room).emit('board:persisted', {
              boardId,
              revision: targetRevision,
              persistedAt: new Date().toISOString()
            });
          }
        }
        return { ok: true, persistedRevision: entry.persistedRevision };
      } catch (err) {
        console.error(`Error persisting board ${boardId}:`, err.message);
        entry.retryCount += 1;

        if (this.io) {
          this.io.to(room).emit('board:persist_error', {
            boardId,
            error: 'Failed to save board changes. Retrying...',
            attempt: entry.retryCount
          });
        }

        if (entry.retryCount <= MAX_RETRY_ATTEMPTS) {
          const delayMs = 1000 * Math.pow(2, entry.retryCount - 1);
          entry.retryTimer = setTimeout(() => {
            entry.retryTimer = null;
            this.flushBoard(boardId).catch(() => {});
          }, delayMs);
        }

        return { ok: false, error: err.message };
      } finally {
        entry.isWriting = false;
        entry.activeWritePromise = null;
      }
    })();

    entry.activeWritePromise = writePromise;
    return writePromise;
  }

  async leaveBoard(boardId, socketId) {
    const entry = this.boards.get(boardId);
    if (!entry) return { users: [], flushed: false };

    entry.users.delete(socketId);
    const remainingUsers = this.getPresenceList(boardId);
    let flushed = false;

    if (entry.users.size === 0) {
      await this.flushBoard(boardId);
      flushed = true;
      // Only remove from memory if still empty and no pending retry timer
      if (entry.users.size === 0 && !entry.retryTimer && entry.persistedRevision >= entry.revision) {
        this.boards.delete(boardId);
      }
    }

    return { users: remainingUsers, flushed };
  }

  async flushAll() {
    const boardIds = Array.from(this.boards.keys());
    await Promise.all(boardIds.map((id) => this.flushBoard(id)));
  }
}

module.exports = {
  BoardStateStore,
  parseBoardData
};
