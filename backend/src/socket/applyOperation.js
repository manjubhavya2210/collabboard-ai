const VALID_OP_TYPES = [
  'shape:add',
  'shape:update',
  'shape:remove',
  'note:add',
  'note:update',
  'note:remove',
  'board:clear'
];

const VALID_SHAPE_TYPES = ['pen', 'line', 'rectangle', 'ellipse', 'eraser'];

function isPlainObject(val) {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isValidId(val) {
  return (typeof val === 'string' && val.trim().length > 0) || (typeof val === 'number' && Number.isFinite(val));
}

function createInvalidOpError(message) {
  const err = new Error(message);
  err.code = 'INVALID_OPERATION';
  return err;
}

function validateOperation(op) {
  if (!isPlainObject(op)) {
    throw createInvalidOpError('Operation payload must be an object.');
  }

  if (!isValidId(op.id)) {
    throw createInvalidOpError('Operation must include a valid unique id.');
  }

  if (!VALID_OP_TYPES.includes(op.type)) {
    throw createInvalidOpError(`Unsupported operation type '${op.type}'.`);
  }

  switch (op.type) {
    case 'shape:add': {
      if (!isPlainObject(op.shape) || !isValidId(op.shape.id)) {
        throw createInvalidOpError('shape:add requires a shape object with a valid id.');
      }
      if (!VALID_SHAPE_TYPES.includes(op.shape.type)) {
        throw createInvalidOpError(`Invalid shape type '${op.shape.type}'.`);
      }
      break;
    }
    case 'shape:update': {
      if (!isValidId(op.shapeId) || !isPlainObject(op.updates)) {
        throw createInvalidOpError('shape:update requires a valid shapeId and updates object.');
      }
      break;
    }
    case 'shape:remove': {
      if (!isValidId(op.shapeId)) {
        throw createInvalidOpError('shape:remove requires a valid shapeId.');
      }
      break;
    }
    case 'note:add': {
      if (!isPlainObject(op.note) || !isValidId(op.note.id)) {
        throw createInvalidOpError('note:add requires a note object with a valid id.');
      }
      break;
    }
    case 'note:update': {
      if (!isValidId(op.noteId) || !isPlainObject(op.updates)) {
        throw createInvalidOpError('note:update requires a valid noteId and updates object.');
      }
      break;
    }
    case 'note:remove': {
      if (!isValidId(op.noteId)) {
        throw createInvalidOpError('note:remove requires a valid noteId.');
      }
      break;
    }
    case 'board:clear':
      break;
    default:
      break;
  }
}

/**
 * Pure function that applies a validated operation to a board state { shapes, notes }
 * and returns a new immutable state object.
 *
 * Conflict Resolution (Version 2 - Last-Write-Wins by Timestamp):
 * Concurrent edits targeting different items (e.g., shape A vs. shape B, or shape vs. note)
 * commute naturally. When two users concurrently edit the *same* item (`shape:update` or
 * `note:update` on the same ID), conflicts are resolved using Last-Write-Wins (LWW):
 *   1. The server serializes operations per board room in arrival order, and operations may
 *      carry a numeric `op.timestamp` (ms since epoch).
 *   2. If the existing item has a newer `updatedAt` timestamp than `op.timestamp`, the stale
 *      update is ignored; otherwise the incoming fields overwrite and `updatedAt` advances.
 */
function sanitizeUpdates(updates) {
  const safe = {};
  const blockedKeys = new Set(['id', 'updatedAt', '__proto__', 'constructor', 'prototype']);
  for (const [key, val] of Object.entries(updates)) {
    if (!blockedKeys.has(key)) {
      safe[key] = val;
    }
  }
  return safe;
}

function applyOperation(state, op) {
  validateOperation(op);

  const currentShapes = Array.isArray(state?.shapes) ? state.shapes : [];
  const currentNotes = Array.isArray(state?.notes) ? state.notes : [];
  const opTimestamp = typeof op.timestamp === 'number' && Number.isFinite(op.timestamp) ? op.timestamp : null;

  switch (op.type) {
    case 'shape:add': {
      const exists = currentShapes.some((s) => s.id === op.shape.id);
      const shapeWithTs = opTimestamp ? { ...op.shape, updatedAt: opTimestamp } : { ...op.shape };
      const nextShapes = exists
        ? currentShapes.map((s) => (s.id === op.shape.id ? shapeWithTs : s))
        : [...currentShapes, shapeWithTs];
      return { shapes: nextShapes, notes: currentNotes };
    }
    case 'shape:update': {
      const safeUpdates = sanitizeUpdates(op.updates);
      const nextShapes = currentShapes.map((s) => {
        if (s.id !== op.shapeId) return s;
        if (opTimestamp !== null && typeof s.updatedAt === 'number' && opTimestamp < s.updatedAt) {
          return s; // Stale update loses to newer timestamp (LWW)
        }
        return {
          ...s,
          ...safeUpdates,
          id: s.id,
          ...(opTimestamp !== null ? { updatedAt: opTimestamp } : {})
        };
      });
      return { shapes: nextShapes, notes: currentNotes };
    }
    case 'shape:remove': {
      const nextShapes = currentShapes.filter((s) => s.id !== op.shapeId);
      return { shapes: nextShapes, notes: currentNotes };
    }
    case 'note:add': {
      const exists = currentNotes.some((n) => n.id === op.note.id);
      const noteWithTs = opTimestamp ? { ...op.note, updatedAt: opTimestamp } : { ...op.note };
      const nextNotes = exists
        ? currentNotes.map((n) => (n.id === op.note.id ? noteWithTs : n))
        : [...currentNotes, noteWithTs];
      return { shapes: currentShapes, notes: nextNotes };
    }
    case 'note:update': {
      const safeUpdates = sanitizeUpdates(op.updates);
      const nextNotes = currentNotes.map((n) => {
        if (n.id !== op.noteId) return n;
        if (opTimestamp !== null && typeof n.updatedAt === 'number' && opTimestamp < n.updatedAt) {
          return n; // Stale update loses to newer timestamp (LWW)
        }
        return {
          ...n,
          ...safeUpdates,
          id: n.id,
          ...(opTimestamp !== null ? { updatedAt: opTimestamp } : {})
        };
      });
      return { shapes: currentShapes, notes: nextNotes };
    }
    case 'note:remove': {
      const nextNotes = currentNotes.filter((n) => n.id !== op.noteId);
      return { shapes: currentShapes, notes: nextNotes };
    }
    case 'board:clear': {
      return { shapes: [], notes: currentNotes };
    }
    default:
      return { shapes: currentShapes, notes: currentNotes };
  }
}

module.exports = {
  VALID_OP_TYPES,
  VALID_SHAPE_TYPES,
  validateOperation,
  applyOperation
};
