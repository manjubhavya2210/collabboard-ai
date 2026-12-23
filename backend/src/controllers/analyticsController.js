const analyticsService = require('../services/analyticsService');

async function getDashboardAnalytics(req, res, next) {
  try {
    const analytics = await analyticsService.getUserAnalytics(req.user.id);
    res.json(analytics);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDashboardAnalytics
};
