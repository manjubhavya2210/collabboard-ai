process.env.DATABASE_URL = 'file:./test_ai_diagram.db';
process.env.JWT_SECRET = 'test-ai-diagram-jwt-secret';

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
    env: { ...process.env, DATABASE_URL: 'file:./test_ai_diagram.db' },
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
  const dbPath = path.resolve(__dirname, '../prisma/test_ai_diagram.db');
  const dbLocal = path.resolve(__dirname, '../test_ai_diagram.db');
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

describe('V3.4 AI Diagram Generation Endpoint (POST /api/boards/:boardId/ai/generate-diagram)', () => {
  test('1. Generates valid horizontal flowchart and vertical architecture diagrams without mutating board DB', async () => {
    const owner = await registerUser('Alice Owner', 'alice@test.com');
    const editor = await registerUser('Bob Editor', 'bob@test.com');
    const viewer = await registerUser('Carol Viewer', 'carol@test.com');

    const initialData = JSON.stringify({ shapes: [{ id: 'keep-1', type: 'pen', points: [{ x: 5, y: 5 }] }], notes: [] });
    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Architecture Workspace', data: initialData });
    const boardId = boardRes.body.id;

    await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'bob@test.com', role: 'EDITOR' });

    await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'carol@test.com', role: 'VIEWER' });

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'User Authentication Flow',
        nodes: [
          { id: 'n1', label: 'Client App', shapeType: 'ellipse' },
          { id: 'n2', label: 'Auth API', shapeType: 'rectangle' },
          { id: 'n3', label: 'SQLite DB', shapeType: 'ellipse' }
        ],
        edges: [
          { from: 'n1', to: 'n2', label: 'JWT login' },
          { from: 'n2', to: 'n3', label: 'Verify user' }
        ]
      })
    });

    const flowchartRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-diagram`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ prompt: 'Create user login flow from Client to Auth API to Database', style: 'flowchart', layout: 'horizontal' });

    expect(flowchartRes.status).toBe(200);
    expect(flowchartRes.body.title).toBe('User Authentication Flow');
    expect(flowchartRes.body.style).toBe('flowchart');
    expect(flowchartRes.body.layout).toBe('horizontal');
    expect(flowchartRes.body.nodeCount).toBe(3);
    expect(flowchartRes.body.edgeCount).toBe(2);
    expect(flowchartRes.body.shapes).toHaveLength(5);

    const nodeShapes = flowchartRes.body.shapes.filter((s) => s.type !== 'line');
    const edgeShapes = flowchartRes.body.shapes.filter((s) => s.type === 'line');
    expect(nodeShapes).toHaveLength(3);
    expect(edgeShapes).toHaveLength(2);
    expect(edgeShapes[0].arrowhead).toBe(true);
    expect(edgeShapes[0].label).toBe('JWT login');
    // Horizontal layout increases X coordinates across layers
    expect(nodeShapes[0].cx).toBeLessThan(nodeShapes[1].x);
    expect(nodeShapes[1].x).toBeLessThan(nodeShapes[2].cx);

    // Verify Gemini SDK invocation & untrusted prompt wrapper
    expect(GoogleGenAI).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: 'gemini-test-mock-key-never-real' })
    );
    const callArg = mockGenerateContent.mock.calls[0][0];
    expect(callArg.config.systemInstruction).toMatch(/untrusted user data/i);
    expect(callArg.config.responseMimeType).toBe('application/json');
    expect(callArg.config.responseSchema.type).toBe(Type.OBJECT);
    expect(callArg.contents).toContain('<USER_DIAGRAM_PROMPT>');

    // Vertical architecture layout for EDITOR & VIEWER preview
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        title: '3-Tier Architecture',
        nodes: [
          { id: 'a1', label: 'React Frontend', shapeType: 'rectangle' },
          { id: 'a2', label: 'Express Server', shapeType: 'rectangle' }
        ],
        edges: [{ from: 'a1', to: 'a2', label: 'REST + Socket.io' }]
      })
    });

    const archRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-diagram`)
      .set('Authorization', `Bearer ${editor.token}`)
      .send({ prompt: '3-tier web architecture', style: 'architecture', layout: 'vertical' });

    expect(archRes.status).toBe(200);
    expect(archRes.body.layout).toBe('vertical');
    const vNodes = archRes.body.shapes.filter((s) => s.type !== 'line');
    expect(vNodes[0].y).toBeLessThan(vNodes[1].y);

    // VIEWER can generate and preview diagrams
    const viewerRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-diagram`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ prompt: '3-tier web architecture', style: 'architecture', layout: 'vertical' });
    expect(viewerRes.status).toBe(200);

    // Verify preview generation NEVER mutates Board.data in SQLite
    const persisted = await prisma.board.findUnique({ where: { id: boardId } });
    expect(persisted.data).toBe(initialData);
  });

  test('2. Validates prompts, styles, layouts, authentication, and board membership', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const outsider = await registerUser('Outsider', 'outsider@test.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Protected Board' });
    const boardId = boardRes.body.id;

    // 401 & 403
    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/generate-diagram`)
          .send({ prompt: 'Login flow' })
      ).status
    ).toBe(401);

    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/generate-diagram`)
          .set('Authorization', `Bearer ${outsider.token}`)
          .send({ prompt: 'Login flow' })
      ).status
    ).toBe(403);

    // Empty / too-short / too-long prompts -> 400
    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/generate-diagram`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ prompt: 'hi' })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/generate-diagram`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ prompt: 'a'.repeat(501) })
      ).status
    ).toBe(400);

    // Invalid style & layout -> 400
    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/generate-diagram`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ prompt: 'Valid prompt', style: 'mindmap' })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/generate-diagram`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ prompt: 'Valid prompt', layout: 'diagonal' })
      ).status
    ).toBe(400);

    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  test('3. Rejects malformed AI responses, unknown edge endpoints, and >12 nodes or >18 edges limits', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Validation Board' });
    const boardId = boardRes.body.id;

    // Unknown edge endpoint -> 502
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Bad Edge Diagram',
        nodes: [
          { id: 'n1', label: 'Start', shapeType: 'ellipse' },
          { id: 'n2', label: 'End', shapeType: 'ellipse' }
        ],
        edges: [{ from: 'n1', to: 'n999', label: 'Broken' }]
      })
    });
    const badEdgeRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-diagram`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ prompt: 'Login diagram' });
    expect(badEdgeRes.status).toBe(502);
    expect(badEdgeRes.body.error).toMatch(/unknown node id/i);

    // Exceeds maximum 12 nodes -> 502
    const tooManyNodes = Array.from({ length: 13 }, (_, i) => ({
      id: `n${i + 1}`,
      label: `Node ${i + 1}`,
      shapeType: 'rectangle'
    }));
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({ title: 'Too Big', nodes: tooManyNodes, edges: [] })
    });
    const maxNodesRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-diagram`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ prompt: 'Giant diagram' });
    expect(maxNodesRes.status).toBe(502);
    expect(maxNodesRes.body.error).toMatch(/12 diagram nodes/i);

    // Exceeds maximum 18 edges -> 502
    const validNodes = Array.from({ length: 6 }, (_, i) => ({
      id: `n${i + 1}`,
      label: `Step ${i + 1}`,
      shapeType: 'rectangle'
    }));
    const tooManyEdges = Array.from({ length: 19 }, (_, i) => ({
      from: `n${(i % 5) + 1}`,
      to: `n${((i + 1) % 6) + 1}`
    }));
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({ title: 'Dense Edges', nodes: validNodes, edges: tooManyEdges })
    });
    const maxEdgesRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-diagram`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ prompt: 'Dense mesh' });
    expect(maxEdgesRes.status).toBe(502);
    expect(maxEdgesRes.body.error).toMatch(/18 diagram connections/i);

    // Malformed JSON & unsupported shapeType -> 502
    mockGenerateContent.mockResolvedValueOnce({ text: 'not json' });
    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/generate-diagram`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ prompt: 'Simple flow' })
      ).status
    ).toBe(502);

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        title: 'Bad Shape',
        nodes: [{ id: 'n1', label: 'Triangle', shapeType: 'triangle' }],
        edges: []
      })
    });
    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/generate-diagram`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ prompt: 'Simple flow' })
      ).status
    ).toBe(502);
  });

  test('4. Enforces timeouts (504), quota errors (429), missing API key (503), and shared AI rate limits', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Rate Board' });
    const boardId = boardRes.body.id;

    // Timeout
    const timeoutErr = new Error('aborted');
    timeoutErr.name = 'AbortError';
    mockGenerateContent.mockRejectedValueOnce(timeoutErr);
    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/generate-diagram`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ prompt: 'Auth flow' })
      ).status
    ).toBe(504);

    // Quota exhaustion
    const quotaErr = new Error('RESOURCE_EXHAUSTED');
    quotaErr.status = 429;
    mockGenerateContent.mockRejectedValueOnce(quotaErr);
    const quotaRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-diagram`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ prompt: 'Auth flow' });
    expect(quotaRes.status).toBe(429);
    expect(quotaRes.body.error).toBe('AI is busy. Please try again later.');

    // Missing API key
    delete process.env.GEMINI_API_KEY;
    expect(
      (
        await request(app)
          .post(`/api/boards/${boardId}/ai/generate-diagram`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ prompt: 'Auth flow' })
      ).status
    ).toBe(503);

    // Shared rate limit (3 requests consumed above -> 7 remaining)
    process.env.GEMINI_API_KEY = 'gemini-test-mock-key-never-real';
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        title: 'Ok Diagram',
        nodes: [{ id: 'n1', label: 'Start', shapeType: 'ellipse' }],
        edges: []
      })
    });

    for (let i = 0; i < 7; i++) {
      const okRes = await request(app)
        .post(`/api/boards/${boardId}/ai/generate-diagram`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ prompt: 'Auth flow' });
      expect(okRes.status).toBe(200);
    }

    const limitedRes = await request(app)
      .post(`/api/boards/${boardId}/ai/generate-diagram`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ prompt: 'Auth flow' });
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.body.error).toBe('AI is busy. Please try again later.');
  });
});
