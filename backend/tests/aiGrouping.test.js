process.env.DATABASE_URL = 'file:./test_ai_grouping.db';
process.env.JWT_SECRET = 'test-ai-grouping-jwt-secret';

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
    env: { ...process.env, DATABASE_URL: 'file:./test_ai_grouping.db' },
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
  const dbPath = path.resolve(__dirname, '../prisma/test_ai_grouping.db');
  const dbLocal = path.resolve(__dirname, '../test_ai_grouping.db');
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

async function createBoardWithNotes(token, name, notes) {
  const res = await request(app)
    .post('/api/boards')
    .set('Authorization', `Bearer ${token}`)
    .send({
      name,
      data: JSON.stringify({ shapes: [], notes })
    });
  expect(res.status).toBe(201);
  return res.body;
}

describe('V3.2 AI Sticky-Note Grouping Endpoint (POST /api/boards/:boardId/ai/group-sticky-notes)', () => {
  test('1. Successful grouping with example notes, ungrouped note, and RBAC (OWNER, EDITOR, VIEWER)', async () => {
    const owner = await registerUser('Alice Owner', 'alice@test.com');
    const editor = await registerUser('Bob Editor', 'bob@test.com');
    const viewer = await registerUser('Carol Viewer', 'carol@test.com');

    const notes = [
      { id: 'n1', text: 'Improve login security', color: '#fef08a' },
      { id: 'n2', text: 'Add password reset', color: '#fef08a' },
      { id: 'n3', text: 'Implement two-factor authentication', color: '#fef08a' },
      { id: 'n4', text: 'Design dashboard', color: '#bae6fd' },
      { id: 'n5', text: 'Improve dashboard navigation', color: '#bae6fd' },
      { id: 'n6', text: 'Add dashboard analytics', color: '#bae6fd' },
      { id: 'n7', text: 'Buy snacks', color: '#bbf7d0' },
      { id: 'n8', text: '   ', color: '#fed7aa' } // Blank note skipped
    ];

    const board = await createBoardWithNotes(owner.token, 'Product Planning', notes);

    await request(app)
      .post(`/api/boards/${board.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'bob@test.com', role: 'EDITOR' });

    await request(app)
      .post(`/api/boards/${board.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'carol@test.com', role: 'VIEWER' });

    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        groups: [
          {
            name: 'Authentication and Security',
            description: 'Notes focused on login and account protection.',
            noteIds: ['n1', 'n2', 'n3']
          },
          {
            name: 'Dashboard Improvements',
            description: 'Notes focused on dashboard UI and analytics.',
            noteIds: ['n4', 'n5', 'n6']
          }
        ],
        ungroupedNoteIds: ['n7']
      })
    });

    const ownerRes = await request(app)
      .post(`/api/boards/${board.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(ownerRes.status).toBe(200);
    expect(ownerRes.body).toEqual({
      groups: [
        {
          id: 'group-1',
          name: 'Authentication and Security',
          description: 'Notes focused on login and account protection.',
          noteIds: ['n1', 'n2', 'n3']
        },
        {
          id: 'group-2',
          name: 'Dashboard Improvements',
          description: 'Notes focused on dashboard UI and analytics.',
          noteIds: ['n4', 'n5', 'n6']
        }
      ],
      ungroupedNoteIds: ['n7']
    });

    // Verify Gemini SDK call structure and prompt-injection isolation
    expect(GoogleGenAI).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: 'gemini-test-mock-key-never-real' })
    );
    const callArg = mockGenerateContent.mock.calls[0][0];
    expect(callArg.model).toBe('gemini-3.5-flash-lite');
    expect(callArg.config.systemInstruction).toMatch(/untrusted user-authored data/i);
    expect(callArg.config.responseMimeType).toBe('application/json');
    expect(callArg.config.responseSchema.type).toBe(Type.OBJECT);
    expect(callArg.contents).toContain('Improve login security');
    expect(callArg.contents).toContain('Buy snacks');

    // EDITOR and VIEWER are both allowed
    const editorRes = await request(app)
      .post(`/api/boards/${board.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${editor.token}`);
    expect(editorRes.status).toBe(200);

    const viewerRes = await request(app)
      .post(`/api/boards/${board.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(viewerRes.status).toBe(200);

    // Ensure board data in DB was NOT modified
    const persisted = await prisma.board.findUnique({ where: { id: board.id } });
    expect(JSON.parse(persisted.data).notes).toEqual(notes);
  });

  test('2. Handles empty boards, only blank notes, and insufficient usable notes (< 2)', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');

    // Empty board
    const emptyBoard = await createBoardWithNotes(owner.token, 'Empty', []);
    const emptyRes = await request(app)
      .post(`/api/boards/${emptyBoard.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.error).toMatch(/no sticky notes/i);

    // Only blank / whitespace notes
    const blankBoard = await createBoardWithNotes(owner.token, 'Blank Notes', [
      { id: 'b1', text: '' },
      { id: 'b2', text: '   \n\t  ' }
    ]);
    const blankRes = await request(app)
      .post(`/api/boards/${blankBoard.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(blankRes.status).toBe(400);
    expect(blankRes.body.error).toMatch(/no non-blank sticky notes/i);

    // Insufficient usable notes (only 1 non-blank note)
    const oneNoteBoard = await createBoardWithNotes(owner.token, 'Single Note', [
      { id: 'n1', text: 'Only one idea' },
      { id: 'n2', text: '   ' }
    ]);
    const oneNoteRes = await request(app)
      .post(`/api/boards/${oneNoteBoard.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(oneNoteRes.status).toBe(400);
    expect(oneNoteRes.body.error).toMatch(/at least 2/i);
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  test('3. Handles invalid board IDs (400), missing boards (404), unauthenticated (401), and non-members (403)', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const outsider = await registerUser('Outsider', 'outsider@test.com');

    const board = await createBoardWithNotes(owner.token, 'Team Board', [
      { id: 'n1', text: 'Idea 1' },
      { id: 'n2', text: 'Idea 2' }
    ]);

    const unauthRes = await request(app).post(`/api/boards/${board.id}/ai/group-sticky-notes`);
    expect(unauthRes.status).toBe(401);

    const outsiderRes = await request(app)
      .post(`/api/boards/${board.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(outsiderRes.status).toBe(403);

    const badIdRes = await request(app)
      .post('/api/boards/abc/ai/group-sticky-notes')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(badIdRes.status).toBe(400);

    const zeroIdRes = await request(app)
      .post('/api/boards/0/ai/group-sticky-notes')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(zeroIdRes.status).toBe(400);

    const missingBoardRes = await request(app)
      .post('/api/boards/999999/ai/group-sticky-notes')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(missingBoardRes.status).toBe(404);
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  test('4. Rejects invalid board JSON, non-blank notes without valid IDs, and oversized inputs', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');

    // Invalid JSON in Board.data
    const corruptBoard = await prisma.board.create({
      data: {
        name: 'Corrupt',
        data: '{invalid-json',
        members: { create: { userId: owner.user.id, role: 'OWNER' } }
      }
    });
    const corruptRes = await request(app)
      .post(`/api/boards/${corruptBoard.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(corruptRes.status).toBe(400);
    expect(corruptRes.body.error).toMatch(/invalid board data/i);

    // Non-blank note missing valid ID -> must reject with 400 (never silently skip)
    const invalidNoteIdBoard = await createBoardWithNotes(owner.token, 'Missing Note ID', [
      { id: 'n1', text: 'Valid note' },
      { text: 'Note missing an ID' }
    ]);
    const invalidNoteRes = await request(app)
      .post(`/api/boards/${invalidNoteIdBoard.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(invalidNoteRes.status).toBe(400);
    expect(invalidNoteRes.body.error).toMatch(/valid id/i);

    // Oversized note count (> 50) -> clear 400 error (no silent dropping)
    const manyNotes = Array.from({ length: 51 }, (_, i) => ({
      id: `note-${i + 1}`,
      text: `Sticky note idea ${i + 1}`
    }));
    const oversizedCountBoard = await createBoardWithNotes(owner.token, 'Too Many Notes', manyNotes);
    const oversizedCountRes = await request(app)
      .post(`/api/boards/${oversizedCountBoard.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(oversizedCountRes.status).toBe(400);
    expect(oversizedCountRes.body.error).toMatch(/supports up to 50/i);

    // Oversized total payload / note text (> 400 chars per note)
    const longTextBoard = await createBoardWithNotes(owner.token, 'Long Note', [
      { id: 'n1', text: 'a'.repeat(401) },
      { id: 'n2', text: 'Normal note' }
    ]);
    const longTextRes = await request(app)
      .post(`/api/boards/${longTextBoard.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(longTextRes.status).toBe(400);
    expect(longTextRes.body.error).toMatch(/exceeds maximum/i);

    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  test('5. Rejects unknown IDs, deduplicates IDs cleanly, and accounts for every valid note once', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const board = await createBoardWithNotes(owner.token, 'Validation Board', [
      { id: 'n1', text: 'Auth login' },
      { id: 'n2', text: 'Auth 2FA' },
      { id: 'n3', text: 'Dashboard layout' },
      { id: 'n4', text: 'Dashboard charts' },
      { id: 'n5', text: 'Buy coffee' }
    ]);

    // Unknown note ID inside groups -> reject safely with 502 (do NOT silently filter)
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        groups: [
          {
            name: 'Auth',
            description: 'Security',
            noteIds: ['n1', 'n-fake-999']
          }
        ],
        ungroupedNoteIds: ['n2', 'n3', 'n4', 'n5']
      })
    });
    const unknownGroupIdRes = await request(app)
      .post(`/api/boards/${board.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(unknownGroupIdRes.status).toBe(502);
    expect(unknownGroupIdRes.body.error).toMatch(/unknown sticky-note id/i);

    // Unknown note ID inside ungroupedNoteIds -> reject safely with 502
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        groups: [
          {
            name: 'Auth',
            description: 'Security',
            noteIds: ['n1', 'n2']
          }
        ],
        ungroupedNoteIds: ['n3', 'n-ghost']
      })
    });
    const unknownUngroupedRes = await request(app)
      .post(`/api/boards/${board.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(unknownUngroupedRes.status).toBe(502);
    expect(unknownUngroupedRes.body.error).toMatch(/unknown sticky-note id/i);

    // Duplicate IDs within same group, across different groups, in ungrouped, plus omitted valid note (n5)
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        groups: [
          {
            name: 'Auth',
            description: 'Auth notes',
            noteIds: ['n1', 'n1', 'n2']
          },
          {
            name: 'Dashboard',
            description: 'Dashboard notes',
            noteIds: ['n2', 'n3', 'n4'] // n2 duplicated across groups -> kept only in Auth
          }
        ],
        ungroupedNoteIds: ['n1'] // n1 already grouped, n5 omitted by model -> must appear in ungroupedNoteIds
      })
    });

    const dedupRes = await request(app)
      .post(`/api/boards/${board.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(dedupRes.status).toBe(200);
    expect(dedupRes.body.groups).toEqual([
      {
        id: 'group-1',
        name: 'Auth',
        description: 'Auth notes',
        noteIds: ['n1', 'n2']
      },
      {
        id: 'group-2',
        name: 'Dashboard',
        description: 'Dashboard notes',
        noteIds: ['n3', 'n4']
      }
    ]);
    expect(dedupRes.body.ungroupedNoteIds).toEqual(['n5']);

    // Verify every valid board note appears exactly once across groups + ungrouped
    const allReturnedIds = [
      ...dedupRes.body.groups.flatMap((g) => g.noteIds),
      ...dedupRes.body.ungroupedNoteIds
    ];
    expect(allReturnedIds).toHaveLength(5);
    expect(new Set(allReturnedIds)).toEqual(new Set(['n1', 'n2', 'n3', 'n4', 'n5']));
  });

  test('6. Handles Gemini timeouts (504), quota errors (429), invalid responses (502), and missing API key (503)', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const board = await createBoardWithNotes(owner.token, 'Errors Board', [
      { id: 'n1', text: 'Note 1' },
      { id: 'n2', text: 'Note 2' }
    ]);

    // Timeout -> 504
    const timeoutErr = new Error('The operation was aborted');
    timeoutErr.name = 'AbortError';
    mockGenerateContent.mockRejectedValueOnce(timeoutErr);
    const timeoutRes = await request(app)
      .post(`/api/boards/${board.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(timeoutRes.status).toBe(504);

    // Quota exhaustion -> 429 friendly message
    const quotaErr = new Error('RESOURCE_EXHAUSTED');
    quotaErr.status = 429;
    mockGenerateContent.mockRejectedValueOnce(quotaErr);
    const quotaRes = await request(app)
      .post(`/api/boards/${board.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(quotaRes.status).toBe(429);
    expect(quotaRes.body.error).toBe('AI is busy. Please try again later.');

    // Invalid JSON -> 502
    mockGenerateContent.mockResolvedValueOnce({ text: '{bad json' });
    const badJsonRes = await request(app)
      .post(`/api/boards/${board.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(badJsonRes.status).toBe(502);

    // Unexpected structure -> 502
    mockGenerateContent.mockResolvedValueOnce({ text: JSON.stringify({ groups: 'bad' }) });
    const badShapeRes = await request(app)
      .post(`/api/boards/${board.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(badShapeRes.status).toBe(502);

    // Missing API key -> 503
    delete process.env.GEMINI_API_KEY;
    const noKeyRes = await request(app)
      .post(`/api/boards/${board.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(noKeyRes.status).toBe(503);
  });

  test('7. Shares per-user and app-wide rate limits with V3.1 AI Summary', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const board = await createBoardWithNotes(owner.token, 'Rate Limit Board', [
      { id: 'n1', text: 'Note 1' },
      { id: 'n2', text: 'Note 2' }
    ]);

    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        summary: 'Ok',
        keyIdeas: [],
        completedTasks: [],
        pendingTasks: [],
        suggestedNextSteps: [],
        groups: [{ name: 'General', description: 'Notes', noteIds: ['n1', 'n2'] }],
        ungroupedNoteIds: []
      })
    });

    // Consume 6 requests via V3.1 summary, then 4 via V3.2 grouping = 10 per-user cap
    for (let i = 0; i < 6; i++) {
      const summaryRes = await request(app)
        .post(`/api/boards/${board.id}/ai/summary`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(summaryRes.status).toBe(200);
    }

    for (let i = 0; i < 4; i++) {
      const groupRes = await request(app)
        .post(`/api/boards/${board.id}/ai/group-sticky-notes`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(groupRes.status).toBe(200);
    }

    // 11th request hits shared per-user limit
    const blockedRes = await request(app)
      .post(`/api/boards/${board.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.body.error).toBe('AI is busy. Please try again later.');
  });

  test('8. Reads live active Socket.io room state when available before DB debounce flushes', async () => {
    const owner = await registerUser('Owner', 'owner@test.com');
    const board = await createBoardWithNotes(owner.token, 'Live Board', []);

    // Simulate active in-memory boardStore holding unsaved live sticky notes
    app.set('boardStore', {
      boards: new Map([
        [
          board.id,
          {
            state: {
              shapes: [],
              notes: [
                { id: 'live-1', text: 'Auth check' },
                { id: 'live-2', text: 'Auth token' }
              ]
            }
          }
        ]
      ])
    });

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        groups: [{ name: 'Auth', description: 'Live notes', noteIds: ['live-1', 'live-2'] }],
        ungroupedNoteIds: []
      })
    });

    const res = await request(app)
      .post(`/api/boards/${board.id}/ai/group-sticky-notes`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(res.status).toBe(200);
    expect(res.body.groups[0].noteIds).toEqual(['live-1', 'live-2']);
  });
});
