/**
 * vc74ScoreEdition.test.ts — FROM A CATALOG RESPONSE TO THE SHARE SHEET
 * (vc74 P0, owner device pass 2026-12-22: Für Elise exported a 1-page, 16-bar
 * excerpt instead of the 4-page hosted edition).
 *
 * WHY THE vc73 GUARD STAYED GREEN WHILE THE APP WAS BROKEN. It started from a
 * score object that already said `is_complete: true` and checked the decision
 * from there. It never ran the LOOKUP — the part that actually failed on the
 * phone:
 *   • `/api/pieces` served the row's `is_complete` / `page_count` / `verified_at`
 *     and `parseCatalogPiece` DROPPED them, so the search row could never say
 *     "verified complete";
 *   • `findHostedScore` cached a null answer for the session (one miss, and the
 *     piece was "no hosted score" until the app restarted);
 *   • any network error resolved to null, which every surface read as an
 *     absence;
 *   • and the file was keyed by TITLE alone, so nothing in the artefact said
 *     which edition or revision it was.
 *
 * THIS SUITE STARTS AT THE CATALOG RESPONSE AND RUNS THE WHOLE PATH:
 *   catalog JSON → parseCatalogSearchResponse → findHostedScore →
 *   scoreExportPlan → hostedScoreFileName → pdfEditionCheck → (device share)
 * plus source guards on the device half and both surfaces, each proved to bite
 * on a mutated copy of the real source.
 *
 * Plain Node, no react-native, no network. Run with: npm run test:tier1
 */
declare const require: (name: string) => any;
declare const process: { cwd(): string; exit(code: number): void };
declare const console: { log(...args: unknown[]): void; error(...args: unknown[]): void };

const fs = require('fs');
const path = require('path');

import { parseCatalogSearchResponse } from '../src/services/catalogSearch';
import {
  findHostedScore,
  hostedEditionRef,
  pickHostedRow,
  resetHostedScoreCache,
  type HostedScoreRow,
} from '../src/services/hostedScore';
import {
  editionKey,
  editionRevision,
  excerptEdition,
  pdfEditionCheck,
  pdfPageCount,
} from '../src/services/scoreEdition';
import {
  SCORE_PDF_EXCERPT_CTA,
  SCORE_PDF_FULL_CTA,
  hostedScoreFileName,
  scoreExportPlan,
  type ScoreExportPlan,
} from '../src/services/scorePdf';

let failures = 0;
let passes = 0;
function assert(cond: boolean, msg: string): void {
  if (cond) {
    passes++;
    console.log(`  ✓ ${msg}`);
  } else {
    failures++;
    console.error(`  ✗ FAILED: ${msg}`);
  }
}
function assertEq(actual: unknown, expected: unknown, msg: string): void {
  if (actual === expected) {
    passes++;
    console.log(`  ✓ ${msg}`);
  } else {
    failures++;
    console.error(
      `  ✗ FAILED: ${msg} (got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)})`,
    );
  }
}

// ─── The sources under test ─────────────────────────────────────

const READER_SCREEN = 'src/screens/TransposedScoreReaderScreen.tsx';
const EDITOR_SCREEN = 'src/screens/NotationEditorScreen.tsx';
const PDF_DEVICE = 'src/services/scorePdfDevice.ts';
const HOSTED_LOOKUP = 'src/services/hostedScore.ts';

function read(rel: string): string {
  try {
    return fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
  } catch (err) {
    console.error(`  ✗ FAILED: cannot read ${rel} (${String(err)})`);
    failures++;
    return '';
  }
}

/** Strip comments, so a guard is never satisfied by prose. */
function mask(source: string): string {
  return (typeof source === 'string' ? source : '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
}

// ─── Fixtures: the live /api/pieces body and real PDF shapes ────

const FUR_ELISE_ID = '741700db-72cf-4c6d-9b61-cf1e091621ef';
const FUR_ELISE_URL = `https://site-notesnap.vercel.app/api/sheets/${FUR_ELISE_ID}.pdf`;

/** A `/api/pieces?q=Für Elise` body in the live 2026-12-22 shape: the hosted row
 *  is the 4th of 4 — decoys first, so a lookup that stops early cannot pass. */
function catalogBody(withHostedRow: boolean): unknown {
  const rows: Array<Record<string, unknown>> = [
    {
      id: 'decoy-1',
      title: 'Für Elise (Simplified)',
      composer: 'Ludwig van Beethoven',
      sheet_music_available: false,
      sheet_music_url: null,
      is_complete: null,
      page_count: null,
      verified_at: null,
    },
    {
      id: 'decoy-2',
      title: 'Bagatelle in A Minor',
      composer: 'Ludwig van Beethoven',
      sheet_music_available: true,
      sheet_music_url: 'https://site-notesnap.vercel.app/api/sheets/decoy-2.pdf',
      is_complete: null,
      page_count: null,
      verified_at: null,
    },
    {
      id: 'decoy-3',
      title: 'Für Elise',
      composer: 'Frederic Chopin',
      sheet_music_available: true,
      sheet_music_url: 'https://site-notesnap.vercel.app/api/sheets/decoy-3.pdf',
      is_complete: false,
      page_count: 2,
      verified_at: null,
    },
  ];
  if (withHostedRow) {
    rows.push({
      id: FUR_ELISE_ID,
      title: 'Bagatelle in A Minor (Für Elise)',
      composer: 'Ludwig van Beethoven',
      sheet_music_available: true,
      sheet_music_url: FUR_ELISE_URL,
      is_complete: true,
      page_count: 4,
      verified_at: '2026-12-11',
      edition_source: 'IMSLP #249954 — typeset Jonathan Faiman (Faiman Music, ASCAP), 2012',
      licence: 'CC BY 3.0',
    });
  }
  return { success: true, total: rows.length, offset: 0, limit: 20, pieces: rows };
}

/** A base64 PDF holding `pages` page objects (the hosted shape: `/Type /Page`). */
function pdfFixtureBase64(pages: number): string {
  let body = '%PDF-1.4\n';
  for (let i = 0; i < pages; i++) {
    body += `${i + 3} 0 obj\n<< /Type /Page /Parent 1 0 R >>\nendobj\n`;
  }
  body += `1 0 obj\n<< /Type /Pages /Count ${pages} >>\nendobj\n%%EOF\n`;
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < body.length; i += 3) {
    const a = body.charCodeAt(i);
    const b = i + 1 < body.length ? body.charCodeAt(i + 1) : NaN;
    const c = i + 2 < body.length ? body.charCodeAt(i + 2) : NaN;
    out += alphabet.charAt(a >> 2);
    out += alphabet.charAt(((a & 3) << 4) | (Number.isNaN(b) ? 0 : b >> 4));
    out += Number.isNaN(b) ? '=' : alphabet.charAt(((b & 15) << 2) | (Number.isNaN(c) ? 0 : c >> 6));
    out += Number.isNaN(c) ? '=' : alphabet.charAt(c & 63);
  }
  return out;
}

// ─── THE WHOLE PATH, FROM THE CATALOG RESPONSE ──────────────────

interface PathOptions {
  /** The row parser — mutated in the probes to prove this guard bites. */
  parse: (json: unknown) => { pieces: unknown[] } | null;
  /** The bytes the "download" returned — mutated in the probes. */
  pdfBase64: string;
  /** The export decision — mutated in the probes. */
  plan: (score: unknown, hostedUrl?: unknown) => ScoreExportPlan;
  /** The body the search returns. */
  body: unknown;
}

interface PathOutcome {
  ok: boolean;
  stage: 'parse' | 'lookup' | 'plan' | 'proof' | 'done';
  row?: HostedScoreRow;
  uri?: string;
  key?: string;
  pages?: number;
  url?: string | null;
}

async function catalogToSharedEdition(options: PathOptions): Promise<PathOutcome> {
  resetHostedScoreCache();
  const parsed = options.parse(options.body);
  if (!parsed) return { ok: false, stage: 'parse' };

  const lookup = await findHostedScore(
    { title: 'Für Elise', composer: 'Ludwig van Beethoven' },
    async () => parsed,
  );
  if (lookup.status !== 'found') return { ok: false, stage: 'lookup' };
  const row = lookup.row;

  const plan = options.plan({ is_complete: row.isComplete }, row.url);
  if (plan.target !== 'hosted' || !plan.url) return { ok: false, stage: 'plan', row };

  const edition = hostedEditionRef(row);
  const uri = hostedScoreFileName('Für Elise', edition);
  const proof = pdfEditionCheck(row.pageCount, options.pdfBase64);
  if (!proof.ok) return { ok: false, stage: 'proof', row, uri };

  return {
    ok: true,
    stage: 'done',
    row,
    uri,
    key: editionKey(edition),
    pages: proof.pages,
    url: plan.url,
  };
}

// ─── 1. THE WHOLE PATH, GREEN ───────────────────────────────────

async function section1(): Promise<void> {
  console.log('\n=== 1. catalog response → parse → lookup → plan → file name → page proof ===');

  // The parser keeps the row's own completeness facts (they were dropped).
  const parsed = parseCatalogSearchResponse(catalogBody(true));
  assert(parsed !== null, 'the live-shaped /api/pieces body parses');
  const rows = parsed ? parsed.pieces : [];
  const fe = rows.find((p: any) => p.id === FUR_ELISE_ID) as any;
  assert(fe !== undefined, 'the Für Elise row survives parsing');
  assertEq(fe && fe.isComplete, true, '…and its is_complete reaches the app (was dropped by the parser)');
  assertEq(fe && fe.pageCount, 4, '…and its page_count reaches the app');
  assertEq(fe && fe.verifiedAt, '2026-12-11', '…and its verified_at reaches the app');

  const outcome = await catalogToSharedEdition({
    parse: parseCatalogSearchResponse,
    pdfBase64: pdfFixtureBase64(4),
    plan: scoreExportPlan,
    body: catalogBody(true),
  });
  assertEq(outcome.stage, 'done', 'the whole path reaches the share sheet');
  assertEq(outcome.ok, true, '…and the file it would share is the HOSTED edition');
  assertEq(outcome.url, FUR_ELISE_URL, '…from the row’s own hosted URL');
  assertEq(outcome.row && outcome.row.isComplete, true, '…carrying the row’s verified-complete statement');
  assertEq(outcome.row && outcome.row.pageCount, 4, '…and the row’s page count');
  assertEq(outcome.row && outcome.row.pieceId, FUR_ELISE_ID, '…and the row’s own pieceId');
  assertEq(outcome.pages, 4, '…and the file itself holds 4 pages');
  assert(
    typeof outcome.key === 'string' && outcome.key.indexOf(`${FUR_ELISE_ID}|hosted|`) === 0,
    `…and the edition key is (pieceId, editionKind, scoreRevision): ${String(outcome.key)}`,
  );
  assert(
    typeof outcome.uri === 'string' && outcome.uri.indexOf('hosted-r') >= 0 && outcome.uri.indexOf('741700db') >= 0,
    `…and the share URI is keyed by the tuple (vc80: as an ASCII slug tag): ${String(outcome.uri)}`,
  );

  // The decision that the surface prints, from the same row.
  const plan = scoreExportPlan({ is_complete: outcome.row ? outcome.row.isComplete : false }, outcome.url);
  assertEq(plan.target, 'hosted', 'the surface’s plan is the hosted edition');
  assertEq(plan.label, SCORE_PDF_FULL_CTA, '…labelled "Share full score PDF"');
  assertEq(plan.notice, null, '…with no apology');
}

// ─── 2. THE LOOKUP NEVER REMEMBERS AN ABSENCE, NEVER DOWNGRADES ──

async function section2(): Promise<void> {
  console.log('\n=== 2. a miss is not cached; an outage never downgrades ===');
  resetHostedScoreCache();

  const parsedMiss = parseCatalogSearchResponse(catalogBody(false));
  const parsedHit = parseCatalogSearchResponse(catalogBody(true));
  assert(parsedMiss !== null && parsedHit !== null, 'both catalog bodies parse');

  // First call: the search returns decoys only → an honest MISS.
  const miss = await findHostedScore(
    { title: 'Für Elise', composer: 'Ludwig van Beethoven' },
    async () => parsedMiss as any,
  );
  assertEq(miss.status, 'miss', 'a search with no matching row answers MISS');

  // Second call: the catalog now ranks the real row → it must be FOUND. (vc73
  // cached the miss and answered "no hosted score" for the rest of the session.)
  const hit = await findHostedScore(
    { title: 'Für Elise', composer: 'Ludwig van Beethoven' },
    async () => parsedHit as any,
  );
  assertEq(hit.status, 'found', 'a miss is NOT cached — the next lookup finds the hosted edition');
  assertEq(hit.status === 'found' ? hit.row.url : '', FUR_ELISE_URL, '…the row’s own hosted URL');

  // The edition is now cached by its TUPLE: an outage afterwards cannot
  // downgrade it, and no request is even made.
  let calls = 0;
  const afterOutage = await findHostedScore(
    { title: 'Für Elise', composer: 'Ludwig van Beethoven' },
    async () => {
      calls++;
      throw new Error('offline');
    },
  );
  assertEq(afterOutage.status, 'found', 'an outage after a hit still answers FOUND (no downgrade to an excerpt)');
  assertEq(calls, 0, '…from the cache, without a request');

  // A piece we have never found answers ERROR on an outage — never a silent null.
  resetHostedScoreCache();
  const outage = await findHostedScore(
    { title: 'Ode to Joy', composer: 'Ludwig van Beethoven' },
    async () => {
      throw new Error('offline');
    },
  );
  assertEq(outage.status, 'error', 'an outage on an unknown piece answers ERROR — an outage is not an absence');

  // …and the next attempt after the outage recovers (nothing was cached).
  const recovered = await findHostedScore(
    { title: 'Für Elise', composer: 'Ludwig van Beethoven' },
    async () => parsedHit as any,
  );
  assertEq(recovered.status, 'found', 'after an outage the next lookup recovers and finds the edition');

  // Keyed by pieceId when the caller knows it: a renamed title cannot lose it.
  resetHostedScoreCache();
  const byId = await findHostedScore(
    { pieceId: FUR_ELISE_ID, title: 'My renamed copy', composer: 'Ludwig van Beethoven' },
    async () => parsedHit as any,
  );
  assertEq(byId.status, 'found', 'a known pieceId finds the edition even under a renamed title');
  assertEq(byId.status === 'found' ? byId.row.pieceId : '', FUR_ELISE_ID, '…and it is that pieceId’s edition');

  // The vc73 behaviour, reproduced: it cached the miss and stayed null.
  resetHostedScoreCache();
  const legacyCache = new Map<string, HostedScoreRow | null>();
  const legacyFind = async (body: any): Promise<HostedScoreRow | null> => {
    const key = 'fur elise|beethoven';
    if (legacyCache.has(key)) return legacyCache.get(key) ?? null;
    const found = pickHostedRow(parseCatalogSearchResponse(body)?.pieces, {
      title: 'Für Elise',
      composer: 'Ludwig van Beethoven',
    });
    legacyCache.set(key, found);
    return found;
  };
  const legacyFirst = await legacyFind(parsedMiss);
  const legacySecond = await legacyFind(parsedHit);
  assertEq(legacyFirst, null, 'pre-fix: the first miss answered null');
  assertEq(legacySecond, null, 'pre-fix: …and the cached null denied the edition on every later lookup');
}

// ─── 3. A VERIFIED-COMPLETE PIECE IS NEVER DOWNGRADED TO AN EXCERPT ──

async function section3(): Promise<void> {
  console.log('\n=== 3. verified complete + no hosted file = blocked, never an excerpt ===');
  const blocked = scoreExportPlan({ is_complete: true }, null);
  assertEq(blocked.target, 'blocked', 'a verified-complete edition with no hosted URL is BLOCKED');
  assertEq(blocked.target === 'abc', false, '…it is never handed the ABC excerpt');
  assertEq(blocked.label, SCORE_PDF_FULL_CTA, '…the control still names what it was asked to share');
  assert(blocked.notice !== null && blocked.notice.length > 0, '…and the surface says why nothing can be shared');

  const excerpt = scoreExportPlan({ scope: 'The opening theme' }, FUR_ELISE_URL);
  assertEq(excerpt.target, 'abc', 'a score whose own scope says it is part of a work still exports the excerpt');
  assertEq(excerpt.label, SCORE_PDF_EXCERPT_CTA, '…labelled as an excerpt');
  const unverified = scoreExportPlan({}, FUR_ELISE_URL);
  assertEq(unverified.target, 'abc', 'an unexamined score exports the excerpt');

  // The device half refuses to share anything for a blocked plan.
  const device = read(PDF_DEVICE);
  assert(device !== '', 'the device half is readable');
  assert(deviceRefusesBlockedPlans(device), 'scorePdfDevice: a blocked plan returns without sharing anything');
}

/** The device half: hosted → asserted + shared; blocked → nothing shared. */
function deviceRefusesBlockedPlans(source: string): boolean {
  const s = mask(source);
  const start = s.indexOf('export async function shareScorePdf(');
  if (start < 0) return false;
  const body = s.slice(start);
  if (body.indexOf("plan.target !== 'abc'") < 0) return false;
  const blockedAt = body.indexOf("status: 'blocked'");
  if (blockedAt < 0) return false;
  const abcNameAt = body.indexOf('scorePdfFileName(');
  return abcNameAt > blockedAt;
}

// ─── 4. THE EDITION TUPLE, NOT THE TITLE ────────────────────────

function section4(): void {
  console.log('\n=== 4. files are keyed by (pieceId, editionKind, scoreRevision) ===');
  const a = { pieceId: FUR_ELISE_ID, editionKind: 'hosted' as const, scoreRevision: editionRevision({ url: FUR_ELISE_URL, pageCount: 4, isComplete: true, verifiedAt: '2026-12-11' }) };
  const sameTitleOtherPiece = { pieceId: 'other-piece-id', editionKind: 'hosted' as const, scoreRevision: a.scoreRevision };
  const otherRevision = { pieceId: FUR_ELISE_ID, editionKind: 'hosted' as const, scoreRevision: editionRevision({ url: FUR_ELISE_URL, pageCount: 4, isComplete: true, verifiedAt: '2026-12-22' }) };

  assert(editionKey(a) !== editionKey(sameTitleOtherPiece), 'two pieces with the same title have different edition keys');
  assert(editionKey(a) !== editionKey(otherRevision), 'a re-verified edition has a different key');
  assertEq(
    hostedScoreFileName('Für Elise', a) !== hostedScoreFileName('Für Elise', sameTitleOtherPiece),
    true,
    'two pieces of one title cannot share a file name / share URI',
  );
  assertEq(
    hostedScoreFileName('Für Elise', a) !== hostedScoreFileName('Für Elise', otherRevision),
    true,
    'two revisions of one edition cannot share a file name / share URI',
  );
  assert(
    hostedScoreFileName('Für Elise', a).indexOf('741700db') >= 0 &&
      hostedScoreFileName('Für Elise', a).indexOf('hosted-r') >= 0,
    'the hosted file name carries the tuple (vc80: as an ASCII slug tag)',
  );
  assertEq(
    excerptEdition(FUR_ELISE_ID, 'X:1\nK:Am\ne ^d e').editionKind,
    'excerpt',
    'the bundled ABC melody is its own edition kind',
  );
  assert(
    excerptEdition(FUR_ELISE_ID, 'X:1\nK:Am\ne ^d e').scoreRevision !==
      excerptEdition(FUR_ELISE_ID, 'X:1\nK:Am\nA B c').scoreRevision,
    'a different ABC is a different excerpt revision',
  );
  assertEq(
    editionKey(excerptEdition(FUR_ELISE_ID, 'abc')) === editionKey(a),
    false,
    'the excerpt and the hosted edition of one piece are never the same identity',
  );
}

// ─── 5. THE PAGE PROOF BEFORE THE SHARE SHEET ───────────────────

function section5(): void {
  console.log('\n=== 5. the shared PDF is asserted to be the claimed edition ===');
  const fourPages = pdfFixtureBase64(4);
  const onePage = pdfFixtureBase64(1);
  assertEq(pdfPageCount(fourPages), 4, 'the page count is read from the PDF’s own page objects');

  const ok = pdfEditionCheck(4, fourPages);
  assertEq(ok.ok, true, 'a 4-page PDF under a 4-page row passes the assertion');
  assertEq(ok.pages, 4, '…and reports the pages it measured');

  const excerpt = pdfEditionCheck(4, onePage);
  assertEq(excerpt.ok, false, 'a 1-page excerpt PDF under a 4-page row is REFUSED');
  assertEq(excerpt.problem, 'page-count-mismatch', '…as a page-count mismatch');

  const notPdf = pdfEditionCheck(4, 'aGVsbG8=');
  assertEq(notPdf.ok, false, 'a non-PDF is refused');
  assertEq(notPdf.problem, 'not-pdf', '…as not a PDF');

  const unmeasured = pdfEditionCheck(null, fourPages);
  assertEq(unmeasured.ok, true, 'a row with no page count accepts any real PDF');
  assertEq(unmeasured.pages, 4, '…and still records what it measured');

  const unreadable = pdfEditionCheck(4, pdfFixtureBase64(0));
  assertEq(unreadable.ok, false, 'a PDF whose pages cannot be read is not asserted to be the edition');
}

// ─── 6. THE WIRING (source guards) ──────────────────────────────

function deviceAssertsEditionBeforeShare(source: string): boolean {
  const s = mask(source);
  const helper = s.indexOf('async function shareHostedScorePdf(');
  if (helper < 0) return false;
  const end = s.indexOf('export async function shareScorePdf(', helper);
  if (end < 0) return false;
  const body = s.slice(helper, end);
  const proofAt = body.indexOf('pdfEditionCheck(');
  const shareAt = body.indexOf('shareFile(uri, SCORE_PDF_MIME_TYPE,');
  if (proofAt < 0 || shareAt < 0 || proofAt > shareAt) return false;
  // The share URI comes from the tuple, never a title-built string.
  if (body.indexOf('hostedScoreFileName(title, edition)') < 0) return false;
  if (body.indexOf('editionKind !== \'hosted\'') < 0) return false;
  return true;
}

function surfaceSendsTheEdition(source: string): boolean {
  const s = mask(source);
  const call = s.indexOf('shareScorePdf({');
  if (call < 0) return false;
  const body = s.slice(call, call + 600);
  if (!/edition:\s*pdfEdition\s*,/.test(body)) return false;
  if (!/pageCount:/.test(body)) return false;
  return (
    s.indexOf('excerptEdition(') >= 0 &&
    (s.indexOf('hostedEditionRef(') >= 0 || s.indexOf('openedHostedEdition') >= 0)
  );
}

function lookupNeverCachesAbsence(source: string): boolean {
  const s = mask(source);
  if (s.indexOf("status: 'miss'") < 0) return false;
  if (s.indexOf("status: 'error'") < 0) return false;
  // No null is ever written into the cache…
  if (/\.set\([\s\S]{0,120}?\bnull\b/.test(s)) return false;
  // …and no catch resolves to null.
  if (/catch\s*\{[\s\S]{0,200}?return null/.test(s)) return false;
  return true;
}

function section6(): void {
  console.log('\n=== 6. the device half and both surfaces are wired ===');
  const device = read(PDF_DEVICE);
  const reader = read(READER_SCREEN);
  const editor = read(EDITOR_SCREEN);
  const lookup = read(HOSTED_LOOKUP);
  if (!device || !reader || !editor || !lookup) return;

  assert(deviceAssertsEditionBeforeShare(device), 'scorePdfDevice: the page proof runs before Sharing.shareAsync');
  assert(deviceRefusesBlockedPlans(device), 'scorePdfDevice: a verified-complete edition with no hosted file shares nothing');
  assert(surfaceSendsTheEdition(reader), 'reader: sends the edition tuple and the row’s page count');
  assert(surfaceSendsTheEdition(editor), 'notation editor: sends the edition tuple and the row’s page count');
  assert(
    editor.indexOf('hostedEdition: hosted ? hostedEditionRef(hosted) : null') >= 0,
    'notation editor: hands the hosted edition’s identity to the reader',
  );
  assert(reader.indexOf('openedHostedEdition') >= 0, 'reader: reads the hosted edition’s identity from its params');
  assert(lookupNeverCachesAbsence(lookup), 'hostedScore: a miss or an outage is reported, never cached as an absence');
  assert(
    editor.indexOf('findHostedScore(') >= 0 && editor.indexOf("result.status === 'found'") >= 0,
    'notation editor: only a FOUND lookup sets the hosted edition — a miss/error never clears it',
  );
}

// ─── 7. THE GUARDS BITE (mutations of the real path) ────────────

async function section7(): Promise<void> {
  console.log('\n=== 7. each guard FAILS on the defect it exists for ===');

  // Probe A — the vc73 parser: the row's completeness facts are dropped again.
  const parseWithoutFacts = (json: unknown) => {
    const parsed = parseCatalogSearchResponse(json);
    if (!parsed) return null;
    return {
      pieces: parsed.pieces.map((p: any) => {
        const { isComplete, pageCount, verifiedAt, ...rest } = p;
        return rest;
      }),
    };
  };
  const droppedFacts = await catalogToSharedEdition({
    parse: parseWithoutFacts,
    pdfBase64: pdfFixtureBase64(4),
    plan: scoreExportPlan,
    body: catalogBody(true),
  });
  assertEq(droppedFacts.ok, false, 'PROBE A: a parser that drops is_complete/page_count breaks the whole path');
  assertEq(droppedFacts.stage, 'plan', '…at the export decision — the 1-page excerpt is chosen (the vc73 device bug)');

  // Probe B — the export decision falls back to the ABC for a complete edition.
  const planFallsBack = (score: unknown, url?: unknown): ScoreExportPlan => {
    const plan = scoreExportPlan(score, url);
    return plan.target === 'hosted'
      ? { ...plan, target: 'abc', url: null, label: SCORE_PDF_EXCERPT_CTA }
      : plan;
  };
  const downgraded = await catalogToSharedEdition({
    parse: parseCatalogSearchResponse,
    pdfBase64: pdfFixtureBase64(4),
    plan: planFallsBack,
    body: catalogBody(true),
  });
  assertEq(downgraded.ok, false, 'PROBE B: a plan that downgrades a complete edition to the excerpt breaks the path');

  // Probe C — the file that arrived is a 1-page excerpt, not the 4-page edition.
  const wrongFile = await catalogToSharedEdition({
    parse: parseCatalogSearchResponse,
    pdfBase64: pdfFixtureBase64(1),
    plan: scoreExportPlan,
    body: catalogBody(true),
  });
  assertEq(wrongFile.ok, false, 'PROBE C: a 1-page file under a 4-page claim never reaches the share sheet');
  assertEq(wrongFile.stage, 'proof', '…stopped at the page proof');

  // Probe D — the device half stops asserting the edition before sharing.
  const device = read(PDF_DEVICE);
  const noProof = device.replace('const proof = pdfEditionCheck(pageCount, readBack);', 'const proof = { ok: true } as any;');
  assert(noProof !== device, 'PROBE D applied (the page proof is removed from the device half)');
  assertEq(deviceAssertsEditionBeforeShare(noProof), false, '…and the device guard FAILS on it');

  const titleKeyed = device.replace('hostedScoreFileName(title, edition)', '`${title}.pdf`');
  assert(titleKeyed !== device, 'PROBE E applied (the share URI is keyed by title again)');
  assertEq(deviceAssertsEditionBeforeShare(titleKeyed), false, '…and the device guard FAILS on it');

  // Probe F — the lookup caches an absence again.
  const lookup = read(HOSTED_LOOKUP);
  const nullCache = lookup.replace(
    'if (!found) return { status: \'miss\' };',
    'if (!found) { foundByEdition.set(editionKey(input as any), null as any); return { status: \'miss\' }; }',
  );
  assert(nullCache !== lookup, 'PROBE F applied (a null is cached again)');
  assertEq(lookupNeverCachesAbsence(nullCache), false, '…and the lookup guard FAILS on it');

  // Probe G — a surface stops sending the edition tuple.
  const reader = read(READER_SCREEN);
  const noEdition = reader.replace('edition: pdfEdition,', '');
  assert(noEdition !== reader, 'PROBE G applied (the reader stops sending the edition tuple)');
  assertEq(surfaceSendsTheEdition(noEdition), false, '…and the surface guard FAILS on it');
}

async function main(): Promise<void> {
  console.log('vc74ScoreEdition — catalog response → hosted edition → share sheet (vc74 P0)');
  await section1();
  await section2();
  await section3();
  section4();
  section5();
  section6();
  await section7();
  console.log(`\n${passes} passed, ${failures} failed`);
  if (failures > 0) process.exit(1);
}

main().catch((err) => {
  console.error('  ✗ FAILED: suite threw', err);
  console.log(`\n${passes} passed, ${failures + 1} failed`);
  process.exit(1);
});

export {};
