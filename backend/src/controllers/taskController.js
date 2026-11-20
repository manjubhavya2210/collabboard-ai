const boardService = require('../services/boardService');
const taskService = require('../services/taskService');

async function getAll(req, res, next) {
  try {
    const board = await boardService.getBoardById(req.boardId);
    if (!board) {
      return res.status(404).json({ error: `Board with ID ${req.boardId} not found.` });
    }
    const tasks = await taskService.getTasksByBoardId(req.boardId);
    res.json(tasks);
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
    const task = await taskService.getTaskById(req.boardId, req.taskId);
    if (!task) {
      return res.status(404).json({ error: `Task with ID ${req.taskId} not found on Board ${req.boardId}.` });
    }
    res.json(task);
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const board = await boardService.getBoardById(req.boardId);
    if (!board) {
      return res.status(404).json({ error: `Board with ID ${req.boardId} not found.` });
    }
    const task = await taskService.createTask(req.boardId, req.body);
    res.status(201).json(task);
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const board = await boardService.getBoardById(req.boardId);
    if (!board) {
      return res.status(404).json({ error: `Board with ID ${req.boardId} not found.` });
    }
    const task = await taskService.getTaskById(req.boardId, req.taskId);
    if (!task) {
      return res.status(404).json({ error: `Task with ID ${req.taskId} not found on Board ${req.boardId}.` });
    }
    const updated = await taskService.updateTask(req.boardId, req.taskId, req.body);
    res.json(updated);
  } catch (err) {
    next(err);
  }
}

async function deleteTask(req, res, next) {
  try {
    const board = await boardService.getBoardById(req.boardId);
    if (!board) {
      return res.status(404).json({ error: `Board with ID ${req.boardId} not found.` });
    }
    const task = await taskService.getTaskById(req.boardId, req.taskId);
    if (!task) {
      return res.status(404).json({ error: `Task with ID ${req.taskId} not found on Board ${req.boardId}.` });
    }
    await taskService.deleteTask(req.boardId, req.taskId);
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
  delete: deleteTask
};
