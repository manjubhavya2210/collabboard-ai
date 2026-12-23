
import React, { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../utils/api';

function SummarySectionList({ title, items, emptyText }) {
  return (
    <section className="ai-summary-section">
      <h3>{title}</h3>
      {items && items.length > 0 ? (
        <ul className="ai-summary-list">
          {items.map((item, idx) => (
            <li key={`${title}-${idx}`}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className="ai-summary-empty">{emptyText}</p>
      )}
    </section>
  );
}

export default function AISummaryModal({ boardId, isOpen, onClose }) {
  const [summaryData, setSummaryData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setSummaryData(null);
    setError('');
    setLoading(false);
  }, [boardId]);

  const handleGenerate = useCallback(async () => {
    if (!boardId) return;

    setLoading(true);
    setError('');

    try {
      const res = await apiFetch(`/api/boards/${boardId}/ai/summary`, {
        method: 'POST'
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || `Failed to generate summary (${res.status})`);
      }

      setSummaryData(data);
    } catch (err) {
      setError(err.message || 'Failed to generate AI summary.');
    } finally {
      setLoading(false);
    }
  }, [boardId]);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="AI Board Summary"
      data-testid="ai-summary-modal"
      onClick={onClose}
    >
      <div
        className="ai-summary-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ai-summary-header">
          <h2>✨ AI Board Summary</h2>

          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close AI summary"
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
              ? 'Generating...'
              : summaryData
                ? '🔄 Regenerate Summary'
                : '✨ Generate Summary'}
          </button>
        </div>

        {loading && (
          <div
            className="ai-summary-loading"
            data-testid="ai-summary-loading"
          >
            <div className="spinner" />
            <p>Analyzing shapes, sticky notes, and tasks...</p>
          </div>
        )}

        {!loading && !summaryData && !error && (
          <p className="ai-summary-intro">
            Click <strong>Generate Summary</strong> to analyze this
            board&apos;s canvas shapes, sticky notes, and tasks with AI.
          </p>
        )}

        <p className="ai-modal-privacy-notice" data-testid="ai-modal-privacy-notice">
          Board content is sent to Google Gemini and free-tier content may be used
          to improve Google&apos;s products. Do not enter private or sensitive information.
        </p>

        {!loading && summaryData && (
          <div
            className="ai-summary-content"
            data-testid="ai-summary-content"
          >
            <section className="ai-summary-section">
              <h3>Overview</h3>
              <p className="ai-summary-overview">
                {summaryData.summary}
              </p>
            </section>

            <SummarySectionList
              title="Key Ideas"
              items={summaryData.keyIdeas}
              emptyText="No sticky note or diagram ideas found."
            />

            <SummarySectionList
              title="Completed Tasks"
              items={summaryData.completedTasks}
              emptyText="No completed tasks yet."
            />

            <SummarySectionList
              title="Pending Tasks"
              items={summaryData.pendingTasks}
              emptyText="No pending tasks."
            />

            <SummarySectionList
              title="Suggested Next Steps"
              items={summaryData.suggestedNextSteps}
              emptyText="No additional next steps suggested."
            />
          </div>
        )}
      </div>
    </div>
  );
}
