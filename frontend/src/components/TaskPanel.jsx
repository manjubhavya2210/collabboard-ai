import React, { useState } from 'react';
import TaskItem from './TaskItem';

export default function TaskPanel({
  tasks = [],
  loading = false,
  error = null,
  filter = 'ALL',
  setFilter,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  isOpen = true,
  onClose,
  readOnly = false
}) {
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState('MEDIUM');

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (readOnly || !newTitle.trim()) return;
    onAddTask({
      title: newTitle.trim(),
      priority: newPriority,
      status: 'TODO'
    });
    setNewTitle('');
  };

  const filteredTasks = tasks.filter((t) => {
    if (filter === 'ALL') return true;
    return t.status === filter;
  });

  const counts = {
    ALL: tasks.length,
    TODO: tasks.filter((t) => t.status === 'TODO').length,
    IN_PROGRESS: tasks.filter((t) => t.status === 'IN_PROGRESS').length,
    DONE: tasks.filter((t) => t.status === 'DONE').length
  };

  return (
    <aside className="task-panel" data-testid="task-panel">
      <div className="task-panel-header">
        <div className="panel-title-row">
          <h3>Board Tasks</h3>
          {onClose && (
            <button className="panel-close-btn" onClick={onClose} aria-label="Close task panel">
              ✕
            </button>
          )}
        </div>

        {/* Filter Tabs */}
        <div className="task-filters">
          {['ALL', 'TODO', 'IN_PROGRESS', 'DONE'].map((statusKey) => (
            <button
              key={statusKey}
              className={`filter-btn ${filter === statusKey ? 'active' : ''}`}
              onClick={() => setFilter(statusKey)}
            >
              {statusKey === 'IN_PROGRESS' ? 'IN PROG' : statusKey}
              <span className="filter-count">{counts[statusKey] || 0}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Add Task Form (hidden for read-only VIEWERs) */}
      {!readOnly && (
        <form onSubmit={handleSubmit} className="task-add-form">
          <input
            type="text"
            className="task-add-input"
            placeholder="New task title..."
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
          />
          <div className="task-add-controls">
            <select
              className="task-priority-select"
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value)}
              aria-label="New task priority"
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
            </select>
            <button type="submit" className="task-add-btn">
              Add
            </button>
          </div>
        </form>
      )}

      {/* Task List */}
      <div className="task-list-container">
        {error && <div className="task-error-msg">{error}</div>}
        {loading ? (
          <p className="task-empty-text">Loading tasks...</p>
        ) : filteredTasks.length === 0 ? (
          <p className="task-empty-text">No tasks found.</p>
        ) : (
          filteredTasks.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              onUpdate={onUpdateTask}
              onDelete={onDeleteTask}
              readOnly={readOnly}
            />
          ))
        )}
      </div>
    </aside>
  );
}
