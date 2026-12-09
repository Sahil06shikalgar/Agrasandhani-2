#!/usr/bin/env node
/**
 * Bare-act content pipeline.
 *
 * For every act in manifest.json:
 *   1. discover a PDF URL on an official Indian government source,
 *   2. download + cache the PDF,
 *   3. extract text with pdftotext,
 *   4. clean, split into sections/articles,
 *   5. write public/acts/packs/<id>.json and public/acts/catalogue.json.
 *
 * Discovery order (per act):
 *   1. New India Code — https://indiacode.gov.in (DSpace 9 REST API at
 *      /server/api; the old indiacode.nic.in search 504s from most networks).
 *      Central-ACT items (dc.identifier.act_id starts with AC_CEN_) in the
 *      ORIGINAL bundle, English bitstream preferred over Hindi (H<year>-*.pdf).
 *   2. Explicit manifest URLs (`sourceUrl` / `sourceUrls`): eGazette
 *      extraordinary PDFs, ministry bare-act PDFs, etc.
 *   3. Legacy India Code — https://www.indiacode.nic.in (session cookie jar,
 *      GET homepage first, long timeouts + retries).
 *   4. Legislative Department dashboard — lddashboard.legislative.gov.in
 *      act page attachment links (slow; last resort).
 *
 * A candidate source is only accepted if the download is a real PDF
 * (%PDF magic) and the extracted text parses to at least one section;
 * otherwise the next source is tried.
 *
 * Usage:
 *   node scripts/acts/build-acts.mjs --all
 *   node scripts/acts/build-acts.mjs --act=bns --force
 *   node scripts/acts/build-acts.mjs --act=ipc --no-discovery
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(HERE, 'manifest.json'), 'utf8'));
const CACHE = path.join(os.tmpdir(), 'agrasandhani-acts-cache');
const PACK_DIR = path.join(ROOT, 'public/acts/packs');
const CATALOGUE_PATH = path.join(ROOT, 'public/acts/catalogue.json');

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const INDIA_CODE_GOV = 'https://indiacode.gov.in';
const INDIA_CODE_NIC = 'https://www.indiacode.nic.in';

const args = process.argv.slice(2);
const getFlag = (name) => args.some((a) => a === `--${name}`);
const getValue = (name) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
};

const onlyAct = getValue('act');
const force = getFlag('force');
const noDiscovery = getFlag('no-discovery');

fs.mkdirSync(CACHE, { recursive: true });
fs.mkdirSync(PACK_DIR, { recursive: true });

const JAR_GOV = path.join(CACHE, 'cookies-indiacode-gov.txt');
const JAR_NIC = path.join(CACHE, 'cookies-indiacode-nic.txt');

function run(cmd, cmdArgs, opts = {}) {
  return execFileSync(cmd, cmdArgs, {
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    ...opts,
  });
}

function curlArgs(jar, maxTime) {
  return [
    '-sL', '--fail',
    '--retry', '3', '--retry-delay', '5', '--retry-all-errors',
    '--connect-timeout', '30', '--max-time', String(maxTime),
    '-c', jar, '-b', jar,
    '-A', UA,
  ];
}

/** GET a URL (text). Throws on HTTP/transport failure after retries. */
function curl(url, { jar = JAR_GOV, maxTime = 90 } = {}) {
  return run('curl', [...curlArgs(jar, maxTime), url]);
}

/** GET a URL to a file. Throws on failure after retries. */
function curlToFile(url, file, { jar = JAR_GOV, maxTime = 180 } = {}) {
  run('curl', [...curlArgs(jar, maxTime), '-o', file, url]);
}

function curlJson(url, opts) {
  return JSON.parse(curl(url, opts));
}

function tryCurlJson(url, opts) {
  try {
    return curlJson(url, opts);
  } catch {
    return null;
  }
}

function sleepSync(seconds) {
  // Synchronous backoff between discovery attempts (curl --retry handles
  // retries within a single request; this spaces out separate requests).
  execFileSync('sleep', [String(seconds)]);
}

function isPdfFile(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(5);
    fs.readSync(fd, buf, 0, 5, 0);
    fs.closeSync(fd);
    return buf.toString('latin1').startsWith('%PDF');
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Source discovery
// ---------------------------------------------------------------------------

function normalizeTitle(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^the\s+/, '');
}

/**
 * New India Code (indiacode.gov.in, DSpace 9):
 *   GET /server/api/discover/search/objects?query=dc.title:"<title>"
 * Fielded dc.title queries return the ACT item among the state duplicates;
 * the central item has dc.identifier.collection=ACT and an act_id starting
 * with AC_CEN_. Its PDF lives in the ORIGINAL bundle bitstreams.
 */
function discoverIndiaCodeGov(act) {
  const titles = [
    ...(act.indiaCodeTitles ?? []),
    act.title,
    act.title.replace(/^The\s+/i, ''),
  ];
  const seenTitles = new Set();
  const candidates = [];

  for (const title of titles) {
    if (seenTitles.has(title)) continue;
    seenTitles.add(title);
    for (let page = 0; page < 3; page++) {
      const qs = new URLSearchParams({
        query: `dc.title:"${title}"`,
        size: '50',
        page: String(page),
      });
      const data = tryCurlJson(`${INDIA_CODE_GOV}/server/api/discover/search/objects?${qs}`);
      const objects =
        data?._embedded?.searchResult?._embedded?.objects ?? [];
      if (objects.length === 0) break;
      for (const hit of objects) {
        const item = hit?._embedded?.indexableObject;
        if (!item?.uuid) continue;
        const md = item.metadata ?? {};
        const coll = md['dc.identifier.collection']?.[0]?.value ?? '';
        const actId = md['dc.identifier.act_id']?.[0]?.value ?? '';
        const stateName = md['dc.identifier.state_name']?.[0]?.value ?? '';
        const explicit = (act.indiaCodeTitles ?? []).some(
          (t) => normalizeTitle(t) === normalizeTitle(item.name)
        );
        const isCentral =
          actId.startsWith('AC_CEN_') || stateName.toUpperCase() === 'CENTRAL';
        const titleMatches =
          normalizeTitle(item.name) === normalizeTitle(act.title) ||
          normalizeTitle(item.name) === normalizeTitle(title);
        // Explicit manifest titles (e.g. the Constitution's English item,
        // which carries no dc.identifier.collection=ACT tag) bypass the
        // collection/central checks; bundles are verified downstream.
        if (!explicit) {
          if (coll !== 'ACT') continue;
          if (!isCentral) continue;
          if (!titleMatches) continue;
        }
        candidates.push({ uuid: item.uuid, name: item.name, actId });
      }
      if (candidates.length > 0) break;
      sleepSync(1);
    }
    if (candidates.length > 0) break;
  }

  for (const cand of candidates.slice(0, 3)) {
    const url = bitstreamPdfUrl(cand.uuid);
    if (url) return { url, label: `India Code (indiacode.gov.in) ${cand.actId || cand.uuid}` };
  }
  return null;
}

/** Resolve an item uuid to its English ORIGINAL-bundle PDF content URL. */
function bitstreamPdfUrl(itemUuid) {
  const bundles = tryCurlJson(
    `${INDIA_CODE_GOV}/server/api/core/items/${itemUuid}/bundles`
  );
  const bundleList = bundles?._embedded?.bundles ?? [];
  for (const bundle of bundleList) {
    if (bundle.name !== 'ORIGINAL') continue;
    const bsData = tryCurlJson(
      `${INDIA_CODE_GOV}/server/api/core/bundles/${bundle.uuid}/bitstreams`
    );
    const bitstreams = bsData?._embedded?.bitstreams ?? [];
    const pdfs = bitstreams.filter((b) => /\.pdf$/i.test(b.name ?? ''));
    if (pdfs.length === 0) continue;
    const english = pdfs.filter((b) => !isHindiBitstream(b.name));
    const pool = english.length > 0 ? english : pdfs;
    // Prefer the standard bare-act filename (A<year>-<actno>.pdf), then the
    // largest remaining PDF.
    pool.sort((a, b) => {
      const score = (x) =>
        (/^a\d{4}-/i.test(x.name) ? 2 : 0) + (/act/i.test(x.name) ? 1 : 0);
      return score(b) - score(a) || (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0);
    });
    const pick = pool[0];
    return `${INDIA_CODE_GOV}/server/api/core/bitstreams/${pick.uuid}/content`;
  }
  return null;
}

function isHindiBitstream(name) {
  const n = String(name ?? '');
  return /^h\d{2,4}-/i.test(n) || /hindi/i.test(n);
}

/**
 * Legacy India Code (indiacode.nic.in, DSpace 6): needs a session cookie
 * (GET the homepage first), then simple-search -> handle -> bitstream PDF.
 * Frequently 504s; kept as a late fallback with retries.
 */
function discoverIndiaCodeNic(act) {
  try {
    curl(INDIA_CODE_NIC + '/', { jar: JAR_NIC, maxTime: 60 });
  } catch {
    // homepage prime is best-effort; search may still work
  }
  const searchUrl = `${INDIA_CODE_NIC}/simple-search?query=${encodeURIComponent(act.query)}`;
  let html = '';
  try {
    html = curl(searchUrl, { jar: JAR_NIC, maxTime: 180 });
  } catch {
    return null;
  }
  const handles = [...html.matchAll(/href="([^"]*(?:\/handle\/123456789\/\d+)[^"]*)"/g)].map(
    (m) => m[1]
  );
  const uniqueHandles = [...new Set(handles)];
  for (const handle of uniqueHandles.slice(0, 5)) {
    const handleUrl = new URL(handle, INDIA_CODE_NIC).toString();
    let page = '';
    try {
      page = curl(handleUrl, { jar: JAR_NIC, maxTime: 180 });
    } catch {
      continue;
    }
    const pdfs = [...page.matchAll(/href="([^"]*\/bitstream\/123456789\/\d+\/\d+\/[^"]+\.pdf)"/gi)].map(
      (m) => m[1]
    );
    if (pdfs.length > 0) {
      return {
        url: new URL(pdfs[0], INDIA_CODE_NIC).toString(),
        label: 'India Code legacy (indiacode.nic.in)',
        jar: JAR_NIC,
      };
    }
  }
  return null;
}

function slugifyTitle(title) {
  return title
    .replace(/^The\s+/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '');
}

/** Legislative Dept dashboard act page -> attachment PDF (slow; last resort). */
function discoverLegislativeDashboard(act) {
  const slug = `${slugifyTitle(act.title)}-${act.year}`;
  const pageUrl = `https://lddashboard.legislative.gov.in/actsofparliamentfromtheyear/${slug}`;
  let html = '';
  try {
    html = curl(pageUrl, { jar: JAR_GOV, maxTime: 180 });
  } catch {
    return null;
  }
  const pdfs = [...html.matchAll(/href="([^"]+\.pdf)"/gi)].map((m) => m[1]);
  for (const pdf of pdfs) {
    return {
      url: new URL(pdf, 'https://lddashboard.legislative.gov.in').toString(),
      label: 'Legislative Department dashboard',
    };
  }
  return null;
}

// (Discovery providers are invoked lazily by processAct, in priority
// order, stopping at the first source that yields a parseable PDF — the
// legacy/dashboard providers are slow and must not run unnecessarily.)

// ---------------------------------------------------------------------------
// Text cleanup / splitting (unchanged from the verified BNS pipeline)
// ---------------------------------------------------------------------------

function cleanText(raw) {
  let text = raw.replace(/\r/g, '');
  text = text.replace(/\f/g, '\n');
  const lines = text.split('\n');
  const out = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^\d{1,4}$/.test(trimmed)) continue; // standalone page numbers
    if (trimmed === 'SECTIONS') continue; // running section header
    if (/^THE GAZETTE OF INDIA/i.test(trimmed)) continue;
    if (/^\[?Part II/i.test(trimmed)) continue;
    if (/^_{5,}$/.test(trimmed) || /^-{5,}$/.test(trimmed)) continue;
    out.push(line.replace(/[ \t]+$/, ''));
  }
  text = out.join('\n');
  text = text.replace(/\n{3,}/g, '\n\n');
  return text.trim();
}

function bodyStart(text) {
  const patterns = [
    /BE it enacted[^.]*\./i,
    /It is hereby enacted[^.]*\./i,
    /It is enacted as follows/i,
    /enacted as follows[^.]*\./i,
    /WE, THE PEOPLE OF INDIA/i,
  ];
  let best = -1;
  for (const re of patterns) {
    const m = re.exec(text);
    if (m && (best === -1 || m.index < best)) best = m.index;
  }
  return best === -1 ? 0 : best;
}

function headingOf(line) {
  // A line that starts with a subsection marker has no recoverable heading.
  if (/^\(\d+[a-z]?\)/.test(line.trim())) return '';
  const cleaned = line.replace(/\s*[.．]\s*[-–—]{1,3}\s*$/, '').trim();
  const dash = cleaned.search(/\s[-–—]{2,}\s|\s[.．]\s*[-–—]/);
  const base = dash > 0 ? cleaned.slice(0, dash) : cleaned;
  return base.length > 140 ? `${base.slice(0, 137).trim()}...` : base;
}

function splitNumbered(text, { startIndex, kind, expectedStep = 20 }) {
  const body = text.slice(startIndex);
  const lines = body.split('\n');
  const sections = [];
  let current = null;
  let lastNum = 0;
  let chapter = null;
  const numRe = /(\d{1,4}[A-Z]?)\.(?!\d)\s*/g;

  const push = () => {
    if (!current) return;
    const content = current.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (content) {
      sections.push({
        number: current.number,
        heading: current.heading,
        chapter: current.chapter,
        text: content,
      });
    }
  };

  // Once a Schedule heading appears in the body, everything after it
  // (schedule articles/entries are also numbered) belongs to the last
  // section's text, not to new numbered sections.
  let inSchedule = false;
  // A genuine Schedule heading is a short standalone line ("THE FIRST
  // SCHEDULE", "SCHEDULE", "THE SCHEDULE (See sections 2 and 3)") — not a
  // wrapped sentence continuation ("Schedule I as may be applicable...",
  // "the Fourth Schedule and thereupon...").
  const isScheduleHeading = (t) => {
    if (t.length > 70) return false;
    const m =
      /^\[?(THE\s+)?((?:FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH|NINTH|TENTH|ELEVENTH|TWELFTH|THIRTEENTH|FOURTEENTH|FIFTEENTH|\d+(?:ST|ND|RD|TH)?)\s+)?SCHEDULE\b(.*)$/i.exec(
        t
      );
    if (!m) return false;
    const hasQualifier = Boolean(m[1] || m[2]);
    if (!hasQualifier && !/^SCHEDULE\.?$/.test(t)) return false;
    const rest = (m[3] ?? '').trim();
    if (rest === '') return true;
    // With trailing matter, the heading itself must be all-caps
    // ("THE FIRST SCHEDULE", "[THE FIRST SCHEDULE") — this rejects
    // wrapped continuations like "the First Schedule.]".
    const head = t.slice(0, t.length - (m[3] ?? '').length);
    if (head !== head.toUpperCase()) return false;
    if (!/^[.\-—–(]/.test(rest)) return false;
    if (rest.startsWith('(') && !/^\(\s*See\b/i.test(rest)) return false;
    const stripped = rest.replace(/\[[^\]]*\]/g, '').replace(/\([^)]*\)/g, '');
    return !/[a-z]/.test(stripped);
  };
  // Footnote lines in India Code PDFs ("4. Subs. by Act 2 of 1951...",
  // "5. The words “...” omitted by Act...", "7. Cf. the Code...") must
  // never start a section.
  const footnoteVerbRe =
    /^(Subs\. by|Ins\. by|Inserted by|Substituted by|Omitted by|Added by|Rep\. by|Vide|Cf\.|See\s|As\s+to\s|Cl\.|Clause\s*\(|The\s+(words?|Act\s+has|original|application\s+of\s+this\s+Act)|Words?\s+[“"']|Certain\s+words|It\s+has\s+been|Extended\s+to\s|New\s+(clause|section|sub-section)\b)/i;

  for (const line of lines) {
    const trimmedLine = line.trim();
    if (!inSchedule && current && isScheduleHeading(trimmedLine)) {
      inSchedule = true;
    }
    if (inSchedule) {
      if (current) current.lines.push(line);
      continue;
    }

    const chapterMatch = /^\s*CHAPTER\s+([IVXLCDM]+|[0-9]+)\b(.*)$/.exec(line);
    if (chapterMatch) {
      const label = chapterMatch[2].trim();
      chapter = `CHAPTER ${chapterMatch[1]}${label ? ` — ${label}` : ''}`;
      if (current) current.lines.push(line);
      continue;
    }

    // Section numbers may be preceded by a marginal heading on the same
    // layout line ("Definitions.    2. In this Sanhita...").
    let found = null;
    numRe.lastIndex = 0;
    let m;
    while ((m = numRe.exec(line))) {
      const raw = m[1];
      const n = parseInt(raw, 10);
      const ordinal = /^\d+$/.test(raw) && n > lastNum && n <= lastNum + expectedStep;
      if (!ordinal) continue;
      const prefix = line.slice(0, m.index).trim();
      const rest = line.slice(m.index + m[0].length);
      // A short leading fragment is a marginal heading; long fragments are
      // running body text (e.g. a cross-reference).
      if (!(prefix === '' || prefix.length <= 60)) continue;
      // Cross-reference guards: "...under section 11." at the end of a
      // wrapped sentence line must not start a section (it desyncs the
      // numbering and swallows the following real sections).
      if (/\bsection$/i.test(prefix)) continue;
      // A bare number ending the line is a wrapped cross-reference
      // ("...under section\n446.") or a marginal artifact, never a
      // section start in these PDFs (real starts carry heading/text
      // after the number on the same line).
      if (rest.trim() === '') continue;
      if (prefix !== '' && !/[.]$/.test(prefix) && /^[a-z]/.test(prefix)) continue;
      if (footnoteVerbRe.test(rest.trim())) continue;
      found = { raw, rest, prefix, startIndex: m.index };
      break;
    }
    if (!found) {
      // Bracketed inserted-section format, e.g. IPC s.17:
      //   [17 “Government”.—The word “Government” denotes...
      const bm = /^\s*\[(\d{1,4}[A-Z]?)\s+(?=[“"A-Z\[])/.exec(line);
      if (bm && /^\d+$/.test(bm[1])) {
        const n = parseInt(bm[1], 10);
        if (n > lastNum && n <= lastNum + expectedStep) {
          found = {
            raw: bm[1],
            rest: line.slice(bm[0].length),
            prefix: '',
            startIndex: line.indexOf('['),
          };
        }
      }
    }

    if (found) {
      push();
      lastNum = parseInt(found.raw, 10);
      const heading =
        found.prefix && /[.]$/.test(found.prefix)
          ? found.prefix.replace(/[.]$/, '')
          : headingOf(found.rest);
      current = {
        number: found.raw,
        heading,
        chapter,
        lines: [line.slice(found.startIndex).trim()],
      };
      continue;
    }
    if (current) current.lines.push(line);
  }
  push();
  return sections;
}

function splitSections(text) {
  return splitNumbered(text, { startIndex: bodyStart(text), kind: 'sections' });
}

function splitArticles(text) {
  const start = text.search(/WE, THE PEOPLE OF INDIA/i);
  const sections = splitNumbered(text, {
    startIndex: start === -1 ? bodyStart(text) : start,
    kind: 'articles',
    expectedStep: 12,
  });
  // Search only after the article body starts: the contents pages also
  // list "THE FIRST SCHEDULE", which must not be treated as the schedule.
  const scheduleIdxRel = text
    .slice(start)
    .search(/\n[ \t]*\[?[ \t]*(?:THE[ \t]+)?FIRST[ \t]+SCHEDULE[ \t]*\n/i);
  const scheduleIdx = scheduleIdxRel >= 0 ? start + scheduleIdxRel : -1;
  if (scheduleIdx > 0) {
    const lastEnd = sections.length ? sections[sections.length - 1] : null;
    const schedulesText = text
      .slice(scheduleIdx)
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    const norm = (s) => s.replace(/\s+/g, ' ').trim();
    if (
      schedulesText &&
      (!lastEnd || !norm(lastEnd.text).includes(norm(schedulesText).slice(0, 200)))
    ) {
      sections.push({
        number: 'Sch',
        heading: 'Schedules',
        chapter: null,
        text: schedulesText,
      });
    }
  }
  return sections;
}

function buildPack(act, text, source) {
  const cleaned = cleanText(text);
  let sections = [];
  if (act.parser === 'articles') sections = splitArticles(cleaned);
  else if (act.parser === 'raw') sections = [{ number: '1', heading: 'Full text', chapter: null, text: cleaned }];
  else sections = splitSections(cleaned);

  sections = sections
    .map((s) => ({ ...s, text: s.text.trim() }))
    .filter((s) => s.text.length > 0);

  const pack = {
    id: act.id,
    title: act.title,
    shortTitle: act.shortTitle,
    year: act.year,
    aliases: act.aliases ?? [],
    sourceUrl: source?.url ?? act.sourceUrl ?? null,
    source: source?.label ?? null,
    asOn: MANIFEST.asOn,
    packVersion: 1,
    sectionCount: sections.length,
    sections,
  };
  return pack;
}

function writeCatalogue(packsById) {
  const entries = MANIFEST.acts.map((act) => {
    const pack = packsById[act.id];
    return {
      id: act.id,
      title: act.title,
      shortTitle: act.shortTitle,
      year: act.year,
      aliases: act.aliases ?? [],
      available: Boolean(pack),
      sectionCount: pack?.sectionCount ?? 0,
      sizeBytes: pack ? JSON.stringify(pack).length : 0,
      packVersion: pack?.packVersion ?? 0,
      asOn: MANIFEST.asOn,
    };
  });
  fs.writeFileSync(
    CATALOGUE_PATH,
    JSON.stringify({ generatedAt: new Date().toISOString(), asOn: MANIFEST.asOn, acts: entries }, null, 2)
  );
  console.log(`catalogue: ${entries.filter((e) => e.available).length}/${entries.length} acts available`);
}

function summarizePack(act, pack) {
  const nums = pack.sections.map((s) => s.number);
  const range = nums.length
    ? `${nums[0]}..${nums[nums.length - 1]}`
    : '(none)';
  let check = '';
  if (typeof act.expectedSections === 'number') {
    check =
      pack.sectionCount === act.expectedSections
        ? `expected ${act.expectedSections} OK`
        : `expected ${act.expectedSections} MISMATCH`;
  }
  console.log(
    `[${act.id}] ${pack.sectionCount} sections (${range})${check ? `, ${check}` : ''}, ${(JSON.stringify(pack).length / 1024).toFixed(0)} KB`
  );
}

function processAct(act) {
  const pdfPath = path.join(CACHE, `${act.id}.pdf`);
  const txtPath = path.join(CACHE, `${act.id}.txt`);

  const buildFromPdf = (source) => {
    if (!isPdfFile(pdfPath)) return null;
    if (!fs.existsSync(txtPath) || force) {
      run('pdftotext', ['-layout', pdfPath, txtPath]);
    }
    const text = fs.readFileSync(txtPath, 'utf8');
    const pack = buildPack(act, text, source);
    return pack.sections.length > 0 ? pack : null;
  };

  // Cached PDF from a previous successful run: reuse unless --force.
  if (fs.existsSync(pdfPath) && !force) {
    try {
      const cached = buildFromPdf({ url: act.resolvedUrl ?? act.sourceUrl ?? null, label: 'cache' });
      if (cached) {
        // Keep the original provenance if we recorded it alongside.
        const metaPath = path.join(CACHE, `${act.id}.source.json`);
        if (fs.existsSync(metaPath)) {
          try {
            const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
            cached.sourceUrl = meta.url ?? cached.sourceUrl;
            cached.source = meta.label ?? cached.source;
          } catch {
            // ignore
          }
        } else if (act.sourceUrl) {
          cached.sourceUrl = act.sourceUrl;
          cached.source = 'manifest sourceUrl (cache)';
        }
        console.log(`[${act.id}] using cached PDF`);
        fs.writeFileSync(path.join(PACK_DIR, `${act.id}.json`), JSON.stringify(cached));
        summarizePack(act, cached);
        return cached;
      }
    } catch {
      // fall through to re-download
    }
  }

  // Candidate source providers in priority order, invoked lazily:
  //   1. indiacode.gov.in (new India Code API)
  //   2. manifest sourceUrl/sourceUrls (eGazette, ministry sites, ...)
  //   3. legacy indiacode.nic.in, 4. Legislative Dept dashboard
  const manifestUrls = [
    ...(act.sourceUrl ? [act.sourceUrl] : []),
    ...(act.sourceUrls ?? []),
  ];
  const providers = [];
  if (!noDiscovery) {
    providers.push(() => safeDiscover(discoverIndiaCodeGov, act));
  }
  for (const url of manifestUrls) {
    providers.push(() => ({
      url,
      label: url.includes('egazette.gov.in') ? 'eGazette' : 'official source (manifest)',
    }));
  }
  if (!noDiscovery) {
    providers.push(() => safeDiscover(discoverIndiaCodeNic, act));
    providers.push(() => safeDiscover(discoverLegislativeDashboard, act));
  }

  const errors = [];
  const triedUrls = new Set();
  for (const provide of providers) {
    const source = provide();
    if (!source?.url || triedUrls.has(source.url)) continue;
    triedUrls.add(source.url);
    console.log(`[${act.id}] trying ${source.label}: ${source.url}`);
    const candidatePdf = path.join(CACHE, `${act.id}.candidate.pdf`);
    const candidateTxt = path.join(CACHE, `${act.id}.candidate.txt`);
    try {
      curlToFile(source.url, candidatePdf, { jar: source.jar ?? JAR_GOV, maxTime: 180 });
    } catch (err) {
      errors.push(`${source.label}: download failed (${err.message.split('\n')[0]})`);
      continue;
    }
    if (!isPdfFile(candidatePdf)) {
      errors.push(`${source.label}: response is not a PDF`);
      continue;
    }
    try {
      run('pdftotext', ['-layout', candidatePdf, candidateTxt]);
    } catch (err) {
      errors.push(`${source.label}: pdftotext failed`);
      continue;
    }
    const text = fs.readFileSync(candidateTxt, 'utf8');
    const pack = buildPack(act, text, source);
    if (pack.sections.length === 0) {
      errors.push(`${source.label}: no sections parsed`);
      continue;
    }
    // Accept: promote candidate into the main cache slots.
    fs.copyFileSync(candidatePdf, pdfPath);
    fs.copyFileSync(candidateTxt, txtPath);
    fs.writeFileSync(
      path.join(CACHE, `${act.id}.source.json`),
      JSON.stringify({ url: source.url, label: source.label })
    );
    act.resolvedUrl = source.url;
    fs.writeFileSync(path.join(PACK_DIR, `${act.id}.json`), JSON.stringify(pack));
    console.log(`[${act.id}] accepted ${source.label}`);
    summarizePack(act, pack);
    return pack;
  }

  console.warn(`[${act.id}] all sources failed: ${errors.join('; ')}`);
  return null;
}

function safeDiscover(maker, act) {
  try {
    return maker(act);
  } catch {
    return null;
  }
}

const packsById = {};
for (const act of MANIFEST.acts) {
  if (onlyAct && act.id !== onlyAct) continue;
  try {
    const pack = processAct(act);
    if (pack) packsById[act.id] = pack;
  } catch (err) {
    console.error(`[${act.id}] failed: ${err.message}`);
  }
}

// Keep previously built packs in the catalogue when processing a subset.
for (const act of MANIFEST.acts) {
  if (packsById[act.id]) continue;
  const existing = path.join(PACK_DIR, `${act.id}.json`);
  if (fs.existsSync(existing)) {
    try {
      packsById[act.id] = JSON.parse(fs.readFileSync(existing, 'utf8'));
    } catch {
      // ignore corrupt pack
    }
  }
}

writeCatalogue(packsById);
