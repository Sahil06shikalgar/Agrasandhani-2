import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import {
  classifyPointerInput,
  createPencilTracker,
  getSmoothedPressure,
  isLikelyPalmTouch,
  isPenActiveNow,
  markPointerDown,
  markPointerUpOrCancel,
  shouldIgnoreTouchForPencil,
} from '../src/lib/pencilInput';
import { PdfPageView } from '../src/components/reader/PdfPageView';

describe('Apple Pencil & Palm Rejection Input', () => {
  it('rejects broad palm contacts and ignores touches while pen is active or recently lifted', () => {
    expect(isLikelyPalmTouch({ pointerType: 'touch', width: 28, height: 24 })).toBe(true);
    expect(isLikelyPalmTouch({ pointerType: 'touch', width: 10, height: 10 })).toBe(false);
    expect(isLikelyPalmTouch({ pointerType: 'pen', width: 32, height: 32 })).toBe(false);

    markPointerDown({ pointerId: 99, pointerType: 'pen', width: 2, height: 2 });
    expect(isPenActiveNow()).toBe(true);
    expect(
      shouldIgnoreTouchForPencil({ pointerType: 'touch', width: 8, height: 8 }, false)
    ).toBe(true);

    markPointerUpOrCancel({ pointerId: 99, pointerType: 'pen' });
    expect(isPenActiveNow()).toBe(false);
    // Still within recent-pen palm grace window
    expect(
      shouldIgnoreTouchForPencil({ pointerType: 'touch', width: 8, height: 8 }, false)
    ).toBe(true);
  });

  it('detects pencil vs hand vs palm and keeps sibling workspace trackers independent', () => {
    expect(classifyPointerInput({ pointerType: 'pen', width: 2, height: 2 })).toBe('pencil');
    expect(classifyPointerInput({ pointerType: 'touch', width: 10, height: 10 })).toBe('hand');
    expect(classifyPointerInput({ pointerType: 'touch', width: 28, height: 26 })).toBe('palm');

    const pdfTracker = createPencilTracker();
    const workspaceTracker = createPencilTracker();

    expect(pdfTracker.markDown({ pointerId: 1, pointerType: 'pen', width: 2, height: 2 })).toBe('pencil');
    expect(pdfTracker.isPenActive()).toBe(true);
    expect(workspaceTracker.isPenActive()).toBe(false);

    // Hand touch in sibling Workspace MUST NOT be blocked by Pencil active in PDF pane!
    expect(
      workspaceTracker.shouldIgnoreTouch({ pointerType: 'touch', width: 10, height: 10 }, false)
    ).toBe(false);
    // Broad palm touch is still rejected everywhere
    expect(
      workspaceTracker.shouldIgnoreTouch({ pointerType: 'touch', width: 28, height: 26 }, false)
    ).toBe(true);
  });

  it('smooths Apple Pencil pressure cleanly and ignores palm pointercancel mid-stroke in PdfPageView', () => {
    expect(getSmoothedPressure(0.8, 0.4, 'pen')).toBeCloseTo(0.62, 2);
    expect(getSmoothedPressure(0.5, undefined, 'touch')).toBeUndefined();

    const onFinishInkStroke = vi.fn();
    const fakePdfDoc = {
      getPage: async () => ({
        getViewport: ({ scale }: { scale: number }) => ({
          width: 612 * scale,
          height: 792 * scale,
        }),
        render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
        getTextContent: async () => ({ items: [] }),
      }),
    } as never;

    const { container } = render(
      React.createElement(PdfPageView, {
        pdfDoc: fakePdfDoc,
        documentId: 'doc_1',
        pageNumber: 1,
        scale: 1,
        referenceWidth: 612,
        annotations: [],
        selectedAnnotationId: null,
        searchQuery: '',
        isSearchActivePage: false,
        pulsingAnnotationId: null,
        activeTool: 'ink',
        activeStrokeColor: '#2563eb',
        activeStrokeWidth: 3,
        activeColorId: 'blue',
        pageText: '',
        isScannedDoc: false,
        totalPages: 1,
        pencilOnly: false,
        capturedArea: null,
        captureShapeMode: 'rect',
        onChangeCapturedArea: () => {},
        onCreateCapturedArea: () => {},
        onSendCapturedArea: () => {},
        onFinishInkStroke,
        onFinishShape: () => {},
        onPlaceTextNote: () => {},
        onSelectAnnotation: () => {},
        onMoveAnnotation: () => {},
        onEraseAnnotation: () => {},
        onSelectText: () => {},
        registerPageRef: () => {},
      })
    );

    const canvas = container.querySelector('.pdf-ink-canvas') as HTMLCanvasElement;
    canvas.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 612,
        height: 792,
        right: 612,
        bottom: 792,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    const dispatchPointer = (
      type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
      props: {
        pointerId: number;
        pointerType: 'pen' | 'touch' | 'mouse';
        clientX: number;
        clientY: number;
        pressure?: number;
        width?: number;
        height?: number;
      }
    ) => {
      const ev = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: props.clientX,
        clientY: props.clientY,
      });
      Object.defineProperties(ev, {
        pointerId: { value: props.pointerId },
        pointerType: { value: props.pointerType },
        pressure: { value: props.pressure ?? 0.5 },
        width: { value: props.width ?? 2 },
        height: { value: props.height ?? 2 },
      });
      fireEvent(canvas, ev);
    };

    // 1. Apple Pencil starts stroke (pointerId: 10)
    dispatchPointer('pointerdown', {
      pointerId: 10,
      pointerType: 'pen',
      clientX: 100,
      clientY: 100,
      pressure: 0.6,
    });
    dispatchPointer('pointermove', {
      pointerId: 10,
      pointerType: 'pen',
      clientX: 140,
      clientY: 130,
      pressure: 0.7,
    });

    // 2. Palm touches & gets cancelled by iPadOS while Pencil is still down!
    dispatchPointer('pointerdown', {
      pointerId: 20,
      pointerType: 'touch',
      width: 30,
      height: 30,
      clientX: 250,
      clientY: 300,
    });
    dispatchPointer('pointercancel', {
      pointerId: 20,
      pointerType: 'touch',
      clientX: 250,
      clientY: 300,
    });

    // 3. Apple Pencil continues and completes stroke -> MUST still emit all points!
    dispatchPointer('pointermove', {
      pointerId: 10,
      pointerType: 'pen',
      clientX: 200,
      clientY: 180,
      pressure: 0.75,
    });
    dispatchPointer('pointerup', {
      pointerId: 10,
      pointerType: 'pen',
      clientX: 200,
      clientY: 180,
      pressure: 0.75,
    });

    expect(onFinishInkStroke).toHaveBeenCalledTimes(1);
    expect(onFinishInkStroke.mock.calls[0][1].points.length).toBeGreaterThanOrEqual(3);
  });

  it('commits dense multi-reversal handwriting strokes without self-erasing prior ink', () => {
    const onFinishInkStroke = vi.fn();
    const onEraseAnnotation = vi.fn();
    const fakePdfDoc = {
      getPage: async () => ({
        getViewport: ({ scale }: { scale: number }) => ({
          width: 612 * scale,
          height: 792 * scale,
        }),
        render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
        getTextContent: async () => ({ items: [] }),
      }),
    } as never;

    const { container } = render(
      React.createElement(PdfPageView, {
        pdfDoc: fakePdfDoc,
        documentId: 'doc_1',
        pageNumber: 1,
        scale: 1,
        referenceWidth: 612,
        annotations: [
          {
            id: 'existing_ink',
            documentId: 'doc_1',
            pageNumber: 1,
            selectedText: '',
            annotationType: 'ink',
            color: 'blue',
            position: {
              rects: [],
              inkStrokes: [
                {
                  color: '#2563eb',
                  width: 3,
                  points: [
                    { x: 0.2, y: 0.2 },
                    { x: 0.28, y: 0.2 },
                  ],
                },
              ],
            },
            comment: '',
            authorId: 'u_1',
            authorName: 'Demo',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        selectedAnnotationId: null,
        searchQuery: '',
        isSearchActivePage: false,
        pulsingAnnotationId: null,
        activeTool: 'ink',
        activeStrokeColor: '#2563eb',
        activeStrokeWidth: 3,
        activeColorId: 'blue',
        pageText: '',
        isScannedDoc: false,
        totalPages: 1,
        pencilOnly: false,
        capturedArea: null,
        captureShapeMode: 'rect',
        onChangeCapturedArea: () => {},
        onCreateCapturedArea: () => {},
        onSendCapturedArea: () => {},
        onFinishInkStroke,
        onFinishShape: () => {},
        onPlaceTextNote: () => {},
        onSelectAnnotation: () => {},
        onMoveAnnotation: () => {},
        onEraseAnnotation,
        onSelectText: () => {},
        registerPageRef: () => {},
      })
    );

    const canvas = container.querySelector('.pdf-ink-canvas') as HTMLCanvasElement;
    canvas.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 612,
        height: 792,
        right: 612,
        bottom: 792,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    const dispatchPen = (type: 'pointerdown' | 'pointermove' | 'pointerup', x: number, y: number) => {
      const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
      Object.defineProperties(ev, {
        pointerId: { value: 77 },
        pointerType: { value: 'pen' },
        pressure: { value: 0.65 },
        width: { value: 2 },
        height: { value: 2 },
      });
      fireEvent(canvas, ev);
    };

    // Simulate dense handwritten letters ("mmmm") overlapping existing_ink coordinates
    dispatchPen('pointerdown', 120, 155);
    const zigzag = [
      [135, 145],
      [125, 165],
      [145, 145],
      [135, 165],
      [155, 145],
      [145, 165],
      [165, 145],
      [155, 165],
      [175, 145],
      [165, 165],
      [185, 145],
      [175, 165],
      [195, 155],
    ];
    for (const [px, py] of zigzag) {
      dispatchPen('pointermove', px, py);
    }
    dispatchPen('pointerup', 195, 155);

    expect(onEraseAnnotation).not.toHaveBeenCalled();
    expect(onFinishInkStroke).toHaveBeenCalledTimes(1);
    expect(onFinishInkStroke.mock.calls[0][1].points.length).toBeGreaterThanOrEqual(12);
  });
});
