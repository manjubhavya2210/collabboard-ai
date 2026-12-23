import React, { useState, useEffect } from 'react';
import { apiFetch } from '../utils/api';

export default function TemplatePickerModal({ isOpen, onClose, onBoardCreated }) {
  const [templates, setTemplates] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [customName, setCustomName] = useState('');
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;

    let active = true;
    const loadTemplates = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await apiFetch('/api/templates');
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || `Failed to load templates (${res.status})`);
        }
        if (!active) return;
        const list = Array.isArray(data.templates) ? data.templates : [];
        setTemplates(list);
        if (list.length > 0) {
          setSelectedId((prev) => prev || list[0].id);
          setCustomName((prev) => prev || list[0].defaultBoardName);
        }
      } catch (err) {
        if (active) setError(err.message || 'Failed to load templates.');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadTemplates();
    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const selectedTemplate = templates.find((t) => t.id === selectedId) || templates[0] || null;

  const handleSelectTemplate = (tpl) => {
    setSelectedId(tpl.id);
    setCustomName(tpl.defaultBoardName);
    setError('');
  };

  const handleCreateFromTemplate = async (e) => {
    e.preventDefault();
    if (!selectedTemplate) return;

    setCreating(true);
    setError('');
    try {
      const res = await apiFetch('/api/boards/from-template', {
        method: 'POST',
        body: JSON.stringify({
          templateId: selectedTemplate.id,
          name: customName.trim() || selectedTemplate.defaultBoardName
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create board from template.');
      }
      onBoardCreated(data);
    } catch (err) {
      setError(err.message || 'Failed to create board from template.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Board Templates"
      data-testid="template-picker-modal"
      onClick={onClose}
    >
      <div className="template-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ai-summary-header">
          <div>
            <h2>📋 Choose a Board Template</h2>
            <p className="template-modal-sub">
              Start with pre-built shapes, sticky notes, and starter tasks. You can edit everything afterward.
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close templates"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="ai-summary-error" role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <div className="ai-summary-loading" data-testid="templates-loading">
            <div className="spinner" />
            <p>Loading templates...</p>
          </div>
        ) : (
          <div className="template-picker-layout">
            <div className="template-list-column" data-testid="template-list">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className={`template-choice-card ${selectedTemplate?.id === tpl.id ? 'active' : ''}`}
                  onClick={() => handleSelectTemplate(tpl)}
                  data-testid={`template-option-${tpl.id}`}
                >
                  <div className="template-choice-top">
                    <span className="template-choice-name">{tpl.name}</span>
                    <span className="template-category-badge">{tpl.category}</span>
                  </div>
                  <p className="template-choice-desc">{tpl.description}</p>
                  <div className="template-choice-counts">
                    <span>{tpl.preview?.shapesCount || 0} shapes</span>
                    <span>•</span>
                    <span>{tpl.preview?.notesCount || 0} notes</span>
                    <span>•</span>
                    <span>{tpl.preview?.tasksCount || 0} tasks</span>
                  </div>
                </button>
              ))}
            </div>

            {selectedTemplate && (
              <div className="template-preview-column" data-testid="template-preview-pane">
                <div className="template-preview-header">
                  <h3>{selectedTemplate.name} Preview</h3>
                  <p>{selectedTemplate.description}</p>
                </div>

                <div className="template-preview-section">
                  <h4>Starter Sticky Notes ({selectedTemplate.preview?.notes?.length || 0})</h4>
                  <div className="template-preview-notes">
                    {(selectedTemplate.preview?.notes || []).map((note) => (
                      <div
                        key={note.id}
                        className="template-mini-note"
                        style={{ backgroundColor: note.color || '#fef08a' }}
                      >
                        {note.text}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="template-preview-section">
                  <h4>Starter Tasks ({selectedTemplate.preview?.tasks?.length || 0})</h4>
                  <ul className="template-preview-tasks">
                    {(selectedTemplate.preview?.tasks || []).map((task, idx) => (
                      <li key={idx} className="template-preview-task-item">
                        <span className={`badge badge-priority-${task.priority.toLowerCase()}`}>
                          {task.priority}
                        </span>
                        <span className="template-task-title">{task.title}</span>
                        <span className={`badge badge-status-${task.status.toLowerCase().replace('_', '-')}`}>
                          {task.status.replace('_', ' ')}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <form onSubmit={handleCreateFromTemplate} className="template-create-form">
                  <label className="auth-label">
                    Board Name
                    <input
                      type="text"
                      className="auth-input"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      maxLength={120}
                      placeholder={selectedTemplate.defaultBoardName}
                      required
                    />
                  </label>
                  <div className="template-create-actions">
                    <button type="button" className="refresh-btn" onClick={onClose}>
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="saas-primary-btn"
                      disabled={creating}
                    >
                      {creating ? 'Creating Board...' : 'Create Board from Template'}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
