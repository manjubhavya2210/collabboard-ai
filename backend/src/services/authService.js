const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const prisma = require('../prisma');

const SALT_ROUNDS = 10;
const TOKEN_EXPIRY = '7d';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is not configured.');
  }
  return secret;
}

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt
  };
}

function signToken(user) {
  return jwt.sign(
    {
      userId: user.id,
      email: user.email,
      tokenVersion: typeof user.tokenVersion === 'number' ? user.tokenVersion : 0
    },
    getJwtSecret(),
    { expiresIn: TOKEN_EXPIRY }
  );
}

async function register({ name, email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  const trimmedName = name.trim();
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  const user = await prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { email: normalizedEmail }
    });

    if (existing) {
      const err = new Error('Email is already registered.');
      err.statusCode = 409;
      throw err;
    }

    return tx.user.create({
      data: {
        name: trimmedName,
        email: normalizedEmail,
        passwordHash
      }
    });
  });

  const token = signToken(user);
  return {
    token,
    user: sanitizeUser(user)
  };
}

async function login({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail }
  });

  if (!user) {
    const err = new Error('Invalid email or password.');
    err.statusCode = 401;
    throw err;
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) {
    const err = new Error('Invalid email or password.');
    err.statusCode = 401;
    throw err;
  }

  const token = signToken(user);
  return {
    token,
    user: sanitizeUser(user)
  };
}

async function getUserById(userId) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true
    }
  });
}

// Internal auth lookup (includes tokenVersion strictly for JWT validation)
async function getUserAuthRecordById(userId) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
      tokenVersion: true
    }
  });
}

async function updateProfileName(userId, { name }) {
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { name: name.trim() }
  });
  return sanitizeUser(updated);
}

async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await prisma.user.findUnique({
    where: { id: userId }
  });

  if (!user) {
    const err = new Error('User not found.');
    err.statusCode = 404;
    throw err;
  }

  const isCurrentValid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!isCurrentValid) {
    const err = new Error('Current password is incorrect.');
    err.statusCode = 401;
    throw err;
  }

  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash,
      tokenVersion: { increment: 1 }
    }
  });

  const token = signToken(updated);
  return {
    token,
    user: sanitizeUser(updated)
  };
}

async function deleteAccount(userId, { password }) {
  const user = await prisma.user.findUnique({
    where: { id: userId }
  });

  if (!user) {
    const err = new Error('User not found.');
    err.statusCode = 404;
    throw err;
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) {
    const err = new Error('Password is incorrect.');
    err.statusCode = 401;
    throw err;
  }

  const ownedBoardIds = await prisma.$transaction(async (tx) => {
    const ownedMemberships = await tx.boardMember.findMany({
      where: { userId, role: 'OWNER' },
      select: { boardId: true }
    });
    const boardIds = ownedMemberships.map((m) => m.boardId);

    // Deleting owned boards cascades their Tasks and all BoardMemberships cleanly
    if (boardIds.length > 0) {
      await tx.board.deleteMany({
        where: { id: { in: boardIds } }
      });
    }

    // Remove remaining memberships on boards owned by other users
    await tx.boardMember.deleteMany({
      where: { userId }
    });

    await tx.user.delete({
      where: { id: userId }
    });

    return boardIds;
  });

  return {
    deletedUserId: userId,
    ownedBoardIds
  };
}

module.exports = {
  register,
  login,
  getUserById,
  getUserAuthRecordById,
  updateProfileName,
  changePassword,
  deleteAccount,
  sanitizeUser
};
