const aiService = require('../services/aiService');

async function summarizeBoard(req, res, next) {
  try {
    const summary = await aiService.generateBoardSummary(req.boardId);
    res.json(summary);
  } catch (err) {
    next(err);
  }
}

async function groupStickyNotes(req, res, next) {
  try {
    const boardStore = req.app.get('boardStore');
    const liveBoardState = boardStore?.boards?.get(req.boardId)?.state || null;
    const grouping = await aiService.groupBoardStickyNotes(req.boardId, liveBoardState);
    res.json(grouping);
  } catch (err) {
    next(err);
  }
}

async function generateTasks(req, res, next) {
  try {
    const boardStore = req.app.get('boardStore');
    const liveBoardState = boardStore?.boards?.get(req.boardId)?.state || null;
    const result = await aiService.generateTasksFromBoard(req.boardId, liveBoardState);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function generateDiagram(req, res, next) {
  try {
    const result = await aiService.generateDiagramFromPrompt(req.boardId, req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function brainstormBoard(req, res, next) {
  try {
    const boardStore = req.app.get('boardStore');
    const liveBoardState = boardStore?.boards?.get(req.boardId)?.state || null;
    const result = await aiService.brainstormBoard(req.boardId, liveBoardState, req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  summarizeBoard,
  groupStickyNotes,
  generateTasks,
  generateDiagram,
  brainstormBoard
};
