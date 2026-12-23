const notificationService = require('../services/notificationService');

async function getMyNotifications(req, res, next) {
  try {
    const unreadOnly = req.query.unreadOnly === 'true';
    const result = await notificationService.getNotificationsForUser(req.user.id, {
      limit: req.query.limit,
      offset: req.query.offset,
      unreadOnly
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function markAsRead(req, res, next) {
  try {
    const result = await notificationService.markNotificationAsRead(
      req.user.id,
      req.notificationId
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function markAllAsRead(req, res, next) {
  try {
    const result = await notificationService.markAllNotificationsAsRead(req.user.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getMyNotifications,
  markAsRead,
  markAllAsRead
};
