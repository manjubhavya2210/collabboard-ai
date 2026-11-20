const express = require('express');
const router = express.Router();
const boardController = require('../controllers/boardController');
const taskRoutes = require('./taskRoutes');
const {
  validateIntegerParam,
  validateBoardCreate,
  validateBoardUpdate
} = require('../middleware/validation');

// Nested task routes: /api/boards/:boardId/tasks
router.use('/:boardId/tasks', taskRoutes);

// Board routes: /api/boards
router.get('/', boardController.getAll);
router.post('/', validateBoardCreate, boardController.create);
router.get('/:boardId', validateIntegerParam('boardId'), boardController.getById);
router.put('/:boardId', validateIntegerParam('boardId'), validateBoardUpdate, boardController.update);
router.delete('/:boardId', validateIntegerParam('boardId'), boardController.delete);

module.exports = router;
