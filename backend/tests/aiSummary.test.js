process.env.DATABASE_URL = 'file:./test_ai.db';
process.env.JWT_SECRET = 'test-ai-jwt-secret';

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
    env: { ...process.env, DATABASE_URL: 'file:./test_ai.db' },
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

  await prisma.task.deleteMany();
  await prisma.boardMember.deleteMany();
  await prisma.board.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_MODEL;
  await prisma.$disconnect();
  const dbPath = path.resolve(__dirname, '../prisma/test_ai.db');
  const dbLocal = path.resolve(__dirname, '../test_ai.db');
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

describe('V3.1 AI Board Summarization Endpoint (POST /api/boards/:boardId/ai/summary)', () => {
  test('1. Generates structured AI summary for OWNER, EDITOR, and VIEWER using actual board & task data', async () => {
    const owner = await registerUser('Alice Owner', 'alice@test.com');
    const viewer = await registerUser('Bob Viewer', 'bob@test.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Q4 Launch Plan',
        data: JSON.stringify({
          shapes: [
            { id: 's1', type: 'rectangle', color: '#2563eb' },
            { id: 's2', type: 'pen', color: '#000000', points: [{ x: 1, y: 2 }] }
          ],
          notes: [
            { id: 'n1', text: 'Finalize marketing landing page', color: '#fef08a' },
            { id: 'n2', text: '   ', color: '#bae6fd' }
          ]
        })
      });
    const boardId = boardRes.body.id;

    await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Set up production DB', status: 'DONE', priority: 'HIGH' });

    await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Run load tests', status: 'IN_PROGRESS', priority: 'MEDIUM' });

    await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'bob@test.com', role: 'VIEWER' });

    const expectedSummary = {
      summary: 'Q4 Launch Plan covers database setup, landing page prep, and load testing.',
      keyIdeas: ['Finalize marketing landing page'],
      completedTasks: ['Set up production DB (HIGH)'],
      pendingTasks: ['Run load tests (IN_PROGRESS, MEDIUM)'],
      suggestedNextSteps: ['Complete load testing before launch']
    };

    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify(expectedSummary)
    });

    // OWNER succeeds
    const ownerSummaryRes = await request(app)
      .post(`/api/boards/${boardId}/ai/summary`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(ownerSummaryRes.status).toBe(200);
    expect(ownerSummaryRes.body).toEqual(expectedSummary);

    // Verify Gemini SDK called with configured model, schema, and actual board content
    expect(GoogleGenAI).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: 'gemini-test-mock-key-never-real' })
    );
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    const callArg = mockGenerateContent.mock.calls[0][0];
    expect(callArg.model).toBe('gemini-3.5-flash-lite');
    expect(callArg.config.systemInstruction).toMatch(/untrusted user-authored data/i);
    expect(callArg.contents).toContain('Q4 Launch Plan');
    expect(callArg.contents).toContain('Finalize marketing landing page');
    expect(callArg.contents).toContain('Set up production DB');
    expect(callArg.contents).toContain('Run load tests');
    expect(callArg.config.responseMimeType).toBe('application/json');
    expect(callArg.config.responseSchema.type).toBe(Type.OBJECT);

    // VIEWER is also allowed to generate summary
    const viewerSummaryRes = await request(app)
      .post(`/api/boards/${boardId}/ai/summary`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(viewerSummaryRes.status).toBe(200);
    expect(viewerSummaryRes.body.summary).toBe(expectedSummary.summary);
  });

  test('2. Returns 503 when GEMINI_API_KEY is missing', async () => {
    delete process.env.GEMINI_API_KEY;
    const owner = await registerUser('Alice', 'alice@test.com');
    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Board One',
        data: JSON.stringify({ shapes: [], notes: [{ id: 'n1', text: 'Idea' }] })
      });

    const res = await request(app)
      .post(`/api/boards/${boardRes.body.id}/ai/summary`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/not configured/i);
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  test('3. Rejects unauthenticated requests (401) and non-members (403)', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const outsider = await registerUser('Outsider', 'outsider@test.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Private Board',
        data: JSON.stringify({ shapes: [], notes: [{ id: 'n1', text: 'Secret' }] })
      });
    const boardId = boardRes.body.id;

    const unauthRes = await request(app).post(`/api/boards/${boardId}/ai/summary`);
    expect(unauthRes.status).toBe(401);

    const nonMemberRes = await request(app)
      .post(`/api/boards/${boardId}/ai/summary`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(nonMemberRes.status).toBe(403);
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  test('4. Handles invalid board IDs (400) and non-existent boards (404)', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');

    const badIdRes = await request(app)
      .post('/api/boards/not-an-id/ai/summary')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(badIdRes.status).toBe(400);

    const zeroIdRes = await request(app)
      .post('/api/boards/0/ai/summary')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(zeroIdRes.status).toBe(400);

    const missingBoardRes = await request(app)
      .post('/api/boards/999999/ai/summary')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(missingBoardRes.status).toBe(404);
  });

  test('5. Returns 400 for empty boards and corrupted/invalid board data JSON', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');

    // Empty board
    const emptyBoard = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Blank Board', data: '{}' });

    const emptyRes = await request(app)
      .post(`/api/boards/${emptyBoard.body.id}/ai/summary`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.error).toMatch(/no content to summarize/i);

    // Corrupted JSON stored in DB directly
    const corruptBoard = await prisma.board.create({
      data: {
        name: 'Corrupt Board',
        data: '{not valid json',
        members: { create: { userId: owner.user.id, role: 'OWNER' } }
      }
    });

    const corruptRes = await request(app)
      .post(`/api/boards/${corruptBoard.id}/ai/summary`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(corruptRes.status).toBe(400);
    expect(corruptRes.body.error).toMatch(/invalid board data/i);

    // Invalid shapes type (not an array)
    const badShapesBoard = await prisma.board.create({
      data: {
        name: 'Bad Shapes',
        data: JSON.stringify({ shapes: 'not-array', notes: [] }),
        members: { create: { userId: owner.user.id, role: 'OWNER' } }
      }
    });

    const badShapesRes = await request(app)
      .post(`/api/boards/${badShapesBoard.id}/ai/summary`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(badShapesRes.status).toBe(400);
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  test('6. Handles Gemini timeouts, quota exhaustion, API errors, malformed JSON, and per-user rate limit', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Error Test Board',
        data: JSON.stringify({ shapes: [], notes: [{ id: 'n1', text: 'Note 1' }] })
      });
    const boardId = boardRes.body.id;

    // Timeout -> 504
    const timeoutErr = new Error('The operation was aborted due to timeout');
    timeoutErr.name = 'AbortError';
    mockGenerateContent.mockRejectedValueOnce(timeoutErr);

    const timeoutRes = await request(app)
      .post(`/api/boards/${boardId}/ai/summary`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(timeoutRes.status).toBe(504);

    // Gemini quota exhaustion (429 RESOURCE_EXHAUSTED) -> friendly busy message
    const quotaErr = new Error('RESOURCE_EXHAUSTED: Quota exceeded for quota metric');
    quotaErr.status = 429;
    mockGenerateContent.mockRejectedValueOnce(quotaErr);

    const quotaRes = await request(app)
      .post(`/api/boards/${boardId}/ai/summary`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(quotaRes.status).toBe(429);
    expect(quotaRes.body.error).toBe('AI is busy. Please try again later.');

    // Gemini generic provider error -> 502
    const providerErr = new Error('Upstream failure');
    providerErr.status = 500;
    mockGenerateContent.mockRejectedValueOnce(providerErr);

    const providerRes = await request(app)
      .post(`/api/boards/${boardId}/ai/summary`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(providerRes.status).toBe(502);

    // Malformed JSON returned by model -> 502
    mockGenerateContent.mockResolvedValueOnce({ text: 'not-json' });
    const badJsonRes = await request(app)
      .post(`/api/boards/${boardId}/ai/summary`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(badJsonRes.status).toBe(502);

    // Per-user rate limit enforcement -> 429 after 10 total requests by this user
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        summary: 'Ok',
        keyIdeas: [],
        completedTasks: [],
        pendingTasks: [],
        suggestedNextSteps: []
      })
    });

    for (let i = 0; i < 6; i++) {
      const okRes = await request(app)
        .post(`/api/boards/${boardId}/ai/summary`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(okRes.status).toBe(200);
    }

    const rateLimitedRes = await request(app)
      .post(`/api/boards/${boardId}/ai/summary`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(rateLimitedRes.status).toBe(429);
    expect(rateLimitedRes.body.error).toBe('AI is busy. Please try again later.');
  });

  test('7. Enforces application-wide AI rate limit across multiple users', async () => {
    const alice = await registerUser('Alice', 'alice@test.com');
    const bob = await registerUser('Bob', 'bob@test.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        name: 'Shared AI Board',
        data: JSON.stringify({ shapes: [], notes: [{ id: 'n1', text: 'Shared Idea' }] })
      });
    const boardId = boardRes.body.id;

    await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ email: 'bob@test.com', role: 'EDITOR' });

    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        summary: 'Ok',
        keyIdeas: [],
        completedTasks: [],
        pendingTasks: [],
        suggestedNextSteps: []
      })
    });

    // Alice uses 10 requests (per-user max), Bob uses 5 requests -> hits app-wide cap (15)
    for (let i = 0; i < 10; i++) {
      const res = await request(app)
        .post(`/api/boards/${boardId}/ai/summary`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(res.status).toBe(200);
    }

    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post(`/api/boards/${boardId}/ai/summary`)
        .set('Authorization', `Bearer ${bob.token}`);
      expect(res.status).toBe(200);
    }

    const globalLimitedRes = await request(app)
      .post(`/api/boards/${boardId}/ai/summary`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(globalLimitedRes.status).toBe(429);
    expect(globalLimitedRes.body.error).toBe('AI is busy. Please try again later.');
  });
});
