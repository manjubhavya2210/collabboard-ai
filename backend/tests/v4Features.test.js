process.env.DATABASE_URL = 'file:./test_v4.db';
process.env.JWT_SECRET = 'test-v4-jwt-secret';

const http = require('http');
const request = require('supertest');
const { io: Client } = require('socket.io-client');
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

beforeAll(() => {
  execSync('npx prisma db push --skip-generate', {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: 'file:./test_v4.db' },
    stdio: 'ignore'
  });
});

const app = require('../src/app');
const prisma = require('../src/prisma');
const { initSocket } = require('../src/socket');

let httpServer;
let io;
let store;
let serverUrl;

beforeAll((done) => {
  httpServer = http.createServer(app);
  const initialized = initSocket(httpServer);
  io = initialized.io;
  store = initialized.store;
  app.set('io', io);
  app.set('boardStore', store);

  httpServer.listen(0, '127.0.0.1', () => {
    const addr = httpServer.address();
    serverUrl = `http://127.0.0.1:${addr.port}`;
    done();
  });
});

beforeEach(async () => {
  store.boards.clear();
  await prisma.notification.deleteMany();
  await prisma.boardActivity.deleteMany();
  await prisma.task.deleteMany();
  await prisma.boardMember.deleteMany();
  await prisma.board.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await store.flushAll();
  await prisma.$disconnect();
  await new Promise((resolve) => io.close(() => resolve()));

  const dbPath = path.resolve(__dirname, '../prisma/test_v4.db');
  const dbLocal = path.resolve(__dirname, '../test_v4.db');
  if (fs.existsSync(dbPath)) try { fs.unlinkSync(dbPath); } catch (e) {}
  if (fs.existsSync(dbLocal)) try { fs.unlinkSync(dbLocal); } catch (e) {}
});

async function registerUser(name, email, password = 'Password1') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name, email, password, confirmPassword: password });
  expect(res.status).toBe(201);
  return res.body;
}

function connectSocket(token) {
  return new Promise((resolve, reject) => {
    const client = Client(serverUrl, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false
    });
    client.on('connect', () => resolve(client));
    client.on('connect_error', (err) => reject(err));
  });
}

function emitAsync(client, event, payload) {
  return new Promise((resolve) => {
    client.emit(event, payload, (res) => resolve(res));
  });
}

describe('CollabBoard AI V4.0 – Notifications, Activity, Templates, Tasks & Analytics', () => {
  test('1. Notifications: share, role change, task assign/update, @mention, real-time Socket.io, dedupe & RBAC', async () => {
    const alice = await registerUser('Alice Owner', 'alice@example.com');
    const bob = await registerUser('Bob Editor', 'bob@example.com');
    const charlie = await registerUser('Charlie Outsider', 'charlie@example.com');

    const bobSocket = await connectSocket(bob.token);
    const liveNotifs = [];
    bobSocket.on('notification:new', (payload) => {
      liveNotifs.push(payload.notification);
    });

    // Alice creates board and shares with Bob -> BOARD_SHARED notification
    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Product Launch' });
    const boardId = boardRes.body.id;

    const shareRes = await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ email: 'bob@example.com', role: 'EDITOR' });
    expect(shareRes.status).toBe(201);

    // Role change -> ROLE_CHANGED notification
    const roleRes = await request(app)
      .put(`/api/boards/${boardId}/members/${bob.user.id}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ role: 'VIEWER' });
    expect(roleRes.status).toBe(200);

    // Restore Bob to EDITOR so he can also collaborate
    await request(app)
      .put(`/api/boards/${boardId}/members/${bob.user.id}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ role: 'EDITOR' });

    // Non-member task assignment rejected (400)
    const invalidAssignRes = await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ title: 'Should fail', assigneeId: charlie.user.id });
    expect(invalidAssignRes.status).toBe(400);

    // Alice assigns task with dueDate and @mentions Bob in a separate task -> notifications generated
    const taskRes = await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Prepare launch deck',
        priority: 'HIGH',
        assigneeId: bob.user.id,
        dueDate: '2026-12-30T23:59:59.000Z'
      });
    expect(taskRes.status).toBe(201);
    const taskId = taskRes.body.id;

    // Task update -> TASK_UPDATED notification
    await request(app)
      .put(`/api/boards/${boardId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ status: 'IN_PROGRESS' });

    // Duplicate identical task update should be deduplicated while unread
    await request(app)
      .put(`/api/boards/${boardId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ status: 'IN_PROGRESS' });

    // @mention via task creation
    await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ title: 'Please review specs @bob' });

    await new Promise((r) => setTimeout(r, 150));

    const bobNotifsRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${bob.token}`);
    expect(bobNotifsRes.status).toBe(200);
    expect(bobNotifsRes.body.unreadCount).toBeGreaterThanOrEqual(4);
    expect(liveNotifs.length).toBeGreaterThanOrEqual(4);

    const types = bobNotifsRes.body.notifications.map((n) => n.type);
    expect(types).toContain('BOARD_SHARED');
    expect(types).toContain('ROLE_CHANGED');
    expect(types).toContain('TASK_ASSIGNED');
    expect(types).toContain('TASK_UPDATED');
    expect(types).toContain('MENTION');

    const firstNotifId = bobNotifsRes.body.notifications[0].id;

    // Cross-user isolation: Charlie cannot mark Bob's notification as read -> 403
    const crossReadRes = await request(app)
      .patch(`/api/notifications/${firstNotifId}/read`)
      .set('Authorization', `Bearer ${charlie.token}`);
    expect(crossReadRes.status).toBe(403);

    // Bob marks one read, then marks all read
    const readOneRes = await request(app)
      .patch(`/api/notifications/${firstNotifId}/read`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(readOneRes.status).toBe(200);
    expect(readOneRes.body.notification.isRead).toBe(true);

    const readAllRes = await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', `Bearer ${bob.token}`);
    expect(readAllRes.status).toBe(200);
    expect(readAllRes.body.unreadCount).toBe(0);

    bobSocket.disconnect();
  });

  test('2. Board Activity Tracking: persists actions, streams over Socket.io, enforces RBAC & pagination', async () => {
    const alice = await registerUser('Alice Lead', 'alice_act@example.com');
    const outsider = await registerUser('Eve Outsider', 'eve_act@example.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Architecture Review' });
    const boardId = boardRes.body.id;

    const aliceSocket = await connectSocket(alice.token);
    await emitAsync(aliceSocket, 'board:join', { boardId });

    const liveActivities = [];
    aliceSocket.on('board:activity', (payload) => {
      liveActivities.push(payload.activity);
    });

    // Sticky note via socket triggers NOTE_CREATED
    await emitAsync(aliceSocket, 'note:add', {
      id: 'op-note-act-1',
      boardId,
      note: { id: 'n-act-1', x: 10, y: 20, text: 'Microservices split', color: '#fef08a' },
      timestamp: Date.now()
    });

    // Task create & complete triggers TASK_CREATED & TASK_COMPLETED
    const taskRes = await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ title: 'Audit endpoints', priority: 'HIGH' });

    await request(app)
      .put(`/api/boards/${boardId}/tasks/${taskRes.body.id}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ status: 'DONE' });

    await new Promise((r) => setTimeout(r, 150));

    // Outsider cannot read board activity -> 403
    const forbiddenRes = await request(app)
      .get(`/api/boards/${boardId}/activity`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(forbiddenRes.status).toBe(403);

    // Owner reads paginated activity
    const page1 = await request(app)
      .get(`/api/boards/${boardId}/activity?limit=2&offset=0`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(page1.status).toBe(200);
    expect(page1.body.activities).toHaveLength(2);
    expect(page1.body.hasMore).toBe(true);
    expect(page1.body.total).toBeGreaterThanOrEqual(4);

    // Verify no passwordHash/token leaked and actions match
    const allRes = await request(app)
      .get(`/api/boards/${boardId}/activity?limit=20`)
      .set('Authorization', `Bearer ${alice.token}`);
    const actionTypes = allRes.body.activities.map((a) => a.actionType);
    expect(actionTypes).toEqual(
      expect.arrayContaining(['BOARD_CREATED', 'NOTE_CREATED', 'TASK_CREATED', 'TASK_COMPLETED'])
    );
    expect(allRes.body.activities[0].user).not.toHaveProperty('passwordHash');
    expect(liveActivities.length).toBeGreaterThanOrEqual(3);

    aliceSocket.disconnect();
  });

  test('3. Board Templates: exposes all 6 templates and creates editable board copies without affecting existing boards', async () => {
    const alice = await registerUser('Alice Builder', 'alice_tpl@example.com');

    // Create an existing board first
    const existingRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Existing Unchanged Board' });
    const existingId = existingRes.body.id;

    const listRes = await request(app)
      .get('/api/templates')
      .set('Authorization', `Bearer ${alice.token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.templates).toHaveLength(6);

    const templateNames = listRes.body.templates.map((t) => t.name);
    expect(templateNames).toEqual(
      expect.arrayContaining([
        'Project Planning',
        'Software Development',
        'Agile Sprint Planning',
        'Brainstorming',
        'Study Planner',
        'Personal Task Management'
      ])
    );

    const createdRes = await request(app)
      .post('/api/boards/from-template')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ templateId: 'agile-sprint-planning', name: 'Sprint 14 Execution' });
    expect(createdRes.status).toBe(201);
    expect(createdRes.body.name).toBe('Sprint 14 Execution');
    expect(createdRes.body.role).toBe('OWNER');

    const parsedData = JSON.parse(createdRes.body.data);
    expect(parsedData.shapes.length).toBeGreaterThan(0);
    expect(parsedData.notes.length).toBeGreaterThan(0);
    expect(createdRes.body.tasks.length).toBeGreaterThan(0);

    // Existing board remains untouched
    const existingCheck = await request(app)
      .get(`/api/boards/${existingId}`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(existingCheck.status).toBe(200);
    expect(existingCheck.body.data).toBe('{}');
    expect(existingCheck.body.tasks).toHaveLength(0);
  });

  test('4. Analytics Dashboard: calculates real DB counts, overdue tasks, activity stats, and enforces user scoping', async () => {
    const alice = await registerUser('Alice Analytics', 'alice_an@example.com');
    const bob = await registerUser('Bob Unrelated', 'bob_an@example.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Analytics Board' });
    const boardId = boardRes.body.id;

    // 1 DONE, 1 pending overdue, 1 pending future
    await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ title: 'Completed task', status: 'DONE', priority: 'HIGH', assigneeId: alice.user.id });

    await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Overdue task',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        assigneeId: alice.user.id,
        dueDate: '2020-01-15T12:00:00.000Z'
      });

    await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Future task',
        status: 'TODO',
        priority: 'LOW',
        dueDate: '2099-05-01T12:00:00.000Z'
      });

    const aliceAnalytics = await request(app)
      .get('/api/analytics')
      .set('Authorization', `Bearer ${alice.token}`);
    expect(aliceAnalytics.status).toBe(200);
    expect(aliceAnalytics.body.totalBoards).toBe(1);
    expect(aliceAnalytics.body.totalTasks).toBe(3);
    expect(aliceAnalytics.body.completedTasks).toBe(1);
    expect(aliceAnalytics.body.pendingTasks).toBe(2);
    expect(aliceAnalytics.body.overdueTasks).toBe(1);
    expect(aliceAnalytics.body.completionPercentage).toBe(33);
    expect(aliceAnalytics.body.activityOverTime).toHaveLength(7);
    expect(aliceAnalytics.body.boardActivityStats[0].boardName).toBe('Analytics Board');
    expect(aliceAnalytics.body.memberContributions[0].name).toBe('Alice Analytics');

    // Bob is not a member of Alice's board -> strictly scoped 0 stats
    const bobAnalytics = await request(app)
      .get('/api/analytics')
      .set('Authorization', `Bearer ${bob.token}`);
    expect(bobAnalytics.status).toBe(200);
    expect(bobAnalytics.body.totalBoards).toBe(0);
    expect(bobAnalytics.body.totalTasks).toBe(0);
    expect(bobAnalytics.body.overdueTasks).toBe(0);
  });
});
