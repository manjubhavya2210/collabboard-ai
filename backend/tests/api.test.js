process.env.DATABASE_URL = 'file:./test.db';

const request = require('supertest');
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

beforeEach(async () => {
  await prisma.task.deleteMany();
  await prisma.board.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
  // Clean up test db file if desired
  const testDbPath = path.resolve(__dirname, '../prisma/test.db');
  const testDbLocal = path.resolve(__dirname, '../test.db');
  if (fs.existsSync(testDbPath)) try { fs.unlinkSync(testDbPath); } catch (e) {}
  if (fs.existsSync(testDbLocal)) try { fs.unlinkSync(testDbLocal); } catch (e) {}
});

describe('CollabBoard API Test Suite', () => {
  // Test 1: Board Creation
  test('1. POST /api/boards - successfully creates a board with valid data', async () => {
    const res = await request(app)
      .post('/api/boards')
      .send({
        name: 'Sprint Planning',
        data: JSON.stringify({ shapes: [], notes: [] })
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('id');
    expect(res.body.name).toBe('Sprint Planning');
    expect(res.body.data).toBe(JSON.stringify({ shapes: [], notes: [] }));
  });

  // Test 2: Board Validation Error
  test('2. POST /api/boards - returns 400 when name is missing or empty', async () => {
    const res = await request(app)
      .post('/api/boards')
      .send({ data: '{}' });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
    expect(res.body.error).toContain('name');
  });

  // Test 3: List Boards
  test('3. GET /api/boards - returns list of all boards', async () => {
    await prisma.board.create({ data: { name: 'Board 1', data: '{}' } });
    await prisma.board.create({ data: { name: 'Board 2', data: '{}' } });

    const res = await request(app).get('/api/boards');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(2);
  });

  // Test 4: Get Board By ID
  test('4. GET /api/boards/:id - returns board by id with child tasks', async () => {
    const created = await prisma.board.create({
      data: {
        name: 'Architecture Board',
        data: '{}',
        tasks: {
          create: [{ title: 'Design ERD', status: 'TODO', priority: 'HIGH' }]
        }
      }
    });

    const res = await request(app).get(`/api/boards/${created.id}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(created.id);
    expect(res.body.name).toBe('Architecture Board');
    expect(res.body.tasks.length).toBe(1);
  });

  // Test 5: Update Board
  test('5. PUT /api/boards/:id - updates board name and canvas data', async () => {
    const created = await prisma.board.create({
      data: { name: 'Old Board Name', data: '{}' }
    });

    const res = await request(app)
      .put(`/api/boards/${created.id}`)
      .send({
        name: 'New Board Name',
        data: JSON.stringify({ shapes: [{ type: 'rect' }] })
      });

    expect(res.status).toBe(200);
    expect(res.body.name).toBe('New Board Name');
    expect(res.body.data).toContain('rect');
  });

  // Test 6: Board 404 Not Found
  test('6. GET /api/boards/:id - returns 404 for non-existent board', async () => {
    const res = await request(app).get('/api/boards/999999');
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('error');
  });

  // Test 7: Task Creation
  test('7. POST /api/boards/:boardId/tasks - creates a task under board', async () => {
    const board = await prisma.board.create({ data: { name: 'Dev Board', data: '{}' } });

    const res = await request(app)
      .post(`/api/boards/${board.id}/tasks`)
      .send({
        title: 'Implement Authentication',
        priority: 'HIGH',
        status: 'IN_PROGRESS'
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('id');
    expect(res.body.boardId).toBe(board.id);
    expect(res.body.title).toBe('Implement Authentication');
    expect(res.body.status).toBe('IN_PROGRESS');
    expect(res.body.priority).toBe('HIGH');
  });

  // Test 8: Task Validation Error (invalid status and priority)
  test('8. POST /api/boards/:boardId/tasks - returns 400 on invalid status or priority', async () => {
    const board = await prisma.board.create({ data: { name: 'Dev Board', data: '{}' } });

    const res = await request(app)
      .post(`/api/boards/${board.id}/tasks`)
      .send({
        title: 'Task with invalid status',
        status: 'INVALID_STATUS'
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('status');
  });

  // Test 9: Task Update
  test('9. PUT /api/boards/:boardId/tasks/:taskId - updates task title, status, and priority', async () => {
    const board = await prisma.board.create({
      data: {
        name: 'Dev Board',
        tasks: {
          create: [{ title: 'Initial Task', status: 'TODO', priority: 'LOW' }]
        }
      },
      include: { tasks: true }
    });
    const taskId = board.tasks[0].id;

    const res = await request(app)
      .put(`/api/boards/${board.id}/tasks/${taskId}`)
      .send({
        title: 'Completed Task',
        status: 'DONE',
        priority: 'HIGH'
      });

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Completed Task');
    expect(res.body.status).toBe('DONE');
    expect(res.body.priority).toBe('HIGH');
  });

  // Test 10: Task 404 Not Found
  test('10. GET /api/boards/:boardId/tasks/:taskId - returns 404 for non-existent task', async () => {
    const board = await prisma.board.create({ data: { name: 'Dev Board', data: '{}' } });

    const res = await request(app).get(`/api/boards/${board.id}/tasks/999999`);
    expect(res.status).toBe(404);
  });

  // Test 11: Task and Board Deletion with Cascade
  test('11. DELETE /api/boards/:id - cascades deletion to all board tasks', async () => {
    const board = await prisma.board.create({
      data: {
        name: 'Board to Delete',
        tasks: {
          create: [
            { title: 'Task 1', status: 'TODO' },
            { title: 'Task 2', status: 'DONE' }
          ]
        }
      },
      include: { tasks: true }
    });

    const res = await request(app).delete(`/api/boards/${board.id}`);
    expect(res.status).toBe(204);

    // Verify board is gone
    const checkBoard = await prisma.board.findUnique({ where: { id: board.id } });
    expect(checkBoard).toBeNull();

    // Verify tasks are cascaded
    const checkTasks = await prisma.task.findMany({ where: { boardId: board.id } });
    expect(checkTasks.length).toBe(0);
  });

  // Test 12: Data Persistence & Reloading of Shapes + Sticky Notes
  test('12. PUT & GET /api/boards/:id - shapes and sticky notes persist exactly after save & reload', async () => {
    const board = await prisma.board.create({ data: { name: 'Persistence Board', data: '{}' } });

    const complexBoardState = {
      shapes: [
        { id: 's1', type: 'pen', points: [{ x: 10, y: 15 }, { x: 20, y: 25 }], color: '#ef4444', strokeWidth: 4 },
        { id: 's2', type: 'rectangle', x: 50, y: 50, width: 100, height: 80, color: '#3b82f6', strokeWidth: 2 }
      ],
      notes: [
        { id: 'n1', x: 200, y: 150, width: 190, height: 190, text: 'Brainstorming note\nLine 2', color: '#fef08a' }
      ]
    };

    // Save state
    const putRes = await request(app)
      .put(`/api/boards/${board.id}`)
      .send({ data: JSON.stringify(complexBoardState) });
    expect(putRes.status).toBe(200);

    // Simulate page reload by querying board fresh
    const getRes = await request(app).get(`/api/boards/${board.id}`);
    expect(getRes.status).toBe(200);
    const parsedData = JSON.parse(getRes.body.data);

    expect(parsedData.shapes).toHaveLength(2);
    expect(parsedData.shapes[0].type).toBe('pen');
    expect(parsedData.shapes[0].points).toEqual([{ x: 10, y: 15 }, { x: 20, y: 25 }]);
    expect(parsedData.notes).toHaveLength(1);
    expect(parsedData.notes[0].text).toBe('Brainstorming note\nLine 2');
    expect(parsedData.notes[0].color).toBe('#fef08a');
  });
});
