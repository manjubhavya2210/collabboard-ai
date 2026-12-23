const jwt = require('jsonwebtoken');
const authService = require('../services/authService');
const boardService = require('../services/boardService');

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required. Please provide a Bearer token.' });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Token is missing.' });
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      return res.status(500).json({ error: 'Server authentication configuration error.' });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, secret);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(401).json({ error: 'Token expired. Please log in again.' });
      }
      return res.status(401).json({ error: 'Invalid authentication token.' });
    }

    if (!decoded || !Number.isInteger(decoded.userId) || decoded.userId <= 0) {
      return res.status(401).json({ error: 'Invalid authentication token payload.' });
    }

    const user = await authService.getUserAuthRecordById(decoded.userId);
    if (!user) {
      return res.status(401).json({ error: 'Authenticated user no longer exists.' });
    }

    const tokenVersion = typeof decoded.tokenVersion === 'number' ? decoded.tokenVersion : 0;
    if (tokenVersion !== user.tokenVersion) {
      return res.status(401).json({ error: 'Session invalidated. Please log in again.' });
    }

    req.user = authService.sanitizeUser(user);
    next();
  } catch (err) {
    next(err);
  }
}

function authorizeBoard(allowedRoles = ['OWNER', 'EDITOR', 'VIEWER']) {
  return async (req, res, next) => {
    try {
      const exists = await boardService.boardExists(req.boardId);
      if (!exists) {
        return res.status(404).json({ error: `Board with ID ${req.boardId} not found.` });
      }

      const membership = await boardService.getBoardMembership(req.user.id, req.boardId);
      if (!membership) {
        return res.status(403).json({ error: 'Access denied. You are not a member of this board.' });
      }

      if (!allowedRoles.includes(membership.role)) {
        return res.status(403).json({
          error: `Forbidden. Requires one of the following roles: ${allowedRoles.join(', ')}.`
        });
      }

      req.boardRole = membership.role;
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = {
  authenticate,
  authorizeBoard
};
