const taskService = require('../services/taskService');
const boardService = require('../services/boardService');
const { recordActivity } = require('../services/activityService');
const { createNotification, notifyMentionedBoardMembers } = require('../services/notificationService');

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
    const board = await boardService.getBoardById(req.boardId);
    const io = req.app.get('io');

    if (io) {
      io.to(`board:${req.boardId}`).emit('task:created', {
        boardId: req.boardId,
        task
      });
    }

    const assignSuffix = task.assignee ? ` (assigned to ${task.assignee.name})` : '';
    await recordActivity(
      {
        boardId: req.boardId,
        userId: req.user.id,
        actionType: 'TASK_CREATED',
        description: `Created task "${task.title}"${assignSuffix}`,
        entityId: String(task.id)
      },
      io
    );

    if (task.assigneeId) {
      await createNotification(
        {
          userId: task.assigneeId,
          actorId: req.user.id,
          boardId: req.boardId,
          taskId: task.id,
          type: 'TASK_ASSIGNED',
          message: `${req.user.name} assigned you to task "${task.title}" on "${board?.name || `Board #${req.boardId}`}"`,
          dedupeKey: `task-assign:${task.id}:${task.assigneeId}`
        },
        io
      );
    }

    await notifyMentionedBoardMembers(
      {
        boardId: req.boardId,
        boardName: board?.name,
        actorId: req.user.id,
        actorName: req.user.name,
        text: task.title,
        entityKey: `task-${task.id}`,
        taskId: task.id
      },
      io
    );

    res.status(201).json(task);
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const prevTask = await taskService.getTaskById(req.boardId, req.taskId);
    if (!prevTask) {
      return res.status(404).json({ error: `Task with ID ${req.taskId} not found on Board ${req.boardId}.` });
    }

    const updated = await taskService.updateTask(req.boardId, req.taskId, req.body);
    const board = await boardService.getBoardById(req.boardId);
    const io = req.app.get('io');

    if (io) {
      io.to(`board:${req.boardId}`).emit('task:updated', {
        boardId: req.boardId,
        task: updated
      });
    }

    const assigneeChanged = prevTask.assigneeId !== updated.assigneeId;
    const completedNow = prevTask.status !== 'DONE' && updated.status === 'DONE';
    const statusChanged = prevTask.status !== updated.status;
    const priorityChanged = prevTask.priority !== updated.priority;
    const prevDue = prevTask.dueDate ? new Date(prevTask.dueDate).toISOString().slice(0, 10) : null;
    const nextDue = updated.dueDate ? new Date(updated.dueDate).toISOString().slice(0, 10) : null;
    const dueChanged = prevDue !== nextDue;
    const titleChanged = prevTask.title !== updated.title;

    if (completedNow) {
      await recordActivity(
        {
          boardId: req.boardId,
          userId: req.user.id,
          actionType: 'TASK_COMPLETED',
          description: `Completed task "${updated.title}"`,
          entityId: String(updated.id)
        },
        io
      );
    } else if (assigneeChanged) {
      await recordActivity(
        {
          boardId: req.boardId,
          userId: req.user.id,
          actionType: 'TASK_ASSIGNED',
          description: updated.assignee
            ? `Assigned task "${updated.title}" to ${updated.assignee.name}`
            : `Unassigned task "${updated.title}"`,
          entityId: String(updated.id)
        },
        io
      );
    } else if (statusChanged || priorityChanged || dueChanged || titleChanged) {
      const changes = [];
      if (statusChanged) changes.push(`status to ${updated.status}`);
      if (priorityChanged) changes.push(`priority to ${updated.priority}`);
      if (dueChanged) changes.push(nextDue ? `due date to ${nextDue}` : 'cleared due date');
      if (titleChanged) changes.push('title');
      await recordActivity(
        {
          boardId: req.boardId,
          userId: req.user.id,
          actionType: 'TASK_UPDATED',
          description: `Updated task "${updated.title}" (${changes.join(', ')})`,
          entityId: String(updated.id)
        },
        io
      );
    }

    if (updated.assigneeId && assigneeChanged) {
      await createNotification(
        {
          userId: updated.assigneeId,
          actorId: req.user.id,
          boardId: req.boardId,
          taskId: updated.id,
          type: 'TASK_ASSIGNED',
          message: `${req.user.name} assigned you to task "${updated.title}" on "${board?.name || `Board #${req.boardId}`}"`,
          dedupeKey: `task-assign:${updated.id}:${updated.assigneeId}`
        },
        io
      );
    } else if (
      updated.assigneeId &&
      (statusChanged || priorityChanged || dueChanged || titleChanged)
    ) {
      await createNotification(
        {
          userId: updated.assigneeId,
          actorId: req.user.id,
          boardId: req.boardId,
          taskId: updated.id,
          type: 'TASK_UPDATED',
          message: `${req.user.name} updated your assigned task "${updated.title}" (${updated.status}, ${updated.priority})`,
          dedupeKey: `task-update:${updated.id}:${updated.status}:${updated.priority}:${nextDue || 'none'}:${updated.assigneeId}`
        },
        io
      );
    }

    if (titleChanged) {
      await notifyMentionedBoardMembers(
        {
          boardId: req.boardId,
          boardName: board?.name,
          actorId: req.user.id,
          actorName: req.user.name,
          text: updated.title,
          entityKey: `task-${updated.id}`,
          taskId: updated.id
        },
        io
      );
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

    await recordActivity(
      {
        boardId: req.boardId,
        userId: req.user.id,
        actionType: 'TASK_DELETED',
        description: `Deleted task "${task.title}"`,
        entityId: String(req.taskId)
      },
      io
    );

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
