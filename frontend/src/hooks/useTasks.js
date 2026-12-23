import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../utils/api';

export function isTaskOverdue(task) {
  if (!task || !task.dueDate || task.status === 'DONE') return false;
  const dueTime = new Date(task.dueDate).getTime();
  if (Number.isNaN(dueTime)) return false;
  // Compare against start of today or exact timestamp so dates earlier than today clearly flag overdue
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  return dueTime < todayStart.getTime();
}

export function useTasks(boardId, socket = null) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('ALL');

  const fetchTasks = useCallback(async () => {
    if (!boardId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/boards/${boardId}/tasks`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to load tasks (${res.status})`);
      }
      const data = await res.json();
      setTasks(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [boardId]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  // Listen for server-generated task sync events
  useEffect(() => {
    if (!socket || !boardId) return;

    const handleTaskCreated = (payload) => {
      if (Number(payload?.boardId) !== Number(boardId) || !payload.task) return;
      setTasks((prev) => {
        if (prev.some((t) => t.id === payload.task.id)) return prev;
        return [payload.task, ...prev];
      });
    };

    const handleTaskUpdated = (payload) => {
      if (Number(payload?.boardId) !== Number(boardId) || !payload.task) return;
      setTasks((prev) =>
        prev.map((t) => (t.id === payload.task.id ? payload.task : t))
      );
    };

    const handleTaskDeleted = (payload) => {
      if (Number(payload?.boardId) !== Number(boardId) || !payload.taskId) return;
      setTasks((prev) => prev.filter((t) => t.id !== payload.taskId));
    };

    socket.on('task:created', handleTaskCreated);
    socket.on('task:updated', handleTaskUpdated);
    socket.on('task:deleted', handleTaskDeleted);

    return () => {
      socket.off('task:created', handleTaskCreated);
      socket.off('task:updated', handleTaskUpdated);
      socket.off('task:deleted', handleTaskDeleted);
    };
  }, [socket, boardId]);

  const addTask = useCallback(async ({
    title,
    priority = 'MEDIUM',
    status = 'TODO',
    assigneeId = undefined,
    dueDate = undefined
  }) => {
    if (!boardId || !title.trim()) return;
    setError(null);
    try {
      const payload = { title, priority, status };
      if (assigneeId !== undefined) payload.assigneeId = assigneeId;
      if (dueDate !== undefined) payload.dueDate = dueDate;

      const res = await apiFetch(`/api/boards/${boardId}/tasks`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to create task');
      }
      const newTask = await res.json();
      setTasks((prev) => (prev.some((t) => t.id === newTask.id) ? prev : [newTask, ...prev]));
      return newTask;
    } catch (err) {
      setError(err.message);
    }
  }, [boardId]);

  const updateTask = useCallback(async (taskId, updates) => {
    if (!boardId || !taskId) return;
    setError(null);
    try {
      const res = await apiFetch(`/api/boards/${boardId}/tasks/${taskId}`, {
        method: 'PUT',
        body: JSON.stringify(updates)
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to update task');
      }
      const updated = await res.json();
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      return updated;
    } catch (err) {
      setError(err.message);
    }
  }, [boardId]);

  const deleteTask = useCallback(async (taskId) => {
    if (!boardId || !taskId) return;
    setError(null);
    try {
      const res = await apiFetch(`/api/boards/${boardId}/tasks/${taskId}`, {
        method: 'DELETE'
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to delete task');
      }
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    } catch (err) {
      setError(err.message);
    }
  }, [boardId]);

  return {
    tasks,
    loading,
    error,
    filter,
    setFilter,
    addTask,
    updateTask,
    deleteTask,
    refreshTasks: fetchTasks
  };
}
