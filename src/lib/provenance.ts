import type { ProvenanceIdMode, User } from '../types/agrasandhani';

/**
 * Invisible provenance embedding for exported work.
 *
 * Embeds a tamper-evident code in export *metadata* (project-package JSON,
 * PDF document properties) — never in visible document text. The code binds
 * creator identity (per the user's chosen mode), creation time and a hash
 * of the package content, so a shared file coming back can be verified
 * locally. This is provenance, not cryptography-grade signing: anyone can
 * recompute the content hash, which is exactly what verification does.
 */

export interface ProvenanceBlock {
  format: 'agrasandhani-provenance-v1';
  code: string;
  createdAt: string;
  app: string;
  mode: ProvenanceIdMode;
  creatorHash: string;
  creatorName?: string;
  contentHash: string;
}

export interface ProvenanceInput {
  user: Pick<User, 'id' | 'name' | 'email'>;
  mode: ProvenanceIdMode;
  appName?: string;
  createdAt?: string;
}

export interface ProvenanceVerification {
  valid: boolean;
  block: ProvenanceBlock | null;
  reason: string;
}

/** FNV-1a 64-bit hash, hex16. Deterministic across runtimes. */
export function hashString(input: string): string {
  const FNV_OFFSET = 0xcbf29ce484222325n;
  const FNV_PRIME = 0x100000001b3n;
  const MASK = 0xffffffffffffffffn;
  let hash = FNV_OFFSET;
  for (let i = 0; i < input.length; i++) {
    hash ^= BigInt(input.charCodeAt(i) & 0xff);
    hash = (hash * FNV_PRIME) & MASK;
    hash ^= BigInt((input.charCodeAt(i) >> 8) & 0xff);
    hash = (hash * FNV_PRIME) & MASK;
  }
  return hash.toString(16).padStart(16, '0');
}

function contentHashOf(payload: Record<string, unknown>): string {
  const { _provenance: _ignored, ...rest } = payload;
  return hashString(JSON.stringify(rest));
}

export function buildProvenanceBlock(
  input: ProvenanceInput,
  payload?: Record<string, unknown>
): ProvenanceBlock {
  const createdAt = input.createdAt ?? new Date().toISOString();
  const creatorHash = hashString(`${input.user.id}|${input.user.email}`);
  const code = `agr-${hashString(`${creatorHash}|${createdAt}|${input.mode}`).slice(0, 12)}`;
  return {
    format: 'agrasandhani-provenance-v1',
    code,
    createdAt,
    app: input.appName?.trim() || 'Agrasandhani',
    mode: input.mode,
    creatorHash,
    creatorName: input.mode === 'name' ? input.user.name : undefined,
    contentHash: payload ? contentHashOf(payload) : '',
  };
}

/** Returns a new package object with `_provenance` embedded (invisible). */
export function embedProvenanceInPackage<T extends Record<string, unknown>>(
  payload: T,
  input: ProvenanceInput
): T & { _provenance: ProvenanceBlock } {
  const block = buildProvenanceBlock(input, payload as Record<string, unknown>);
  return { ...payload, _provenance: block };
}

export function verifyPackageJson(rawJson: string): ProvenanceVerification {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { valid: false, block: null, reason: 'Not valid JSON.' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, block: null, reason: 'Package is not an object.' };
  }
  const record = parsed as Record<string, unknown>;
  const block = record._provenance as ProvenanceBlock | undefined;
  if (!block || block.format !== 'agrasandhani-provenance-v1') {
    return { valid: false, block: null, reason: 'No embedded provenance code found.' };
  }
  const expectedCode = `agr-${hashString(`${block.creatorHash}|${block.createdAt}|${block.mode}`).slice(0, 12)}`;
  if (expectedCode !== block.code) {
    return { valid: false, block, reason: 'Provenance code does not match creator/time — altered or forged.' };
  }
  if (block.contentHash && contentHashOf(record) !== block.contentHash) {
    return { valid: false, block, reason: 'Content changed after embedding (content hash mismatch).' };
  }
  return { valid: true, block, reason: 'Embedded provenance verified.' };
}

export interface PdfProvenanceFields {
  author: string;
  creator: string;
  keywords: string;
  subject: string;
}

/** Metadata fields for pdf-lib (invisible in the rendered document). */
export function pdfProvenanceFields(block: ProvenanceBlock): PdfProvenanceFields {
  const author =
    block.mode === 'name' && block.creatorName
      ? block.creatorName
      : block.mode === 'hash'
        ? `Agrasandhani user ${block.creatorHash.slice(0, 8)}`
        : 'Agrasandhani user';
  return {
    author,
    creator: `${block.app} (${block.code})`,
    keywords: `agrasandhani-provenance:${block.code}`,
    subject: `Created with ${block.app} on ${block.createdAt}; provenance ${block.code}`,
  };
}

/** Invisible HTML/Markdown comment carrying the provenance code. */
export function provenanceHtmlComment(block: ProvenanceBlock): string {
  return `<!-- agrasandhani-provenance:${block.code} creator:${block.creatorHash} created:${block.createdAt} -->`;
}

/** Invisible <meta> tag for HTML reports (best-effort through print-to-PDF). */
export function provenanceMetaTag(block: ProvenanceBlock): string {
  return `<meta name="agrasandhani-provenance" content="${block.code}">`;
}

/** Stamp provenance into PDF document properties (invisible in rendering). */
export async function applyProvenanceToPdfBytes(
  bytes: Uint8Array,
  block: ProvenanceBlock
): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const fields = pdfProvenanceFields(block);
  doc.setAuthor(fields.author);
  doc.setCreator(fields.creator);
  doc.setProducer(fields.creator);
  doc.setKeywords([fields.keywords]);
  doc.setSubject(fields.subject);
  return doc.save();
}

/** Compact one-line preview of what embedding will write. */
export function provenancePreview(block: ProvenanceBlock): string {
  const who =
    block.mode === 'name' && block.creatorName
      ? block.creatorName
      : block.mode === 'hash'
        ? `user ${block.creatorHash.slice(0, 8)}…`
        : 'anonymous';
  return `${block.code} · ${who} · ${block.createdAt.slice(0, 10)}`;
}
