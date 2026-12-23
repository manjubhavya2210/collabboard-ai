const prisma = require('../prisma');
const { recordActivity } = require('./activityService');

const BOARD_TEMPLATES = [
  {
    id: 'project-planning',
    name: 'Project Planning',
    category: 'Management',
    description: 'Align on project goals, milestones, stakeholders, and delivery risks from day one.',
    defaultBoardName: 'Project Plan',
    shapes: [
      { id: 'tpl-pp-1', type: 'rectangle', x: 60, y: 50, width: 230, height: 70, color: '#1e3a8a', fillColor: '#eff6ff', strokeWidth: 2, label: 'Project Scope & Goals' },
      { id: 'tpl-pp-2', type: 'rectangle', x: 350, y: 50, width: 230, height: 70, color: '#0d9488', fillColor: '#f0fdfa', strokeWidth: 2, label: 'Key Milestones' },
      { id: 'tpl-pp-3', type: 'rectangle', x: 640, y: 50, width: 230, height: 70, color: '#d97706', fillColor: '#fffbeb', strokeWidth: 2, label: 'Risks & Mitigation' },
      { id: 'tpl-pp-4', type: 'line', x1: 290, y1: 85, x2: 350, y2: 85, color: '#64748b', strokeWidth: 2, arrowEnd: true },
      { id: 'tpl-pp-5', type: 'line', x1: 580, y1: 85, x2: 640, y2: 85, color: '#64748b', strokeWidth: 2, arrowEnd: true }
    ],
    notes: [
      { id: 'tpl-pp-n1', x: 70, y: 155, width: 205, height: 180, text: 'Success Criteria:\n- On-time beta launch\n- <2% error budget', color: '#bae6fd' },
      { id: 'tpl-pp-n2', x: 360, y: 155, width: 205, height: 180, text: 'M1: Requirements Lock\nM2: Architecture Sign-off\nM3: UAT & Rollout', color: '#bbf7d0' },
      { id: 'tpl-pp-n3', x: 650, y: 155, width: 205, height: 180, text: 'Risk: Third-party API rate limits\nMitigation: Cache & backoff', color: '#fed7aa' }
    ],
    tasks: [
      { title: 'Finalize project charter and scope', status: 'DONE', priority: 'HIGH', dueOffsetDays: 1 },
      { title: 'Confirm milestone schedule with stakeholders', status: 'IN_PROGRESS', priority: 'HIGH', dueOffsetDays: 4 },
      { title: 'Document top 3 delivery risks', status: 'TODO', priority: 'MEDIUM', dueOffsetDays: 7 }
    ]
  },
  {
    id: 'software-development',
    name: 'Software Development',
    category: 'Engineering',
    description: 'System architecture blocks, API contracts, data layer flow, and engineering backlog.',
    defaultBoardName: 'Software Architecture',
    shapes: [
      { id: 'tpl-sd-1', type: 'ellipse', cx: 170, cy: 105, rx: 95, ry: 42, color: '#2563eb', fillColor: '#eff6ff', strokeWidth: 2, label: 'Web Client' },
      { id: 'tpl-sd-2', type: 'rectangle', x: 340, y: 65, width: 200, height: 80, color: '#3730a3', fillColor: '#eef2ff', strokeWidth: 2, label: 'REST & Socket API' },
      { id: 'tpl-sd-3', type: 'rectangle', x: 620, y: 65, width: 200, height: 80, color: '#0f766e', fillColor: '#f0fdfa', strokeWidth: 2, label: 'Database & Cache' },
      { id: 'tpl-sd-4', type: 'line', x1: 265, y1: 105, x2: 340, y2: 105, color: '#334155', strokeWidth: 2, arrowEnd: true, label: 'HTTPS / WS' },
      { id: 'tpl-sd-5', type: 'line', x1: 540, y1: 105, x2: 620, y2: 105, color: '#334155', strokeWidth: 2, arrowEnd: true, label: 'Prisma ORM' }
    ],
    notes: [
      { id: 'tpl-sd-n1', x: 80, y: 190, width: 210, height: 175, text: 'Frontend:\n- State boundaries\n- Optimistic UI + error states', color: '#bae6fd' },
      { id: 'tpl-sd-n2', x: 340, y: 190, width: 210, height: 175, text: 'Backend:\n- Input validation\n- Auth + RBAC guards', color: '#fef08a' },
      { id: 'tpl-sd-n3', x: 600, y: 190, width: 210, height: 175, text: 'Quality:\n- Integration tests\n- CI build checks', color: '#bbf7d0' }
    ],
    tasks: [
      { title: 'Define API schema and validation contracts', status: 'IN_PROGRESS', priority: 'HIGH', dueOffsetDays: 3 },
      { title: 'Implement database indexes & migrations', status: 'TODO', priority: 'HIGH', dueOffsetDays: 5 },
      { title: 'Add end-to-end integration test coverage', status: 'TODO', priority: 'MEDIUM', dueOffsetDays: 9 }
    ]
  },
  {
    id: 'agile-sprint-planning',
    name: 'Agile Sprint Planning',
    category: 'Agile',
    description: 'Two-week sprint lanes for Sprint Goal, Committed Stories, Blockers, and Retro notes.',
    defaultBoardName: 'Sprint Planning Board',
    shapes: [
      { id: 'tpl-as-1', type: 'rectangle', x: 60, y: 50, width: 240, height: 65, color: '#2563eb', fillColor: '#eff6ff', strokeWidth: 2, label: 'Sprint Goal' },
      { id: 'tpl-as-2', type: 'rectangle', x: 330, y: 50, width: 240, height: 65, color: '#0d9488', fillColor: '#f0fdfa', strokeWidth: 2, label: 'Team Capacity & Stories' },
      { id: 'tpl-as-3', type: 'rectangle', x: 600, y: 50, width: 240, height: 65, color: '#dc2626', fillColor: '#fef2f2', strokeWidth: 2, label: 'Blockers & Dependencies' }
    ],
    notes: [
      { id: 'tpl-as-n1', x: 75, y: 145, width: 210, height: 185, text: 'Sprint Goal:\nShip real-time notifications & task filters cleanly.', color: '#fef08a' },
      { id: 'tpl-as-n2', x: 345, y: 145, width: 210, height: 185, text: 'Story Points: 24 pts\n- Auth hardening (5)\n- Kanban board (8)\n- QA pass (5)', color: '#bbf7d0' },
      { id: 'tpl-as-n3', x: 615, y: 145, width: 210, height: 185, text: 'Blocker Watch:\nConfirm staging environment variables before release.', color: '#fbcfe8' }
    ],
    tasks: [
      { title: 'Estimate backlog stories in story points', status: 'DONE', priority: 'MEDIUM', dueOffsetDays: 1 },
      { title: 'Assign sprint owners to P1 tickets', status: 'IN_PROGRESS', priority: 'HIGH', dueOffsetDays: 2 },
      { title: 'Schedule Friday sprint review demo', status: 'TODO', priority: 'LOW', dueOffsetDays: 10 }
    ]
  },
  {
    id: 'brainstorming',
    name: 'Brainstorming',
    category: 'Ideation',
    description: 'Open ideation canvas organized around Problem Statement, Wild Ideas, Quick Wins, and Experiments.',
    defaultBoardName: 'Brainstorming Session',
    shapes: [
      { id: 'tpl-br-1', type: 'ellipse', cx: 430, cy: 100, rx: 140, ry: 46, color: '#4f46e5', fillColor: '#eef2ff', strokeWidth: 2, label: 'Core Challenge / Opportunity' }
    ],
    notes: [
      { id: 'tpl-br-n1', x: 80, y: 195, width: 195, height: 175, text: 'Problem Statement:\nWhat friction slows users down today?', color: '#fbcfe8' },
      { id: 'tpl-br-n2', x: 315, y: 195, width: 195, height: 175, text: 'Bold Idea #1:\nOne-click starter templates for teams', color: '#fef08a' },
      { id: 'tpl-br-n3', x: 550, y: 195, width: 195, height: 175, text: 'Quick Win:\nKeyboard shortcuts & smart filters', color: '#bbf7d0' },
      { id: 'tpl-br-n4', x: 780, y: 195, width: 195, height: 175, text: 'Next Experiment:\nTest with 5 users this week', color: '#bae6fd' }
    ],
    tasks: [
      { title: 'Cluster top sticky notes by impact', status: 'TODO', priority: 'HIGH', dueOffsetDays: 3 },
      { title: 'Pick 2 experiments for prototype testing', status: 'TODO', priority: 'MEDIUM', dueOffsetDays: 6 }
    ]
  },
  {
    id: 'study-planner',
    name: 'Study Planner',
    category: 'Education',
    description: 'Plan weekly modules, core concepts, practice labs, and exam revision checkpoints.',
    defaultBoardName: 'Weekly Study Plan',
    shapes: [
      { id: 'tpl-sp-1', type: 'rectangle', x: 60, y: 50, width: 220, height: 65, color: '#2563eb', fillColor: '#eff6ff', strokeWidth: 2, label: 'Core Topics' },
      { id: 'tpl-sp-2', type: 'rectangle', x: 330, y: 50, width: 220, height: 65, color: '#0d9488', fillColor: '#f0fdfa', strokeWidth: 2, label: 'Practice & Labs' },
      { id: 'tpl-sp-3', type: 'rectangle', x: 600, y: 50, width: 220, height: 65, color: '#7c3aed', fillColor: '#f5f3ff', strokeWidth: 2, label: 'Exam Revision' }
    ],
    notes: [
      { id: 'tpl-sp-n1', x: 70, y: 145, width: 200, height: 180, text: 'Week Focus:\n- Distributed systems basics\n- Indexing & query plans', color: '#bae6fd' },
      { id: 'tpl-sp-n2', x: 340, y: 145, width: 200, height: 180, text: 'Hands-on Labs:\n- Build REST CRUD module\n- Write 10 unit tests', color: '#bbf7d0' },
      { id: 'tpl-sp-n3', x: 610, y: 145, width: 200, height: 180, text: 'Revision Checklist:\n- Review past papers\n- Flashcard drill 20 mins/day', color: '#fef08a' }
    ],
    tasks: [
      { title: 'Summarize lecture notes into flashcards', status: 'IN_PROGRESS', priority: 'HIGH', dueOffsetDays: 2 },
      { title: 'Complete timed practice problem set', status: 'TODO', priority: 'HIGH', dueOffsetDays: 5 },
      { title: 'Review weak topics before quiz', status: 'TODO', priority: 'MEDIUM', dueOffsetDays: 8 }
    ]
  },
  {
    id: 'personal-task-management',
    name: 'Personal Task Management',
    category: 'Productivity',
    description: 'Organize Today, This Week, Waiting On, and Personal Goals in a lightweight personal hub.',
    defaultBoardName: 'Personal Hub',
    shapes: [
      { id: 'tpl-pt-1', type: 'rectangle', x: 60, y: 50, width: 220, height: 65, color: '#0d9488', fillColor: '#f0fdfa', strokeWidth: 2, label: 'Top Priorities Today' },
      { id: 'tpl-pt-2', type: 'rectangle', x: 330, y: 50, width: 220, height: 65, color: '#2563eb', fillColor: '#eff6ff', strokeWidth: 2, label: 'This Week' },
      { id: 'tpl-pt-3', type: 'rectangle', x: 600, y: 50, width: 220, height: 65, color: '#d97706', fillColor: '#fffbeb', strokeWidth: 2, label: 'Ideas & Someday' }
    ],
    notes: [
      { id: 'tpl-pt-n1', x: 70, y: 145, width: 200, height: 175, text: 'Must-Do Today:\n1. Clear priority inbox\n2. 45-min deep work block', color: '#fef08a' },
      { id: 'tpl-pt-n2', x: 340, y: 145, width: 200, height: 175, text: 'Upcoming Errands:\n- Schedule appointments\n- Organize project docs', color: '#bae6fd' },
      { id: 'tpl-pt-n3', x: 610, y: 145, width: 200, height: 175, text: 'Monthly Habit Goal:\nRead 20 pages daily & weekly review on Sunday.', color: '#fed7aa' }
    ],
    tasks: [
      { title: 'Plan top 3 priorities for tomorrow', status: 'TODO', priority: 'HIGH', dueOffsetDays: 1 },
      { title: 'Complete weekly desk & notes cleanup', status: 'TODO', priority: 'LOW', dueOffsetDays: 6 }
    ]
  }
];

function getTemplates() {
  return BOARD_TEMPLATES.map((tpl) => ({
    id: tpl.id,
    name: tpl.name,
    category: tpl.category,
    description: tpl.description,
    defaultBoardName: tpl.defaultBoardName,
    preview: {
      shapesCount: tpl.shapes.length,
      notesCount: tpl.notes.length,
      tasksCount: tpl.tasks.length,
      shapes: tpl.shapes,
      notes: tpl.notes,
      tasks: tpl.tasks.map(({ title, status, priority }) => ({ title, status, priority }))
    }
  }));
}

function findTemplateById(templateId) {
  return BOARD_TEMPLATES.find((t) => t.id === templateId) || null;
}

async function createBoardFromTemplate(userId, { templateId, name }, io = null) {
  const template = findTemplateById(templateId);
  if (!template) {
    const err = new Error(`Template '${templateId}' not found.`);
    err.statusCode = 404;
    throw err;
  }

  const boardName = typeof name === 'string' && name.trim() ? name.trim() : template.defaultBoardName;
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  // Generate fresh IDs per created board so multiple boards never collide on note/shape IDs
  const shapes = template.shapes.map((s, idx) => ({
    ...s,
    id: `${s.id}-${suffix}-${idx}`
  }));
  const notes = template.notes.map((n, idx) => ({
    ...n,
    id: `${n.id}-${suffix}-${idx}`
  }));
  const serializedData = JSON.stringify({ shapes, notes });

  const now = Date.now();
  const taskCreates = template.tasks.map((t) => ({
    title: t.title,
    status: t.status,
    priority: t.priority,
    assigneeId: userId,
    dueDate: typeof t.dueOffsetDays === 'number'
      ? new Date(now + t.dueOffsetDays * 24 * 60 * 60 * 1000)
      : null
  }));

  const board = await prisma.$transaction(async (tx) => {
    const createdBoard = await tx.board.create({
      data: {
        name: boardName,
        data: serializedData,
        members: {
          create: {
            userId,
            role: 'OWNER'
          }
        },
        tasks: {
          create: taskCreates
        }
      },
      include: {
        tasks: {
          include: {
            assignee: { select: { id: true, name: true, email: true } }
          },
          orderBy: { createdAt: 'desc' }
        },
        members: {
          include: {
            user: { select: { id: true, name: true, email: true } }
          }
        }
      }
    });

    return createdBoard;
  });

  await recordActivity(
    {
      boardId: board.id,
      userId,
      actionType: 'BOARD_CREATED',
      description: `Created board "${board.name}" from the ${template.name} template`,
      entityId: String(board.id)
    },
    io
  );

  return {
    ...board,
    role: 'OWNER',
    owner: board.members.find((m) => m.role === 'OWNER')?.user || null
  };
}

module.exports = {
  BOARD_TEMPLATES,
  getTemplates,
  findTemplateById,
  createBoardFromTemplate
};
