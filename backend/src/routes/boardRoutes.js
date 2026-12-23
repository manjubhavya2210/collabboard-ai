const express = require('express');
const router = express.Router();
const boardController = require('../controllers/boardController');
const aiController = require('../controllers/aiController');
const taskRoutes = require('./taskRoutes');
const { authenticate, authorizeBoard } = require('../middleware/auth');
const { aiRateLimiter, aiGlobalRateLimiter } = require('../middleware/rateLimit');
const {
  validateIntegerParam,
  validateBoardCreate,
  validateBoardUpdate,
  validateMemberAdd,
  validateMemberUpdate
} = require('../middleware/validation');

// All board routes require authentication
router.use(authenticate);

// Shared boards list (must come before /:boardId)
router.get('/shared', boardController.getShared);

// Nested task routes: /api/boards/:boardId/tasks
router.use('/:boardId/tasks', taskRoutes);

// Board CRUD routes: /api/boards
router.get('/', boardController.getAll);
router.post('/', validateBoardCreate, boardController.create);

// AI Board Summary: POST /api/boards/:boardId/ai/summary (OWNER, EDITOR, VIEWER)
router.post(
  '/:boardId/ai/summary',
  validateIntegerParam('boardId'),
  authorizeBoard(['OWNER', 'EDITOR', 'VIEWER']),
  aiGlobalRateLimiter,
  aiRateLimiter,
  aiController.summarizeBoard
);
router.get(
  '/:boardId',
  validateIntegerParam('boardId'),
  authorizeBoard(['OWNER', 'EDITOR', 'VIEWER']),
  boardController.getById
);
router.put(
  '/:boardId',
  validateIntegerParam('boardId'),
  authorizeBoard(['OWNER', 'EDITOR']),
  validateBoardUpdate,
  boardController.update
);
router.delete(
  '/:boardId',
  validateIntegerParam('boardId'),
  authorizeBoard(['OWNER']),
  boardController.delete
);

// Board membership routes: /api/boards/:boardId/members
router.get(
  '/:boardId/members',
  validateIntegerParam('boardId'),
  authorizeBoard(['OWNER', 'EDITOR', 'VIEWER']),
  boardController.getMembers
);
router.post(
  '/:boardId/members',
  validateIntegerParam('boardId'),
  authorizeBoard(['OWNER']),
  validateMemberAdd,
  boardController.addMember
);
router.put(
  '/:boardId/members/:userId',
  validateIntegerParam('boardId'),
  validateIntegerParam('userId'),
  authorizeBoard(['OWNER']),
  validateMemberUpdate,
  boardController.updateMember
);
router.delete(
  '/:boardId/members/:userId',
  validateIntegerParam('boardId'),
  validateIntegerParam('userId'),
  authorizeBoard(['OWNER']),
  boardController.removeMember
);

module.exports = router;
