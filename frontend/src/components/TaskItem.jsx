import React, { useState } from 'react';
import StatusBadge from './StatusBadge';
import { isTaskOverdue } from '../hooks/useTasks';

export default function TaskItem({ task, members = [], onUpdate, onDelete, readOnly = false }) {
  const [isEditing, setIsEditing] = useState(false);
  const [editedTitle, setEditedTitle] = useState(task.title);

  const overdue = isTaskOverdue(task);
  const dueDateValue = task.dueDate
    ? new Date(task.dueDate).toISOString().slice(0, 10)
    : '';

  const handleTitleSubmit = () => {
    if (editedTitle.trim() && editedTitle !== task.title) {
      onUpdate(task.id, { title: editedTitle.trim() });
    } else {
      setEditedTitle(task.title);
    }
    setIsEditing(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      handleTitleSubmit();
    } else if (e.key === 'Escape') {
      setEditedTitle(task.title);
      setIsEditing(false);
    }
  };

  return (
    <div
      className={`task-item task-status-${task.status.toLowerCase().replace('_', '-')} ${overdue ? 'task-overdue' : ''}`}
      data-testid={`task-item-${task.id}`}
    >
      <div className="task-header">
        <div className="task-badges">
          <StatusBadge type="priority" value={task.priority} />
          <StatusBadge type="status" value={task.status} />
          {overdue && (
            <span className="overdue-pill" data-testid={`task-overdue-${task.id}`}>
              Overdue
            </span>
          )}
        </div>
        {!readOnly && (
          <button
            className="task-delete-btn"
            onClick={() => onDelete(task.id)}
            title="Delete task"
            aria-label="Delete task"
          >
            ✕
          </button>
        )}
      </div>

      <div className="task-body">
        {isEditing && !readOnly ? (
          <input
            type="text"
            className="task-title-input"
            value={editedTitle}
            onChange={(e) => setEditedTitle(e.target.value)}
            onBlur={handleTitleSubmit}
            onKeyDown={handleKeyDown}
            autoFocus
          />
        ) : (
          <p
            className="task-title"
            onClick={() => !readOnly && setIsEditing(true)}
            title={readOnly ? task.title : 'Click to edit title'}
          >
            {task.title}
          </p>
        )}
      </div>

      <div className="task-controls">
        <label className="task-control-label">
          Status:
          <select
            className="task-select"
            value={task.status}
            onChange={(e) => onUpdate(task.id, { status: e.target.value })}
            disabled={readOnly}
            aria-label="Change status"
          >
            <option value="TODO">To Do</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="DONE">Done</option>
          </select>
        </label>

        <label className="task-control-label">
          Priority:
          <select
            className="task-select"
            value={task.priority}
            onChange={(e) => onUpdate(task.id, { priority: e.target.value })}
            disabled={readOnly}
            aria-label="Change priority"
          >
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
          </select>
        </label>
      </div>

      {(members.length > 0 || dueDateValue || !readOnly) && (
        <div className="task-controls task-meta-controls">
          <label className="task-control-label">
            Assignee:
            {readOnly ? (
              <span className="task-readonly-meta">
                {task.assignee?.name || 'Unassigned'}
              </span>
            ) : (
              <select
                className="task-select"
                value={task.assigneeId || ''}
                onChange={(e) =>
                  onUpdate(task.id, {
                    assigneeId: e.target.value ? Number(e.target.value) : null
                  })
                }
                aria-label="Change assignee"
              >
                <option value="">Unassigned</option>
                {members.map((m) => {
                  const uid = m.userId || m.user?.id;
                  const uname = m.user?.name || m.name || `User #${uid}`;
                  return (
                    <option key={uid} value={uid}>
                      {uname}
                    </option>
                  );
                })}
              </select>
            )}
          </label>

          <label className="task-control-label">
            Due Date:
            {readOnly ? (
              <span className="task-readonly-meta">
                {dueDateValue || 'No due date'}
              </span>
            ) : (
              <input
                type="date"
                className="task-date-input"
                value={dueDateValue}
                onChange={(e) =>
                  onUpdate(task.id, {
                    dueDate: e.target.value ? `${e.target.value}T23:59:59.000Z` : null
                  })
                }
                aria-label="Change due date"
              />
            )}
          </label>
        </div>
      )}
    </div>
  );
}
