import React, { useState } from 'react';
import StatusBadge from './StatusBadge';
import { isTaskOverdue } from '../hooks/useTasks';

const COLUMNS = [
  { key: 'TODO', title: 'To Do', accent: 'kanban-col-todo' },
  { key: 'IN_PROGRESS', title: 'In Progress', accent: 'kanban-col-progress' },
  { key: 'DONE', title: 'Done', accent: 'kanban-col-done' }
];

export default function KanbanBoardModal({
  isOpen,
  onClose,
  tasks = [],
  members = [],
  onUpdateTask,
  onAddTask,
  onDeleteTask,
  readOnly = false
}) {
  const [draggedTaskId, setDraggedTaskId] = useState(null);
  const [quickTitleByCol, setQuickTitleByCol] = useState({});

  if (!isOpen) return null;

  const handleDropOnColumn = (targetStatus) => {
    if (readOnly || !draggedTaskId) return;
    const task = tasks.find((t) => t.id === draggedTaskId);
    setDraggedTaskId(null);
    if (task && task.status !== targetStatus) {
      onUpdateTask(task.id, { status: targetStatus });
    }
  };

  const handleQuickAdd = async (e, status) => {
    e.preventDefault();
    const title = (quickTitleByCol[status] || '').trim();
    if (readOnly || !title || !onAddTask) return;
    await onAddTask({ title, status, priority: 'MEDIUM' });
    setQuickTitleByCol((prev) => ({ ...prev, [status]: '' }));
  };

  const doneCount = tasks.filter((t) => t.status === 'DONE').length;
  const overdueCount = tasks.filter((t) => isTaskOverdue(t)).length;
  const completionPct = tasks.length === 0 ? 0 : Math.round((doneCount / tasks.length) * 100);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Kanban Task Board"
      data-testid="kanban-board-modal"
      onClick={onClose}
    >
      <div className="kanban-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ai-summary-header">
          <div>
            <h2>🗂️ Kanban Task View</h2>
            <p className="kanban-summary-line">
              {doneCount} of {tasks.length} done ({completionPct}%) • {overdueCount} overdue
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close Kanban view"
          >
            ✕
          </button>
        </div>

        <div className="kanban-columns-grid">
          {COLUMNS.map((col) => {
            const colTasks = tasks.filter((t) => t.status === col.key);
            return (
              <section
                key={col.key}
                className={`kanban-column ${col.accent}`}
                data-testid={`kanban-col-${col.key}`}
                onDragOver={(e) => !readOnly && e.preventDefault()}
                onDrop={() => handleDropOnColumn(col.key)}
              >
                <div className="kanban-column-header">
                  <h3>{col.title}</h3>
                  <span className="section-count-badge">{colTasks.length}</span>
                </div>

                {!readOnly && (
                  <form
                    onSubmit={(e) => handleQuickAdd(e, col.key)}
                    className="kanban-quick-add"
                  >
                    <input
                      type="text"
                      placeholder={`Add to ${col.title}...`}
                      value={quickTitleByCol[col.key] || ''}
                      onChange={(e) =>
                        setQuickTitleByCol((prev) => ({
                          ...prev,
                          [col.key]: e.target.value
                        }))
                      }
                    />
                    <button type="submit">+</button>
                  </form>
                )}

                <div className="kanban-cards-list">
                  {colTasks.length === 0 ? (
                    <p className="kanban-empty-col">No tasks in {col.title}</p>
                  ) : (
                    colTasks.map((task) => {
                      const overdue = isTaskOverdue(task);
                      const dueStr = task.dueDate
                        ? new Date(task.dueDate).toISOString().slice(0, 10)
                        : '';
                      return (
                        <article
                          key={task.id}
                          className={`kanban-card ${overdue ? 'kanban-card-overdue' : ''}`}
                          draggable={!readOnly}
                          onDragStart={() => setDraggedTaskId(task.id)}
                          onDragEnd={() => setDraggedTaskId(null)}
                          data-testid={`kanban-card-${task.id}`}
                        >
                          <div className="kanban-card-top">
                            <StatusBadge type="priority" value={task.priority} />
                            {overdue && <span className="overdue-pill">Overdue</span>}
                            {!readOnly && onDeleteTask && (
                              <button
                                type="button"
                                className="task-delete-btn"
                                onClick={() => onDeleteTask(task.id)}
                                aria-label={`Delete task ${task.title}`}
                              >
                                ✕
                              </button>
                            )}
                          </div>

                          <p className="kanban-card-title">{task.title}</p>

                          <div className="kanban-card-meta">
                            {dueStr && (
                              <span className={`due-chip ${overdue ? 'overdue' : ''}`}>
                                📅 {dueStr}
                              </span>
                            )}
                            {task.assignee && (
                              <span className="assignee-chip">
                                👤 {task.assignee.name}
                              </span>
                            )}
                          </div>

                          {!readOnly && (
                            <div className="kanban-card-actions">
                              <select
                                aria-label={`Move task ${task.title} status`}
                                className="task-select"
                                value={task.status}
                                onChange={(e) =>
                                  onUpdateTask(task.id, { status: e.target.value })
                                }
                              >
                                <option value="TODO">To Do</option>
                                <option value="IN_PROGRESS">In Progress</option>
                                <option value="DONE">Done</option>
                              </select>
                              <select
                                aria-label={`Assign task ${task.title}`}
                                className="task-select"
                                value={task.assigneeId || ''}
                                onChange={(e) =>
                                  onUpdateTask(task.id, {
                                    assigneeId: e.target.value ? Number(e.target.value) : null
                                  })
                                }
                              >
                                <option value="">Unassigned</option>
                                {members.map((m) => (
                                  <option key={m.userId || m.user?.id} value={m.userId || m.user?.id}>
                                    {m.user?.name || m.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
