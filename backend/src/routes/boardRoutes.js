const express = require('express');
const router = express.Router();
const boardController = require('../controllers/boardController');
const aiController = require('../controllers/aiController');
const activityController = require('../controllers/activityController');
const templateController = require('../controllers/templateController');
const taskRoutes = require('./taskRoutes');
const { authenticate, authorizeBoard } = require('../middleware/auth');
const { aiRateLimiter, aiGlobalRateLimiter } = require('../middleware/rateLimit');
const {
  validateIntegerParam,
  validateBoardCreate,
  validateBoardUpdate,
  validateMemberAdd,
  validateMemberUpdate,
  validateTemplateBoardCreate
} = require('../middleware/validation');

// All board routes require authentication
router.use(authenticate);

// Shared boards list & template creation (must come before /:boardId)
router.get('/shared', boardController.getShared);
router.post('/from-template', validateTemplateBoardCreate, templateController.createBoardFromTemplate);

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

// AI Sticky-Note Grouping: POST /api/boards/:boardId/ai/group-sticky-notes (OWNER, EDITOR, VIEWER)
router.post(
  '/:boardId/ai/group-sticky-notes',
  validateIntegerParam('boardId'),
  authorizeBoard(['OWNER', 'EDITOR', 'VIEWER']),
  aiGlobalRateLimiter,
  aiRateLimiter,
  aiController.groupStickyNotes
);

// AI Task Generation: POST /api/boards/:boardId/ai/generate-tasks (OWNER, EDITOR, VIEWER preview)
router.post(
  '/:boardId/ai/generate-tasks',
  validateIntegerParam('boardId'),
  authorizeBoard(['OWNER', 'EDITOR', 'VIEWER']),
  aiGlobalRateLimiter,
  aiRateLimiter,
  aiController.generateTasks
);

// AI Diagram Generation: POST /api/boards/:boardId/ai/generate-diagram (OWNER, EDITOR, VIEWER preview)
router.post(
  '/:boardId/ai/generate-diagram',
  validateIntegerParam('boardId'),
  authorizeBoard(['OWNER', 'EDITOR', 'VIEWER']),
  aiGlobalRateLimiter,
  aiRateLimiter,
  aiController.generateDiagram
);

// AI Brainstorming Assistant: POST /api/boards/:boardId/ai/brainstorm (OWNER, EDITOR, VIEWER)
router.post(
  '/:boardId/ai/brainstorm',
  validateIntegerParam('boardId'),
  authorizeBoard(['OWNER', 'EDITOR', 'VIEWER']),
  aiGlobalRateLimiter,
  aiRateLimiter,
  aiController.brainstormBoard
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

// Board activity feed: GET /api/boards/:boardId/activity (OWNER, EDITOR, VIEWER)
router.get(
  '/:boardId/activity',
  validateIntegerParam('boardId'),
  authorizeBoard(['OWNER', 'EDITOR', 'VIEWER']),
  activityController.getBoardActivity
);

module.exports = router;
