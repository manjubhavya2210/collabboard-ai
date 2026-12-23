
process.env.DATABASE_URL = 'file:./test_socket.db';
process.env.JWT_SECRET = 'test-socket-jwt-secret';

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
    env: { ...process.env, DATABASE_URL: 'file:./test_socket.db' },
    stdio: 'ignore'
  });
});

const app = require('../src/app');
const prisma = require('../src/prisma');
const boardService = require('../src/services/boardService');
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
  await prisma.task.deleteMany();
  await prisma.boardMember.deleteMany();
  await prisma.board.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await store.flushAll();
  await prisma.$disconnect();

  await new Promise((resolve) => io.close(() => resolve()));

  const dbPath = path.resolve(__dirname, '../prisma/test_socket.db');
  const dbLocal = path.resolve(__dirname, '../test_socket.db');

  if (fs.existsSync(dbPath)) {
    try {
      fs.unlinkSync(dbPath);
    } catch (e) { }
  }

  if (fs.existsSync(dbLocal)) {
    try {
      fs.unlinkSync(dbLocal);
    } catch (e) { }
  }
});

async function registerUser(name, email) {
  const password = 'password123';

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

function connectSocket(token, extraAuth = {}) {
  return new Promise((resolve, reject) => {
    const client = Client(serverUrl, {
      auth: { token, ...extraAuth },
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

describe('Socket.io Real-Time Collaboration Suite', () => {
  test('1. Rejects unauthenticated, invalid, and expired JWT connections', async () => {
    await expect(connectSocket('')).rejects.toThrow(/Authentication error/i);
    await expect(connectSocket('bad.jwt.token')).rejects.toThrow(/Authentication error/i);

    const expired = jwt.sign(
      { userId: 999 },
      process.env.JWT_SECRET,
      { expiresIn: '-10s' }
    );

    await expect(connectSocket(expired)).rejects.toThrow(/Token expired/i);
  });

  test('2. Rejects non-member users on handshake and board:join', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const outsider = await registerUser('Outsider', 'outsider@test.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Private Board' });

    const boardId = boardRes.body.id;

    // Handshake rejection when boardId is provided
    await expect(
      connectSocket(outsider.token, { boardId })
    ).rejects.toThrow(/Not a member/i);

    // board:join rejection
    const outsiderClient = await connectSocket(outsider.token);

    const joinAck = await emitAsync(
      outsiderClient,
      'board:join',
      { boardId }
    );

    expect(joinAck.ok).toBe(false);
    expect(joinAck.error).toMatch(/not a member/i);

    outsiderClient.disconnect();
  });

  test('3. Multi-user sync: OWNER/EDITOR collaborate, presence updates, VIEWER is read-only', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const editor = await registerUser('Editor', 'editor@test.com');
    const viewer = await registerUser('Viewer', 'viewer@test.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Collab Board',
        data: JSON.stringify({
          shapes: [
            {
              id: 's-init',
              type: 'line',
              x1: 0,
              y1: 0,
              x2: 10,
              y2: 10
            }
          ],
          notes: [
            {
              id: 'n-init',
              x: 5,
              y: 5,
              text: 'Initial Note'
            }
          ]
        })
      });

    const boardId = boardRes.body.id;

    await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'editor@test.com', role: 'EDITOR' });

    await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'viewer@test.com', role: 'VIEWER' });

    const ownerClient = await connectSocket(owner.token);
    const editorClient = await connectSocket(editor.token);
    const viewerClient = await connectSocket(viewer.token);

    // Full state sent via board:state event and acknowledgement on board:join
    const ownerBoardStatePromise = new Promise((res) => {
      ownerClient.once('board:state', res);
    });

    const join1 = await emitAsync(
      ownerClient,
      'board:join',
      { boardId }
    );

    const ownerBoardState = await ownerBoardStatePromise;

    expect(join1.ok).toBe(true);
    expect(join1.role).toBe('OWNER');
    expect(ownerBoardState.state.shapes).toHaveLength(1);
    expect(ownerBoardState.state.notes).toHaveLength(1);

    const join2 = await emitAsync(
      editorClient,
      'board:join',
      { boardId }
    );

    expect(join2.ok).toBe(true);
    expect(join2.users).toHaveLength(2);

    const join3 = await emitAsync(
      viewerClient,
      'board:join',
      { boardId }
    );

    expect(join3.ok).toBe(true);
    expect(join3.role).toBe('VIEWER');
    expect(join3.users).toHaveLength(3);

    // Listen on editor and viewer for owner's shape:add
    const editorReceived = new Promise((res) => {
      editorClient.once('shape:add', res);
    });

    const viewerReceived = new Promise((res) => {
      viewerClient.once('shape:add', res);
    });

    const shape = {
      id: 's1',
      type: 'rectangle',
      x: 20,
      y: 30,
      width: 100,
      height: 60,
      color: '#000'
    };

    const addAck = await emitAsync(
      ownerClient,
      'shape:add',
      { id: 'op-1', boardId, shape }
    );

    expect(addAck.ok).toBe(true);

    const [evEditor, evViewer] = await Promise.all([
      editorReceived,
      viewerReceived
    ]);

    expect(evEditor.shape).toEqual(shape);
    expect(evViewer.shape).toEqual(shape);

    // VIEWER cannot perform edits
    const viewerEditAck = await emitAsync(
      viewerClient,
      'note:add',
      {
        id: 'op-viewer-1',
        boardId,
        note: {
          id: 'n-bad',
          x: 0,
          y: 0,
          text: 'Unauthorized'
        }
      }
    );

    expect(viewerEditAck.ok).toBe(false);
    expect(viewerEditAck.error).toMatch(/read-only/i);

    // Cleanup
    ownerClient.disconnect();
    editorClient.disconnect();
    viewerClient.disconnect();
  });

  test('4. Deduplication, live cursor (never trusts spoofed userId), and reconnection sync', async () => {
    const alice = await registerUser('Alice', 'alice@test.com');
    const bob = await registerUser('Bob', 'bob@test.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Sync Board' });

    const boardId = boardRes.body.id;

    await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ email: 'bob@test.com', role: 'EDITOR' });

    const aliceClient = await connectSocket(alice.token);
    const bobClient = await connectSocket(bob.token);

    await emitAsync(aliceClient, 'board:join', { boardId });
    await emitAsync(bobClient, 'board:join', { boardId });

    // Cursor move: spoofed userId must be ignored by server
    const cursorPromise = new Promise((res) => {
      bobClient.once('cursor:move', res);
    });

    aliceClient.emit('cursor:move', {
      boardId,
      userId: 9999,
      name: 'Hacker',
      x: 150,
      y: 220
    });

    const cursorEvent = await cursorPromise;

    expect(cursorEvent.userId).toBe(alice.user.id);
    expect(cursorEvent.name).toBe('Alice');
    expect(cursorEvent.x).toBe(150);

    // Duplicate operation prevention
    let bobNoteCount = 0;

    bobClient.on('note:add', () => {
      bobNoteCount += 1;
    });

    const opPayload = {
      id: 'unique-op-99',
      boardId,
      note: {
        id: 'n-99',
        x: 10,
        y: 20,
        text: 'Shared Note'
      }
    };

    const ack1 = await emitAsync(
      aliceClient,
      'note:add',
      opPayload
    );

    const ack2 = await emitAsync(
      aliceClient,
      'note:add',
      opPayload
    );

    expect(ack1.duplicate).toBe(false);
    expect(ack2.duplicate).toBe(true);

    await new Promise((r) => setTimeout(r, 80));

    expect(bobNoteCount).toBe(1);

    // Reconnection test: Bob disconnects, Alice draws a line,
    // Bob reconnects and receives the latest state
    bobClient.disconnect();

    await emitAsync(aliceClient, 'shape:add', {
      id: 'op-while-offline',
      boardId,
      shape: {
        id: 's-offline',
        type: 'line',
        x1: 0,
        y1: 0,
        x2: 40,
        y2: 40
      }
    });

    const bobReconnected = await connectSocket(bob.token);

    const rejoin = await emitAsync(
      bobReconnected,
      'board:join',
      { boardId }
    );

    expect(rejoin.ok).toBe(true);
    expect(rejoin.state.notes).toHaveLength(1);
    expect(rejoin.state.shapes).toHaveLength(1);
    expect(rejoin.state.shapes[0].id).toBe('s-offline');

    aliceClient.disconnect();
    bobReconnected.disconnect();
  });

  test('5. Task events emitted by REST only; client impersonation blocked; DB persistence on last user leave & retry on error', async () => {
    const alice = await registerUser('Alice', 'alice@test.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Persist Board' });

    const boardId = boardRes.body.id;

    const aliceClient = await connectSocket(alice.token);

    await emitAsync(aliceClient, 'board:join', { boardId });

    // Client cannot impersonate task:created
    const spoofTaskAck = await emitAsync(
      aliceClient,
      'task:created',
      {
        boardId,
        task: {
          id: 999,
          title: 'Spoofed'
        }
      }
    );

    expect(spoofTaskAck.ok).toBe(false);
    expect(spoofTaskAck.error).toMatch(/server-generated/i);

    // REST task creation emits task:created to room
    const taskCreatedPromise = new Promise((res) => {
      aliceClient.once('task:created', res);
    });

    const taskRes = await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Live Task',
        priority: 'HIGH'
      });

    expect(taskRes.status).toBe(201);

    const taskEvent = await taskCreatedPromise;

    expect(taskEvent.task.title).toBe('Live Task');

    // Make an edit and leave -> triggers immediate DB flush
    await emitAsync(aliceClient, 'shape:add', {
      id: 'op-persist-1',
      boardId,
      shape: {
        id: 's-persisted',
        type: 'pen',
        points: [{ x: 1, y: 2 }]
      }
    });

    await emitAsync(
      aliceClient,
      'board:leave',
      { boardId }
    );

    const dbBoard = await prisma.board.findUnique({
      where: { id: boardId }
    });

    const parsed = JSON.parse(dbBoard.data);

    expect(parsed.shapes).toHaveLength(1);
    expect(parsed.shapes[0].id).toBe('s-persisted');

    // Retry handling on DB failure
    await emitAsync(
      aliceClient,
      'board:join',
      { boardId }
    );

    const persistErrPromise = new Promise((res) => {
      aliceClient.once('board:persist_error', res);
    });

    const origUpdate = boardService.updateBoard;

    boardService.updateBoard = jest.fn().mockRejectedValueOnce(
      new Error('SQLITE_BUSY')
    );

    await emitAsync(aliceClient, 'note:add', {
      id: 'op-retry-1',
      boardId,
      note: {
        id: 'n-retry',
        x: 5,
        y: 5,
        text: 'Retry note'
      }
    });

    const flushRes = await store.flushBoard(boardId);

    expect(flushRes.ok).toBe(false);

    const errEv = await persistErrPromise;

    expect(errEv.error).toMatch(/Failed to save/i);

    // Restore DB update and verify retry succeeds
    boardService.updateBoard = origUpdate;

    const retryFlush = await store.flushBoard(boardId);

    expect(retryFlush.ok).toBe(true);

    aliceClient.disconnect();
  });

  test('5. Real-time role updates (EDITOR <-> VIEWER), multiple sessions, reconnect sync, and stale-client enforcement', async () => {
    const owner = await registerUser('Alice Owner', 'alice@test.com');
    const collab = await registerUser('Bob Collab', 'bob@test.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Live Roles Board' });
    const boardId = boardRes.body.id;

    await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'bob@test.com', role: 'EDITOR' });

    const ownerClient = await connectSocket(owner.token);
    const bobTab1 = await connectSocket(collab.token);
    const bobTab2 = await connectSocket(collab.token);

    await emitAsync(ownerClient, 'board:join', { boardId });
    const joinTab1 = await emitAsync(bobTab1, 'board:join', { boardId });
    const joinTab2 = await emitAsync(bobTab2, 'board:join', { boardId });
    expect(joinTab1.role).toBe('EDITOR');
    expect(joinTab2.role).toBe('EDITOR');

    // Demote EDITOR -> VIEWER: both active sessions receive board:role_updated, OWNER stays OWNER
    let ownerReceivedRoleDemote = false;
    ownerClient.on('board:role_updated', () => {
      ownerReceivedRoleDemote = true;
    });

    const tab1DemotePromise = new Promise((res) => bobTab1.once('board:role_updated', res));
    const tab2DemotePromise = new Promise((res) => bobTab2.once('board:role_updated', res));
    const presenceDemotePromise = new Promise((res) => {
      const onPresence = (payload) => {
        const bobEntry = payload.users?.find((u) => u.id === collab.user.id);
        if (bobEntry?.role === 'VIEWER') {
          ownerClient.off('presence:update', onPresence);
          res(payload);
        }
      };
      ownerClient.on('presence:update', onPresence);
    });

    const demoteRes = await request(app)
      .put(`/api/boards/${boardId}/members/${collab.user.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ role: 'VIEWER' });
    expect(demoteRes.status).toBe(200);
    expect(demoteRes.body.role).toBe('VIEWER');

    const [ev1, ev2, presenceDemote] = await Promise.all([
      tab1DemotePromise,
      tab2DemotePromise,
      presenceDemotePromise
    ]);
    expect(ev1).toEqual({ boardId, userId: collab.user.id, role: 'VIEWER' });
    expect(ev2).toEqual({ boardId, userId: collab.user.id, role: 'VIEWER' });
    expect(ownerReceivedRoleDemote).toBe(false);
    expect(presenceDemote.users.find((u) => u.id === owner.user.id).role).toBe('OWNER');

    // Backend enforces VIEWER immediately even if Bob's socket or REST client tries to edit
    const staleSocketEdit = await emitAsync(bobTab1, 'shape:add', {
      id: 'op-stale-demoted',
      boardId,
      shape: { id: 's-bad', type: 'rectangle', x: 1, y: 1, width: 20, height: 20 }
    });
    expect(staleSocketEdit.ok).toBe(false);
    expect(staleSocketEdit.error).toMatch(/read-only/i);

    const staleRestTask = await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${collab.token}`)
      .send({ title: 'Unauthorized task' });
    expect(staleRestTask.status).toBe(403);

    // Promote VIEWER -> EDITOR while tab1 is connected and tab2 is disconnected
    bobTab2.disconnect();

    const tab1PromotePromise = new Promise((res) => bobTab1.once('board:role_updated', res));
    const promoteRes = await request(app)
      .put(`/api/boards/${boardId}/members/${collab.user.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ role: 'EDITOR' });
    expect(promoteRes.status).toBe(200);

    const evPromote = await tab1PromotePromise;
    expect(evPromote).toEqual({ boardId, userId: collab.user.id, role: 'EDITOR' });

    const editorEditAck = await emitAsync(bobTab1, 'shape:add', {
      id: 'op-after-promote',
      boardId,
      shape: { id: 's-promoted', type: 'rectangle', x: 10, y: 10, width: 40, height: 40 }
    });
    expect(editorEditAck.ok).toBe(true);

    // Disconnected user reconnects after role change -> receives latest role on board:join
    bobTab1.disconnect();
    await request(app)
      .put(`/api/boards/${boardId}/members/${collab.user.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ role: 'VIEWER' });

    const bobReconnected = await connectSocket(collab.token);
    const rejoinAck = await emitAsync(bobReconnected, 'board:join', { boardId });
    expect(rejoinAck.ok).toBe(true);
    expect(rejoinAck.role).toBe('VIEWER');

    ownerClient.disconnect();
    bobReconnected.disconnect();
  });
});
