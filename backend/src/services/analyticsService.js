const prisma = require('../prisma');

function formatDateKey(dateInput) {
  const d = new Date(dateInput);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateLabel(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dateObj = new Date(Date.UTC(y, m - 1, d));
  return dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/**
 * Compute real-time database analytics strictly scoped to the authenticated user's authorized boards.
 */
async function getUserAnalytics(userId) {
  const memberships = await prisma.boardMember.findMany({
    where: { userId },
    select: {
      boardId: true,
      role: true,
      board: {
        select: { id: true, name: true }
      }
    }
  });

  const authorizedBoardIds = memberships.map((m) => m.boardId);
  const totalBoards = authorizedBoardIds.length;
  const ownedBoards = memberships.filter((m) => m.role === 'OWNER').length;
  const sharedBoards = totalBoards - ownedBoards;

  if (totalBoards === 0) {
    const emptyDays = [];
    const today = new Date();
    for (let i = 6; i >= 0; i -= 1) {
      const dt = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
      const key = formatDateKey(dt);
      emptyDays.push({ date: key, label: formatDateLabel(key), count: 0 });
    }
    return {
      totalBoards: 0,
      ownedBoards: 0,
      sharedBoards: 0,
      totalTasks: 0,
      completedTasks: 0,
      inProgressTasks: 0,
      todoTasks: 0,
      pendingTasks: 0,
      overdueTasks: 0,
      completionPercentage: 0,
      priorityBreakdown: { LOW: 0, MEDIUM: 0, HIGH: 0 },
      activityOverTime: emptyDays,
      boardActivityStats: [],
      memberContributions: []
    };
  }

  const now = new Date();
  const sevenDaysAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 6));

  const [tasks, recentActivities, activityCountsByBoard, activityCountsByUser] = await Promise.all([
    prisma.task.findMany({
      where: { boardId: { in: authorizedBoardIds } },
      select: {
        id: true,
        boardId: true,
        status: true,
        priority: true,
        dueDate: true,
        assigneeId: true,
        assignee: { select: { id: true, name: true } }
      }
    }),
    prisma.boardActivity.findMany({
      where: {
        boardId: { in: authorizedBoardIds },
        createdAt: { gte: sevenDaysAgo }
      },
      select: {
        createdAt: true
      }
    }),
    prisma.boardActivity.groupBy({
      by: ['boardId'],
      where: { boardId: { in: authorizedBoardIds } },
      _count: { id: true }
    }),
    prisma.boardActivity.groupBy({
      by: ['userId'],
      where: {
        boardId: { in: authorizedBoardIds },
        userId: { not: null }
      },
      _count: { id: true }
    })
  ]);

  let completedTasks = 0;
  let inProgressTasks = 0;
  let todoTasks = 0;
  let overdueTasks = 0;
  const priorityBreakdown = { LOW: 0, MEDIUM: 0, HIGH: 0 };

  const taskStatsByBoard = new Map();
  const taskStatsByUser = new Map();

  for (const t of tasks) {
    if (t.status === 'DONE') completedTasks += 1;
    else if (t.status === 'IN_PROGRESS') inProgressTasks += 1;
    else todoTasks += 1;

    if (t.priority && priorityBreakdown[t.priority] !== undefined) {
      priorityBreakdown[t.priority] += 1;
    }

    if (t.dueDate && t.status !== 'DONE' && new Date(t.dueDate).getTime() < now.getTime()) {
      overdueTasks += 1;
    }

    const bStats = taskStatsByBoard.get(t.boardId) || { taskCount: 0, completedCount: 0 };
    bStats.taskCount += 1;
    if (t.status === 'DONE') bStats.completedCount += 1;
    taskStatsByBoard.set(t.boardId, bStats);

    if (t.assigneeId) {
      const uStats = taskStatsByUser.get(t.assigneeId) || {
        userId: t.assigneeId,
        name: t.assignee?.name || `User #${t.assigneeId}`,
        assignedTasksCount: 0,
        completedAssignedCount: 0
      };
      uStats.assignedTasksCount += 1;
      if (t.status === 'DONE') uStats.completedAssignedCount += 1;
      taskStatsByUser.set(t.assigneeId, uStats);
    }
  }

  const totalTasks = tasks.length;
  const pendingTasks = todoTasks + inProgressTasks;
  const completionPercentage = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);

  // Build 7-day daily activity timeline
  const dailyMap = new Map();
  for (let i = 6; i >= 0; i -= 1) {
    const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    dailyMap.set(formatDateKey(dt), 0);
  }
  for (const act of recentActivities) {
    const key = formatDateKey(act.createdAt);
    if (dailyMap.has(key)) {
      dailyMap.set(key, dailyMap.get(key) + 1);
    }
  }
  const activityOverTime = Array.from(dailyMap.entries()).map(([date, count]) => ({
    date,
    label: formatDateLabel(date),
    count
  }));

  // Board activity stats
  const boardActivityMap = new Map(activityCountsByBoard.map((item) => [item.boardId, item._count.id]));
  const boardActivityStats = memberships
    .map((m) => {
      const bTasks = taskStatsByBoard.get(m.boardId) || { taskCount: 0, completedCount: 0 };
      return {
        boardId: m.boardId,
        boardName: m.board.name,
        role: m.role,
        activityCount: boardActivityMap.get(m.boardId) || 0,
        taskCount: bTasks.taskCount,
        completedCount: bTasks.completedCount
      };
    })
    .sort((a, b) => b.activityCount - a.activityCount || b.taskCount - a.taskCount)
    .slice(0, 8);

  // Member contributions across authorized boards
  const contributorIds = Array.from(
    new Set([
      ...activityCountsByUser.map((u) => u.userId).filter(Boolean),
      ...Array.from(taskStatsByUser.keys())
    ])
  );

  const users = contributorIds.length > 0
    ? await prisma.user.findMany({
        where: { id: { in: contributorIds } },
        select: { id: true, name: true }
      })
    : [];
  const userNameMap = new Map(users.map((u) => [u.id, u.name]));
  const userActivityMap = new Map(activityCountsByUser.map((u) => [u.userId, u._count.id]));

  const memberContributions = contributorIds
    .map((uid) => {
      const tStats = taskStatsByUser.get(uid) || { assignedTasksCount: 0, completedAssignedCount: 0 };
      return {
        userId: uid,
        name: userNameMap.get(uid) || tStats.name || `User #${uid}`,
        activityCount: userActivityMap.get(uid) || 0,
        assignedTasksCount: tStats.assignedTasksCount,
        completedAssignedCount: tStats.completedAssignedCount
      };
    })
    .sort((a, b) => b.activityCount - a.activityCount || b.completedAssignedCount - a.completedAssignedCount)
    .slice(0, 8);

  return {
    totalBoards,
    ownedBoards,
    sharedBoards,
    totalTasks,
    completedTasks,
    inProgressTasks,
    todoTasks,
    pendingTasks,
    overdueTasks,
    completionPercentage,
    priorityBreakdown,
    activityOverTime,
    boardActivityStats,
    memberContributions
  };
}

module.exports = {
  getUserAnalytics
};
