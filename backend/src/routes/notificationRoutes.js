const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notificationController');
const { authenticate } = require('../middleware/auth');
const { validateIntegerParam } = require('../middleware/validation');

router.use(authenticate);

router.get('/', notificationController.getMyNotifications);
router.patch('/read-all', notificationController.markAllAsRead);
router.patch('/:notificationId/read', validateIntegerParam('notificationId'), notificationController.markAsRead);

module.exports = router;
