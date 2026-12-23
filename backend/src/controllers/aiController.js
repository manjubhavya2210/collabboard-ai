const aiService = require('../services/aiService');

async function summarizeBoard(req, res, next) {
  try {
    const summary = await aiService.generateBoardSummary(req.boardId);
    res.json(summary);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  summarizeBoard
};
