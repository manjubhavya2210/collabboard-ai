import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { apiFetch } from '../utils/api';

function buildUsableNotesSnapshot(notes = []) {
  return (Array.isArray(notes) ? notes : [])
    .filter((note) => note && typeof note.text === 'string' && note.text.trim().length > 0 && note.id !== undefined && note.id !== null)
    .map((note) => ({
      id: String(note.id).trim(),
      text: note.text.trim(),
      color: note.color || '#fef08a'
    }));
}

function buildNotesFingerprint(usableNotes) {
  return usableNotes
    .map((n) => `${n.id}:${n.text}`)
    .sort()
    .join('|');
}

function NoteChipList({ noteIds, currentNotesMap, snapshotNotesMap }) {
  return (
    <ul className="ai-group-note-list">
      {noteIds.map((noteId) => {
        const note = currentNotesMap.get(noteId) || snapshotNotesMap.get(noteId);
        return (
          <li key={noteId} className="ai-group-note-item">
            <span
              className="ai-group-note-dot"
              style={{ backgroundColor: note?.color || '#fef08a' }}
              aria-hidden="true"
            />
            <span className="ai-group-note-text">
              {note?.text || 'Sticky note unavailable'}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default function AIGroupNotesModal({ boardId, notes = [], isOpen, onClose }) {
  const [groupingData, setGroupingData] = useState(null);
  const [snapshotNotes, setSnapshotNotes] = useState([]);
  const [generatedFingerprint, setGeneratedFingerprint] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const notesRef = useRef(notes);
  notesRef.current = notes;

  useEffect(() => {
    setGroupingData(null);
    setSnapshotNotes([]);
    setGeneratedFingerprint('');
    setError('');
    setLoading(false);
  }, [boardId]);

  const currentUsableNotes = useMemo(() => buildUsableNotesSnapshot(notes), [notes]);
  const currentFingerprint = useMemo(
    () => buildNotesFingerprint(currentUsableNotes),
    [currentUsableNotes]
  );

  const isStale = Boolean(
    groupingData &&
    generatedFingerprint !== '' &&
    currentFingerprint !== generatedFingerprint
  );

  const currentNotesMap = useMemo(() => {
    const map = new Map();
    for (const note of currentUsableNotes) {
      map.set(note.id, note);
    }
    return map;
  }, [currentUsableNotes]);

  const snapshotNotesMap = useMemo(() => {
    const map = new Map();
    for (const note of snapshotNotes) {
      map.set(note.id, note);
    }
    return map;
  }, [snapshotNotes]);

  const handleGenerate = useCallback(async () => {
    if (!boardId) return;

    const capturedNotes = buildUsableNotesSnapshot(notesRef.current);
    const capturedFingerprint = buildNotesFingerprint(capturedNotes);

    setLoading(true);
    setError('');

    try {
      const res = await apiFetch(`/api/boards/${boardId}/ai/group-sticky-notes`, {
        method: 'POST'
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || `Failed to group sticky notes (${res.status})`);
      }

      setSnapshotNotes(capturedNotes);
      setGeneratedFingerprint(capturedFingerprint);
      setGroupingData(data);
    } catch (err) {
      setError(err.message || 'Failed to generate sticky-note groups.');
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
      aria-label="AI Sticky-Note Grouping"
      data-testid="ai-grouping-modal"
      onClick={onClose}
    >
      <div
        className="ai-summary-modal ai-grouping-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ai-summary-header">
          <h2>✨ AI Sticky-Note Grouping</h2>

          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close AI grouping"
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
              ? 'Grouping...'
              : groupingData
                ? '🔄 Regenerate Groups'
                : '✨ Generate Groups'}
          </button>
          <span className="ai-grouping-suggestion-tag">
            Suggestions only — your board notes will not be moved or edited.
          </span>
        </div>

        {loading && (
          <div
            className="ai-summary-loading"
            data-testid="ai-grouping-loading"
          >
            <div className="spinner" />
            <p>Analyzing sticky notes for common topics and themes...</p>
          </div>
        )}

        {!loading && !groupingData && !error && (
          <p className="ai-summary-intro">
            Click <strong>Generate Groups</strong> to organize this board&apos;s
            sticky notes into suggested topic groups without altering your canvas.
          </p>
        )}

        <p className="ai-modal-privacy-notice" data-testid="ai-grouping-privacy-notice">
          Board content is sent to Google Gemini and free-tier content may be used
          to improve Google&apos;s products. Do not enter private or sensitive information.
        </p>

        {!loading && groupingData && isStale && (
          <div
            className="ai-group-stale-banner"
            role="status"
            data-testid="ai-group-stale-banner"
          >
            The board&apos;s sticky notes have changed since these groups were generated.
            Suggestions may be outdated — click <strong>Regenerate Groups</strong> to update.
          </div>
        )}

        {!loading && groupingData && (
          <div
            className="ai-summary-content"
            data-testid="ai-grouping-content"
          >
            {groupingData.groups && groupingData.groups.length > 0 ? (
              groupingData.groups.map((group) => (
                <section
                  key={group.id || group.name}
                  className="ai-group-card"
                  data-testid="ai-group-card"
                >
                  <h3>{group.name}</h3>
                  {group.description && (
                    <p className="ai-group-description">{group.description}</p>
                  )}
                  <NoteChipList
                    noteIds={group.noteIds || []}
                    currentNotesMap={currentNotesMap}
                    snapshotNotesMap={snapshotNotesMap}
                  />
                </section>
              ))
            ) : (
              <p className="ai-summary-empty">
                No distinct multi-note topic groups were suggested.
              </p>
            )}

            <section className="ai-group-card ai-group-ungrouped" data-testid="ai-group-ungrouped">
              <h3>Ungrouped</h3>
              {groupingData.ungroupedNoteIds && groupingData.ungroupedNoteIds.length > 0 ? (
                <NoteChipList
                  noteIds={groupingData.ungroupedNoteIds}
                  currentNotesMap={currentNotesMap}
                  snapshotNotesMap={snapshotNotesMap}
                />
              ) : (
                <p className="ai-summary-empty">
                  All sticky notes were placed into topic groups.
                </p>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
