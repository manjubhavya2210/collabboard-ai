import React, { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../utils/api';

const NOTE_PALETTE = ['#fef08a', '#bae6fd', '#bbf7d0', '#fbcfe8', '#fed7aa'];

function BrainstormSection({
  title,
  sectionKey,
  items = [],
  selectedKeys,
  onToggleSelect,
  readOnly
}) {
  return (
    <section className="ai-brainstorm-section" data-testid={`ai-brainstorm-section-${sectionKey}`}>
      <h3>{title}</h3>
      {items.length === 0 ? (
        <p className="ai-summary-empty">No suggestions in this category.</p>
      ) : (
        <ul className="ai-brainstorm-list">
          {items.map((item, idx) => {
            const key = `${sectionKey}-${idx}`;
            const checked = Boolean(selectedKeys[key]);
            return (
              <li
                key={key}
                className={`ai-brainstorm-item ${checked ? 'selected' : ''}`}
              >
                <label className="ai-brainstorm-item-label">
                  {!readOnly && (
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleSelect(key)}
                      aria-label={`Select idea: ${item.title}`}
                    />
                  )}
                  <div className="ai-brainstorm-item-body">
                    <span className="ai-brainstorm-item-title">{item.title}</span>
                    {item.detail && (
                      <p className="ai-brainstorm-item-detail">{item.detail}</p>
                    )}
                  </div>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function AIBrainstormModal({
  boardId,
  readOnly = false,
  onAddNote,
  isOpen,
  onClose
}) {
  const [focusPrompt, setFocusPrompt] = useState('');
  const [result, setResult] = useState(null);
  const [selectedKeys, setSelectedKeys] = useState({});
  const [addedFeedback, setAddedFeedback] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setResult(null);
    setSelectedKeys({});
    setAddedFeedback('');
    setError('');
    setLoading(false);
  }, [boardId]);

  const handleGenerate = useCallback(async (e) => {
    if (e) e.preventDefault();
    if (!boardId) return;

    setLoading(true);
    setError('');
    setAddedFeedback('');

    try {
      const res = await apiFetch(`/api/boards/${boardId}/ai/brainstorm`, {
        method: 'POST',
        body: JSON.stringify({ focusPrompt: focusPrompt.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Failed to generate brainstorming ideas (${res.status})`);
      }

      setResult(data);
      setSelectedKeys({});
    } catch (err) {
      setError(err.message || 'Failed to brainstorm board ideas.');
    } finally {
      setLoading(false);
    }
  }, [boardId, focusPrompt]);

  const toggleKey = (key) => {
    setSelectedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const getAllSectionItems = () => {
    if (!result) return [];
    const entries = [];
    (result.ideas || []).forEach((item, idx) => entries.push({ key: `ideas-${idx}`, item, colorIdx: 0 }));
    (result.improvements || []).forEach((item, idx) => entries.push({ key: `improvements-${idx}`, item, colorIdx: 1 }));
    (result.solutions || []).forEach((item, idx) => entries.push({ key: `solutions-${idx}`, item, colorIdx: 2 }));
    return entries;
  };

  const selectedEntries = getAllSectionItems().filter((entry) => selectedKeys[entry.key]);

  const handleAddSelectedNotes = () => {
    if (readOnly || !onAddNote || selectedEntries.length === 0) return;

    selectedEntries.forEach((entry, index) => {
      const col = index % 3;
      const row = Math.floor(index / 3);
      const noteText = entry.item.detail
        ? `${entry.item.title}\n${entry.item.detail}`
        : entry.item.title;

      onAddNote({
        id: `ai-idea-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
        x: 90 + col * 215,
        y: 90 + row * 210,
        width: 190,
        height: 190,
        text: noteText,
        color: NOTE_PALETTE[(entry.colorIdx + index) % NOTE_PALETTE.length]
      });
    });

    const count = selectedEntries.length;
    setSelectedKeys({});
    setAddedFeedback(
      `Added ${count} sticky note${count === 1 ? '' : 's'} to your board.`
    );
  };

  if (!isOpen) return null;

  const hasAnySuggestions = Boolean(
    result &&
    ((result.ideas?.length || 0) +
      (result.improvements?.length || 0) +
      (result.solutions?.length || 0) > 0)
  );

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="AI Brainstorming Assistant"
      data-testid="ai-brainstorm-modal"
      onClick={onClose}
    >
      <div
        className="ai-summary-modal ai-brainstorm-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ai-summary-header">
          <h2>💡 AI Brainstorming Assistant</h2>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close AI brainstorming"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="ai-summary-error" role="alert">
            {error}
          </div>
        )}

        {addedFeedback && (
          <div className="ai-diagram-inserted-msg" role="status" data-testid="ai-brainstorm-added-msg">
            {addedFeedback}
          </div>
        )}

        <form onSubmit={handleGenerate} className="ai-diagram-form">
          <label className="ai-diagram-label" htmlFor="ai-brainstorm-prompt">
            Optional brainstorming focus or follow-up question
          </label>
          <input
            id="ai-brainstorm-prompt"
            type="text"
            className="auth-input"
            maxLength={400}
            placeholder="e.g., How can we simplify mobile onboarding or improve retention?"
            value={focusPrompt}
            onChange={(e) => setFocusPrompt(e.target.value)}
            disabled={loading}
          />
          <div className="ai-summary-actions">
            <button
              type="submit"
              className="ai-generate-btn"
              disabled={loading}
            >
              {loading
                ? 'Brainstorming...'
                : result
                  ? '🔄 Brainstorm More'
                  : '💡 Generate Ideas'}
            </button>
            {!readOnly && hasAnySuggestions && (
              <button
                type="button"
                className="ai-task-add-btn"
                onClick={handleAddSelectedNotes}
                disabled={loading || selectedEntries.length === 0}
              >
                + Add Selected as Sticky Notes ({selectedEntries.length})
              </button>
            )}
          </div>
        </form>

        {readOnly && (
          <p className="ai-tasks-readonly-note" data-testid="ai-brainstorm-readonly-note">
            View-only access: you can generate brainstorming ideas, while only Owners and Editors can add sticky notes.
          </p>
        )}

        {loading && (
          <div className="ai-summary-loading" data-testid="ai-brainstorm-loading">
            <div className="spinner" />
            <p>Brainstorming creative ideas, improvements, and solutions...</p>
          </div>
        )}

        <p className="ai-modal-privacy-notice" data-testid="ai-brainstorm-privacy-notice">
          Board content is sent to Google Gemini and free-tier content may be used
          to improve Google&apos;s products. Do not enter private or sensitive information.
        </p>

        {!loading && result && (
          <div className="ai-summary-content" data-testid="ai-brainstorm-content">
            {!hasAnySuggestions ? (
              <p className="ai-summary-empty" data-testid="ai-brainstorm-empty">
                No brainstorming suggestions were returned. Try entering a follow-up prompt above.
              </p>
            ) : (
              <>
                <BrainstormSection
                  title="Creative Ideas"
                  sectionKey="ideas"
                  items={result.ideas || []}
                  selectedKeys={selectedKeys}
                  onToggleSelect={toggleKey}
                  readOnly={readOnly}
                />
                <BrainstormSection
                  title="Suggested Improvements"
                  sectionKey="improvements"
                  items={result.improvements || []}
                  selectedKeys={selectedKeys}
                  onToggleSelect={toggleKey}
                  readOnly={readOnly}
                />
                <BrainstormSection
                  title="Potential Solutions"
                  sectionKey="solutions"
                  items={result.solutions || []}
                  selectedKeys={selectedKeys}
                  onToggleSelect={toggleKey}
                  readOnly={readOnly}
                />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
