const express = require('express');
const router = express.Router({ mergeParams: true });
const taskController = require('../controllers/taskController');
const {
  validateIntegerParam,
  validateTaskCreate,
  validateTaskUpdate
} = require('../middleware/validation');

// All task routes require a valid integer boardId
router.use(validateIntegerParam('boardId'));

router.get('/', taskController.getAll);
router.post('/', validateTaskCreate, taskController.create);
router.get('/:taskId', validateIntegerParam('taskId'), taskController.getById);
router.put('/:taskId', validateIntegerParam('taskId'), validateTaskUpdate, taskController.update);
router.delete('/:taskId', validateIntegerParam('taskId'), taskController.delete);

module.exports = router;
