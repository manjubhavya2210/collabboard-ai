const prisma = require('../prisma');

const safeAssigneeSelect = {
  id: true,
  name: true,
  email: true
};

async function validateBoardAssignee(boardId, assigneeId) {
  if (assigneeId === undefined || assigneeId === null) {
    return null;
  }
  const membership = await prisma.boardMember.findUnique({
    where: {
      userId_boardId: { userId: assigneeId, boardId }
    }
  });
  if (!membership) {
    const err = new Error(`Assignee user ${assigneeId} is not a member of Board ${boardId}.`);
    err.statusCode = 400;
    throw err;
  }
  return assigneeId;
}

async function getTasksByBoardId(boardId) {
  return prisma.task.findMany({
    where: { boardId },
    include: {
      assignee: { select: safeAssigneeSelect }
    },
    orderBy: { createdAt: 'desc' }
  });
}

async function getTaskById(boardId, taskId) {
  return prisma.task.findFirst({
    where: {
      id: taskId,
      boardId
    },
    include: {
      assignee: { select: safeAssigneeSelect }
    }
  });
}

async function createTask(boardId, { title, status, priority, assigneeId, dueDate }) {
  await validateBoardAssignee(boardId, assigneeId);

  const payload = {
    boardId,
    title: title.trim()
  };
  if (status !== undefined) payload.status = status;
  if (priority !== undefined) payload.priority = priority;
  if (assigneeId !== undefined) payload.assigneeId = assigneeId;
  if (dueDate !== undefined) {
    payload.dueDate = dueDate === null ? null : new Date(dueDate);
  }

  return prisma.task.create({
    data: payload,
    include: {
      assignee: { select: safeAssigneeSelect }
    }
  });
}

async function updateTask(boardId, taskId, { title, status, priority, assigneeId, dueDate }) {
  if (assigneeId !== undefined) {
    await validateBoardAssignee(boardId, assigneeId);
  }

  const payload = {};
  if (title !== undefined) payload.title = title.trim();
  if (status !== undefined) payload.status = status;
  if (priority !== undefined) payload.priority = priority;
  if (assigneeId !== undefined) payload.assigneeId = assigneeId;
  if (dueDate !== undefined) {
    payload.dueDate = dueDate === null ? null : new Date(dueDate);
  }

  return prisma.task.update({
    where: { id: taskId },
    data: payload,
    include: {
      assignee: { select: safeAssigneeSelect }
    }
  });
}

async function deleteTask(boardId, taskId) {
  return prisma.task.delete({
    where: { id: taskId }
  });
}

module.exports = {
  getTasksByBoardId,
  getTaskById,
  createTask,
  updateTask,
  deleteTask
};
