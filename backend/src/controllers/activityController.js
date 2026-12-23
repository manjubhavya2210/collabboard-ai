const activityService = require('../services/activityService');

async function getBoardActivity(req, res, next) {
  try {
    const result = await activityService.getBoardActivities(req.boardId, {
      limit: req.query.limit,
      offset: req.query.offset
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getBoardActivity
};
