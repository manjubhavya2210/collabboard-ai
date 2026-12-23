const authService = require('../services/authService');

async function disconnectUserSockets(io, userId, reason) {
  if (!io) return;
  const userRoom = `user:${userId}`;
  const sockets = await io.in(userRoom).fetchSockets();
  for (const s of sockets) {
    s.emit('auth:session_revoked', { reason });
    s.disconnect(true);
  }
}

async function getProfile(req, res, next) {
  try {
    res.json({ user: req.user });
  } catch (err) {
    next(err);
  }
}

async function updateProfile(req, res, next) {
  try {
    const user = await authService.updateProfileName(req.user.id, {
      name: req.body.name
    });

    const io = req.app.get('io');
    const boardStore = req.app.get('boardStore');
    if (io && boardStore) {
      const updates = boardStore.updateUserDisplayName(req.user.id, user.name);
      for (const { boardId, users } of updates) {
        io.to(`board:${boardId}`).emit('presence:update', { boardId, users });
      }
    }

    res.json({ user });
  } catch (err) {
    next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const result = await authService.changePassword(req.user.id, {
      currentPassword: req.body.currentPassword,
      newPassword: req.body.newPassword
    });

    const io = req.app.get('io');
    await disconnectUserSockets(io, req.user.id, 'password_changed');

    res.json({
      message: 'Password updated successfully.',
      token: result.token,
      user: result.user
    });
  } catch (err) {
    next(err);
  }
}

async function deleteAccount(req, res, next) {
  try {
    const { ownedBoardIds } = await authService.deleteAccount(req.user.id, {
      password: req.body.password
    });

    const io = req.app.get('io');
    const boardStore = req.app.get('boardStore');

    if (boardStore) {
      for (const boardId of ownedBoardIds) {
        boardStore.evictBoard(boardId);
      }
    }

    if (io) {
      for (const boardId of ownedBoardIds) {
        io.to(`board:${boardId}`).emit('board:deleted', { boardId });
        io.in(`board:${boardId}`).socketsLeave(`board:${boardId}`);
      }
      await disconnectUserSockets(io, req.user.id, 'account_deleted');
    }

    res.json({
      message: 'Account deleted successfully.',
      deletedOwnedBoardCount: ownedBoardIds.length
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getProfile,
  updateProfile,
  changePassword,
  deleteAccount
};
