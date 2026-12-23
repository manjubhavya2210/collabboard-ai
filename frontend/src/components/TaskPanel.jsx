import React, { useState, useMemo } from 'react';
import TaskItem from './TaskItem';
import ActivityPanel from './ActivityPanel';
import { isTaskOverdue } from '../hooks/useTasks';

const PRIORITY_WEIGHT = { HIGH: 3, MEDIUM: 2, LOW: 1 };

export default function TaskPanel({
  boardId,
  socket = null,
  members = [],
  tasks = [],
  loading = false,
  error = null,
  filter = 'ALL',
  setFilter,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onOpenKanban,
  isOpen = true,
  onClose,
  readOnly = false
}) {
  const [sidebarTab, setSidebarTab] = useState('tasks'); // 'tasks' | 'activity'
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState('MEDIUM');
  const [newAssigneeId, setNewAssigneeId] = useState('');
  const [newDueDate, setNewDueDate] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [assigneeFilter, setAssigneeFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'dueDate' | 'priority'

  const filteredAndSortedTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = tasks.filter((t) => {
      if (filter !== 'ALL' && t.status !== filter) return false;
      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
      if (assigneeFilter === 'UNASSIGNED' && t.assigneeId) return false;
      if (
        assigneeFilter !== 'ALL' &&
        assigneeFilter !== 'UNASSIGNED' &&
        Number(t.assigneeId) !== Number(assigneeFilter)
      ) {
        return false;
      }
      if (q && !String(t.title || '').toLowerCase().includes(q)) return false;
      return true;
    });

    if (sortBy === 'priority') {
      return [...list].sort(
        (a, b) => (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0)
      );
    }

    if (sortBy === 'dueDate') {
      return [...list].sort((a, b) => {
        if (!a.dueDate && !b.dueDate) return 0;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      });
    }

    return list;
  }, [tasks, filter, priorityFilter, assigneeFilter, searchQuery, sortBy]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (readOnly || !newTitle.trim()) return;
    const payload = {
      title: newTitle.trim(),
      priority: newPriority,
      status: 'TODO'
    };
    if (newAssigneeId) payload.assigneeId = Number(newAssigneeId);
    if (newDueDate) payload.dueDate = `${newDueDate}T23:59:59.000Z`;

    onAddTask(payload);
    setNewTitle('');
    setNewAssigneeId('');
    setNewDueDate('');
  };

  const counts = {
    ALL: tasks.length,
    TODO: tasks.filter((t) => t.status === 'TODO').length,
    IN_PROGRESS: tasks.filter((t) => t.status === 'IN_PROGRESS').length,
    DONE: tasks.filter((t) => t.status === 'DONE').length
  };
  const overdueCount = tasks.filter((t) => isTaskOverdue(t)).length;
  const pendingCount = counts.TODO + counts.IN_PROGRESS;
  const completionPct = tasks.length === 0 ? 0 : Math.round((counts.DONE / tasks.length) * 100);

  return (
    <aside className="task-panel" data-testid="task-panel">
      <div className="task-panel-header">
        <div className="panel-title-row">
          <div className="sidebar-mode-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === 'tasks'}
              className={`sidebar-tab-btn ${sidebarTab === 'tasks' ? 'active' : ''}`}
              onClick={() => setSidebarTab('tasks')}
            >
              Tasks ({tasks.length})
            </button>
            {boardId && (
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === 'activity'}
                className={`sidebar-tab-btn ${sidebarTab === 'activity' ? 'active' : ''}`}
                onClick={() => setSidebarTab('activity')}
                data-testid="activity-tab-btn"
              >
                Activity
              </button>
            )}
          </div>

          <div className="panel-header-actions">
            {sidebarTab === 'tasks' && onOpenKanban && (
              <button
                type="button"
                className="kanban-open-btn"
                onClick={onOpenKanban}
                title="Open Kanban Task View"
              >
                Kanban
              </button>
            )}
            {onClose && (
              <button className="panel-close-btn" onClick={onClose} aria-label="Close task panel">
                ✕
              </button>
            )}
          </div>
        </div>

        {sidebarTab === 'tasks' && (
          <>
            {/* Completion Progress Summary */}
            <div className="task-progress-summary" data-testid="task-progress-summary">
              <div className="task-progress-labels">
                <span>
                  {counts.DONE} done • {pendingCount} pending
                  {overdueCount > 0 ? ` • ${overdueCount} overdue` : ''}
                </span>
                <strong>{completionPct}%</strong>
              </div>
              <div className="task-progress-track">
                <div className="task-progress-fill" style={{ width: `${completionPct}%` }} />
              </div>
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

            {/* Search & Advanced Filters */}
            <div className="task-advanced-filters">
              <input
                type="search"
                className="task-search-input"
                placeholder="Search tasks..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search tasks"
              />
              <div className="task-filter-selects">
                <select
                  className="task-mini-select"
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                  aria-label="Filter by priority"
                >
                  <option value="ALL">All Priorities</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>
                <select
                  className="task-mini-select"
                  value={assigneeFilter}
                  onChange={(e) => setAssigneeFilter(e.target.value)}
                  aria-label="Filter by assignee"
                >
                  <option value="ALL">All Members</option>
                  <option value="UNASSIGNED">Unassigned</option>
                  {members.map((m) => {
                    const uid = m.userId || m.user?.id;
                    const uname = m.user?.name || m.name;
                    return (
                      <option key={uid} value={String(uid)}>
                        {uname}
                      </option>
                    );
                  })}
                </select>
                <select
                  className="task-mini-select"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  aria-label="Sort tasks"
                >
                  <option value="newest">Newest</option>
                  <option value="dueDate">Due Date</option>
                  <option value="priority">Priority</option>
                </select>
              </div>
            </div>
          </>
        )}
      </div>

      {sidebarTab === 'activity' && boardId ? (
        <ActivityPanel boardId={boardId} socket={socket} />
      ) : (
        <>
          {/* Add Task Form (hidden for read-only VIEWERs) */}
          {!readOnly && (
            <form onSubmit={handleSubmit} className="task-add-form">
              <input
                type="text"
                className="task-add-input"
                placeholder="New task title..."
                title="Tip: use @name to mention a collaborator"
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
                <input
                  type="date"
                  className="task-date-input"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  aria-label="New task due date"
                  title="Due date"
                />
              </div>
              <div className="task-add-controls">
                <select
                  className="task-priority-select"
                  value={newAssigneeId}
                  onChange={(e) => setNewAssigneeId(e.target.value)}
                  aria-label="New task assignee"
                >
                  <option value="">Unassigned</option>
                  {members.map((m) => {
                    const uid = m.userId || m.user?.id;
                    const uname = m.user?.name || m.name;
                    return (
                      <option key={uid} value={uid}>
                        Assign: {uname}
                      </option>
                    );
                  })}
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
            ) : filteredAndSortedTasks.length === 0 ? (
              <p className="task-empty-text">No tasks found.</p>
            ) : (
              filteredAndSortedTasks.map((task) => (
                <TaskItem
                  key={task.id}
                  task={task}
                  members={members}
                  onUpdate={onUpdateTask}
                  onDelete={onDeleteTask}
                  readOnly={readOnly}
                />
              ))
            )}
          </div>
        </>
      )}
    </aside>
  );
}
