import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AIDiagramModal from '../AIDiagramModal';
import Whiteboard from '../../pages/Whiteboard';
import { AuthProvider } from '../../context/AuthContext';
import { setAuthToken, clearAuthToken } from '../../utils/api';

const listeners = {};
const mockSocket = {
  connected: true,
  on: vi.fn((ev, cb) => {
    listeners[ev] = cb;
  }),
  off: vi.fn((ev) => {
    delete listeners[ev];
  }),
  emit: vi.fn((ev, _payload, ack) => {
    if (ev === 'board:join' && typeof ack === 'function') {
      ack({
        ok: true,
        state: { shapes: [], notes: [] },
        users: [{ id: 1, name: 'Alice', role: 'OWNER' }]
      });
    }
  }),
  disconnect: vi.fn()
};

vi.mock('../../utils/socket', async () => {
  const actual = await vi.importActual('../../utils/socket');
  return {
    ...actual,
    createBoardSocket: vi.fn(() => mockSocket)
  };
});

const SAMPLE_DIAGRAM_RESPONSE = {
  title: 'Login Architecture',
  style: 'architecture',
  layout: 'horizontal',
  nodeCount: 2,
  edgeCount: 1,
  shapes: [
    {
      id: 'diag-1-n-1',
      type: 'rectangle',
      x: 80,
      y: 80,
      width: 176,
      height: 74,
      color: '#2563eb',
      fillColor: '#eff6ff',
      strokeWidth: 2,
      label: 'Client App'
    },
    {
      id: 'diag-1-n-2',
      type: 'ellipse',
      cx: 424,
      cy: 117,
      rx: 88,
      ry: 37,
      color: '#0f766e',
      fillColor: '#f0fdfa',
      strokeWidth: 2,
      label: 'Auth DB <script>bad</script>'
    },
    {
      id: 'diag-1-e-1',
      type: 'line',
      x1: 256,
      y1: 117,
      x2: 336,
      y2: 117,
      color: '#475569',
      strokeWidth: 2,
      arrowhead: true,
      label: 'Verify'
    }
  ]
};

describe('AIDiagramModal & Whiteboard V3.4 Diagram Integration', () => {
  beforeEach(() => {
    clearAuthToken();
    setAuthToken('jwt-token');
    localStorage.clear();
    Object.keys(listeners).forEach((k) => delete listeners[k]);
    vi.restoreAllMocks();
    mockSocket.on.mockClear();
    mockSocket.off.mockClear();
    mockSocket.emit.mockClear();
    mockSocket.disconnect.mockClear();

    global.ResizeObserver = class {
      observe() {}
      disconnect() {}
    };
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
      clearRect: vi.fn(),
      scale: vi.fn(),
      translate: vi.fn(),
      resetTransform: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      closePath: vi.fn(),
      strokeRect: vi.fn(),
      fillRect: vi.fn(),
      ellipse: vi.fn(),
      fillText: vi.fn(),
      measureText: vi.fn(() => ({ width: 40 }))
    }));
  });

  it('previews diagram without changing board, inserts once via Socket.io, and reverts all shapes with one Undo', async () => {
    let resolveGenerate;
    const generatePromise = new Promise((resolve) => {
      resolveGenerate = resolve;
    });

    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/auth/me') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ user: { id: 1, name: 'Alice', email: 'alice@test.com' } })
        };
      }
      if (url === '/api/boards/30') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 30, name: 'Diagram Board', role: 'OWNER', data: '{}' })
        };
      }
      if (url === '/api/boards/30/tasks') {
        return { ok: true, status: 200, json: async () => [] };
      }
      if (url === '/api/boards/30/ai/generate-diagram') {
        return generatePromise;
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    vi.stubGlobal('fetch', fetchMock);

    render(
      <React.StrictMode>
        <AuthProvider>
          <Whiteboard boardId={30} onBackToBoards={vi.fn()} />
        </AuthProvider>
      </React.StrictMode>
    );

    await waitFor(() => {
      expect(screen.getByTestId('whiteboard-page')).toBeInTheDocument();
    });

    act(() => {
      listeners.connect();
    });

    // Open Diagram modal from AI Assistant header menu
    fireEvent.click(screen.getByRole('button', { name: /ai assistant/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /ai diagram generation/i }));
    expect(screen.getByTestId('ai-diagram-modal')).toBeInTheDocument();
    expect(screen.getByTestId('ai-diagram-privacy-notice')).toHaveTextContent(
      /sent to google gemini.*improve google's products.*private or sensitive information/i
    );

    // Fill prompt & submit
    fireEvent.change(screen.getByLabelText(/describe the diagram/i), {
      target: { value: 'Client to Auth DB' }
    });
    fireEvent.change(screen.getByLabelText(/diagram style/i), { target: { value: 'architecture' } });
    fireEvent.change(screen.getByLabelText(/diagram layout/i), { target: { value: 'horizontal' } });

    fireEvent.click(screen.getByRole('button', { name: /generate diagram/i }));
    expect(screen.getByTestId('ai-diagram-loading')).toBeInTheDocument();

    await act(async () => {
      resolveGenerate({
        ok: true,
        status: 200,
        json: async () => SAMPLE_DIAGRAM_RESPONSE
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('ai-diagram-preview')).toBeInTheDocument();
    });

    expect(screen.getByText('Login Architecture')).toBeInTheDocument();
    expect(screen.getByText('Auth DB <script>bad</script>')).toBeInTheDocument();
    expect(screen.getByTestId('ai-diagram-preview-canvas')).toBeInTheDocument();

    // Preview generation must NOT emit shape:add or call PUT /api/boards/30
    expect(mockSocket.emit.mock.calls.filter(([ev]) => ev === 'shape:add')).toHaveLength(0);

    // Insert diagram onto board -> emits shape:add for all 3 shapes and prevents duplicate clicks
    const insertBtn = screen.getByRole('button', { name: /insert onto board/i });
    fireEvent.click(insertBtn);

    expect(screen.getByTestId('ai-diagram-inserted-msg')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /✓ inserted onto board/i })).toBeDisabled();

    // Clicking disabled insert button does NOT emit duplicate shape:add operations
    fireEvent.click(screen.getByRole('button', { name: /✓ inserted onto board/i }));
    const addShapeCalls = mockSocket.emit.mock.calls.filter(([ev]) => ev === 'shape:add');
    expect(addShapeCalls).toHaveLength(3);

    // Close modal and press Ctrl+Z -> removes all 3 diagram shapes cleanly in one Undo
    fireEvent.click(screen.getByRole('button', { name: /close ai diagram generation/i }));
    expect(screen.queryByTestId('ai-diagram-modal')).not.toBeInTheDocument();

    mockSocket.emit.mockClear();
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(mockSocket.emit.mock.calls.filter(([ev]) => ev === 'shape:remove')).toHaveLength(3);
    expect(screen.getByRole('button', { name: /^undo$/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^redo$/i })).not.toBeDisabled();

    // Press Ctrl+Y -> restores all 3 diagram shapes in one Redo without duplicates
    mockSocket.emit.mockClear();
    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    expect(mockSocket.emit.mock.calls.filter(([ev]) => ev === 'shape:add')).toHaveLength(3);

    // Toolbar Undo button -> removes all 3 diagram shapes cleanly
    mockSocket.emit.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /^undo$/i }));
    expect(mockSocket.emit.mock.calls.filter(([ev]) => ev === 'shape:remove')).toHaveLength(3);

    // Toolbar Redo button -> restores all 3 diagram shapes cleanly
    mockSocket.emit.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /^redo$/i }));
    expect(mockSocket.emit.mock.calls.filter(([ev]) => ev === 'shape:add')).toHaveLength(3);
  });

  it('allows VIEWER to generate & regenerate preview while disabling insertion', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => SAMPLE_DIAGRAM_RESPONSE
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ...SAMPLE_DIAGRAM_RESPONSE, title: 'Updated Flow' })
      });

    vi.stubGlobal('fetch', fetchMock);
    const onInsertShapes = vi.fn();

    render(
      <AIDiagramModal
        boardId={30}
        readOnly={true}
        onInsertShapes={onInsertShapes}
        isOpen={true}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByTestId('ai-diagram-readonly-note')).toHaveTextContent(
      /view-only access.*only owners and editors can insert/i
    );

    fireEvent.change(screen.getByLabelText(/describe the diagram/i), {
      target: { value: 'API gateway flow' }
    });
    fireEvent.click(screen.getByRole('button', { name: /generate diagram/i }));

    await waitFor(() => {
      expect(screen.getByTestId('ai-diagram-preview')).toBeInTheDocument();
    });

    const insertBtn = screen.getByRole('button', { name: /insert onto board/i });
    expect(insertBtn).toBeDisabled();
    fireEvent.click(insertBtn);
    expect(onInsertShapes).not.toHaveBeenCalled();

    // Edit prompt & regenerate
    fireEvent.change(screen.getByLabelText(/describe the diagram/i), {
      target: { value: 'Updated API gateway flow' }
    });
    fireEvent.click(screen.getByRole('button', { name: /regenerate diagram/i }));

    await waitFor(() => {
      expect(screen.getByText('Updated Flow')).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('validates prompt locally and renders AI errors cleanly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 429,
        json: async () => ({ error: 'AI is busy. Please try again later.' })
      }))
    );

    render(
      <AIDiagramModal
        boardId={30}
        onInsertShapes={vi.fn()}
        isOpen={true}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /generate diagram/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 3 characters/i);

    fireEvent.change(screen.getByLabelText(/describe the diagram/i), {
      target: { value: 'Service topology diagram' }
    });
    fireEvent.click(screen.getByRole('button', { name: /generate diagram/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/ai is busy\. please try again later/i);
    });
  });
});
