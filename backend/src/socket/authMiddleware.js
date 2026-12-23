const jwt = require('jsonwebtoken');
const authService = require('../services/authService');
const boardService = require('../services/boardService');

function extractToken(socket) {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim()) {
    return authToken.startsWith('Bearer ') ? authToken.slice(7).trim() : authToken.trim();
  }

  const headerAuth = socket.handshake.headers?.authorization;
  if (typeof headerAuth === 'string' && headerAuth.startsWith('Bearer ')) {
    return headerAuth.slice(7).trim();
  }

  return null;
}

async function socketAuthMiddleware(socket, next) {
  try {
    const token = extractToken(socket);
    if (!token) {
      return next(new Error('Authentication error: Token required'));
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      return next(new Error('Authentication error: Server JWT_SECRET not configured'));
    }

    let decoded;
    try {
      decoded = jwt.verify(token, secret);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return next(new Error('Authentication error: Token expired'));
      }
      return next(new Error('Authentication error: Invalid token'));
    }

    if (!decoded || !Number.isInteger(decoded.userId) || decoded.userId <= 0) {
      return next(new Error('Authentication error: Invalid token payload'));
    }

    const user = await authService.getUserAuthRecordById(decoded.userId);
    if (!user) {
      return next(new Error('Authentication error: User not found'));
    }

    const tokenVersion = typeof decoded.tokenVersion === 'number' ? decoded.tokenVersion : 0;
    if (tokenVersion !== user.tokenVersion) {
      return next(new Error('Authentication error: Session invalidated'));
    }

    // Never trust client-supplied user IDs or roles
    socket.user = {
      id: user.id,
      name: user.name,
      email: user.email
    };

    // Optional boardId pre-check if provided in handshake
    const rawBoardId = socket.handshake.auth?.boardId ?? socket.handshake.query?.boardId;
    if (rawBoardId !== undefined && rawBoardId !== null && rawBoardId !== '') {
      const boardId = parseInt(rawBoardId, 10);
      if (isNaN(boardId) || boardId <= 0 || String(boardId) !== String(rawBoardId)) {
        return next(new Error('Authorization error: Invalid boardId'));
      }
      const membership = await boardService.getBoardMembership(user.id, boardId);
      if (!membership) {
        return next(new Error('Authorization error: Not a member of this board'));
      }
    }

    next();
  } catch (err) {
    next(new Error('Authentication error'));
  }
}

module.exports = socketAuthMiddleware;
