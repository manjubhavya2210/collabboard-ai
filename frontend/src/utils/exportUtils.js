import { drawShape, drawStickyNoteOnCanvas } from './canvasRenderer';

/**
 * Exports the whiteboard (shapes + sticky notes) as a high-quality PNG.
 */
export function exportBoardAsPNG(boardName = 'collabboard', shapes = [], notes = [], customWidth, customHeight) {
  let maxX = 1920;
  let maxY = 1080;

  // Dynamically expand bounds if shapes or notes extend beyond default viewport
  if (Array.isArray(shapes)) {
    for (const shape of shapes) {
      if (shape.type === 'pen' || shape.type === 'eraser') {
        for (const pt of (shape.points || [])) {
          if (pt.x > maxX) maxX = pt.x + 100;
          if (pt.y > maxY) maxY = pt.y + 100;
        }
      } else if (shape.type === 'line') {
        if (shape.x1 > maxX) maxX = shape.x1 + 100;
        if (shape.x2 > maxX) maxX = shape.x2 + 100;
        if (shape.y1 > maxY) maxY = shape.y1 + 100;
        if (shape.y2 > maxY) maxY = shape.y2 + 100;
      } else if (shape.type === 'rectangle') {
        const right = shape.width >= 0 ? shape.x + shape.width : shape.x;
        const bottom = shape.height >= 0 ? shape.y + shape.height : shape.y;
        if (right > maxX) maxX = right + 100;
        if (bottom > maxY) maxY = bottom + 100;
      } else if (shape.type === 'ellipse') {
        const right = shape.cx + Math.abs(shape.rx || 0);
        const bottom = shape.cy + Math.abs(shape.ry || 0);
        if (right > maxX) maxX = right + 100;
        if (bottom > maxY) maxY = bottom + 100;
      }
    }
  }

  if (Array.isArray(notes)) {
    for (const note of notes) {
      const right = (note.x || 0) + (note.width || 180);
      const bottom = (note.y || 0) + (note.height || 180);
      if (right > maxX) maxX = right + 100;
      if (bottom > maxY) maxY = bottom + 100;
    }
  }

  const width = customWidth || Math.ceil(maxX);
  const height = customHeight || Math.ceil(maxY);

  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = width;
  exportCanvas.height = height;
  const ctx = exportCanvas.getContext('2d');

  if (!ctx) {
    console.error('Failed to get 2D context for PNG export');
    return;
  }

  // 1. Draw white background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // 2. Draw all shapes
  if (Array.isArray(shapes)) {
    for (const shape of shapes) {
      drawShape(ctx, shape);
    }
  }

  // 3. Draw all sticky notes
  if (Array.isArray(notes)) {
    for (const note of notes) {
      drawStickyNoteOnCanvas(ctx, note);
    }
  }

  // 4. Trigger download
  const dataUrl = exportCanvas.toDataURL('image/png');
  const link = document.createElement('a');
  const safeName = (boardName || 'board').replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
  link.download = `${safeName}-${Date.now()}.png`;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
