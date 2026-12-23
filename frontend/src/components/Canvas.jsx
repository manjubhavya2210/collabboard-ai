import React, { useRef, useEffect, useState, useCallback } from 'react';
import { drawShape, drawAll } from '../utils/canvasRenderer';

export default function Canvas({
  shapes = [],
  activeTool = 'pen',
  color = '#000000',
  strokeWidth = 2,
  onCommitShape,
  onCursorMove,
  readOnly = false
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const currentShapeRef = useRef(null);
  const lastCursorSentRef = useRef(0);
  const shapesRef = useRef(shapes);
  shapesRef.current = shapes;
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });

  // Handle Resize and DevicePixelRatio
  const updateCanvasDimensions = useCallback(() => {
    if (!containerRef.current || !canvasRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    const width = Math.max(300, Math.floor(rect.width));
    const height = Math.max(300, Math.floor(rect.height));

    setDimensions({ width, height });

    const canvas = canvasRef.current;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.resetTransform?.();
      ctx.scale(dpr, dpr);
      drawAll(ctx, shapesRef.current, width, height);
      if (currentShapeRef.current) {
        drawShape(ctx, currentShapeRef.current);
      }
    }
  }, []);

  useEffect(() => {
    updateCanvasDimensions();
    const observer = new ResizeObserver(() => {
      updateCanvasDimensions();
    });
    if (containerRef.current) {
      observer.observe(containerRef.current);
    }
    return () => observer.disconnect();
  }, [updateCanvasDimensions]);

  // Cancel any active stroke if permissions change to read-only mid-draw
  useEffect(() => {
    if (readOnly) {
      isDrawingRef.current = false;
      currentShapeRef.current = null;
    }
  }, [readOnly]);

  // Redraw when shapes change
  useEffect(() => {
    if (!canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.resetTransform?.();
    ctx.scale(dpr, dpr);
    drawAll(ctx, shapes, dimensions.width, dimensions.height);
  }, [shapes, dimensions]);

  // Pointer position helper
  const getCoordinates = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  };

  const handlePointerDown = (e) => {
    if (readOnly || e.button !== 0) return; // Read-only or non-primary mouse button
    isDrawingRef.current = true;
    const { x, y } = getCoordinates(e);

    const baseShape = {
      id: Date.now() + Math.random().toString(36).substring(2, 6),
      color,
      strokeWidth
    };

    switch (activeTool) {
      case 'pen':
      case 'eraser':
        currentShapeRef.current = {
          ...baseShape,
          type: activeTool,
          points: [{ x, y }]
        };
        break;
      case 'line':
        currentShapeRef.current = {
          ...baseShape,
          type: 'line',
          x1: x,
          y1: y,
          x2: x,
          y2: y
        };
        break;
      case 'rectangle':
        currentShapeRef.current = {
          ...baseShape,
          type: 'rectangle',
          x,
          y,
          width: 0,
          height: 0
        };
        break;
      case 'ellipse':
        currentShapeRef.current = {
          ...baseShape,
          type: 'ellipse',
          cx: x,
          cy: y,
          rx: 0,
          ry: 0
        };
        break;
      default:
        break;
    }
  };

  const handlePointerMove = (e) => {
    const { x, y } = getCoordinates(e);

    // Emit live cursor coordinates (throttled ~30ms)
    if (typeof onCursorMove === 'function') {
      const now = Date.now();
      if (now - lastCursorSentRef.current >= 30) {
        lastCursorSentRef.current = now;
        onCursorMove(Math.round(x), Math.round(y));
      }
    }

    if (!isDrawingRef.current || !currentShapeRef.current || !canvasRef.current) return;
    const shape = currentShapeRef.current;

    switch (shape.type) {
      case 'pen':
      case 'eraser':
        shape.points.push({ x, y });
        break;
      case 'line':
        shape.x2 = x;
        shape.y2 = y;
        break;
      case 'rectangle':
        shape.width = x - shape.x;
        shape.height = y - shape.y;
        break;
      case 'ellipse':
        shape.rx = Math.abs(x - shape.cx);
        shape.ry = Math.abs(y - shape.cy);
        break;
      default:
        break;
    }

    // Render frame preview
    const ctx = canvasRef.current.getContext('2d');
    if (ctx) {
      const dpr = window.devicePixelRatio || 1;
      ctx.resetTransform?.();
      ctx.scale(dpr, dpr);
      drawAll(ctx, shapes, dimensions.width, dimensions.height);
      drawShape(ctx, shape);
    }
  };

  const finishDrawing = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    if (currentShapeRef.current) {
      onCommitShape(currentShapeRef.current);
      currentShapeRef.current = null;
    }
  };

  return (
    <div className="canvas-wrapper" ref={containerRef}>
      <canvas
        ref={canvasRef}
        className={`whiteboard-canvas ${readOnly ? 'cursor-readonly' : `cursor-${activeTool}`}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrawing}
        onPointerLeave={finishDrawing}
      />
    </div>
  );
}
