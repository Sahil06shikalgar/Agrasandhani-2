export interface SamplePageSpec {
  heading: string;
  paragraphs: string[];
}

export interface SampleDocSpec {
  idSuffix: string;
  title: string;
  fileName: string;
  pages: SamplePageSpec[];
}

function escapePdfText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function wrapWords(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function renderSamplePageStream(
  docTitle: string,
  pageIdx: number,
  totalPages: number,
  page: SamplePageSpec
): string {
  const ops: string[] = [];
  ops.push('BT');
  ops.push('/F1 9 Tf');
  ops.push('54 756 Td');
  ops.push(`(${escapePdfText(docTitle)}  |  Sample Research PDF) Tj`);
  ops.push('ET');
  ops.push('BT');
  ops.push('/F2 15 Tf');
  ops.push('54 716 Td');
  ops.push(`(${escapePdfText(page.heading)}) Tj`);
  ops.push('ET');

  let y = 684;
  for (const paragraph of page.paragraphs) {
    const lines = wrapWords(paragraph, 78);
    for (const line of lines) {
      if (y < 72) break;
      ops.push('BT');
      ops.push('/F1 11 Tf');
      ops.push(`54 ${y} Td`);
      ops.push(`(${escapePdfText(line)}) Tj`);
      ops.push('ET');
      y -= 17;
    }
    y -= 10;
  }

  ops.push('BT');
  ops.push('/F1 9 Tf');
  ops.push('280 36 Td');
  ops.push(`(Page ${pageIdx + 1} of ${totalPages}) Tj`);
  ops.push('ET');
  return ops.join('\n');
}

export function buildTextPdfBytes(docTitle: string, pages: SamplePageSpec[]): Uint8Array {
  const objects: string[] = [];
  const kidRefs: string[] = [];

  for (let idx = 0; idx < pages.length; idx++) {
    const pageObjId = 5 + idx * 2;
    kidRefs.push(`${pageObjId} 0 R`);
  }

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${kidRefs.join(' ')}] /Count ${pages.length} >>\nendobj\n`
  );
  objects.push(
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`
  );
  objects.push(
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`
  );

  for (let idx = 0; idx < pages.length; idx++) {
    const pageObjId = 5 + idx * 2;
    const contentObjId = pageObjId + 1;
    const stream = renderSamplePageStream(docTitle, idx, pages.length, pages[idx]);
    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    const padded = String(offsets[i]).padStart(10, '0');
    pdf += `${padded} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  pdf += `startxref\n${xrefPos}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

export const SAMPLE_DOCS: SampleDocSpec[] = [
  {
    idSuffix: 'sample-doc-1',
    title: 'Active Reading & External Memory (Sample)',
    fileName: 'Active_Reading_External_Memory_Sample.pdf',
    pages: [
      {
        heading: '1. Why Excerpt-Linked Notes Improve Synthesis',
        paragraphs: [
          'Readers working across dense technical papers often lose the thread between a raw quotation and the argument they are building. When highlights remain trapped inside static pages, revisiting evidence requires manual scrolling and guesswork.',
          'Linking each excerpt card directly to its source document and page coordinate turns passive highlighting into an active index. A researcher can draft a claim in their notes, attach a verified citation pill, and jump back to the original paragraph in a single tap.',
          'Empirical studies of academic workflows show that keeping the primary text visible beside the writing surface reduces working-memory load and lowers context-switching errors on both desktop and tablet screens.',
        ],
      },
      {
        heading: '2. Designing Calm Interfaces for Deep Focus',
        paragraphs: [
          'Digital reading tools frequently overwhelm users with floating toolbars, competing accent colors, and crowded sidebars. A calm workspace relies on generous whitespace, high-contrast dark ink on a light background, and a single restrained accent color for interactive focus.',
          'On smaller phone screens, splitting the viewport horizontally makes both text and notes unreadable. Switching to dedicated Document, Workspace, and Notes tabs preserves comfortable line lengths while keeping excerpt links one tap away.',
          'Reliable autosave and clear sync indicators build trust: researchers should never wonder whether a highlight, comment, or paragraph was saved before switching devices.',
        ],
      },
    ],
  },
  {
    idSuffix: 'sample-doc-2',
    title: 'Spaced Retrieval in Research Workflows (Sample)',
    fileName: 'Spaced_Retrieval_Research_Workflows_Sample.pdf',
    pages: [
      {
        heading: '1. From Highlighting to Structured Recall',
        paragraphs: [
          'Highlighting alone is a low-effort encoding strategy. Its value multiplies when paired with brief marginalia comments that explain why a passage matters to the current research question.',
          'Color coding works best when kept simple: for example, yellow for core definitions, blue for methodology details, green for supporting evidence, and pink for open questions or counterarguments.',
        ],
      },
      {
        heading: '2. Cross-Device Continuity',
        paragraphs: [
          'Modern research happens across environments: skimming a PDF on a tablet during a commute, annotating figures at a desktop workstation, and reviewing excerpt cards on a phone before a seminar.',
          'Synchronizing document metadata, highlights, and rich-text notes under a unified user account ensures that every device opens to the exact same state.',
        ],
      },
    ],
  },
];
