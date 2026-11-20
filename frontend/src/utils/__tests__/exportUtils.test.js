import { describe, it, expect, vi } from 'vitest';
import { drawStickyNoteOnCanvas } from '../canvasRenderer';
import { exportBoardAsPNG } from '../exportUtils';

describe('exportUtils & drawStickyNoteOnCanvas', () => {
  it('draws a sticky note onto canvas with wrapped text without errors', () => {
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      measureText: vi.fn(() => ({ width: 50 })),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arcTo: vi.fn(),
      closePath: vi.fn()
    };

    const note = {
      id: 'n1',
      x: 50,
      y: 60,
      width: 180,
      height: 180,
      color: '#fef08a',
      text: 'First line of note\nSecond long line of text that needs to wrap properly'
    };

    expect(() => drawStickyNoteOnCanvas(mockCtx, note)).not.toThrow();
    expect(mockCtx.save).toHaveBeenCalled();
    expect(mockCtx.fillText).toHaveBeenCalled();
    expect(mockCtx.restore).toHaveBeenCalled();
  });

  it('runs exportBoardAsPNG and triggers download', () => {
    const mockToDataURL = vi.fn(() => 'data:image/png;base64,fake');
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      measureText: vi.fn(() => ({ width: 50 })),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arcTo: vi.fn(),
      closePath: vi.fn()
    };

    const origCreateElement = document.createElement.bind(document);

    vi.spyOn(document, 'createElement').mockImplementation((tagName) => {
      if (tagName === 'canvas') {
        const canvas = origCreateElement('canvas');
        canvas.toDataURL = mockToDataURL;
        canvas.getContext = vi.fn(() => mockCtx);
        return canvas;
      }
      if (tagName === 'a') {
        const a = origCreateElement('a');
        a.click = vi.fn();
        return a;
      }
      return origCreateElement(tagName);
    });

    const shapes = [{ id: 's1', type: 'pen', points: [{ x: 10, y: 10 }, { x: 20, y: 20 }] }];
    const notes = [{ id: 'n1', x: 100, y: 100, text: 'Export test note', color: '#fed7aa' }];

    expect(() => exportBoardAsPNG('TestBoard', shapes, notes)).not.toThrow();
    expect(mockToDataURL).toHaveBeenCalledWith('image/png');

    vi.restoreAllMocks();
  });
});
