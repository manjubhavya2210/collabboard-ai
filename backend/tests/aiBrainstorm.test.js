process.env.DATABASE_URL = 'file:./test_ai_brainstorm.db';
process.env.JWT_SECRET = 'test-ai-brainstorm-jwt-secret';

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
    env: { ...process.env, DATABASE_URL: 'file:./test_ai_brainstorm.db' },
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
  const dbPath = path.resolve(__dirname, '../prisma/test_ai_brainstorm.db');
  const dbLocal = path.resolve(__dirname, '../test_ai_brainstorm.db');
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

describe('V3.5 Phase B – AI Brainstorming Assistant (POST /api/boards/:boardId/ai/brainstorm)', () => {
  test('1. Generates creative ideas, improvements, and solutions with optional follow-up prompt without modifying DB', async () => {
    const owner = await registerUser('Alice Owner', 'alice@test.com');
    const viewer = await registerUser('Bob Viewer', 'bob@test.com');

    const initialData = JSON.stringify({
      shapes: [{ id: 's1', type: 'rectangle', x: 10, y: 10, width: 100, height: 60 }],
      notes: [{ id: 'n1', text: 'Mobile onboarding drop-off is high' }]
    });

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Onboarding Redesign', data: initialData });
    const boardId = boardRes.body.id;

    await request(app)
      .post(`/api/boards/${boardId}/tasks`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Track funnel analytics', priority: 'HIGH', status: 'TODO' });

    await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'bob@test.com', role: 'VIEWER' });

    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        ideas: [
          { title: 'Interactive 3-step product tour', detail: 'Guide first-time mobile users visually.' },
          { title: 'Sample template starter board', detail: 'Pre-fill an example board on signup.' }
        ],
        improvements: [
          { title: 'Simplify signup form <script>', detail: 'Defer optional profile fields until later.' }
        ],
        solutions: [
          { title: 'Progressive checklist banner', detail: 'Show clear next actions to lift retention.' }
        ]
      })
    });

    const res = await request(app)
      .post(`/api/boards/${boardId}/ai/brainstorm`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ focusPrompt: 'Focus on first-time mobile onboarding' });

    expect(res.status).toBe(200);
    expect(res.body.ideas).toHaveLength(2);
    expect(res.body.improvements[0].title).toBe('Simplify signup form script');
    expect(res.body.solutions).toHaveLength(1);

    // Check Gemini SDK call & delimiters
    expect(GoogleGenAI).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: 'gemini-test-mock-key-never-real' })
    );
    const callArg = mockGenerateContent.mock.calls[0][0];
    expect(callArg.config.systemInstruction).toMatch(/untrusted user data/i);
    expect(callArg.config.responseMimeType).toBe('application/json');
    expect(callArg.config.responseSchema.type).toBe(Type.OBJECT);
    expect(callArg.contents).toContain('Mobile onboarding drop-off is high');
    expect(callArg.contents).toContain('<BRAINSTORM_PROMPT>');
    expect(callArg.contents).toContain('Focus on first-time mobile onboarding');

    // VIEWER can brainstorm as well
    const viewerRes = await request(app)
      .post(`/api/boards/${boardId}/ai/brainstorm`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({});
    expect(viewerRes.status).toBe(200);

    // Board DB remains unmodified
    const persisted = await prisma.board.findUnique({ where: { id: boardId } });
    expect(persisted.data).toBe(initialData);
  });

  test('2. Allows prompt-only brainstorming on empty board and rejects empty board + empty prompt', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Blank Canvas', data: '{}' });
    const boardId = boardRes.body.id;

    const emptyRes = await request(app)
      .post(`/api/boards/${boardId}/ai/brainstorm`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({});
    expect(emptyRes.status).toBe(400);
    expect(mockGenerateContent).not.toHaveBeenCalled();

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        ideas: [{ title: 'Launch referral program', detail: 'Reward team invites.' }],
        improvements: [],
        solutions: []
      })
    });
    const promptOnlyRes = await request(app)
      .post(`/api/boards/${boardId}/ai/brainstorm`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ focusPrompt: 'How should we market our launch?' });
    expect(promptOnlyRes.status).toBe(200);
    expect(promptOnlyRes.body.ideas).toHaveLength(1);
  });

  test('3. Enforces auth (401), membership (403), prompt caps (400), errors (502/503/504), and shared rate limits (429)', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const outsider = await registerUser('Outsider', 'outsider@test.com');
    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Test Board', data: JSON.stringify({ shapes: [], notes: [{ id: 'n1', text: 'Idea' }] }) });
    const boardId = boardRes.body.id;

    expect((await request(app).post(`/api/boards/${boardId}/ai/brainstorm`).send({})).status).toBe(401);
    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/brainstorm`)
          .set('Authorization', `Bearer ${outsider.token}`)
          .send({})
      ).status
    ).toBe(403);

    // Oversized follow-up prompt -> 400
    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/brainstorm`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ focusPrompt: 'x'.repeat(401) })
      ).status
    ).toBe(400);

    // Malformed Gemini JSON -> 502
    mockGenerateContent.mockResolvedValueOnce({ text: 'bad-json' });
    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/brainstorm`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({})
      ).status
    ).toBe(502);

    // Timeout -> 504
    const timeoutErr = new Error('aborted');
    timeoutErr.name = 'AbortError';
    mockGenerateContent.mockRejectedValueOnce(timeoutErr);
    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/brainstorm`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({})
      ).status
    ).toBe(504);

    // Quota 429 -> friendly busy message
    const quotaErr = new Error('RESOURCE_EXHAUSTED');
    quotaErr.status = 429;
    mockGenerateContent.mockRejectedValueOnce(quotaErr);
    const quotaRes = await request(app)
      .post(`/api/boards/${boardId}/ai/brainstorm`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({});
    expect(quotaRes.status).toBe(429);
    expect(quotaRes.body.error).toBe('AI is busy. Please try again later.');

    // Shared rate limit (4 requests consumed above -> 6 remaining out of 10)
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({ ideas: [], improvements: [], solutions: [] })
    });
    for (let i = 0; i < 6; i++) {
      expect(
        (
          await request(app)
            .post(`/api/boards/${boardId}/ai/brainstorm`)
            .set('Authorization', `Bearer ${owner.token}`)
            .send({})
        ).status
      ).toBe(200);
    }

    const limitRes = await request(app)
      .post(`/api/boards/${boardId}/ai/brainstorm`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({});
    expect(limitRes.status).toBe(429);
    expect(limitRes.body.error).toBe('AI is busy. Please try again later.');
  });
});
