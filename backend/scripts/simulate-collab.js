/**
 * Standalone Socket.io two-user collaboration simulation script.
 * Usage: node scripts/simulate-collab.js
 */
process.env.DATABASE_URL = process.env.DATABASE_URL || 'file:./sim_collab.db';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'sim-collab-secret';

const http = require('http');
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const { io: Client } = require('socket.io-client');

execSync('npx prisma db push --skip-generate', {
  cwd: path.resolve(__dirname, '..'),
  env: { ...process.env },
  stdio: 'ignore'
});

const app = require('../src/app');
const prisma = require('../src/prisma');
const { initSocket } = require('../src/socket');
const authService = require('../src/services/authService');
const boardService = require('../src/services/boardService');

async function run() {
  const httpServer = http.createServer(app);
  const { io, store } = initSocket(httpServer);
  app.set('io', io);
  app.set('boardStore', store);

  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address();
  const url = `http://127.0.0.1:${port}`;
  console.log(`Simulation server listening on ${url}`);

  try {
    // Clean temp data
    await prisma.task.deleteMany();
    await prisma.boardMember.deleteMany();
    await prisma.board.deleteMany();
    await prisma.user.deleteMany();

    // 1. Register two users & create a shared board
    const alice = await authService.register({ name: 'Alice', email: 'alice@sim.com', password: 'password123' });
    const bob = await authService.register({ name: 'Bob', email: 'bob@sim.com', password: 'password123' });
    const board = await boardService.createBoard(alice.user.id, { name: 'Live Demo Board', data: '{}' });
    await boardService.addBoardMember(board.id, { email: 'bob@sim.com', role: 'EDITOR' });

    // 2. Connect both users via socket.io-client with JWT
    const aliceSocket = Client(url, { auth: { token: alice.token }, transports: ['websocket'] });
    const bobSocket = Client(url, { auth: { token: bob.token }, transports: ['websocket'] });

    await Promise.all([
      new Promise((res) => aliceSocket.on('connect', res)),
      new Promise((res) => bobSocket.on('connect', res))
    ]);
    console.log('Both Alice and Bob connected via Socket.io');

    // 3. Join room board:<id>
    await Promise.all([
      new Promise((res) => aliceSocket.emit('board:join', { boardId: board.id }, res)),
      new Promise((res) => bobSocket.emit('board:join', { boardId: board.id }, res))
    ]);
    console.log(`Both users joined room board:${board.id}`);

    // 4. Bob listens for Alice's edit
    const bobReceivedPromise = new Promise((resolve) => {
      bobSocket.once('shape:add', (data) => {
        resolve(data);
      });
    });

    const shape = { id: 'rect-1', type: 'rectangle', x: 50, y: 80, width: 140, height: 90, color: '#2563eb' };
    await new Promise((resolve) => {
      aliceSocket.emit('shape:add', { id: 'sim-op-1', boardId: board.id, shape }, (ack) => {
        console.log('Alice emitted shape:add, server ack:', ack);
        resolve();
      });
    });

    const receivedAtBob = await bobReceivedPromise;
    console.log('Bob received shape:add in real time:', JSON.stringify(receivedAtBob));

    // 5. Disconnect both and verify SQLite persistence
    aliceSocket.disconnect();
    bobSocket.disconnect();
    await new Promise((r) => setTimeout(r, 300));
    await store.flushAll();

    const savedBoard = await prisma.board.findUnique({ where: { id: board.id } });
    console.log('Persisted board data in SQLite:', savedBoard.data);
  } finally {
    await prisma.$disconnect();
    await new Promise((resolve) => io.close(() => resolve()));
    const db1 = path.resolve(__dirname, '../prisma/sim_collab.db');
    const db2 = path.resolve(__dirname, '../sim_collab.db');
    if (fs.existsSync(db1)) try { fs.unlinkSync(db1); } catch (e) {}
    if (fs.existsSync(db2)) try { fs.unlinkSync(db2); } catch (e) {}
  }
}

run().catch((err) => {
  console.error('Simulation failed:', err);
  process.exit(1);
});
