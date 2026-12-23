const prisma = require('../prisma');

const safeUserSelect = {
  id: true,
  name: true,
  email: true
};

async function getAllBoards(userId) {
  const boards = await prisma.board.findMany({
    where: {
      members: {
        some: { userId }
      }
    },
    include: {
      tasks: {
        include: {
          assignee: { select: safeUserSelect }
        }
      },
      members: {
        include: {
          user: { select: safeUserSelect }
        }
      }
    },
    orderBy: {
      createdAt: 'desc'
    }
  });

  return boards.map((board) => {
    const currentMember = board.members.find((m) => m.userId === userId);
    const ownerMember = board.members.find((m) => m.role === 'OWNER');
    return {
      ...board,
      role: currentMember ? currentMember.role : null,
      owner: ownerMember ? ownerMember.user : null
    };
  });
}

async function getSharedBoards(userId) {
  const boards = await prisma.board.findMany({
    where: {
      members: {
        some: {
          userId,
          role: { in: ['EDITOR', 'VIEWER'] }
        }
      }
    },
    include: {
      tasks: {
        include: {
          assignee: { select: safeUserSelect }
        }
      },
      members: {
        include: {
          user: { select: safeUserSelect }
        }
      }
    },
    orderBy: {
      createdAt: 'desc'
    }
  });

  return boards.map((board) => {
    const currentMember = board.members.find((m) => m.userId === userId);
    const ownerMember = board.members.find((m) => m.role === 'OWNER');
    return {
      ...board,
      role: currentMember ? currentMember.role : null,
      owner: ownerMember ? ownerMember.user : null
    };
  });
}

async function getBoardById(id, userId) {
  const board = await prisma.board.findUnique({
    where: { id },
    include: {
      tasks: {
        include: {
          assignee: { select: safeUserSelect }
        }
      },
      members: {
        include: {
          user: { select: safeUserSelect }
        }
      }
    }
  });

  if (!board) return null;

  if (userId !== undefined) {
    const currentMember = board.members.find((m) => m.userId === userId);
    return {
      ...board,
      role: currentMember ? currentMember.role : null
    };
  }

  return board;
}

async function boardExists(id) {
  const board = await prisma.board.findUnique({
    where: { id },
    select: { id: true }
  });
  return Boolean(board);
}

async function getBoardMembership(userId, boardId) {
  return prisma.boardMember.findUnique({
    where: {
      userId_boardId: { userId, boardId }
    }
  });
}

async function createBoard(userId, { name, data }) {
  const serializedData = data !== undefined
    ? (typeof data === 'string' ? data : JSON.stringify(data))
    : '{}';

  const board = await prisma.board.create({
    data: {
      name: name.trim(),
      data: serializedData,
      members: {
        create: {
          userId,
          role: 'OWNER'
        }
      }
    },
    include: {
      tasks: {
        include: {
          assignee: { select: safeUserSelect }
        }
      },
      members: {
        include: {
          user: { select: safeUserSelect }
        }
      }
    }
  });

  return {
    ...board,
    role: 'OWNER'
  };
}

async function updateBoard(id, { name, data }) {
  const updatePayload = {};
  if (name !== undefined) updatePayload.name = name.trim();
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

async function getBoardMembers(boardId) {
  return prisma.boardMember.findMany({
    where: { boardId },
    include: {
      user: { select: safeUserSelect }
    },
    orderBy: { id: 'asc' }
  });
}

async function addBoardMember(boardId, { email, role = 'VIEWER' }) {
  const normalizedEmail = email.trim().toLowerCase();
  const targetUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: safeUserSelect
  });

  if (!targetUser) {
    const err = new Error(`No user found with email '${normalizedEmail}'.`);
    err.statusCode = 404;
    throw err;
  }

  const existingMember = await getBoardMembership(targetUser.id, boardId);
  if (existingMember) {
    const err = new Error('User is already a member of this board.');
    err.statusCode = 409;
    throw err;
  }

  return prisma.boardMember.create({
    data: {
      userId: targetUser.id,
      boardId,
      role
    },
    include: {
      user: { select: safeUserSelect }
    }
  });
}

async function updateBoardMemberRole(boardId, targetUserId, role) {
  const member = await prisma.boardMember.findUnique({
    where: {
      userId_boardId: { userId: targetUserId, boardId }
    }
  });

  if (!member) {
    const err = new Error(`User with ID ${targetUserId} is not a member of Board ${boardId}.`);
    err.statusCode = 404;
    throw err;
  }

  if (member.role === 'OWNER') {
    const err = new Error('Cannot change the role of the board owner.');
    err.statusCode = 400;
    throw err;
  }

  return prisma.boardMember.update({
    where: { id: member.id },
    data: { role },
    include: {
      user: { select: safeUserSelect }
    }
  });
}

async function removeBoardMember(boardId, targetUserId) {
  const member = await prisma.boardMember.findUnique({
    where: {
      userId_boardId: { userId: targetUserId, boardId }
    }
  });

  if (!member) {
    const err = new Error(`User with ID ${targetUserId} is not a member of Board ${boardId}.`);
    err.statusCode = 404;
    throw err;
  }

  if (member.role === 'OWNER') {
    const err = new Error('Cannot remove the board owner.');
    err.statusCode = 400;
    throw err;
  }

  await prisma.task.updateMany({
    where: { boardId, assigneeId: targetUserId },
    data: { assigneeId: null }
  });

  return prisma.boardMember.delete({
    where: { id: member.id },
    include: {
      user: { select: safeUserSelect }
    }
  });
}

module.exports = {
  getAllBoards,
  getSharedBoards,
  getBoardById,
  boardExists,
  getBoardMembership,
  createBoard,
  updateBoard,
  deleteBoard,
  getBoardMembers,
  addBoardMember,
  updateBoardMemberRole,
  removeBoardMember
};
