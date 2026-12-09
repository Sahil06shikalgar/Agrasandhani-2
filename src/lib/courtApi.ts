/**
 * Client for the Agrasandhani court-cases proxy API.
 *
 * Courts (eCourts / NJDG / High Court sites) do not expose CORS-enabled
 * public JSON, so the app talks to a small proxy service instead:
 *
 *   GET {base}/v1/cases/{CNR}        -> CourtCase
 *   GET {base}/v1/cases/search?q=…   -> CourtCase[] | { results: CourtCase[] }
 *
 * Configure with:
 *   VITE_COURT_API_BASE_URL  (default http://localhost:8787)
 *   VITE_COURT_API_KEY       (sent as x-api-key only when set)
 */

export interface CourtCase {
  cnr: string;
  case_type: string | null;
  display_case_no: string | null;
  filing_date: string | null;
  registration_date: string | null;
  next_hearing_date: string | null;
  hearing_purpose: string | null;
  stage: string | null;
  status: string | null;
  court_name: string | null;
  courtroom: string | null;
  judge: string | null;
  parties: unknown;
  advocates: unknown;
  source_url: string | null;
  fetched_at: string | null;
  last_changed_at: string | null;
  stale: boolean;
  source_code: string | null;
}

export class CourtApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'CourtApiError';
    this.status = status;
  }
}

function envValue(key: string): string | undefined {
  const raw = (import.meta.env as Record<string, string | undefined>)[key];
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed || undefined;
}

/** Settings-page config (mirrored to localStorage by AuthContext) wins over env. */
function storedCourtConfig(): { baseUrl?: string; apiKey?: string } {
  try {
    const raw = localStorage.getItem('agrasandhani_court_api_config_v2');
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { baseUrl?: unknown; apiKey?: unknown };
    return {
      baseUrl: typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim() ? parsed.baseUrl.trim() : undefined,
      apiKey: typeof parsed.apiKey === 'string' && parsed.apiKey.trim() ? parsed.apiKey.trim() : undefined,
    };
  } catch {
    return {};
  }
}

function apiBaseUrl(): string {
  // An explicit Settings-page URL is used verbatim.
  const stored = storedCourtConfig().baseUrl;
  if (stored) return stored.replace(/\/+$/, '');
  const configured = envValue('VITE_COURT_API_BASE_URL') ?? 'http://localhost:8787';
  // Dev convenience: when the app itself is served from a non-localhost
  // host (e.g. a tablet on the LAN at 172.x), a localhost API base would
  // point at the tablet, not the dev machine — retarget the same port
  // onto the page's own hostname.
  try {
    const url = new URL(configured);
    const localHosts = ['localhost', '127.0.0.1', '::1', ''];
    const pageHost =
      typeof window !== 'undefined' ? window.location.hostname : '';
    if (
      pageHost &&
      !localHosts.includes(pageHost) &&
      localHosts.includes(url.hostname)
    ) {
      url.hostname = pageHost;
      return url.toString().replace(/\/+$/, '');
    }
  } catch {
    // Unparseable configured URL: use it as-is.
  }
  return configured.replace(/\/+$/, '');
}

function requestHeaders(): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const apiKey = storedCourtConfig().apiKey ?? envValue('VITE_COURT_API_KEY');
  if (apiKey) {
    headers['x-api-key'] = apiKey;
  }
  return headers;
}

export function normalizeCnr(value: string): string {
  return value.replace(/[^0-9a-z]/gi, '').toUpperCase();
}

async function parseError(response: Response): Promise<CourtApiError> {
  let message = '';
  try {
    const body = (await response.json()) as { error?: unknown; message?: unknown };
    if (typeof body?.error === 'string') message = body.error;
    else if (typeof body?.message === 'string') message = body.message;
  } catch {
    // Non-JSON error body: fall through to the status-based message.
  }
  return new CourtApiError(
    message || `Court API request failed (${response.status})`,
    response.status
  );
}

export async function fetchCaseByCnr(
  cnr: string,
  signal?: AbortSignal
): Promise<CourtCase> {
  const normalized = normalizeCnr(cnr);
  if (!normalized) {
    throw new CourtApiError('Enter a CNR number first.', 400);
  }
  const response = await fetch(
    `${apiBaseUrl()}/v1/cases/${encodeURIComponent(normalized)}`,
    { headers: requestHeaders(), signal }
  );
  if (!response.ok) throw await parseError(response);
  return (await response.json()) as CourtCase;
}

export async function searchCases(
  query: string,
  signal?: AbortSignal
): Promise<CourtCase[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const response = await fetch(
    `${apiBaseUrl()}/v1/cases/search?q=${encodeURIComponent(trimmed)}`,
    { headers: requestHeaders(), signal }
  );
  if (!response.ok) throw await parseError(response);
  const body = (await response.json()) as CourtCase[] | { results?: CourtCase[] };
  if (Array.isArray(body)) return body;
  return Array.isArray(body?.results) ? body.results : [];
}

/**
 * Human-readable party line from any of the shapes courts return:
 * plain string, JSON string array, array of names/objects with roles,
 * { petitioner, respondent }, { name }, or a whole CourtCase.
 */
export function partyText(input: unknown): string {
  if (input === null || input === undefined) return '';
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        return partyText(JSON.parse(trimmed));
      } catch {
        return trimmed;
      }
    }
    return trimmed;
  }
  if (Array.isArray(input)) {
    return input
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const entry = item as { name?: unknown; role?: unknown };
          const name = typeof entry.name === 'string' ? entry.name.trim() : '';
          const role = typeof entry.role === 'string' ? entry.role.trim() : '';
          if (!name) return '';
          return role ? `${name} (${role})` : name;
        }
        return '';
      })
      .filter(Boolean)
      .join('; ');
  }
  if (typeof input === 'object') {
    const obj = input as {
      petitioner?: unknown;
      respondent?: unknown;
      name?: unknown;
      parties?: unknown;
    };
    if (obj.parties !== undefined) return partyText(obj.parties);
    const petitioner =
      typeof obj.petitioner === 'string' ? obj.petitioner.trim() : '';
    const respondent =
      typeof obj.respondent === 'string' ? obj.respondent.trim() : '';
    if (petitioner && respondent) return `${petitioner} v. ${respondent}`;
    if (petitioner) return petitioner;
    if (respondent) return respondent;
    if (typeof obj.name === 'string') return obj.name.trim();
  }
  return '';
}
