import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/App';

const sampleCase = {
  cnr: 'DLST010000012024',
  case_type: 'CS',
  display_case_no: 'CS 12/2024',
  filing_date: '2024-01-10',
  registration_date: '2024-01-15',
  next_hearing_date: '2026-12-20',
  hearing_purpose: 'Evidence',
  stage: 'Evidence',
  status: 'Pending',
  court_name: 'District Court, South Delhi',
  courtroom: 'Court 4',
  judge: 'A. Sharma',
  parties: 'Ram Kumar v. Shyam Lal',
  advocates: null,
  source_url: 'https://ecourts.example/case/DLST010000012024',
  fetched_at: '2026-12-09T10:00:00.000Z',
  last_changed_at: '2026-12-08T09:00:00.000Z',
  stale: false,
  source_code: 'DISTRICT',
};

async function openWorkspace() {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
  fireEvent.click(
    await screen.findByText('Sample Project: Active Reading & Synthesis')
  );
  await screen.findByRole('button', { name: /Workspace Cards \(2\)/i });
}

async function openCasesPanel() {
  fireEvent.click(screen.getByRole('button', { name: 'Open court case lookup' }));
  return screen.findByLabelText(/CNR or party name/i);
}

describe('court case lookup (Cases panel)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('looks up a CNR and adds the case to the workspace', async () => {
    await openWorkspace();
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
      new Response(JSON.stringify(sampleCase), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const input = await openCasesPanel();
    fireEvent.change(input, { target: { value: ' dlst0100 0001-2024 ' } });
    fireEvent.click(screen.getByRole('button', { name: /^Search$/i }));

    await waitFor(() => {
      expect(screen.getByText('Ram Kumar v. Shyam Lal')).toBeInTheDocument();
    });
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      '/v1/cases/DLST010000012024'
    );

    fireEvent.click(screen.getByRole('button', { name: /Add to Workspace/i }));
    await waitFor(
      () => {
        expect(
          screen.queryByRole('dialog', { name: /Court case lookup/i })
        ).not.toBeInTheDocument();
      },
      { timeout: 4000 }
    );
    expect(screen.getByText(/DLST010000012024/)).toBeInTheDocument();
  });

  it('shows an error for an unknown CNR', async () => {
    await openWorkspace();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ error: 'Case not found' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    const input = await openCasesPanel();
    fireEvent.change(input, { target: { value: 'XXXX000000012024' } });
    fireEvent.click(screen.getByRole('button', { name: /^Search$/i }));

    await waitFor(() => {
      expect(screen.getByText(/No case found for CNR/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /^Search$/i })).toBeInTheDocument();
  });
});
