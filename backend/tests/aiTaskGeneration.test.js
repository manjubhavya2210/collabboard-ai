process.env.DATABASE_URL = 'file:./test_ai_tasks.db';
process.env.JWT_SECRET = 'test-ai-tasks-jwt-secret';

const mockGenerateContent = jest.fn();
const mockGoogleGenAI = jest.fn().mockImplementation(() => ({
  models: {
    generateContent: mockGenerateContent
  }
}));

jest.mock('@google/genai', () => ({
  GoogleGenAI: mockGoogleGenAI,
  Type: {
    OBJECT: 'OBJECT',
    ARRAY: 'ARRAY',
    STRING: 'STRING'
  }
}));

const request = require('supertest');
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const { GoogleGenAI, Type } = require('@google/genai');

beforeAll(() => {
  execSync('npx prisma db push --skip-generate', {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: 'file:./test_ai_tasks.db' },
    stdio: 'ignore'
  });
});

const app = require('../src/app');
const prisma = require('../src/prisma');
const { aiRateLimiter, aiGlobalRateLimiter, loginRateLimiter } = require('../src/middleware/rateLimit');

beforeEach(async () => {
  mockGenerateContent.mockReset();
  GoogleGenAI.mockClear();
  aiRateLimiter.reset();
  aiGlobalRateLimiter.reset();
  loginRateLimiter.reset();
  process.env.GEMINI_API_KEY = 'gemini-test-mock-key-never-real';
  process.env.GEMINI_MODEL = 'gemini-3.5-flash-lite';
  app.set('boardStore', null);

  await prisma.task.deleteMany();
  await prisma.boardMember.deleteMany();
  await prisma.board.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_MODEL;
  await prisma.$disconnect();
  const dbPath = path.resolve(__dirname, '../prisma/test_ai_tasks.db');
  const dbLocal = path.resolve(__dirname, '../test_ai_tasks.db');
  if (fs.existsSync(dbPath)) try { fs.unlinkSync(dbPath); } catch (e) {}
  if (fs.existsSync(dbLocal)) try { fs.unlinkSync(dbLocal); } catch (e) {}
});

async function registerUser(name, email, password = 'Password1') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      name,
      email,
      password,
      confirmPassword: password
    });
  expect(res.status).toBe(201);
  return res.body;
}

describe('V3.3 AI Task Generation Endpoint (POST /api/boards/:boardId/ai/generate-tasks)', () => {
  test('1. Generates task suggestions without auto-saving and allows OWNER/EDITOR/VIEWER preview', async () => {
    const owner = await registerUser('Alice Owner', 'alice@test.com');
    const editor = await registerUser('Bob Editor', 'bob@test.com');
    const viewer = await registerUser('Carol Viewer', 'carol@test.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Launch Sprint',
        data: JSON.stringify({
          shapes: [{ id: 's1', type: 'rectangle', color: '#2563eb' }],
          notes: [
            { id: 'n1', text: 'Set up password reset email flow' },
            { id: 'n2', text: 'Add dashboard revenue chart' },
            { id: 'n3', text: '   ' }
          ]
        })
      });
    const boardId = boardRes.body.id;

    // Pre-existing task on board
    await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Configure production database', status: 'DONE', priority: 'HIGH' });

    await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'bob@test.com', role: 'EDITOR' });

    await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'carol@test.com', role: 'VIEWER' });

    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        suggestedTasks: [
          {
            title: 'Implement password reset flow',
            priority: 'high',
            reason: 'From sticky note on password reset email flow'
          },
          {
            title: 'Build dashboard revenue chart',
            priority: 'MEDIUM',
            reason: 'From dashboard sticky note'
          }
        ]
      })
    });

    const ownerRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-tasks`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(ownerRes.status).toBe(200);
    expect(ownerRes.body).toEqual({
      suggestedTasks: [
        {
          title: 'Implement password reset flow',
          priority: 'HIGH',
          reason: 'From sticky note on password reset email flow'
        },
        {
          title: 'Build dashboard revenue chart',
          priority: 'MEDIUM',
          reason: 'From dashboard sticky note'
        }
      ]
    });

    // Verify Gemini SDK call structure and prompt isolation
    expect(GoogleGenAI).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: 'gemini-test-mock-key-never-real' })
    );
    const callArg = mockGenerateContent.mock.calls[0][0];
    expect(callArg.model).toBe('gemini-3.5-flash-lite');
    expect(callArg.config.systemInstruction).toMatch(/untrusted user-authored data/i);
    expect(callArg.config.responseMimeType).toBe('application/json');
    expect(callArg.config.responseSchema.type).toBe(Type.OBJECT);
    expect(callArg.contents).toContain('Set up password reset email flow');
    expect(callArg.contents).toContain('Configure production database');

    // Verify suggestions were NOT automatically saved to SQLite
    const tasksAfterGen = await prisma.task.findMany({ where: { boardId } });
    expect(tasksAfterGen).toHaveLength(1);
    expect(tasksAfterGen[0].title).toBe('Configure production database');

    // EDITOR & VIEWER can generate/preview suggestions
    const editorRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-tasks`)
      .set('Authorization', `Bearer ${editor.token}`);
    expect(editorRes.status).toBe(200);

    const viewerRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-tasks`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(viewerRes.status).toBe(200);

    // VIEWER cannot save a suggested task via task POST API; EDITOR can
    const viewerSaveRes = await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ title: 'Implement password reset flow', priority: 'HIGH' });
    expect(viewerSaveRes.status).toBe(403);

    const editorSaveRes = await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${editor.token}`)
      .send({ title: 'Implement password reset flow', priority: 'HIGH' });
    expect(editorSaveRes.status).toBe(201);
  });

  test('2. Deduplicates against existing tasks and within generated suggestions, and supports empty results', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Dedup Board',
        data: JSON.stringify({
          shapes: [],
          notes: [{ id: 'n1', text: 'Write API tests and add caching' }]
        })
      });
    const boardId = boardRes.body.id;

    await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Write API tests', status: 'TODO', priority: 'HIGH' });

    // Model repeats existing task (different casing/spacing) + duplicates a new suggestion
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        suggestedTasks: [
          { title: '  write   api tests ', priority: 'HIGH', reason: 'Duplicate existing' },
          { title: 'Add Redis caching layer', priority: 'MEDIUM', reason: 'From note' },
          { title: 'add redis caching layer', priority: 'LOW', reason: 'Duplicate AI item' }
        ]
      })
    });

    const dedupRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-tasks`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(dedupRes.status).toBe(200);
    expect(dedupRes.body.suggestedTasks).toEqual([
      {
        title: 'Add Redis caching layer',
        priority: 'MEDIUM',
        reason: 'From note'
      }
    ]);

    // Empty suggestions list when nothing new applies
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({ suggestedTasks: [] })
    });
    const emptySugRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-tasks`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(emptySugRes.status).toBe(200);
    expect(emptySugRes.body.suggestedTasks).toEqual([]);
  });

  test('3. Rejects unauthenticated (401), non-members (403), invalid boardId (400), and missing board (404)', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const outsider = await registerUser('Outsider', 'outsider@test.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Private',
        data: JSON.stringify({ shapes: [], notes: [{ id: 'n1', text: 'Note' }] })
      });
    const boardId = boardRes.body.id;

    expect((await request(app).post(`/api/boards/${boardId}/ai/generate-tasks`)).status).toBe(401);

    const outsiderRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-tasks`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(outsiderRes.status).toBe(403);

    const badIdRes = await request(app)
      .post('/api/boards/invalid/ai/generate-tasks')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(badIdRes.status).toBe(400);

    const missingRes = await request(app)
      .post('/api/boards/999999/ai/generate-tasks')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(missingRes.status).toBe(404);
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  test('4. Rejects empty boards, blank-only notes, invalid JSON, and oversized inputs (400)', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');

    const emptyBoard = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Empty', data: '{}' });
    expect(
      (
        await request(app)
          .post(`/api/boards/${emptyBoard.body.id}/ai/generate-tasks`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status
    ).toBe(400);

    const blankOnlyBoard = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Blank Notes',
        data: JSON.stringify({ shapes: [], notes: [{ id: 'n1', text: '   ' }] })
      });
    expect(
      (
        await request(app)
          .post(`/api/boards/${blankOnlyBoard.body.id}/ai/generate-tasks`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status
    ).toBe(400);

    const corruptBoard = await prisma.board.create({
      data: {
        name: 'Corrupt',
        data: '{not json',
        members: { create: { userId: owner.user.id, role: 'OWNER' } }
      }
    });
    expect(
      (
        await request(app)
          .post(`/api/boards/${corruptBoard.id}/ai/generate-tasks`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status
    ).toBe(400);

    const manyNotes = Array.from({ length: 51 }, (_, i) => ({
      id: `n${i}`,
      text: `Idea ${i}`
    }));
    const oversizedBoard = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Too Many', data: JSON.stringify({ shapes: [], notes: manyNotes }) });
    expect(
      (
        await request(app)
          .post(`/api/boards/${oversizedBoard.body.id}/ai/generate-tasks`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status
    ).toBe(400);

    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  test('5. Handles timeouts (504), quota limits (429), invalid AI payloads (502), missing key (503), and shared rate limit', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Error Board',
        data: JSON.stringify({ shapes: [], notes: [{ id: 'n1', text: 'Deploy backend' }] })
      });
    const boardId = boardRes.body.id;

    // Timeout -> 504
    const timeoutErr = new Error('aborted');
    timeoutErr.name = 'AbortError';
    mockGenerateContent.mockRejectedValueOnce(timeoutErr);
    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/generate-tasks`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status
    ).toBe(504);

    // Quota exhaustion -> 429 friendly message
    const quotaErr = new Error('RESOURCE_EXHAUSTED');
    quotaErr.status = 429;
    mockGenerateContent.mockRejectedValueOnce(quotaErr);
    const quotaRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-tasks`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(quotaRes.status).toBe(429);
    expect(quotaRes.body.error).toBe('AI is busy. Please try again later.');

    // Invalid task priority -> 502
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        suggestedTasks: [{ title: 'Valid title', priority: 'URGENT', reason: 'Bad enum' }]
      })
    });
    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/generate-tasks`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status
    ).toBe(502);

    // Malformed JSON -> 502
    mockGenerateContent.mockResolvedValueOnce({ text: 'invalid json' });
    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/generate-tasks`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status
    ).toBe(502);

    // Missing API key -> 503
    delete process.env.GEMINI_API_KEY;
    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/generate-tasks`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status
    ).toBe(503);

    // Shared rate limit: 5 requests already consumed above (timeout, quota, bad priority, bad JSON, missing key) -> 5 left
    process.env.GEMINI_API_KEY = 'gemini-test-mock-key-never-real';
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        summary: 'Ok',
        keyIdeas: [],
        completedTasks: [],
        pendingTasks: [],
        suggestedNextSteps: [],
        suggestedTasks: []
      })
    });

    for (let i = 0; i < 5; i++) {
      const okRes = await request(app)
        .post(`/api/boards/${boardId}/ai/generate-tasks`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(okRes.status).toBe(200);
    }

    const limitedRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-tasks`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.body.error).toBe('AI is busy. Please try again later.');
  });

  test('6. Reads live active Socket.io room notes when available', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Live Board', data: '{}' });
    const boardId = boardRes.body.id;

    app.set('boardStore', {
      boards: new Map([
        [
          boardId,
          {
            state: {
              shapes: [],
              notes: [{ id: 'live-1', text: 'Create CI/CD pipeline' }]
            }
          }
        ]
      ])
    });

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        suggestedTasks: [
          { title: 'Set up GitHub Actions CI', priority: 'HIGH', reason: 'From live sticky note' }
        ]
      })
    });

    const res = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-tasks`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(res.status).toBe(200);
    expect(res.body.suggestedTasks).toHaveLength(1);
    expect(res.body.suggestedTasks[0].title).toBe('Set up GitHub Actions CI');
  });
});
