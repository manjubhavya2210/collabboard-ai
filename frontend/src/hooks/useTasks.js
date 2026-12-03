import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../utils/api';

export function useTasks(boardId) {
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

  const addTask = useCallback(async ({ title, priority = 'MEDIUM', status = 'TODO' }) => {
    if (!boardId || !title.trim()) return;
    setError(null);
    try {
      const res = await apiFetch(`/api/boards/${boardId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({ title, priority, status })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to create task');
      }
      const newTask = await res.json();
      setTasks((prev) => [newTask, ...prev]);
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
