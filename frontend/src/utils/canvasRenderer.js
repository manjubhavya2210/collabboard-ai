/**
 * Pure 2D canvas drawing routines.
 */

function wrapLabelLines(ctx, text, maxWidth, maxLines = 3) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const measure = (str) =>
    typeof ctx.measureText === 'function' ? ctx.measureText(str).width : str.length * 7;

  const lines = [];
  let currentLine = '';

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (measure(candidate) > maxWidth && currentLine) {
      lines.push(currentLine);
      currentLine = word;
      if (lines.length === maxLines) {
        currentLine = '';
        break;
      }
    } else {
      currentLine = candidate;
    }
  }

  if (currentLine && lines.length < maxLines) {
    lines.push(currentLine);
  }

  // Trim last line gently with ellipsis if words still exceeded maxLines
  if (lines.length === maxLines) {
    const lastIdx = maxLines - 1;
    let line = lines[lastIdx];
    while (measure(line) > maxWidth && line.length > 3) {
      line = `${line.slice(0, -2)}…`;
    }
    lines[lastIdx] = line;
  }

  return lines;
}

function drawCenteredShapeLabel(ctx, label, centerX, centerY, boxWidth, boxHeight) {
  if (!label || typeof ctx.fillText !== 'function') return;
  const paddingX = 10;
  const maxWidth = Math.max(24, boxWidth - paddingX * 2);
  const lineHeight = 16;
  const maxLines = Math.max(1, Math.min(3, Math.floor((boxHeight - 10) / lineHeight)));
  const lines = wrapLabelLines(ctx, label, maxWidth, maxLines);
  if (lines.length === 0) return;

  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.font = '600 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const totalHeight = lines.length * lineHeight;
  const firstLineY = centerY - totalHeight / 2 + lineHeight / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, centerX, firstLineY + idx * lineHeight);
  });
  ctx.restore();
}

function drawLineArrowhead(ctx, x1, y1, x2, y2, color) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (Math.hypot(dx, dy) < 6) return;

  const angle = Math.atan2(dy, dx);
  const headLen = 10;
  const spread = Math.PI / 7;

  ctx.save();
  ctx.fillStyle = color || '#475569';
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLen * Math.cos(angle - spread),
    y2 - headLen * Math.sin(angle - spread)
  );
  ctx.lineTo(
    x2 - headLen * Math.cos(angle + spread),
    y2 - headLen * Math.sin(angle + spread)
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawLineLabel(ctx, label, x1, y1, x2, y2) {
  if (!label || typeof ctx.fillText !== 'function') return;
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;
  const trimmed = String(label).trim();
  if (!trimmed) return;

  ctx.save();
  ctx.font = '500 11px sans-serif';
  const textWidth =
    typeof ctx.measureText === 'function' ? ctx.measureText(trimmed).width : trimmed.length * 6;
  const padX = 5;
  const boxW = textWidth + padX * 2;
  const boxH = 18;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(midX - boxW / 2, midY - boxH / 2, boxW, boxH);
  ctx.fillStyle = '#334155';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(trimmed, midX, midY);
  ctx.restore();
}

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
      if (shape.arrowhead) {
        drawLineArrowhead(ctx, shape.x1, shape.y1, shape.x2, shape.y2, shape.color);
      }
      if (shape.label) {
        drawLineLabel(ctx, shape.label, shape.x1, shape.y1, shape.x2, shape.y2);
      }
      break;
    }
    case 'rectangle': {
      if (shape.fillColor && typeof ctx.fillRect === 'function') {
        ctx.save();
        ctx.fillStyle = shape.fillColor;
        ctx.fillRect(shape.x, shape.y, shape.width, shape.height);
        ctx.restore();
      }
      ctx.beginPath();
      ctx.strokeRect(shape.x, shape.y, shape.width, shape.height);
      if (shape.label) {
        const normX = shape.width >= 0 ? shape.x : shape.x + shape.width;
        const normY = shape.height >= 0 ? shape.y : shape.y + shape.height;
        const absW = Math.abs(shape.width || 0);
        const absH = Math.abs(shape.height || 0);
        drawCenteredShapeLabel(ctx, shape.label, normX + absW / 2, normY + absH / 2, absW, absH);
      }
      break;
    }
    case 'ellipse': {
      const rx = Math.abs(shape.rx || 0);
      const ry = Math.abs(shape.ry || 0);
      if (rx > 0 && ry > 0) {
        ctx.beginPath();
        ctx.ellipse(shape.cx, shape.cy, rx, ry, 0, 0, 2 * Math.PI);
        if (shape.fillColor) {
          ctx.save();
          ctx.fillStyle = shape.fillColor;
          ctx.fill();
          ctx.restore();
        }
        ctx.stroke();
        if (shape.label) {
          drawCenteredShapeLabel(ctx, shape.label, shape.cx, shape.cy, rx * 1.45, ry * 1.45);
        }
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
