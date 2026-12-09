import { describe, expect, it } from 'vitest';
import {
  buildProvenanceBlock,
  embedProvenanceInPackage,
  hashString,
  pdfProvenanceFields,
  provenancePreview,
  verifyPackageJson,
} from '../src/lib/provenance';
import { withDefaultSettings } from '../src/lib/storage';

const user = { id: 'usr_demo_researcher', name: 'Demo Researcher', email: 'demo@agrasandhani.app' };

function makePackage() {
  return embedProvenanceInPackage(
    {
      format: 'agrasandhani-project-package-v2',
      exportedAt: '2026-12-09T00:00:00.000Z',
      workspace: { project: { title: 'My Project' } },
      pdfFiles: {},
    },
    { user, mode: 'hash', createdAt: '2026-12-09T00:00:00.000Z' }
  );
}

describe('provenance embedding', () => {
  it('hashes deterministically', () => {
    expect(hashString('agrasandhani')).toBe(hashString('agrasandhani'));
    expect(hashString('a')).not.toBe(hashString('b'));
    expect(hashString('x')).toMatch(/^[0-9a-f]{16}$/);
  });

  it('embeds and verifies a package round-trip', () => {
    const json = JSON.stringify(makePackage());
    const result = verifyPackageJson(json);
    expect(result.valid).toBe(true);
    expect(result.block?.code).toMatch(/^agr-[0-9a-f]{12}$/);
    expect(result.block?.creatorName).toBeUndefined();
  });

  it('detects tampering with package content', () => {
    const pkg = makePackage();
    (pkg.workspace.project as { title: string }).title = 'Changed Title';
    const result = verifyPackageJson(JSON.stringify(pkg));
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('Content changed');
  });

  it('detects a forged provenance code', () => {
    const pkg = makePackage();
    pkg._provenance = { ...pkg._provenance, code: 'agr-000000000000' };
    const result = verifyPackageJson(JSON.stringify(pkg));
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('does not match');
  });

  it('reports missing provenance honestly', () => {
    const result = verifyPackageJson(JSON.stringify({ format: 'x' }));
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('No embedded');
  });

  it('name mode includes the creator name in PDF fields, hash mode does not', () => {
    const named = buildProvenanceBlock(
      { user, mode: 'name', createdAt: '2026-12-09T00:00:00.000Z' },
      { a: 1 }
    );
    expect(pdfProvenanceFields(named).author).toBe('Demo Researcher');
    expect(provenancePreview(named)).toContain('Demo Researcher');

    const hashed = buildProvenanceBlock(
      { user, mode: 'hash', createdAt: '2026-12-09T00:00:00.000Z' },
      { a: 1 }
    );
    expect(pdfProvenanceFields(hashed).keywords).toContain('agrasandhani-provenance:agr-');
    expect(pdfProvenanceFields(hashed).author).not.toContain('Demo');
  });
});

describe('settings defaults', () => {
  it('fills legacy settings with defaults', () => {
    const merged = withDefaultSettings({
      theme: 'dark',
      defaultHighlightColor: 'sky-blue',
      onboardingCompleted: true,
    });
    expect(merged.theme).toBe('dark');
    expect(merged.displayName).toBe('Agrasandhani');
    expect(merged.uiTextSize).toBe('m');
    expect(merged.embedProvenance).toBe(true);
    expect(merged.provenanceIdMode).toBe('hash');
    expect(merged.defaultSplitPercent).toBe(42);
  });

  it('returns full defaults for null', () => {
    expect(withDefaultSettings(null).embedProvenance).toBe(true);
  });
});
