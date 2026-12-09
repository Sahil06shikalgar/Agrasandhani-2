import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { buildTextPdfBytes, SAMPLE_DOCS } from '../src/lib/sampleData';
import {
  bakeAnnotationsAndRedactions,
  createPdfFromText,
  extractPdfPages,
  mergePdfDocuments,
  moveItemInOrder,
  organizePdfPages,
  watermarkPdf,
} from '../src/lib/pdfStudio';
import {
  ensureUserProjectsSeeded,
  loadPdfBytes,
  loadWorkspaceData,
} from '../src/lib/storage';

describe('moveItemInOrder (merge queue reorder)', () => {
  it('moves an item up and down by swapping with its neighbour', () => {
    expect(moveItemInOrder(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveItemInOrder(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
  });

  it('clamps at both ends without mutating the input', () => {
    const items = ['a', 'b'];
    expect(moveItemInOrder(items, 0, -1)).toEqual(['a', 'b']);
    expect(moveItemInOrder(items, 1, 1)).toEqual(['a', 'b']);
    expect(moveItemInOrder(items, 5, 1)).toEqual(['a', 'b']);
    expect(items).toEqual(['a', 'b']);
  });
});

describe('Agrasandhani Sample Data & PDF Studio', () => {
  it('generates valid multi-page sample PDFs matching Agrasandhani defaults', async () => {
    const bytes = new Uint8Array(
      buildTextPdfBytes(SAMPLE_DOCS[0].title, SAMPLE_DOCS[0].pages)
    );
    const header = new TextDecoder().decode(bytes.slice(0, 10));
    expect(header.startsWith('%PDF-1.4')).toBe(true);

    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBe(2);
  });

  it('creates, merges, organizes/rotates, splits, watermarks, and bakes annotations into PDFs', async () => {
    const pdfA = await createPdfFromText('Doc Alpha', 'First line\n\nSecond paragraph.');
    const pdfB = await createPdfFromText('Doc Beta', 'Beta content line.');

    const merged = await mergePdfDocuments([pdfA, pdfB]);
    expect((await PDFDocument.load(merged)).getPageCount()).toBe(2);

    const rotated = await organizePdfPages(merged, [
      { pageIndex: 1, rotateDeltaDeg: 90 },
      { pageIndex: 0, rotateDeltaDeg: 0 },
    ]);
    const rotatedDoc = await PDFDocument.load(rotated);
    expect(rotatedDoc.getPageCount()).toBe(2);
    expect(rotatedDoc.getPage(0).getRotation().angle).toBe(90);

    const split = await extractPdfPages(merged, [1]);
    expect((await PDFDocument.load(split)).getPageCount()).toBe(1);

    const watermarked = await watermarkPdf(split, 'CONFIDENTIAL');
    expect((await PDFDocument.load(watermarked)).getPageCount()).toBe(1);

    const annotated = await bakeAnnotationsAndRedactions(
      split,
      [
        {
          id: 'ann_test',
          documentId: 'doc_1',
          pageNumber: 1,
          selectedText: 'Beta content',
          annotationType: 'highlight',
          color: 'blue',
          comment: '',
          position: { rects: [{ x: 0.1, y: 0.1, width: 0.3, height: 0.04 }] },
          authorId: 'u1',
          authorName: 'Tester',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      [{ pageNumber: 1, x: 0.1, y: 0.2, width: 0.2, height: 0.03 }]
    );
    expect((await PDFDocument.load(annotated)).getPageCount()).toBe(1);
  });

  it('seeds the default Sample Project and stores sample PDFs in IndexedDB', async () => {
    localStorage.clear();
    const projects = await ensureUserProjectsSeeded('usr_test_1', 'Test User');
    expect(projects).toHaveLength(1);
    expect(projects[0].title).toBe('Sample Project: Active Reading & Synthesis');
    expect(projects[0].documentCount).toBe(2);

    const ws = loadWorkspaceData(projects[0].id);
    expect(ws).not.toBeNull();
    expect(ws?.documents).toHaveLength(2);
    expect(ws?.excerpts).toHaveLength(1);
    expect(ws?.ideas).toHaveLength(1);
    expect(ws?.connections).toHaveLength(1);
    expect(ws?.notes).toHaveLength(2);

    const storedPdf = await loadPdfBytes(ws!.documents[0].id);
    expect(storedPdf).not.toBeNull();
    expect(storedPdf!.byteLength).toBeGreaterThan(200);
  });
});
