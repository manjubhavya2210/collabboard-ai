import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { apiFetch } from '../utils/api';
import StatusBadge from './StatusBadge';

function normalizeTitleKey(title) {
  return String(title || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function buildBoardIdeaFingerprint(notes = [], shapes = []) {
  const noteParts = (Array.isArray(notes) ? notes : [])
    .filter((n) => n && typeof n.text === 'string' && n.text.trim().length > 0)
    .map((n) => `${String(n.id ?? '')}:${n.text.trim()}`)
    .sort()
    .join('|');
  const shapeCount = Array.isArray(shapes) ? shapes.length : 0;
  return `${shapeCount}::${noteParts}`;
}

export default function AIGenerateTasksModal({
  boardId,
  notes = [],
  shapes = [],
  tasks = [],
  readOnly = false,
  onAddTask,
  isOpen,
  onClose
}) {
  const [suggestedTasks, setSuggestedTasks] = useState(null);
  const [prioritiesByIndex, setPrioritiesByIndex] = useState({});
  const [addingIndices, setAddingIndices] = useState({});
  const [addedTitles, setAddedTitles] = useState({});
  const [generatedFingerprint, setGeneratedFingerprint] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const notesRef = useRef(notes);
  const shapesRef = useRef(shapes);
  notesRef.current = notes;
  shapesRef.current = shapes;

  useEffect(() => {
    setSuggestedTasks(null);
    setPrioritiesByIndex({});
    setAddingIndices({});
    setAddedTitles({});
    setGeneratedFingerprint('');
    setError('');
    setLoading(false);
  }, [boardId]);

  const currentFingerprint = useMemo(
    () => buildBoardIdeaFingerprint(notes, shapes),
    [notes, shapes]
  );

  const isStale = Boolean(
    suggestedTasks !== null &&
    generatedFingerprint !== '' &&
    currentFingerprint !== generatedFingerprint
  );

  const existingTaskTitleSet = useMemo(() => {
    const set = new Set();
    for (const t of Array.isArray(tasks) ? tasks : []) {
      const key = normalizeTitleKey(t?.title);
      if (key) set.add(key);
    }
    return set;
  }, [tasks]);

  const handleGenerate = useCallback(async () => {
    if (!boardId) return;

    const capturedFingerprint = buildBoardIdeaFingerprint(
      notesRef.current,
      shapesRef.current
    );

    setLoading(true);
    setError('');

    try {
      const res = await apiFetch(`/api/boards/${boardId}/ai/generate-tasks`, {
        method: 'POST'
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || `Failed to generate tasks (${res.status})`);
      }

      const items = Array.isArray(data.suggestedTasks) ? data.suggestedTasks : [];
      const nextPriorities = {};
      items.forEach((item, idx) => {
        nextPriorities[idx] = item.priority || 'MEDIUM';
      });

      setSuggestedTasks(items);
      setPrioritiesByIndex(nextPriorities);
      setAddedTitles({});
      setGeneratedFingerprint(capturedFingerprint);
    } catch (err) {
      setError(err.message || 'Failed to generate task suggestions.');
    } finally {
      setLoading(false);
    }
  }, [boardId]);

  const handleAddSuggestedTask = async (task, index) => {
    if (readOnly || !onAddTask) return;
    const titleKey = normalizeTitleKey(task.title);
    if (!titleKey || existingTaskTitleSet.has(titleKey) || addedTitles[titleKey]) {
      return;
    }

    setError('');
    setAddingIndices((prev) => ({ ...prev, [index]: true }));
    try {
      const priority = prioritiesByIndex[index] || task.priority || 'MEDIUM';
      const created = await onAddTask({
        title: task.title,
        priority,
        status: 'TODO'
      });
      if (!created) {
        throw new Error('Could not save task to board. Please try again.');
      }
      setAddedTitles((prev) => ({ ...prev, [titleKey]: true }));
    } catch (err) {
      setError(err.message || 'Failed to add task to board.');
    } finally {
      setAddingIndices((prev) => {
        const next = { ...prev };
        delete next[index];
        return next;
      });
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="AI Task Generation"
      data-testid="ai-tasks-modal"
      onClick={onClose}
    >
      <div
        className="ai-summary-modal ai-tasks-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ai-summary-header">
          <h2>✨ AI Task Generation</h2>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close AI task generation"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="ai-summary-error" role="alert">
            {error}
          </div>
        )}

        <div className="ai-summary-actions">
          <button
            type="button"
            className="ai-generate-btn"
            onClick={handleGenerate}
            disabled={loading}
          >
            {loading
              ? 'Generating Tasks...'
              : suggestedTasks !== null
                ? '🔄 Regenerate Tasks'
                : '✨ Generate Tasks'}
          </button>
          <span className="ai-grouping-suggestion-tag">
            Suggestions only — review before adding tasks to your board.
          </span>
        </div>

        {readOnly && (
          <p className="ai-tasks-readonly-note" data-testid="ai-tasks-readonly-note">
            View-only access: you can preview AI task suggestions, while only Owners and Editors can add tasks.
          </p>
        )}

        {loading && (
          <div
            className="ai-summary-loading"
            data-testid="ai-tasks-loading"
          >
            <div className="spinner" />
            <p>Analyzing board ideas and existing tasks...</p>
          </div>
        )}

        {!loading && suggestedTasks === null && !error && (
          <p className="ai-summary-intro">
            Click <strong>Generate Tasks</strong> to review actionable task suggestions
            derived from your sticky notes and drawings without altering the database.
          </p>
        )}

        <p className="ai-modal-privacy-notice" data-testid="ai-tasks-privacy-notice">
          Board content is sent to Google Gemini and free-tier content may be used
          to improve Google&apos;s products. Do not enter private or sensitive information.
        </p>

        {!loading && suggestedTasks !== null && isStale && (
          <div
            className="ai-group-stale-banner"
            role="status"
            data-testid="ai-tasks-stale-banner"
          >
            The board&apos;s sticky notes or shapes have changed since these task suggestions
            were generated. Click <strong>Regenerate Tasks</strong> to update.
          </div>
        )}

        {!loading && suggestedTasks !== null && (
          <div className="ai-summary-content" data-testid="ai-tasks-content">
            {suggestedTasks.length === 0 ? (
              <p className="ai-summary-empty" data-testid="ai-tasks-empty">
                No new actionable tasks suggested. Your board ideas may already be tracked.
              </p>
            ) : (
              <ul className="ai-tasks-list" data-testid="ai-tasks-list">
                {suggestedTasks.map((task, idx) => {
                  const titleKey = normalizeTitleKey(task.title);
                  const isAlreadyAdded = Boolean(
                    existingTaskTitleSet.has(titleKey) || addedTitles[titleKey]
                  );
                  const isAdding = Boolean(addingIndices[idx]);
                  const selectedPriority = prioritiesByIndex[idx] || task.priority || 'MEDIUM';

                  return (
                    <li
                      key={`${titleKey}-${idx}`}
                      className="ai-task-suggestion-card"
                      data-testid={`ai-task-suggestion-${idx}`}
                    >
                      <div className="ai-task-suggestion-main">
                        <div className="ai-task-suggestion-top">
                          <StatusBadge type="priority" value={selectedPriority} />
                          <span className="ai-task-suggestion-title">{task.title}</span>
                        </div>
                        {task.reason && (
                          <p className="ai-task-suggestion-reason">{task.reason}</p>
                        )}
                      </div>

                      <div className="ai-task-suggestion-controls">
                        {!readOnly && (
                          <select
                            className="task-select"
                            value={selectedPriority}
                            onChange={(e) =>
                              setPrioritiesByIndex((prev) => ({
                                ...prev,
                                [idx]: e.target.value
                              }))
                            }
                            disabled={isAlreadyAdded || isAdding}
                            aria-label={`Priority for ${task.title}`}
                          >
                            <option value="LOW">Low</option>
                            <option value="MEDIUM">Medium</option>
                            <option value="HIGH">High</option>
                          </select>
                        )}

                        <button
                          type="button"
                          className="ai-task-add-btn"
                          onClick={() => handleAddSuggestedTask(task, idx)}
                          disabled={readOnly || isAlreadyAdded || isAdding}
                          title={
                            readOnly
                              ? 'Viewers cannot add tasks'
                              : isAlreadyAdded
                                ? 'Already in Board Tasks'
                                : 'Add task to board'
                          }
                        >
                          {isAdding
                            ? 'Adding...'
                            : isAlreadyAdded
                              ? '✓ Added'
                              : '+ Add Task'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
