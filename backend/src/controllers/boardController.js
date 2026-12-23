const boardService = require('../services/boardService');

async function getAll(req, res, next) {
  try {
    const boards = await boardService.getAllBoards(req.user.id);
    res.json(boards);
  } catch (err) {
    next(err);
  }
}

async function getShared(req, res, next) {
  try {
    const boards = await boardService.getSharedBoards(req.user.id);
    res.json(boards);
  } catch (err) {
    next(err);
  }
}

async function getById(req, res, next) {
  try {
    const board = await boardService.getBoardById(req.boardId, req.user.id);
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
    const board = await boardService.createBoard(req.user.id, req.body);
    res.status(201).json(board);
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const updated = await boardService.updateBoard(req.boardId, req.body);
    const boardStore = req.app.get('boardStore');
    if (boardStore && req.body.data !== undefined) {
      boardStore.syncFromExternalUpdate(req.boardId, updated.data);
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
}

async function deleteBoard(req, res, next) {
  try {
    await boardService.deleteBoard(req.boardId);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

async function getMembers(req, res, next) {
  try {
    const members = await boardService.getBoardMembers(req.boardId);
    res.json(members);
  } catch (err) {
    next(err);
  }
}

async function addMember(req, res, next) {
  try {
    const member = await boardService.addBoardMember(req.boardId, req.body);
    res.status(201).json(member);
  } catch (err) {
    next(err);
  }
}

async function updateMember(req, res, next) {
  try {
    const updated = await boardService.updateBoardMemberRole(
      req.boardId,
      req.userId,
      req.body.role
    );
    res.json(updated);
  } catch (err) {
    next(err);
  }
}

async function removeMember(req, res, next) {
  try {
    await boardService.removeBoardMember(req.boardId, req.userId);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getAll,
  getShared,
  getById,
  create,
  update,
  delete: deleteBoard,
  getMembers,
  addMember,
  updateMember,
  removeMember
};
