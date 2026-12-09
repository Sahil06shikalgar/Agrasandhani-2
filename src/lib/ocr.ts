/**
 * OCR for scanned / handwritten-type PDFs.
 *
 * Tesseract.js is loaded lazily from CDN on first use (the wasm core +
 * English traineddata are several MB — not bundled into the app). Requires
 * internet on first run; the browser caches the worker/core afterwards.
 * Printed text OCRs well; cursive handwriting accuracy varies — results are
 * always shown for review before being sent anywhere.
 */

export interface OcrWord {
  t: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface StoredOcrPage {
  imgW: number;
  imgH: number;
  words: OcrWord[];
}

export interface OcrResultData {
  text: string;
  words: OcrWord[];
  imgW: number;
  imgH: number;
}

type TesseractModule = {
  recognize: (
    image: string,
    lang: string,
    options?: { logger?: (m: { status: string; progress: number }) => void }
  ) => Promise<{ data: { text: string; words?: Array<{ text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }> } }>;
};

let tesseractPromise: Promise<TesseractModule> | null = null;

export function loadTesseract(): Promise<TesseractModule> {
  if (tesseractPromise) return tesseractPromise;
  tesseractPromise = new Promise<TesseractModule>((resolve, reject) => {
    const w = window as unknown as { Tesseract?: TesseractModule };
    if (w.Tesseract) {
      resolve(w.Tesseract);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/tesseract.min.js';
    script.async = true;
    script.onload = () => {
      if (w.Tesseract) resolve(w.Tesseract);
      else reject(new Error('Tesseract.js loaded but did not expose window.Tesseract'));
    };
    script.onerror = () => reject(new Error('Could not load OCR engine (needs internet on first use).'));
    document.head.appendChild(script);
  });
  return tesseractPromise;
}

export async function recognizeImage(
  imageDataUrl: string,
  onProgress?: (pct: number) => void
): Promise<OcrResultData> {
  const tesseract = await loadTesseract();
  const result = await tesseract.recognize(imageDataUrl, 'eng', {
    logger: (m) => {
      if (m.status === 'recognizing text') onProgress?.(Math.round(m.progress * 100));
    },
  });
  return {
    text: result.data.text.trim(),
    words: (result.data.words ?? [])
      .filter((word) => word.text.trim().length > 0)
      .map((word) => ({
        t: word.text,
        x0: word.bbox.x0,
        y0: word.bbox.y0,
        x1: word.bbox.x1,
        y1: word.bbox.y1,
      })),
    imgW: 0,
    imgH: 0,
  };
}

const OCR_KEY_PREFIX = 'agrasandhani_ocr_v1_';

export function ocrStorageKey(documentId: string, pageNumber: number): string {
  return `${OCR_KEY_PREFIX}${documentId}_${pageNumber}`;
}

export function saveOcrPage(
  documentId: string,
  pageNumber: number,
  data: StoredOcrPage
): void {
  try {
    localStorage.setItem(ocrStorageKey(documentId, pageNumber), JSON.stringify(data));
  } catch {
    // Quota exceeded — OCR text still usable from the result drawer.
  }
}

export function loadOcrPage(
  documentId: string,
  pageNumber: number
): StoredOcrPage | null {
  try {
    const raw = localStorage.getItem(ocrStorageKey(documentId, pageNumber));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredOcrPage;
    if (!parsed || !Array.isArray(parsed.words) || !(parsed.imgW > 0)) return null;
    return parsed;
  } catch {
    return null;
  }
}
