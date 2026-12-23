const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { authenticate } = require('../middleware/auth');
const { accountSecurityRateLimiter } = require('../middleware/rateLimit');
const {
  validateProfileUpdate,
  validatePasswordChange,
  validateAccountDelete
} = require('../middleware/validation');

router.use(authenticate);

router.get('/me', userController.getProfile);
router.patch('/me', validateProfileUpdate, userController.updateProfile);
router.put(
  '/me/password',
  accountSecurityRateLimiter,
  validatePasswordChange,
  userController.changePassword
);
router.delete(
  '/me',
  accountSecurityRateLimiter,
  validateAccountDelete,
  userController.deleteAccount
);

module.exports = router;
