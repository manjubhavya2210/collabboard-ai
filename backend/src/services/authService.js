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
    { userId: user.id, email: user.email },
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

    const userCountBefore = await tx.user.count();

    const createdUser = await tx.user.create({
      data: {
        name: trimmedName,
        email: normalizedEmail,
        passwordHash
      }
    });

    // Assign any unowned legacy Version 1 boards to the very first registered user as OWNER
    if (userCountBefore === 0) {
      const legacyBoards = await tx.board.findMany({
        where: {
          members: { none: {} }
        },
        select: { id: true }
      });

      for (const board of legacyBoards) {
        await tx.boardMember.create({
          data: {
            userId: createdUser.id,
            boardId: board.id,
            role: 'OWNER'
          }
        });
      }
    }

    return createdUser;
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

module.exports = {
  register,
  login,
  getUserById,
  sanitizeUser
};
