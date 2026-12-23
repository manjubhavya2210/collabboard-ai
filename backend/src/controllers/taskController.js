const taskService = require('../services/taskService');

async function getAll(req, res, next) {
  try {
    const tasks = await taskService.getTasksByBoardId(req.boardId);
    res.json(tasks);
  } catch (err) {
    next(err);
  }
}

async function getById(req, res, next) {
  try {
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
    const task = await taskService.createTask(req.boardId, req.body);
    const io = req.app.get('io');
    if (io) {
      io.to(`board:${req.boardId}`).emit('task:created', {
        boardId: req.boardId,
        task
      });
    }
    res.status(201).json(task);
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const task = await taskService.getTaskById(req.boardId, req.taskId);
    if (!task) {
      return res.status(404).json({ error: `Task with ID ${req.taskId} not found on Board ${req.boardId}.` });
    }
    const updated = await taskService.updateTask(req.boardId, req.taskId, req.body);
    const io = req.app.get('io');
    if (io) {
      io.to(`board:${req.boardId}`).emit('task:updated', {
        boardId: req.boardId,
        task: updated
      });
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
}

async function deleteTask(req, res, next) {
  try {
    const task = await taskService.getTaskById(req.boardId, req.taskId);
    if (!task) {
      return res.status(404).json({ error: `Task with ID ${req.taskId} not found on Board ${req.boardId}.` });
    }
    await taskService.deleteTask(req.boardId, req.taskId);
    const io = req.app.get('io');
    if (io) {
      io.to(`board:${req.boardId}`).emit('task:deleted', {
        boardId: req.boardId,
        taskId: req.taskId
      });
    }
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
