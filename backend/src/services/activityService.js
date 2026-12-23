const prisma = require('../prisma');

const recentMoveDedupe = new Map();

const safeActivityUserSelect = {
  id: true,
  name: true
};

/**
 * Record a board activity event safely (never storing secrets/passwords/tokens)
 * and broadcast it to connected board room members.
 */
async function recordActivity(
  { boardId, userId = null, actionType, description, entityId = null },
  io = null
) {
  if (!boardId || !actionType || !description) return null;

  const cleanAction = String(actionType).trim().slice(0, 64);
  const cleanDescription = String(description).replace(/\s+/g, ' ').trim().slice(0, 240);
  if (!cleanAction || !cleanDescription) return null;

  try {
    const activity = await prisma.boardActivity.create({
      data: {
        boardId,
        userId: userId ?? null,
        actionType: cleanAction,
        description: cleanDescription,
        entityId: entityId !== undefined && entityId !== null ? String(entityId).slice(0, 100) : null
      },
      include: {
        user: { select: safeActivityUserSelect }
      }
    });

    if (io) {
      io.to(`board:${boardId}`).emit('board:activity', {
        boardId,
        activity
      });
    }

    return activity;
  } catch (err) {
    // Never fail a user's primary board/task write solely due to activity logging
    console.error(`Failed to record board activity for board ${boardId}:`, err.message);
    return null;
  }
}

/**
 * Avoid flooding BoardActivity during rapid pointer drag or batch AI shape inserts.
 */
function shouldLogThrottledEvent(key, windowMs = 4000) {
  const now = Date.now();
  const prev = recentMoveDedupe.get(key) || 0;
  if (now - prev < windowMs) {
    return false;
  }
  recentMoveDedupe.set(key, now);
  if (recentMoveDedupe.size > 500) {
    const firstKey = recentMoveDedupe.keys().next().value;
    recentMoveDedupe.delete(firstKey);
  }
  return true;
}

async function getBoardActivities(boardId, { limit = 25, offset = 0 } = {}) {
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100);
  const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);

  const [activities, total] = await Promise.all([
    prisma.boardActivity.findMany({
      where: { boardId },
      include: {
        user: { select: safeActivityUserSelect }
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: safeLimit,
      skip: safeOffset
    }),
    prisma.boardActivity.count({ where: { boardId } })
  ]);

  return {
    activities,
    total,
    limit: safeLimit,
    offset: safeOffset,
    hasMore: safeOffset + activities.length < total
  };
}

module.exports = {
  recordActivity,
  shouldLogThrottledEvent,
  getBoardActivities
};
