const express = require('express');
const router = express.Router({ mergeParams: true });
const taskController = require('../controllers/taskController');
const { authenticate, authorizeBoard } = require('../middleware/auth');
const {
  validateIntegerParam,
  validateTaskCreate,
  validateTaskUpdate
} = require('../middleware/validation');

// Ensure authentication and valid integer boardId
router.use(authenticate);
router.use(validateIntegerParam('boardId'));

router.get('/', authorizeBoard(['OWNER', 'EDITOR', 'VIEWER']), taskController.getAll);
router.post('/', authorizeBoard(['OWNER', 'EDITOR']), validateTaskCreate, taskController.create);
router.get('/:taskId', authorizeBoard(['OWNER', 'EDITOR', 'VIEWER']), validateIntegerParam('taskId'), taskController.getById);
router.put('/:taskId', authorizeBoard(['OWNER', 'EDITOR']), validateIntegerParam('taskId'), validateTaskUpdate, taskController.update);
router.delete('/:taskId', authorizeBoard(['OWNER', 'EDITOR']), validateIntegerParam('taskId'), taskController.delete);

module.exports = router;
