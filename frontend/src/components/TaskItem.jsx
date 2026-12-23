import React, { useState } from 'react';
import StatusBadge from './StatusBadge';

export default function TaskItem({ task, onUpdate, onDelete, readOnly = false }) {
  const [isEditing, setIsEditing] = useState(false);
  const [editedTitle, setEditedTitle] = useState(task.title);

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
    <div className={`task-item task-status-${task.status.toLowerCase().replace('_', '-')}`} data-testid={`task-item-${task.id}`}>
      <div className="task-header">
        <div className="task-badges">
          <StatusBadge type="priority" value={task.priority} />
          <StatusBadge type="status" value={task.status} />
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
    </div>
  );
}
