import React, { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetch } from '../utils/api';
import { drawShape } from '../utils/canvasRenderer';

const PREVIEW_WIDTH = 580;
const PREVIEW_HEIGHT = 280;

function computeDiagramBounds(shapes = []) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const s of shapes) {
    if (s.type === 'rectangle') {
      const x1 = s.width >= 0 ? s.x : s.x + s.width;
      const y1 = s.height >= 0 ? s.y : s.y + s.height;
      const x2 = x1 + Math.abs(s.width || 0);
      const y2 = y1 + Math.abs(s.height || 0);
      minX = Math.min(minX, x1);
      minY = Math.min(minY, y1);
      maxX = Math.max(maxX, x2);
      maxY = Math.max(maxY, y2);
    } else if (s.type === 'ellipse') {
      const rx = Math.abs(s.rx || 0);
      const ry = Math.abs(s.ry || 0);
      minX = Math.min(minX, s.cx - rx);
      minY = Math.min(minY, s.cy - ry);
      maxX = Math.max(maxX, s.cx + rx);
      maxY = Math.max(maxY, s.cy + ry);
    } else if (s.type === 'line') {
      minX = Math.min(minX, s.x1, s.x2);
      minY = Math.min(minY, s.y1, s.y2);
      maxX = Math.max(maxX, s.x1, s.x2);
      maxY = Math.max(maxY, s.y1, s.y2);
    }
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, width: PREVIEW_WIDTH, height: PREVIEW_HEIGHT };
  }

  return {
    minX,
    minY,
    width: Math.max(100, maxX - minX),
    height: Math.max(100, maxY - minY)
  };
}

export default function AIDiagramModal({
  boardId,
  readOnly = false,
  onInsertShapes,
  isOpen,
  onClose
}) {
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState('flowchart');
  const [layout, setLayout] = useState('horizontal');
  const [diagram, setDiagram] = useState(null);
  const [loading, setLoading] = useState(false);
  const [inserting, setInserting] = useState(false);
  const [inserted, setInserted] = useState(false);
  const [error, setError] = useState('');
  const previewCanvasRef = useRef(null);

  useEffect(() => {
    setDiagram(null);
    setInserted(false);
    setInserting(false);
    setError('');
    setLoading(false);
  }, [boardId]);

  useEffect(() => {
    if (!isOpen || !diagram || !previewCanvasRef.current) return;
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bounds = computeDiagramBounds(diagram.shapes);
    const pad = 24;
    const scaleX = (PREVIEW_WIDTH - pad * 2) / bounds.width;
    const scaleY = (PREVIEW_HEIGHT - pad * 2) / bounds.height;
    const scale = Math.min(1, scaleX, scaleY);

    ctx.save();
    ctx.clearRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
    ctx.fillStyle = '#ffffff';
    if (typeof ctx.fillRect === 'function') {
      ctx.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
    }

    const offsetX = (PREVIEW_WIDTH - bounds.width * scale) / 2 - bounds.minX * scale;
    const offsetY = (PREVIEW_HEIGHT - bounds.height * scale) / 2 - bounds.minY * scale;

    if (typeof ctx.translate === 'function') {
      ctx.translate(offsetX, offsetY);
    }
    if (typeof ctx.scale === 'function') {
      ctx.scale(scale, scale);
    }

    for (const shape of diagram.shapes) {
      drawShape(ctx, shape);
    }
    ctx.restore();
  }, [isOpen, diagram]);

  const handleGenerate = useCallback(async (e) => {
    if (e) e.preventDefault();
    if (!boardId) return;

    const trimmed = prompt.trim();
    if (trimmed.length < 3) {
      setError('Please enter a diagram description (at least 3 characters).');
      return;
    }

    setLoading(true);
    setError('');
    setInserted(false);

    try {
      const res = await apiFetch(`/api/boards/${boardId}/ai/generate-diagram`, {
        method: 'POST',
        body: JSON.stringify({ prompt: trimmed, style, layout })
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || `Failed to generate diagram (${res.status})`);
      }

      setDiagram(data);
    } catch (err) {
      setError(err.message || 'Failed to generate diagram.');
    } finally {
      setLoading(false);
    }
  }, [boardId, prompt, style, layout]);

  const handleInsert = () => {
    if (readOnly || !diagram?.shapes?.length || inserted || inserting || !onInsertShapes) {
      return;
    }
    setInserting(true);
    try {
      onInsertShapes(diagram.shapes);
      setInserted(true);
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
    } finally {
      setInserting(false);
    }
  };

  if (!isOpen) return null;

  const previewNodeLabels = (diagram?.shapes || [])
    .filter((s) => s.type !== 'line' && s.label)
    .map((s) => s.label);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="AI Diagram Generation"
      data-testid="ai-diagram-modal"
      onClick={onClose}
    >
      <div
        className="ai-summary-modal ai-diagram-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ai-summary-header">
          <h2>✨ AI Diagram Generation</h2>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close AI diagram generation"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="ai-summary-error" role="alert">
            {error}
          </div>
        )}

        <form className="ai-diagram-form" onSubmit={handleGenerate}>
          <label className="ai-diagram-label" htmlFor="ai-diagram-prompt">
            Describe the diagram you want to draw
          </label>
          <textarea
            id="ai-diagram-prompt"
            className="ai-diagram-textarea"
            rows={3}
            maxLength={500}
            placeholder="e.g., Login flow from Client App to Auth API to Database and Dashboard"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={loading}
          />

          <div className="ai-diagram-options">
            <label className="task-control-label">
              Style:
              <select
                className="task-select"
                aria-label="Diagram style"
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                disabled={loading}
              >
                <option value="flowchart">Flowchart</option>
                <option value="architecture">Architecture</option>
              </select>
            </label>

            <label className="task-control-label">
              Layout:
              <select
                className="task-select"
                aria-label="Diagram layout"
                value={layout}
                onChange={(e) => setLayout(e.target.value)}
                disabled={loading}
              >
                <option value="horizontal">Horizontal</option>
                <option value="vertical">Vertical</option>
              </select>
            </label>
          </div>

          <div className="ai-summary-actions">
            <button
              type="submit"
              className="ai-generate-btn"
              disabled={loading}
            >
              {loading
                ? 'Generating Diagram...'
                : diagram
                  ? '🔄 Regenerate Diagram'
                  : '✨ Generate Diagram'}
            </button>
            <span className="ai-grouping-suggestion-tag">
              Preview before inserting — canvas stays unchanged until inserted.
            </span>
          </div>
        </form>

        {readOnly && (
          <p className="ai-tasks-readonly-note" data-testid="ai-diagram-readonly-note">
            View-only access: you can generate and preview diagrams, while only Owners and Editors can insert them onto the board.
          </p>
        )}

        {loading && (
          <div className="ai-summary-loading" data-testid="ai-diagram-loading">
            <div className="spinner" />
            <p>Designing nodes and connections...</p>
          </div>
        )}

        <p className="ai-modal-privacy-notice" data-testid="ai-diagram-privacy-notice">
          Board content is sent to Google Gemini and free-tier content may be used
          to improve Google&apos;s products. Do not enter private or sensitive information.
        </p>

        {!loading && diagram && (
          <div className="ai-summary-content" data-testid="ai-diagram-preview">
            <div className="ai-diagram-preview-header">
              <div>
                <h3>{diagram.title}</h3>
                <p className="ai-diagram-meta">
                  {diagram.nodeCount} nodes · {diagram.edgeCount} connections ({diagram.style}, {diagram.layout})
                </p>
              </div>
              <button
                type="button"
                className="ai-task-add-btn"
                onClick={handleInsert}
                disabled={readOnly || inserted || inserting}
                title={
                  readOnly
                    ? 'Viewers cannot insert diagrams'
                    : inserted
                      ? 'Already inserted onto board'
                      : 'Insert diagram shapes onto the board'
                }
              >
                {inserted ? '✓ Inserted onto Board' : 'Insert onto Board'}
              </button>
            </div>

            {inserted && (
              <div className="ai-diagram-inserted-msg" data-testid="ai-diagram-inserted-msg">
                Diagram inserted onto the board. Press Ctrl+Z / Undo to revert the entire diagram.
              </div>
            )}

            <canvas
              ref={previewCanvasRef}
              width={PREVIEW_WIDTH}
              height={PREVIEW_HEIGHT}
              className="ai-diagram-preview-canvas"
              data-testid="ai-diagram-preview-canvas"
              aria-label={`Preview of ${diagram.title}`}
            />

            {previewNodeLabels.length > 0 && (
              <div className="ai-diagram-nodes-summary" data-testid="ai-diagram-nodes-summary">
                {previewNodeLabels.map((lbl, idx) => (
                  <span key={`${lbl}-${idx}`} className="ai-diagram-node-pill">
                    {lbl}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
