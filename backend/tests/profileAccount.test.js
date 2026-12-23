process.env.DATABASE_URL = 'file:./test_profile.db';
process.env.JWT_SECRET = 'test-profile-jwt-secret';

const http = require('http');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { io: Client } = require('socket.io-client');
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

beforeAll(() => {
  execSync('npx prisma db push --skip-generate', {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: 'file:./test_profile.db' },
    stdio: 'ignore'
  });
});

const app = require('../src/app');
const prisma = require('../src/prisma');
const { initSocket } = require('../src/socket');
const { accountSecurityRateLimiter, loginRateLimiter } = require('../src/middleware/rateLimit');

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
  accountSecurityRateLimiter.reset();
  loginRateLimiter.reset();
  await prisma.task.deleteMany();
  await prisma.boardMember.deleteMany();
  await prisma.board.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await store.flushAll();
  await prisma.$disconnect();
  await new Promise((resolve) => io.close(() => resolve()));

  const dbPath = path.resolve(__dirname, '../prisma/test_profile.db');
  const dbLocal = path.resolve(__dirname, '../test_profile.db');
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

describe('V3.5 Phase A – Account Management & Security API (/api/users/me)', () => {
  test('1. GET /api/users/me requires auth and never exposes passwordHash or tokenVersion', async () => {
    const unauth = await request(app).get('/api/users/me');
    expect(unauth.status).toBe(401);

    const alice = await registerUser('Alice Smith', 'alice@example.com');
    const decoded = jwt.decode(alice.token);
    expect(decoded.tokenVersion).toBe(0);

    const meRes = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${alice.token}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.user).toMatchObject({
      id: alice.user.id,
      name: 'Alice Smith',
      email: 'alice@example.com'
    });
    expect(meRes.body.user).not.toHaveProperty('passwordHash');
    expect(meRes.body.user).not.toHaveProperty('tokenVersion');
  });

  test('2. PATCH /api/users/me updates display name, rejects email edits and invalid names, and syncs live presence', async () => {
    const alice = await registerUser('Alice Smith', 'alice@example.com');
    const bob = await registerUser('Bob Jones', 'bob@example.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Presence Sync Board' });
    const boardId = boardRes.body.id;

    await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ email: 'bob@example.com', role: 'EDITOR' });

    const aliceSocket = await connectSocket(alice.token);
    const bobSocket = await connectSocket(bob.token);
    await emitAsync(aliceSocket, 'board:join', { boardId });
    await emitAsync(bobSocket, 'board:join', { boardId });

    // Email is read-only
    const emailEditRes = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Alice New', email: 'hacked@example.com' });
    expect(emailEditRes.status).toBe(400);
    expect(emailEditRes.body.error).toMatch(/read-only/i);

    // Invalid display name
    const badNameRes = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Al' });
    expect(badNameRes.status).toBe(400);

    // Valid name update also updates live presence in active room
    const presencePromise = new Promise((resolve) => {
      const onPresence = (payload) => {
        const updatedAlice = payload.users?.find((u) => u.id === alice.user.id);
        if (updatedAlice?.name === 'Alice Updated') {
          bobSocket.off('presence:update', onPresence);
          resolve(payload);
        }
      };
      bobSocket.on('presence:update', onPresence);
    });

    const okRes = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: '  Alice Updated  ' });

    expect(okRes.status).toBe(200);
    expect(okRes.body.user.name).toBe('Alice Updated');
    expect(okRes.body.user.email).toBe('alice@example.com');
    expect(okRes.body.user).not.toHaveProperty('passwordHash');
    expect(okRes.body.user).not.toHaveProperty('tokenVersion');

    await presencePromise;

    aliceSocket.disconnect();
    bobSocket.disconnect();
  });

  test('3. PUT /api/users/me/password verifies current password, invalidates old JWT & active sockets, and issues new token', async () => {
    const alice = await registerUser('Alice Smith', 'alice@example.com', 'Password1');
    const oldToken = alice.token;

    const aliceTab1 = await connectSocket(oldToken);
    const aliceTab2 = await connectSocket(oldToken);

    // Wrong current password -> 401
    const wrongPwRes = await request(app)
      .put('/api/users/me/password')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({
        currentPassword: 'WrongPassword1',
        newPassword: 'NewPassword2',
        confirmNewPassword: 'NewPassword2'
      });
    expect(wrongPwRes.status).toBe(401);
    expect(wrongPwRes.body.error).toMatch(/current password is incorrect/i);

    // Mismatch confirmation -> 400
    const mismatchRes = await request(app)
      .put('/api/users/me/password')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({
        currentPassword: 'Password1',
        newPassword: 'NewPassword2',
        confirmNewPassword: 'DifferentPassword2'
      });
    expect(mismatchRes.status).toBe(400);

    // Weak new password -> 400
    const weakRes = await request(app)
      .put('/api/users/me/password')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({
        currentPassword: 'Password1',
        newPassword: 'onlyletters',
        confirmNewPassword: 'onlyletters'
      });
    expect(weakRes.status).toBe(400);

    // Listen for forced socket disconnect on both active tabs
    const tab1Disconnected = new Promise((res) => aliceTab1.once('disconnect', res));
    const tab2Disconnected = new Promise((res) => aliceTab2.once('disconnect', res));

    const changeRes = await request(app)
      .put('/api/users/me/password')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({
        currentPassword: 'Password1',
        newPassword: 'NewPassword2',
        confirmNewPassword: 'NewPassword2'
      });

    expect(changeRes.status).toBe(200);
    expect(changeRes.body.token).toBeTruthy();
    expect(changeRes.body.user).not.toHaveProperty('passwordHash');
    expect(changeRes.body.user).not.toHaveProperty('tokenVersion');
    expect(jwt.decode(changeRes.body.token).tokenVersion).toBe(1);

    await Promise.all([tab1Disconnected, tab2Disconnected]);

    // Old JWT is rejected on REST & Socket.io immediately
    const staleRestRes = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${oldToken}`);
    expect(staleRestRes.status).toBe(401);
    expect(staleRestRes.body.error).toMatch(/invalidated/i);

    await expect(connectSocket(oldToken)).rejects.toThrow(/invalidated/i);

    // New JWT works for REST and Socket.io, and login uses the new password
    const newRestRes = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${changeRes.body.token}`);
    expect(newRestRes.status).toBe(200);

    const newSocket = await connectSocket(changeRes.body.token);
    newSocket.disconnect();

    const oldLoginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 'Password1' });
    expect(oldLoginRes.status).toBe(401);

    const newLoginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 'NewPassword2' });
    expect(newLoginRes.status).toBe(200);
  });

  test('4. DELETE /api/users/me validates confirmation & password, cleans owned boards/tasks/memberships, and disconnects sockets', async () => {
    const alice = await registerUser('Alice Owner', 'alice@example.com', 'Password1');
    const bob = await registerUser('Bob Partner', 'bob@example.com', 'Password1');

    // Alice owns Board A (with task + Bob as EDITOR)
    const aliceBoardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Alice Owned Board' });
    const aliceBoardId = aliceBoardRes.body.id;

    await request(app)
      .post(`/api/boards/${aliceBoardId}/tasks`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ title: 'Alice Task', priority: 'HIGH' });

    await request(app)
      .post(`/api/boards/${aliceBoardId}/members`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ email: 'bob@example.com', role: 'EDITOR' });

    // Bob owns Board B (with task + Alice as EDITOR)
    const bobBoardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ name: 'Bob Owned Board' });
    const bobBoardId = bobBoardRes.body.id;

    await request(app)
      .post(`/api/boards/${bobBoardId}/tasks`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ title: 'Bob Task', priority: 'MEDIUM' });

    await request(app)
      .post(`/api/boards/${bobBoardId}/members`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ email: 'alice@example.com', role: 'EDITOR' });

    const aliceSocket = await connectSocket(alice.token);
    await emitAsync(aliceSocket, 'board:join', { boardId: aliceBoardId });

    // Missing DELETE confirmation -> 400
    const badConfirmRes = await request(app)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ password: 'Password1', confirmation: 'delete' });
    expect(badConfirmRes.status).toBe(400);

    // Wrong password -> 401
    const badPwRes = await request(app)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ password: 'WrongPassword1', confirmation: 'DELETE' });
    expect(badPwRes.status).toBe(401);

    const aliceDisconnectPromise = new Promise((res) => aliceSocket.once('disconnect', res));

    // Valid deletion
    const deleteRes = await request(app)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ password: 'Password1', confirmation: 'DELETE' });
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.deletedOwnedBoardCount).toBe(1);

    await aliceDisconnectPromise;

    // Alice user, Alice owned board, Alice board tasks, and Alice memberships are completely deleted
    expect(await prisma.user.findUnique({ where: { id: alice.user.id } })).toBeNull();
    expect(await prisma.board.findUnique({ where: { id: aliceBoardId } })).toBeNull();
    expect(await prisma.task.findMany({ where: { boardId: aliceBoardId } })).toHaveLength(0);
    expect(await prisma.boardMember.findMany({ where: { userId: alice.user.id } })).toHaveLength(0);

    // Active board cache evicted so pending timers cannot flush deleted board
    expect(store.boards.has(aliceBoardId)).toBe(false);

    // Bob's board & tasks remain completely intact
    expect(await prisma.board.findUnique({ where: { id: bobBoardId } })).not.toBeNull();
    expect(await prisma.task.findMany({ where: { boardId: bobBoardId } })).toHaveLength(1);

    // Stale token rejected
    const afterDeleteRes = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${alice.token}`);
    expect(afterDeleteRes.status).toBe(401);
  });

  test('5. Enforces rate limiting on password verification endpoints', async () => {
    const alice = await registerUser('Alice Rate', 'alicerate@example.com', 'Password1');

    for (let i = 0; i < 15; i++) {
      const res = await request(app)
        .put('/api/users/me/password')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({
          currentPassword: 'WrongPassword1',
          newPassword: 'NewPassword2',
          confirmNewPassword: 'NewPassword2'
        });
      expect(res.status).toBe(401);
    }

    const blockedRes = await request(app)
      .put('/api/users/me/password')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        currentPassword: 'Password1',
        newPassword: 'NewPassword2',
        confirmNewPassword: 'NewPassword2'
      });
    expect(blockedRes.status).toBe(429);
  });
});
