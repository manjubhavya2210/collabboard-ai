const prisma = require('../prisma');

const VALID_NOTIFICATION_TYPES = [
  'BOARD_SHARED',
  'ROLE_CHANGED',
  'TASK_ASSIGNED',
  'TASK_UPDATED',
  'MENTION'
];

const safeActorSelect = {
  id: true,
  name: true,
  email: true
};

/**
 * Create a persistent notification if it does not duplicate an existing recent unread
 * notification for the same user, then emit a real-time Socket.io event to user:<userId>.
 */
async function createNotification(
  { userId, actorId = null, boardId = null, taskId = null, type, message, dedupeKey = null },
  io = null
) {
  if (!userId || !VALID_NOTIFICATION_TYPES.includes(type) || !message) {
    return null;
  }

  // Never notify a user for an action they performed themselves
  if (actorId && Number(actorId) === Number(userId)) {
    return null;
  }

  const trimmedMessage = String(message).trim().slice(0, 300);
  if (!trimmedMessage) return null;

  const recentWindowStart = new Date(Date.now() - 60 * 1000);

  if (dedupeKey) {
    const existingByKey = await prisma.notification.findFirst({
      where: {
        userId,
        dedupeKey,
        isRead: false
      }
    });
    if (existingByKey) {
      return existingByKey;
    }
  } else {
    const existingRecent = await prisma.notification.findFirst({
      where: {
        userId,
        type,
        boardId: boardId ?? null,
        taskId: taskId ?? null,
        message: trimmedMessage,
        createdAt: { gte: recentWindowStart }
      }
    });
    if (existingRecent) {
      return existingRecent;
    }
  }

  const notification = await prisma.notification.create({
    data: {
      userId,
      actorId: actorId ?? null,
      boardId: boardId ?? null,
      taskId: taskId ?? null,
      type,
      message: trimmedMessage,
      dedupeKey
    },
    include: {
      actor: { select: safeActorSelect },
      board: { select: { id: true, name: true } }
    }
  });

  if (io) {
    const unreadCount = await prisma.notification.count({
      where: { userId, isRead: false }
    });
    io.to(`user:${userId}`).emit('notification:new', {
      notification,
      unreadCount
    });
  }

  return notification;
}

/**
 * Find board members mentioned via @name or @email in plain text (strictly scoped to members of that board).
 */
async function notifyMentionedBoardMembers({ boardId, boardName, actorId, actorName, text, entityKey, taskId = null }, io = null) {
  if (!boardId || typeof text !== 'string' || !text.includes('@')) {
    return [];
  }

  const members = await prisma.boardMember.findMany({
    where: { boardId },
    include: { user: { select: safeActorSelect } }
  });

  const lowerText = text.toLowerCase();
  const notified = [];

  for (const member of members) {
    const target = member.user;
    if (!target || Number(target.id) === Number(actorId)) continue;

    const fullName = String(target.name || '').trim().toLowerCase();
    const firstName = fullName.split(/\s+/)[0];
    const email = String(target.email || '').trim().toLowerCase();
    const emailLocal = email.split('@')[0];

    const candidates = new Set([fullName, firstName, email, emailLocal].filter((c) => c && c.length >= 2));
    const mentioned = Array.from(candidates).some((token) => {
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(^|[\\s(])${'@'}${escaped}(?=$|[\\s.,!?:;)])`, 'i');
      return regex.test(lowerText);
    });

    if (mentioned) {
      const created = await createNotification(
        {
          userId: target.id,
          actorId,
          boardId,
          taskId,
          type: 'MENTION',
          message: `${actorName || 'A teammate'} mentioned you on "${boardName || `Board #${boardId}`}"`,
          dedupeKey: `mention:${boardId}:${entityKey || taskId || 'note'}:${target.id}`
        },
        io
      );
      if (created) notified.push(created);
    }
  }

  return notified;
}

async function getNotificationsForUser(userId, { limit = 30, offset = 0, unreadOnly = false } = {}) {
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 30, 1), 100);
  const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);

  const where = {
    userId,
    ...(unreadOnly ? { isRead: false } : {})
  };

  const [notifications, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      include: {
        actor: { select: safeActorSelect },
        board: { select: { id: true, name: true } }
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: safeLimit,
      skip: safeOffset
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId, isRead: false } })
  ]);

  return {
    notifications,
    unreadCount,
    total,
    hasMore: safeOffset + notifications.length < total
  };
}

async function markNotificationAsRead(userId, notificationId) {
  const existing = await prisma.notification.findUnique({
    where: { id: notificationId }
  });

  if (!existing) {
    const err = new Error(`Notification with ID ${notificationId} not found.`);
    err.statusCode = 404;
    throw err;
  }

  if (existing.userId !== userId) {
    const err = new Error('Access denied. You may only update your own notifications.');
    err.statusCode = 403;
    throw err;
  }

  const notification = await prisma.notification.update({
    where: { id: notificationId },
    data: { isRead: true },
    include: {
      actor: { select: safeActorSelect },
      board: { select: { id: true, name: true } }
    }
  });

  const unreadCount = await prisma.notification.count({
    where: { userId, isRead: false }
  });

  return { notification, unreadCount };
}

async function markAllNotificationsAsRead(userId) {
  const result = await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true }
  });

  return {
    updatedCount: result.count,
    unreadCount: 0
  };
}

module.exports = {
  VALID_NOTIFICATION_TYPES,
  createNotification,
  notifyMentionedBoardMembers,
  getNotificationsForUser,
  markNotificationAsRead,
  markAllNotificationsAsRead
};
