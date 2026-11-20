const prisma = require('../prisma');

async function getTasksByBoardId(boardId) {
  return prisma.task.findMany({
    where: { boardId },
    orderBy: { createdAt: 'desc' }
  });
}

async function getTaskById(boardId, taskId) {
  return prisma.task.findFirst({
    where: {
      id: taskId,
      boardId
    }
  });
}

async function createTask(boardId, { title, status, priority }) {
  const payload = {
    boardId,
    title
  };
  if (status !== undefined) payload.status = status;
  if (priority !== undefined) payload.priority = priority;

  return prisma.task.create({
    data: payload
  });
}

async function updateTask(boardId, taskId, { title, status, priority }) {
  const payload = {};
  if (title !== undefined) payload.title = title;
  if (status !== undefined) payload.status = status;
  if (priority !== undefined) payload.priority = priority;

  return prisma.task.update({
    where: { id: taskId },
    data: payload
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
