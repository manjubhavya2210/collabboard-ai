import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useTasks } from '../useTasks';

describe('useTasks Socket.io synchronization', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('applies task:created, task:updated, and task:deleted socket events to task list', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => [{ id: 1, boardId: 5, title: 'Initial', status: 'TODO', priority: 'LOW' }]
    })));

    const listeners = {};
    const mockSocket = {
      on: vi.fn((event, cb) => {
        listeners[event] = cb;
      }),
      off: vi.fn((event) => {
        delete listeners[event];
      })
    };

    const { result } = renderHook(() => useTasks(5, mockSocket));

    await waitFor(() => {
      expect(result.current.tasks).toHaveLength(1);
    });

    // task:created
    act(() => {
      listeners['task:created']({
        boardId: 5,
        task: { id: 2, boardId: 5, title: 'Remote Task', status: 'TODO', priority: 'HIGH' }
      });
    });
    expect(result.current.tasks).toHaveLength(2);
    expect(result.current.tasks[0].title).toBe('Remote Task');

    // task:updated
    act(() => {
      listeners['task:updated']({
        boardId: 5,
        task: { id: 2, boardId: 5, title: 'Remote Task', status: 'DONE', priority: 'HIGH' }
      });
    });
    expect(result.current.tasks.find((t) => t.id === 2).status).toBe('DONE');

    // task:deleted
    act(() => {
      listeners['task:deleted']({ boardId: 5, taskId: 1 });
    });
    expect(result.current.tasks).toHaveLength(1);
    expect(result.current.tasks[0].id).toBe(2);
  });
});
