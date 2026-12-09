import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/App';

const catalogue = {
  generatedAt: '2026-12-08',
  asOn: '2026-12-08',
  acts: [
    {
      id: 'bns',
      title: 'The Bharatiya Nyaya Sanhita, 2023',
      shortTitle: 'BNS',
      year: 2023,
      aliases: ['Nyaya Sanhita'],
      available: true,
      sectionCount: 2,
      sizeBytes: 1200,
      packVersion: 1,
      asOn: '2026-12-08',
    },
  ],
};

const pack = {
  id: 'bns',
  title: 'The Bharatiya Nyaya Sanhita, 2023',
  shortTitle: 'BNS',
  year: 2023,
  aliases: ['Nyaya Sanhita'],
  sourceUrl: null,
  asOn: '2026-12-08',
  packVersion: 1,
  sectionCount: 2,
  sections: [
    {
      number: '1',
      heading: 'Short title',
      chapter: 'CHAPTER I',
      text: 'This Act may be called the Bharatiya Nyaya Sanhita, 2023.',
    },
    {
      number: '103',
      heading: 'Punishment for murder',
      chapter: null,
      text: 'Whoever commits murder shall be punished with death or imprisonment for life.',
    },
  ],
};

describe('inserting a bare act', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.includes('catalogue.json')
          ? catalogue
          : url.includes('packs/bns.json')
            ? pack
            : null;
        if (!body) return new Response('not found', { status: 404 });
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('downloads an act and inserts it into a note without crashing', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    fireEvent.click(
      await screen.findByText('Sample Project: Active Reading & Synthesis')
    );

    fireEvent.click(
      await screen.findByRole('button', { name: /drag to open indian bare acts/i })
    );
    fireEvent.click(await screen.findByText('The Bharatiya Nyaya Sanhita, 2023'));

    fireEvent.click(await screen.findByRole('button', { name: /download/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /insert \(/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /insert \(/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Whoever commits murder shall be punished/i)
      ).toBeInTheDocument();
    });
  });
});
