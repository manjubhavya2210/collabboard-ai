const boardService = require('../services/boardService');

async function getAll(req, res, next) {
  try {
    const boards = await boardService.getAllBoards();
    res.json(boards);
  } catch (err) {
    next(err);
  }
}

async function getById(req, res, next) {
  try {
    const board = await boardService.getBoardById(req.boardId);
    if (!board) {
      return res.status(404).json({ error: `Board with ID ${req.boardId} not found.` });
    }
    res.json(board);
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const board = await boardService.createBoard(req.body);
    res.status(201).json(board);
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const existing = await boardService.getBoardById(req.boardId);
    if (!existing) {
      return res.status(404).json({ error: `Board with ID ${req.boardId} not found.` });
    }
    const updated = await boardService.updateBoard(req.boardId, req.body);
    res.json(updated);
  } catch (err) {
    next(err);
  }
}

async function deleteBoard(req, res, next) {
  try {
    const existing = await boardService.getBoardById(req.boardId);
    if (!existing) {
      return res.status(404).json({ error: `Board with ID ${req.boardId} not found.` });
    }
    await boardService.deleteBoard(req.boardId);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getAll,
  getById,
  create,
  update,
  delete: deleteBoard
};
