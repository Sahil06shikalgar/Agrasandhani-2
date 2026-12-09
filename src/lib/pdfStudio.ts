import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {
  PageOrderEdit,
  PdfAnnotation,
  RedactionBox,
} from '../types/agrasandhani';
import { loadPdfBytes } from './storage';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/**
 * Moves the item at `index` one step up (-1) or down (+1) in an ordering
 * list (e.g. the PDF merge queue), clamping at both ends. Returns a new
 * array; the input is never mutated.
 */
export function moveItemInOrder<T>(
  items: readonly T[],
  index: number,
  direction: -1 | 1
): T[] {
  const next = [...items];
  const target = index + direction;
  if (index < 0 || index >= next.length || target < 0 || target >= next.length) {
    return next;
  }
  const tmp = next[index];
  next[index] = next[target];
  next[target] = tmp;
  return next;
}

export async function mergePdfDocuments(pdfBuffers: Uint8Array[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const targetWidth = 612;
  for (const bytes of pdfBuffers) {
    const srcDoc = await PDFDocument.load(bytes);
    const pages = srcDoc.getPages();
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      const { width, height } = page.getSize();
      if (Math.abs(width - targetWidth) <= 20) {
        const [copied] = await out.copyPages(srcDoc, [i]);
        out.addPage(copied);
      } else {
        const scale = targetWidth / Math.max(1, width);
        const scaledHeight = Math.max(100, Math.round(height * scale));
        const embedded = await out.embedPage(page);
        out
          .addPage([targetWidth, scaledHeight])
          .drawPage(embedded, { x: 0, y: 0, width: targetWidth, height: scaledHeight });
      }
    }
  }
  return out.save();
}

export async function organizePdfPages(
  bytes: Uint8Array,
  edits: PageOrderEdit[]
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(bytes);
  const out = await PDFDocument.create();
  const indices = edits.map((e) => e.pageIndex);
  const copied = await out.copyPages(srcDoc, indices);
  copied.forEach((page, i) => {
    const delta = edits[i]?.rotateDeltaDeg ?? 0;
    if (delta !== 0) {
      const currentAngle = page.getRotation().angle;
      page.setRotation(degrees((currentAngle + delta) % 360));
    }
    out.addPage(page);
  });
  return out.save();
}

export async function extractPdfPages(
  bytes: Uint8Array,
  pageIndices: number[]
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(bytes);
  const out = await PDFDocument.create();
  const valid = pageIndices.filter((idx) => idx >= 0 && idx < srcDoc.getPageCount());
  const copied = await out.copyPages(srcDoc, valid);
  copied.forEach((p) => out.addPage(p));
  return out.save();
}

export async function watermarkPdf(
  bytes: Uint8Array,
  watermarkText: string
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    page.drawText(watermarkText, {
      x: width * 0.18,
      y: height * 0.48,
      size: Math.min(46, width * 0.08),
      font,
      color: rgb(0.55, 0.55, 0.6),
      opacity: 0.28,
      rotate: degrees(35),
    });
  }
  return doc.save();
}

export async function bakeAnnotationsAndRedactions(
  bytes: Uint8Array,
  annotations: PdfAnnotation[],
  redactions: RedactionBox[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  const pages = doc.getPages();
  const colorMap = {
    yellow: rgb(0.98, 0.85, 0.2),
    blue: rgb(0.25, 0.52, 0.96),
    green: rgb(0.2, 0.78, 0.42),
    pink: rgb(0.95, 0.45, 0.68),
  };

  for (const ann of annotations) {
    const page = pages[ann.pageNumber - 1];
    if (!page) continue;
    const { width, height } = page.getSize();
    const color = colorMap[ann.color] ?? colorMap.yellow;

    if (ann.annotationType === 'highlight') {
      for (const r of ann.position.rects) {
        page.drawRectangle({
          x: r.x * width,
          y: height - (r.y + r.height) * height,
          width: r.width * width,
          height: r.height * height,
          color,
          opacity: 0.32,
        });
      }
    } else if (ann.annotationType === 'underline') {
      for (const r of ann.position.rects) {
        const y = height - (r.y + r.height) * height;
        page.drawLine({
          start: { x: r.x * width, y },
          end: { x: (r.x + r.width) * width, y },
          thickness: 1.5,
          color,
        });
      }
    }
  }

  for (const box of redactions) {
    const page = pages[box.pageNumber - 1];
    if (!page) continue;
    const { width, height } = page.getSize();
    page.drawRectangle({
      x: box.x * width,
      y: height - (box.y + box.height) * height,
      width: box.width * width,
      height: box.height * height,
      color: rgb(0, 0, 0),
      opacity: 1,
    });
  }

  return doc.save();
}

export async function imageFileToPdfBytes(file: File): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const raw = new Uint8Array(await file.arrayBuffer());
  let embeddedImage;

  if (file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name)) {
    embeddedImage = await doc.embedJpg(raw);
  } else if (file.type === 'image/png' || /\.png$/i.test(file.name)) {
    embeddedImage = await doc.embedPng(raw);
  } else {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not process image.');
    ctx.drawImage(bitmap, 0, 0);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Image conversion failed.'))),
        'image/png'
      );
    });
    embeddedImage = await doc.embedPng(new Uint8Array(await pngBlob.arrayBuffer()));
  }

  const pageWidth = 612;
  const pageHeight = Math.max(
    100,
    Math.round((embeddedImage.height / Math.max(1, embeddedImage.width)) * pageWidth)
  );
  doc
    .addPage([pageWidth, pageHeight])
    .drawImage(embeddedImage, { x: 0, y: 0, width: pageWidth, height: pageHeight });
  return doc.save();
}

function sanitizePdfPlainText(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
}

export async function createPdfFromText(
  title: string,
  body: string
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pageWidth = 612;
  const pageHeight = 792;
  const margin = 52;
  const maxLineWidth = pageWidth - margin * 2;
  const lineHeight = 16;

  let page = doc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const cleanTitle = sanitizePdfPlainText(title.trim() || 'Untitled Document');
  page.drawText(cleanTitle, {
    x: margin,
    y,
    size: 18,
    font: fontBold,
    color: rgb(0.08, 0.08, 0.12),
  });
  y -= 26;

  const lines = sanitizePdfPlainText(body || '').split(/\r?\n/);
  for (const rawLine of lines) {
    if (!rawLine.trim()) {
      y -= lineHeight * 0.7;
      if (y < margin + lineHeight) {
        page = doc.addPage([pageWidth, pageHeight]);
        y = pageHeight - margin;
      }
      continue;
    }

    const words = rawLine.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (fontRegular.widthOfTextAtSize(candidate, 11.5) <= maxLineWidth) {
        current = candidate;
      } else {
        if (y < margin + lineHeight) {
          page = doc.addPage([pageWidth, pageHeight]);
          y = pageHeight - margin;
        }
        page.drawText(current, {
          x: margin,
          y,
          size: 11.5,
          font: fontRegular,
          color: rgb(0.1, 0.1, 0.12),
        });
        y -= lineHeight;
        current = word;
      }
    }
    if (current) {
      if (y < margin + lineHeight) {
        page = doc.addPage([pageWidth, pageHeight]);
        y = pageHeight - margin;
      }
      page.drawText(current, {
        x: margin,
        y,
        size: 11.5,
        font: fontRegular,
        color: rgb(0.1, 0.1, 0.12),
      });
      y -= lineHeight;
    }
  }

  return doc.save();
}

export async function inspectPdfDocument(
  bytes: Uint8Array,
  fileName: string
): Promise<{ pageCount: number; isScanned: boolean }> {
  const header = new TextDecoder().decode(bytes.slice(0, 1024));
  if (!header.includes('%PDF-')) {
    throw new Error(`"${fileName}" is not a valid PDF file.`);
  }
  try {
    const doc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
    const pageCount = doc.numPages;
    let charCount = 0;
    try {
      const samplePages = Math.min(pageCount, 3);
      for (let p = 1; p <= samplePages; p++) {
        const page = await doc.getPage(p);
        const textContent = await page.getTextContent();
        for (const item of textContent.items) {
          if ('str' in item) {
            charCount += item.str.trim().length;
          }
        }
      }
    } catch {
      charCount = 0;
    }
    await doc.destroy();
    return { pageCount, isScanned: charCount < 12 };
  } catch {
    throw new Error(
      `Could not open "${fileName}". The PDF may be corrupted or password-protected.`
    );
  }
}

export async function extractPdfSentences(documentId: string): Promise<string[]> {
  const bytes = await loadPdfBytes(documentId);
  if (!bytes) return [];
  const doc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const sentences: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const text = content.items
      .map((it) => ('str' in it ? it.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) {
      text.split(/(?<=[.!?])\s+/).forEach((s) => sentences.push(`[p.${p}] ${s}`));
    }
  }
  await doc.destroy();
  return sentences;
}
