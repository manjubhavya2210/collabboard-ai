const boardService = require('../services/boardService');
const { recordActivity } = require('../services/activityService');
const { createNotification } = require('../services/notificationService');

async function getAll(req, res, next) {
  try {
    const boards = await boardService.getAllBoards(req.user.id);
    res.json(boards);
  } catch (err) {
    next(err);
  }
}

async function getShared(req, res, next) {
  try {
    const boards = await boardService.getSharedBoards(req.user.id);
    res.json(boards);
  } catch (err) {
    next(err);
  }
}

async function getById(req, res, next) {
  try {
    const board = await boardService.getBoardById(req.boardId, req.user.id);
    if (!board) {
      return res.status(404).json({ error: `Board with ID ${req.boardId} not found.` });
    }
    res.json(board);
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const board = await boardService.createBoard(req.user.id, req.body);
    const io = req.app.get('io');
    await recordActivity(
      {
        boardId: board.id,
        userId: req.user.id,
        actionType: 'BOARD_CREATED',
        description: `Created board "${board.name}"`,
        entityId: String(board.id)
      },
      io
    );
    res.status(201).json(board);
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const updated = await boardService.updateBoard(req.boardId, req.body);
    const io = req.app.get('io');
    const boardStore = req.app.get('boardStore');
    if (boardStore && req.body.data !== undefined) {
      boardStore.syncFromExternalUpdate(req.boardId, updated.data);
    }
    if (req.body.name !== undefined) {
      await recordActivity(
        {
          boardId: req.boardId,
          userId: req.user.id,
          actionType: 'BOARD_UPDATED',
          description: `Renamed board to "${updated.name}"`,
          entityId: String(req.boardId)
        },
        io
      );
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
}

async function deleteBoard(req, res, next) {
  try {
    await boardService.deleteBoard(req.boardId);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

async function getMembers(req, res, next) {
  try {
    const members = await boardService.getBoardMembers(req.boardId);
    res.json(members);
  } catch (err) {
    next(err);
  }
}

async function addMember(req, res, next) {
  try {
    const member = await boardService.addBoardMember(req.boardId, req.body);
    const board = await boardService.getBoardById(req.boardId);
    const io = req.app.get('io');

    await recordActivity(
      {
        boardId: req.boardId,
        userId: req.user.id,
        actionType: 'BOARD_SHARED',
        description: `Shared board with ${member.user.name} as ${member.role}`,
        entityId: String(member.userId)
      },
      io
    );

    await createNotification(
      {
        userId: member.userId,
        actorId: req.user.id,
        boardId: req.boardId,
        type: 'BOARD_SHARED',
        message: `${req.user.name} shared "${board?.name || `Board #${req.boardId}`}" with you as ${member.role}`,
        dedupeKey: `share:${req.boardId}:${member.userId}:${member.role}`
      },
      io
    );

    res.status(201).json(member);
  } catch (err) {
    next(err);
  }
}

async function updateMember(req, res, next) {
  try {
    const updated = await boardService.updateBoardMemberRole(
      req.boardId,
      req.userId,
      req.body.role
    );
    const board = await boardService.getBoardById(req.boardId);

    const io = req.app.get('io');
    const boardStore = req.app.get('boardStore');
    if (io && boardStore) {
      const { socketIds, users } = boardStore.updateMemberRole(
        req.boardId,
        req.userId,
        updated.role
      );

      for (const socketId of socketIds) {
        io.to(socketId).emit('board:role_updated', {
          boardId: req.boardId,
          userId: req.userId,
          role: updated.role
        });
      }

      if (socketIds.length > 0) {
        io.to(`board:${req.boardId}`).emit('presence:update', {
          boardId: req.boardId,
          users
        });
      }
    }

    await recordActivity(
      {
        boardId: req.boardId,
        userId: req.user.id,
        actionType: 'MEMBER_ROLE_CHANGED',
        description: `Changed ${updated.user.name}'s role to ${updated.role}`,
        entityId: String(req.userId)
      },
      io
    );

    await createNotification(
      {
        userId: req.userId,
        actorId: req.user.id,
        boardId: req.boardId,
        type: 'ROLE_CHANGED',
        message: `${req.user.name} updated your role on "${board?.name || `Board #${req.boardId}`}" to ${updated.role}`,
        dedupeKey: `role:${req.boardId}:${req.userId}:${updated.role}`
      },
      io
    );

    res.json(updated);
  } catch (err) {
    next(err);
  }
}

async function removeMember(req, res, next) {
  try {
    const removed = await boardService.removeBoardMember(req.boardId, req.userId);
    const io = req.app.get('io');
    await recordActivity(
      {
        boardId: req.boardId,
        userId: req.user.id,
        actionType: 'MEMBER_REMOVED',
        description: `Removed ${removed.user?.name || `user #${req.userId}`} from board`,
        entityId: String(req.userId)
      },
      io
    );
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getAll,
  getShared,
  getById,
  create,
  update,
  delete: deleteBoard,
  getMembers,
  addMember,
  updateMember,
  removeMember
};
