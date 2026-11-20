/**
 * Pure 2D canvas drawing routines.
 */

export function drawShape(ctx, shape) {
  ctx.save();

  if (shape.type === 'eraser') {
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = shape.strokeWidth || 16;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (shape.points && shape.points.length > 0) {
      if (shape.points.length === 1) {
        ctx.beginPath();
        ctx.arc(shape.points[0].x, shape.points[0].y, (shape.strokeWidth || 16) / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(shape.points[0].x, shape.points[0].y);
        for (let i = 1; i < shape.points.length; i++) {
          ctx.lineTo(shape.points[i].x, shape.points[i].y);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  ctx.strokeStyle = shape.color || '#000000';
  ctx.fillStyle = shape.color || '#000000';
  ctx.lineWidth = shape.strokeWidth || 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (shape.type) {
    case 'pen': {
      if (shape.points && shape.points.length > 0) {
        if (shape.points.length === 1) {
          ctx.beginPath();
          ctx.arc(shape.points[0].x, shape.points[0].y, (shape.strokeWidth || 2) / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(shape.points[0].x, shape.points[0].y);
          for (let i = 1; i < shape.points.length; i++) {
            ctx.lineTo(shape.points[i].x, shape.points[i].y);
          }
          ctx.stroke();
        }
      }
      break;
    }
    case 'line': {
      ctx.beginPath();
      ctx.moveTo(shape.x1, shape.y1);
      ctx.lineTo(shape.x2, shape.y2);
      ctx.stroke();
      break;
    }
    case 'rectangle': {
      ctx.beginPath();
      ctx.strokeRect(shape.x, shape.y, shape.width, shape.height);
      break;
    }
    case 'ellipse': {
      const rx = Math.abs(shape.rx || 0);
      const ry = Math.abs(shape.ry || 0);
      if (rx > 0 && ry > 0) {
        ctx.beginPath();
        ctx.ellipse(shape.cx, shape.cy, rx, ry, 0, 0, 2 * Math.PI);
        ctx.stroke();
      }
      break;
    }
    default:
      break;
  }

  ctx.restore();
}

export function drawAll(ctx, shapes, width, height) {
  ctx.clearRect(0, 0, width, height);
  if (!shapes || !Array.isArray(shapes)) return;
  for (const shape of shapes) {
    drawShape(ctx, shape);
  }
}

/**
 * Draws a sticky note onto a canvas context (used for PNG export).
 */
export function drawStickyNoteOnCanvas(ctx, note) {
  ctx.save();
  const x = note.x || 0;
  const y = note.y || 0;
  const width = note.width || 180;
  const height = note.height || 180;
  const radius = 8;

  // Note shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.15)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = 4;

  // Background rounded rect
  ctx.fillStyle = note.color || '#fef08a';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, radius);
  } else {
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.arcTo(x + width, y, x + width, y + radius, radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.arcTo(x + width, y + height, x + width - radius, y + height, radius);
    ctx.lineTo(x + radius, y + height);
    ctx.arcTo(x, y + height, x, y + height - radius, radius);
    ctx.lineTo(x, y + radius);
    ctx.arcTo(x, y, x + radius, y, radius);
    ctx.closePath();
  }
  ctx.fill();

  // Reset shadow for text
  ctx.shadowColor = 'transparent';

  // Note header line
  ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
  ctx.fillRect(x, y, width, 24);

  // Note text with simple word wrapping
  ctx.fillStyle = '#1f2937';
  ctx.font = '14px sans-serif';
  ctx.textBaseline = 'top';

  const padding = 12;
  const maxWidth = width - padding * 2;
  const lineHeight = 18;
  const textX = x + padding;
  let textY = y + 32;

  const text = note.text || '';
  const lines = text.split('\n');

  for (const line of lines) {
    const words = line.split(' ');
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine.length > 0 ? `${currentLine} ${word}` : word;
      const metrics = ctx.measureText(testLine);
      if (metrics.width > maxWidth && currentLine.length > 0) {
        ctx.fillText(currentLine, textX, textY);
        currentLine = word;
        textY += lineHeight;
        if (textY + lineHeight > y + height - padding) break;
      } else {
        currentLine = testLine;
      }
    }
    if (currentLine.length > 0 && textY + lineHeight <= y + height - padding) {
      ctx.fillText(currentLine, textX, textY);
      textY += lineHeight;
    }
    if (textY + lineHeight > y + height - padding) break;
  }

  ctx.restore();
}
