
process.env.DATABASE_URL = 'file:./test.db';
process.env.JWT_SECRET = 'test-jwt-secret-key';

const request = require('supertest');
const jwt = require('jsonwebtoken');
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

// Ensure test database is migrated
beforeAll(() => {
  execSync('npx prisma db push --skip-generate', {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: 'file:./test.db' },
    stdio: 'ignore'
  });
});

const app = require('../src/app');
const prisma = require('../src/prisma');
const { loginRateLimiter } = require('../src/middleware/rateLimit');

beforeEach(async () => {
  loginRateLimiter.reset();
  await prisma.task.deleteMany();
  await prisma.boardMember.deleteMany();
  await prisma.board.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();

  const testDbPath = path.resolve(__dirname, '../prisma/test.db');
  const testDbLocal = path.resolve(__dirname, '../test.db');

  if (fs.existsSync(testDbPath)) {
    try {
      fs.unlinkSync(testDbPath);
    } catch (e) { }
  }

  if (fs.existsSync(testDbLocal)) {
    try {
      fs.unlinkSync(testDbLocal);
    } catch (e) { }
  }
});

async function registerUser(name, email, password = 'password123') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      name,
      email,
      password,
      confirmPassword: password
    });

  return res.body;
}

describe('CollabBoard Auth & RBAC API Test Suite', () => {
  // 1. Register & Legacy Board Isolation
  test('1. POST /api/auth/register - creates user, hides passwordHash, and does not assign legacy boards', async () => {
    const legacyBoard = await prisma.board.create({
      data: {
        name: 'Legacy V1 Board',
        data: JSON.stringify({ shapes: [{ type: 'line' }] })
      }
    });

    // Alice registers
    const aliceRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'password123',
        confirmPassword: 'password123'
      });

    expect(aliceRes.status).toBe(201);
    expect(aliceRes.body).toHaveProperty('token');
    expect(aliceRes.body.user).toMatchObject({
      name: 'Alice',
      email: 'alice@example.com'
    });
    expect(aliceRes.body.user).not.toHaveProperty('passwordHash');

    const aliceBoardsRes = await request(app)
      .get('/api/boards')
      .set('Authorization', `Bearer ${aliceRes.body.token}`);

    expect(aliceBoardsRes.status).toBe(200);
    expect(aliceBoardsRes.body).toHaveLength(0);

    // Bob registers
    const bobRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Bob',
        email: 'bob@example.com',
        password: 'password123',
        confirmPassword: 'password123'
      });

    expect(bobRes.status).toBe(201);

    const bobBoardsRes = await request(app)
      .get('/api/boards')
      .set('Authorization', `Bearer ${bobRes.body.token}`);

    expect(bobBoardsRes.status).toBe(200);
    expect(bobBoardsRes.body).toHaveLength(0);

    const remainingBoard = await prisma.board.findUnique({
      where: { id: legacyBoard.id },
      include: { members: true }
    });

    expect(remainingBoard).not.toBeNull();
    expect(remainingBoard.members).toHaveLength(0);
  });

  // 2. Register validation & duplicate email
  test('2. POST /api/auth/register - returns 400 on invalid input and 409 on duplicate email', async () => {
    const invalidRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: '',
        email: 'not-an-email',
        password: '123'
      });

    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body).toHaveProperty('error');

    await registerUser('Alice', 'alice@example.com');

    const dupRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Alice Two',
        email: 'ALICE@example.com',
        password: 'password123',
        confirmPassword: 'password123'
      });

    expect(dupRes.status).toBe(409);
  });

  // 3. Login & /me & Expired/Invalid Token Handling
  test('3. POST /api/auth/login & GET /api/auth/me - authenticates and handles expired/invalid tokens', async () => {
    await registerUser('Alice', 'alice@example.com', 'secret123');

    const badLogin = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'alice@example.com',
        password: 'wrongpassword'
      });

    expect(badLogin.status).toBe(401);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'alice@example.com',
        password: 'secret123'
      });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body).toHaveProperty('token');
    expect(loginRes.body.user).not.toHaveProperty('passwordHash');

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.token}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('alice@example.com');
    expect(meRes.body.user).not.toHaveProperty('passwordHash');

    const expiredToken = jwt.sign(
      { userId: loginRes.body.user.id, email: 'alice@example.com' },
      process.env.JWT_SECRET,
      { expiresIn: '-10s' }
    );

    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);

    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error).toMatch(/expired/i);

    const invalidRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer bad.token.here');

    expect(invalidRes.status).toBe(401);
  });

  // 4. Unauthenticated requests blocked on boards and tasks
  test('4. Unauthenticated requests to /api/boards and tasks return 401', async () => {
    const bRes = await request(app).get('/api/boards');
    expect(bRes.status).toBe(401);

    const tRes = await request(app).get('/api/boards/1/tasks');
    expect(tRes.status).toBe(401);
  });

  // 5. Board CRUD & Creator becomes OWNER
  test('5. Board CRUD - creator becomes OWNER, updates, persists shapes/notes, and cascades delete', async () => {
    const alice = await registerUser('Alice', 'alice@example.com');

    const createRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        name: 'Sprint Planning',
        data: JSON.stringify({
          shapes: [{ type: 'rect' }],
          notes: [{ id: 'n1', text: 'Note' }]
        })
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.role).toBe('OWNER');

    const boardId = createRes.body.id;

    const updateRes = await request(app)
      .put(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Updated Sprint Board' });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.name).toBe('Updated Sprint Board');

    const taskRes = await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Design ERD',
        priority: 'HIGH',
        status: 'TODO'
      });

    expect(taskRes.status).toBe(201);

    const getRes = await request(app)
      .get(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${alice.token}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.tasks).toHaveLength(1);
    expect(JSON.parse(getRes.body.data).notes[0].text).toBe('Note');

    const delRes = await request(app)
      .delete(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${alice.token}`);

    expect(delRes.status).toBe(204);

    const checkTasks = await prisma.task.findMany({
      where: { boardId }
    });

    expect(checkTasks).toHaveLength(0);
  });

  // 6. Board Validation & 404 Errors
  test('6. Board validation errors (400) and non-existent board/task (404)', async () => {
    const alice = await registerUser('Alice', 'alice@example.com');

    const badBoard = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ data: '{}' });

    expect(badBoard.status).toBe(400);

    const missingBoard = await request(app)
      .get('/api/boards/999999')
      .set('Authorization', `Bearer ${alice.token}`);

    expect(missingBoard.status).toBe(404);

    const created = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Dev Board' });

    const missingTask = await request(app)
      .get(`/api/boards/${created.body.id}/tasks/999999`)
      .set('Authorization', `Bearer ${alice.token}`);

    expect(missingTask.status).toBe(404);
  });

  // 7. RBAC enforcement
  test('7. RBAC enforcement across OWNER, EDITOR, VIEWER, and non-members', async () => {
    const owner = await registerUser('Owner', 'owner@example.com');
    const editor = await registerUser('Editor', 'editor@example.com');
    const viewer = await registerUser('Viewer', 'viewer@example.com');
    const outsider = await registerUser('Outsider', 'outsider@example.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Team Board' });

    const boardId = boardRes.body.id;

    const outsiderGet = await request(app)
      .get(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${outsider.token}`);

    expect(outsiderGet.status).toBe(403);

    const outsiderTasks = await request(app)
      .get(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${outsider.token}`);

    expect(outsiderTasks.status).toBe(403);

    const addEditor = await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'editor@example.com', role: 'EDITOR' });

    expect(addEditor.status).toBe(201);

    const addViewer = await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'viewer@example.com', role: 'VIEWER' });

    expect(addViewer.status).toBe(201);

    const editorUpdateBoard = await request(app)
      .put(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${editor.token}`)
      .send({ name: 'Team Board Edited' });

    expect(editorUpdateBoard.status).toBe(200);

    const editorCreateTask = await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${editor.token}`)
      .send({
        title: 'Editor Task',
        status: 'IN_PROGRESS',
        priority: 'MEDIUM'
      });

    expect(editorCreateTask.status).toBe(201);

    const taskId = editorCreateTask.body.id;

    const editorAddMember = await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${editor.token}`)
      .send({ email: 'outsider@example.com', role: 'VIEWER' });

    expect(editorAddMember.status).toBe(403);

    const editorDeleteBoard = await request(app)
      .delete(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${editor.token}`);

    expect(editorDeleteBoard.status).toBe(403);

    const viewerGetBoard = await request(app)
      .get(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${viewer.token}`);

    expect(viewerGetBoard.status).toBe(200);

    const viewerGetTasks = await request(app)
      .get(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${viewer.token}`);

    expect(viewerGetTasks.status).toBe(200);

    const viewerPutBoard = await request(app)
      .put(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ name: 'Hacked' });

    expect(viewerPutBoard.status).toBe(403);

    const viewerPostTask = await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ title: 'Unauthorized Task' });

    expect(viewerPostTask.status).toBe(403);

    const viewerPutTask = await request(app)
      .put(`/api/boards/${boardId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ status: 'DONE' });

    expect(viewerPutTask.status).toBe(403);

    const viewerDeleteTask = await request(app)
      .delete(`/api/boards/${boardId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${viewer.token}`);

    expect(viewerDeleteTask.status).toBe(403);
  });

  // 8. Task CRUD & Validation
  test('8. Task CRUD and status/priority validation', async () => {
    const alice = await registerUser('Alice', 'alice@example.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Tasks Board' });

    const boardId = boardRes.body.id;

    const badTask = await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ title: 'Bad Task', status: 'INVALID' });

    expect(badTask.status).toBe(400);

    const created = await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Initial Task',
        status: 'TODO',
        priority: 'LOW'
      });

    expect(created.status).toBe(201);

    const updated = await request(app)
      .put(`/api/boards/${boardId}/tasks/${created.body.id}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Done Task',
        status: 'DONE',
        priority: 'HIGH'
      });

    expect(updated.status).toBe(200);
    expect(updated.body.status).toBe('DONE');
    expect(updated.body.priority).toBe('HIGH');

    const del = await request(app)
      .delete(`/api/boards/${boardId}/tasks/${created.body.id}`)
      .set('Authorization', `Bearer ${alice.token}`);

    expect(del.status).toBe(204);
  });

  // 9. Board Sharing
  test('9. Board sharing - invite by email, handle errors, update role, and remove by userId', async () => {
    const owner = await registerUser('Owner', 'owner@example.com');
    const guest = await registerUser('Guest', 'guest@example.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Shared Workspace' });

    const boardId = boardRes.body.id;

    const notFoundRes = await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'missing@example.com', role: 'VIEWER' });

    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error).toMatch(/no user found/i);

    const badRoleRes = await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'guest@example.com', role: 'OWNER' });

    expect(badRoleRes.status).toBe(400);

    const inviteRes = await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'guest@example.com', role: 'VIEWER' });

    expect(inviteRes.status).toBe(201);
    expect(inviteRes.body.role).toBe('VIEWER');
    expect(inviteRes.body.user.email).toBe('guest@example.com');

    const dupInviteRes = await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'guest@example.com', role: 'EDITOR' });

    expect(dupInviteRes.status).toBe(409);
    expect(dupInviteRes.body.error).toMatch(/already a member/i);

    const membersRes = await request(app)
      .get(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(membersRes.status).toBe(200);
    expect(membersRes.body).toHaveLength(2);

    membersRes.body.forEach((m) => {
      expect(m.user).not.toHaveProperty('passwordHash');
    });

    const updateRoleRes = await request(app)
      .put(`/api/boards/${boardId}/members/${guest.user.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ role: 'EDITOR' });

    expect(updateRoleRes.status).toBe(200);
    expect(updateRoleRes.body.role).toBe('EDITOR');

    const removeOwnerRes = await request(app)
      .delete(`/api/boards/${boardId}/members/${owner.user.id}`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(removeOwnerRes.status).toBe(400);

    const removeGuestRes = await request(app)
      .delete(`/api/boards/${boardId}/members/${guest.user.id}`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(removeGuestRes.status).toBe(204);

    const guestAfterRemoval = await request(app)
      .get(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${guest.token}`);

    expect(guestAfterRemoval.status).toBe(403);
  });

  // 10. GET /api/boards/shared
  test('10. GET /api/boards/shared - returns boards shared with user excluding owned boards', async () => {
    const alice = await registerUser('Alice', 'alice@example.com');
    const bob = await registerUser('Bob', 'bob@example.com');

    const boardA = (
      await request(app)
        .post('/api/boards')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Alice Owned Board' })
    ).body;

    const boardB = (
      await request(app)
        .post('/api/boards')
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ name: 'Bob Shared Board' })
    ).body;

    await request(app)
      .post(`/api/boards/${boardB.id}/members`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ email: 'alice@example.com', role: 'VIEWER' });

    const sharedRes = await request(app)
      .get('/api/boards/shared')
      .set('Authorization', `Bearer ${alice.token}`);

    expect(sharedRes.status).toBe(200);
    expect(sharedRes.body).toHaveLength(1);
    expect(sharedRes.body[0].id).toBe(boardB.id);
    expect(sharedRes.body[0].role).toBe('VIEWER');
    expect(sharedRes.body[0].owner.email).toBe('bob@example.com');

    expect(sharedRes.body.find((b) => b.id === boardA.id)).toBeUndefined();
  });

  // 11. Polished registration validation
  test('11. POST /api/auth/register - enforces strict name, email, password, and confirmPassword rules', async () => {
    const shortName = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Jo',
        email: 'jo@example.com',
        password: 'Password1'
      });
    expect(shortName.status).toBe(400);

    const badNameChars = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Alice 2',
        email: 'a2@example.com',
        password: 'Password1'
      });
    expect(badNameChars.status).toBe(400);

    const longName = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'A'.repeat(31),
        email: 'long@example.com',
        password: 'Password1'
      });
    expect(longName.status).toBe(400);

    const shortPwd = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Alice Smith',
        email: 'a@example.com',
        password: 'Pass1'
      });
    expect(shortPwd.status).toBe(400);

    const noNumberPwd = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Alice Smith',
        email: 'a@example.com',
        password: 'OnlyLettersPassword'
      });
    expect(noNumberPwd.status).toBe(400);

    const noLetterPwd = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Alice Smith',
        email: 'a@example.com',
        password: '1234567890'
      });
    expect(noLetterPwd.status).toBe(400);

    const mismatchPwd = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Alice Smith',
        email: 'a@example.com',
        password: 'Password1',
        confirmPassword: 'Password2'
      });
    expect(mismatchPwd.status).toBe(400);

    // Missing confirmPassword
    const missingConfirmPwd = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Alice Smith',
        email: 'missing@example.com',
        password: 'Password1'
      });

    expect(missingConfirmPwd.status).toBe(400);
    expect(missingConfirmPwd.body.error).toBe('Passwords do not match.');

    const validRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: "Mary-Jane O'Connor",
        email: '  Mary.Jane@Example.COM  ',
        password: 'Password1',
        confirmPassword: 'Password1'
      });

    expect(validRes.status).toBe(201);
    expect(validRes.body.user.name).toBe("Mary-Jane O'Connor");
    expect(validRes.body.user.email).toBe('mary.jane@example.com');
    expect(validRes.body.user).not.toHaveProperty('passwordHash');
  });

  // 12. Generic login errors & login rate limiting
  test('12. POST /api/auth/login - returns generic error for unknown email/wrong password and enforces rate limit', async () => {
    await registerUser('Alice', 'alice@example.com', 'Password1');

    const unknownEmailRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'nobody@example.com',
        password: 'Password1'
      });

    const wrongPassRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'alice@example.com',
        password: 'WrongPassword1'
      });

    expect(unknownEmailRes.status).toBe(401);
    expect(wrongPassRes.status).toBe(401);
    expect(unknownEmailRes.body.error).toBe('Invalid email or password.');
    expect(wrongPassRes.body.error).toBe('Invalid email or password.');

    // Trigger rate limit (15 max attempts -> 16th attempt returns 429)
    for (let i = 0; i < 13; i++) {
      await request(app)
        .post('/api/auth/login')
        .send({
          email: 'alice@example.com',
          password: 'WrongPassword1'
        });
    }

    const rateLimitedRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'alice@example.com',
        password: 'Password1'
      });

    expect(rateLimitedRes.status).toBe(429);
    expect(rateLimitedRes.body.error).toMatch(/too many login attempts/i);
  });
});
