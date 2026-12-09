import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CourtCase } from '../src/lib/courtApi';
import {
  CourtApiError,
  fetchCaseByCnr,
  partyText,
  searchCases,
} from '../src/lib/courtApi';

const sampleCase: CourtCase = {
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

type FetchMock = ReturnType<typeof vi.fn>;

function stubFetch(body: unknown, status = 200): FetchMock {
  const fetchMock = vi.fn(async () => {
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    } as unknown as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function lastCall(fetchMock: FetchMock): [string, RequestInit] {
  const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  return call;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('fetchCaseByCnr', () => {
  it('fetches by normalized CNR with the x-api-key header when configured', async () => {
    vi.stubEnv('VITE_COURT_API_KEY', 'secret-key-1');
    const fetchMock = stubFetch(sampleCase);
    const controller = new AbortController();

    const result = await fetchCaseByCnr(' dlst0100 0001-2024 ', controller.signal);

    expect(result).toEqual(sampleCase);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = lastCall(fetchMock);
    expect(url).toBe('http://localhost:8787/v1/cases/DLST010000012024');
    expect(init.headers).toMatchObject({
      Accept: 'application/json',
      'x-api-key': 'secret-key-1',
    });
    expect(init.signal).toBe(controller.signal);
  });

  it('omits the x-api-key header when no key is configured', async () => {
    vi.stubEnv('VITE_COURT_API_KEY', '');
    const fetchMock = stubFetch(sampleCase);

    await fetchCaseByCnr(sampleCase.cnr);

    const [, init] = lastCall(fetchMock);
    expect(init.headers).toMatchObject({ Accept: 'application/json' });
    expect(init.headers).not.toHaveProperty('x-api-key');
  });

  it('honours VITE_COURT_API_BASE_URL and trims a trailing slash', async () => {
    vi.stubEnv('VITE_COURT_API_BASE_URL', 'http://localhost:9999/court-api/');
    const fetchMock = stubFetch(sampleCase);

    await fetchCaseByCnr(sampleCase.cnr);

    const [url] = lastCall(fetchMock);
    expect(url).toBe('http://localhost:9999/court-api/v1/cases/DLST010000012024');
  });

  it('throws CourtApiError with status 404 for an unknown CNR', async () => {
    stubFetch({ error: 'Case not found' }, 404);

    let caught: unknown;
    try {
      await fetchCaseByCnr(sampleCase.cnr);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(CourtApiError);
    expect((caught as CourtApiError).status).toBe(404);
    expect((caught as CourtApiError).message).toBe('Case not found');
  });

  it('surfaces other HTTP failures as CourtApiError with their status', async () => {
    stubFetch({}, 500);

    await expect(fetchCaseByCnr(sampleCase.cnr)).rejects.toMatchObject({
      name: 'CourtApiError',
      status: 500,
    });
  });
});

describe('searchCases', () => {
  it('URL-encodes the query', async () => {
    const fetchMock = stubFetch([]);

    const results = await searchCases('ram kumar & sons');

    expect(results).toEqual([]);
    const [url] = lastCall(fetchMock);
    expect(url).toBe(
      'http://localhost:8787/v1/cases/search?q=ram%20kumar%20%26%20sons'
    );
  });

  it('unwraps a { results } envelope', async () => {
    stubFetch({ results: [sampleCase] });

    await expect(searchCases('ram')).resolves.toEqual([sampleCase]);
  });

  it('returns [] for a blank query without calling fetch', async () => {
    const fetchMock = stubFetch([sampleCase]);

    await expect(searchCases('   ')).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('partyText', () => {
  it('passes through a plain string', () => {
    expect(partyText('Ram Kumar v. Shyam Lal')).toBe('Ram Kumar v. Shyam Lal');
  });

  it('parses a JSON string array', () => {
    expect(partyText('["Ram Kumar", "Shyam Lal"]')).toBe('Ram Kumar; Shyam Lal');
  });

  it('formats an array of strings', () => {
    expect(partyText(['Ram Kumar', 'Shyam Lal'])).toBe('Ram Kumar; Shyam Lal');
  });

  it('formats an array of objects with roles', () => {
    expect(
      partyText([
        { name: 'Ram Kumar', role: 'Petitioner' },
        { name: 'Shyam Lal', role: 'Respondent' },
      ])
    ).toBe('Ram Kumar (Petitioner); Shyam Lal (Respondent)');
  });

  it('formats a petitioner/respondent object as "X v. Y"', () => {
    expect(partyText({ petitioner: 'Ram Kumar', respondent: 'Shyam Lal' })).toBe(
      'Ram Kumar v. Shyam Lal'
    );
  });

  it('formats a single name object', () => {
    expect(partyText({ name: 'Ram Kumar' })).toBe('Ram Kumar');
  });

  it('accepts a whole CourtCase and uses its parties', () => {
    expect(partyText(sampleCase)).toBe('Ram Kumar v. Shyam Lal');
  });

  it('returns "" for null/undefined/empty inputs', () => {
    expect(partyText(null)).toBe('');
    expect(partyText(undefined)).toBe('');
    expect(partyText('')).toBe('');
    expect(partyText([])).toBe('');
    expect(partyText({})).toBe('');
  });
});
