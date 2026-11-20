const prisma = require('../prisma');

async function getAllBoards() {
  return prisma.board.findMany({
    include: {
      tasks: true
    },
    orderBy: {
      createdAt: 'desc'
    }
  });
}

async function getBoardById(id) {
  return prisma.board.findUnique({
    where: { id },
    include: {
      tasks: true
    }
  });
}

async function createBoard({ name, data }) {
  const serializedData = data !== undefined 
    ? (typeof data === 'string' ? data : JSON.stringify(data))
    : '{}';

  return prisma.board.create({
    data: {
      name,
      data: serializedData
    }
  });
}

async function updateBoard(id, { name, data }) {
  const updatePayload = {};
  if (name !== undefined) updatePayload.name = name;
  if (data !== undefined) {
    updatePayload.data = typeof data === 'string' ? data : JSON.stringify(data);
  }

  return prisma.board.update({
    where: { id },
    data: updatePayload
  });
}

async function deleteBoard(id) {
  return prisma.board.delete({
    where: { id }
  });
}

module.exports = {
  getAllBoards,
  getBoardById,
  createBoard,
  updateBoard,
  deleteBoard
};
