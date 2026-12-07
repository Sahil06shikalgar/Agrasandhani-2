import type {
  HighlightColor,
  NormalizedRect,
  PdfAnnotation,
  Point2D,
  ProjectDocument,
  ShapeGeometry,
  ShapeKind,
} from '../../types/agrasandhani';

export type ReaderTool =
  | 'text-select'
  | 'ink'
  | 'capture-area'
  | 'move'
  | 'text-note'
  | 'eraser'
  | ShapeKind;

export type CaptureShapeMode = 'rect' | 'ellipse' | 'triangle' | 'freehand';

export interface CapturedArea {
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
  shapeMode?: CaptureShapeMode;
  points?: Point2D[];
}

export interface TextSelectionInfo {
  pageNumber: number;
  text: string;
  surroundingContext: string;
  rects: NormalizedRect[];
  anchorX: number;
  anchorY: number;
}

export interface TextBookmark {
  id: string;
  pageNumber: number;
  label: string;
  text: string;
}

export type ExtendedProjectDocument = ProjectDocument & {
  folder?: string;
  textBookmarks?: TextBookmark[];
  bookmarkedPages?: number[];
};

export const ANNOTATION_COLOR_HEX: Record<string, string> = {
  yellow: '#eab308',
  blue: '#2563eb',
  green: '#16a34a',
  pink: '#db2777',
  red: '#dc2626',
  dark: '#111827',
};

export const HIGHLIGHT_COLOR_OPTIONS: Array<{
  id: HighlightColor;
  label: string;
  hex: string;
}> = [
  { id: 'yellow', label: 'Yellow', hex: '#eab308' },
  { id: 'blue', label: 'Blue', hex: '#2563eb' },
  { id: 'green', label: 'Green', hex: '#16a34a' },
  { id: 'pink', label: 'Red / Pink', hex: '#dc2626' },
];

export const INK_STROKE_COLORS: string[] = [
  '#eab308',
  '#2563eb',
  '#16a34a',
  '#dc2626',
  '#111827',
];

export const INK_STROKE_WIDTHS: number[] = [2, 3, 5, 8];

export function getAnnotationColor(ann: PdfAnnotation): string {
  return ann.strokeColor || ANNOTATION_COLOR_HEX[ann.color] || '#2563eb';
}

export function drawShapeOnContext(
  ctx: CanvasRenderingContext2D,
  shape: ShapeGeometry,
  width: number,
  height: number,
  color: string,
  lineWidth: number
): void {
  const x1 = shape.x1 * width;
  const y1 = shape.y1 * height;
  const x2 = shape.x2 * width;
  const y2 = shape.y2 * height;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (shape.kind === 'rect') {
    const rx = Math.min(x1, x2);
    const ry = Math.min(y1, y2);
    ctx.strokeRect(rx, ry, Math.abs(x2 - x1), Math.abs(y2 - y1));
  } else if (shape.kind === 'ellipse') {
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const rx = Math.max(2, Math.abs(x2 - x1) / 2);
    const ry = Math.max(2, Math.abs(y2 - y1) / 2);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (shape.kind === 'triangle') {
    const topX = (x1 + x2) / 2;
    const topY = Math.min(y1, y2);
    const botY = Math.max(y1, y2);
    const leftX = Math.min(x1, x2);
    const rightX = Math.max(x1, x2);
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.lineTo(rightX, botY);
    ctx.lineTo(leftX, botY);
    ctx.closePath();
    ctx.stroke();
  } else if (shape.kind === 'line') {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  } else if (shape.kind === 'arrow') {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = Math.max(10, lineWidth * 3.5);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - headLen * Math.cos(angle - Math.PI / 6),
      y2 - headLen * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      x2 - headLen * Math.cos(angle + Math.PI / 6),
      y2 - headLen * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

export function drawAnnotationsOnCanvas(
  ctx: CanvasRenderingContext2D,
  annotations: PdfAnnotation[],
  width: number,
  height: number,
  scale = 1
): void {
  for (const ann of annotations) {
    const color = getAnnotationColor(ann);
    const lineWidth = (ann.strokeWidth ?? 2.5) * scale;

    if (ann.annotationType === 'highlight') {
      ctx.save();
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.28;
      for (const r of ann.position.rects) {
        ctx.fillRect(r.x * width, r.y * height, r.width * width, r.height * height);
      }
      ctx.restore();
    } else if (ann.annotationType === 'underline') {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5 * scale;
      for (const r of ann.position.rects) {
        const y = (r.y + r.height) * height;
        ctx.beginPath();
        ctx.moveTo(r.x * width, y);
        ctx.lineTo((r.x + r.width) * width, y);
        ctx.stroke();
      }
      ctx.restore();
    } else if (ann.annotationType === 'shape' && ann.position.shape) {
      drawShapeOnContext(ctx, ann.position.shape, width, height, color, lineWidth);
    } else if (ann.annotationType === 'ink') {
      for (const stroke of ann.position.inkStrokes ?? []) {
        if (stroke.points.length < 2) continue;
        const baseWidth = (stroke.width || 2.5) * scale;
        const hasPressure = stroke.points.some((pt) => pt.p !== undefined);
        ctx.save();
        ctx.strokeStyle = stroke.color || color;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (hasPressure) {
          for (let i = 1; i < stroke.points.length; i++) {
            const p0 = stroke.points[i - 1];
            const p1 = stroke.points[i];
            const pressure = ((p0.p ?? 0.5) + (p1.p ?? 0.5)) * 0.5;
            ctx.beginPath();
            ctx.lineWidth = Math.max(0.75 * scale, baseWidth * (0.55 + pressure * 0.9));
            ctx.globalAlpha = Math.min(1, 0.72 + pressure * 0.28);
            ctx.moveTo(p0.x * width, p0.y * height);
            ctx.lineTo(p1.x * width, p1.y * height);
            ctx.stroke();
          }
        } else {
          ctx.beginPath();
          ctx.lineWidth = baseWidth;
          ctx.moveTo(stroke.points[0].x * width, stroke.points[0].y * height);
          for (let i = 1; i < stroke.points.length; i++) {
            ctx.lineTo(stroke.points[i].x * width, stroke.points[i].y * height);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    } else if (ann.annotationType === 'text-note' && ann.position.rects[0]) {
      const r = ann.position.rects[0];
      const x = r.x * width;
      const y = r.y * height;
      const label = ann.comment || ann.selectedText || 'Note';
      ctx.save();
      ctx.font = `600 ${13 * scale}px Inter, sans-serif`;
      const pad = 8 * scale;
      const boxWidth = Math.min(width * 0.45, ctx.measureText(label).width + pad * 2);
      const boxHeight = 26 * scale;
      ctx.fillStyle = '#fef9c3';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5 * scale;
      ctx.fillRect(x, y, boxWidth, boxHeight);
      ctx.strokeRect(x, y, boxWidth, boxHeight);
      ctx.fillStyle = '#111827';
      ctx.fillText(label, x + pad, y + 17 * scale, boxWidth - pad * 2);
      ctx.restore();
    }
  }
}
