/**
 * scoreEdition.ts — WHICH EDITION OF WHICH PIECE IS THIS FILE? (vc74 P0)
 *
 * THE DEFECT THIS FILE EXISTS FOR (owner device pass, vc73, 2026-12-22). On the
 * phone, *Für Elise* exported a 1-page, 16-bar melody excerpt while the page
 * above the button said "Full score". The catalogue row for that piece is a
 * verified-complete 4-page edition; the export never chose it. The identity of
 * the file was the piece's TITLE and nothing else — so a lookup that missed, a
 * search that did not rank the row in the top 20, a title the user renamed in
 * their Library, or a network blip all resolved to "no hosted score", and the
 * ABC excerpt took its place.
 *
 * THE IDENTITY IS A TUPLE, NEVER A TITLE:
 *
 *     (pieceId, editionKind, scoreRevision)
 *
 *   • pieceId       the catalog row's own id (the hosted file is
 *                   `/api/sheets/<pieceId>.pdf`), or the bundled score's own id
 *                   when no catalog row is known.
 *   • editionKind   'hosted'  the edition the catalogue hosts (the PDF asset),
 *                   'excerpt' the bundled ABC melody this app engraves.
 *   • scoreRevision a short stable hash of the edition's own facts: for a hosted
 *                   row its URL, page count, completeness statement and
 *                   verification date; for the ABC, the ABC text itself. When
 *                   the edition changes, the revision changes with it, so a
 *                   stale cached file can never be handed over as the new one.
 *
 * `editionKey` is that tuple as one string — the cache key, the file name's tag
 * and the share URI's identity are all built from it.
 *
 * AND THE PAGE PROOF. `pdfEditionCheck` reads the PDF's own bytes back and
 * counts its pages, so the file that reaches the share sheet can be asserted to
 * BE the edition the surface claimed: a 1-page excerpt can never travel under a
 * claim of a 4-page edition.
 *
 * PURE: no react, no react-native, no fs, no network. Compiled by
 * tsconfig.tier1.json and guarded by scripts/vc74ScoreEdition.test.ts.
 */

/** What a file IS: the edition the catalogue hosts, or the bundled ABC melody. */
export type EditionKind = 'hosted' | 'excerpt';

/** The identity of one edition — the only thing a file name or share URI is keyed by. */
export interface ScoreEditionRef {
  /** The catalog row's id (or the bundled score's id when no row is known). */
  pieceId: string;
  editionKind: EditionKind;
  /** Short stable revision of the edition's own facts. */
  scoreRevision: string;
}

/** 32-bit FNV-1a, hex. Deterministic across runs and platforms. */
function fnv1aHex(text: string): string {
  let hash = 0x811c9dc5;
  const source = typeof text === 'string' ? text : '';
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function pageCountOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : null;
}

/** The facts a hosted edition's revision is derived from. */
export interface HostedEditionFacts {
  url?: unknown;
  pageCount?: unknown;
  isComplete?: unknown;
  verifiedAt?: unknown;
}

/**
 * THE HOSTED EDITION'S REVISION. A hash of the row's own edition facts — the
 * URL it is served from, its page count, whether a human verified it complete
 * and when. Nothing is invented: a row with no facts still gets a stable
 * revision, and any change to any fact produces a different one.
 */
export function editionRevision(facts: HostedEditionFacts | null | undefined): string {
  const url = text(facts?.url);
  const pages = pageCountOf(facts?.pageCount);
  const complete = facts?.isComplete === true ? 'complete' : 'unverified';
  const verified = text(facts?.verifiedAt);
  return `r${fnv1aHex([url, pages === null ? '' : String(pages), complete, verified].join('|'))}`;
}

/** THE ABC EXCERPT'S REVISION — the text itself, so a re-keyed score is a new edition. */
export function excerptRevision(abc: unknown): string {
  return `x${fnv1aHex(typeof abc === 'string' ? abc : '')}`;
}

/** THE TUPLE, AS ONE STRING: `pieceId|editionKind|scoreRevision`. */
export function editionKey(ref: ScoreEditionRef | null | undefined): string {
  if (!ref) return '';
  return `${text(ref.pieceId)}|${ref.editionKind}|${text(ref.scoreRevision)}`;
}

/** The first 8 characters of a piece id, filename-safe — the tuple's readable part. */
export function shortPieceId(pieceId: unknown): string {
  const clean = text(pieceId).replace(/[^A-Za-z0-9]/g, '');
  return clean.slice(0, 8) || 'nopiece';
}

/**
 * THE TUPLE, AS A FILE-NAME TAG: `hosted r3f9a2b1c 741700db`. Every exported
 * file carries it, so nothing about an artefact depends on the title alone.
 */
export function editionTag(ref: ScoreEditionRef): string {
  return `${ref.editionKind} ${text(ref.scoreRevision) || 'r00000000'} ${shortPieceId(ref.pieceId)}`;
}

/** The identity of the bundled ABC melody for a piece. */
export function excerptEdition(pieceId: unknown, abc: unknown): ScoreEditionRef {
  return {
    pieceId: text(pieceId) || 'nopiece',
    editionKind: 'excerpt',
    scoreRevision: excerptRevision(abc),
  };
}

/**
 * THE HOSTED EDITION'S IDENTITY — THE ONE DERIVATION (vc78).
 *
 * The piece page and the reader each used to build the hosted tuple themselves
 * (the page with a local `editionRevision({...})`, the reader through the catalog
 * row's own `scoreRevision`). Two derivations can drift: the same edition would
 * be named differently by the two surfaces and the shared file could differ by
 * whichever screen exported it. Both now call THIS function with the row's own
 * facts — `(pieceId, 'hosted', revision(url, pageCount, isComplete, verifiedAt))`.
 */
export function hostedEditionRefFor(input: {
  pieceId?: unknown;
  url?: unknown;
  pageCount?: unknown;
  isComplete?: unknown;
  verifiedAt?: unknown;
} | null | undefined): ScoreEditionRef {
  const facts = input ?? {};
  return {
    pieceId: text(facts.pieceId),
    editionKind: 'hosted',
    scoreRevision: editionRevision({
      url: facts.url,
      pageCount: facts.pageCount,
      isComplete: facts.isComplete === true,
      verifiedAt: facts.verifiedAt,
    }),
  };
}

/**
 * THE TITLE A HOSTED EXPORT TRAVELS UNDER — THE ONE DERIVATION (vc79).
 *
 * THE DEFECT THIS EXISTS FOR (owner device pass vc78, step 10). The piece page
 * exported the hosted edition as `Bagatelle in A Minor (Für Elise)` — the
 * CATALOGUE row's own title — while the notation editor and the reader exported
 * the SAME edition (same tuple, same 4-page file) as `Für Elise`, the bundled
 * ABC's title. One edition, two names on the share sheet, depending on which
 * screen the user pressed Share in.
 *
 * THE RULE: a hosted edition is named by the catalogue row that hosts it. The
 * row's own title when we hold it, the screen's title only when the lookup gave
 * us no title at all (never invented, never a typed string).
 */
export function hostedExportTitle(hostedTitle: unknown, fallbackTitle: unknown): string {
  const hosted = text(hostedTitle);
  if (hosted.length > 0) return hosted;
  return text(fallbackTitle);
}

// ─── THE PAGE PROOF ─────────────────────────────────────────────

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64 → binary string. Local on purpose: no Buffer/atob typing in tier1. */
export function base64ToBinary(base64: unknown): string {
  const clean = typeof base64 === 'string' ? base64.replace(/[^A-Za-z0-9+/=]/g, '') : '';
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean.charAt(i);
    if (ch === '=') break;
    const value = BASE64_ALPHABET.indexOf(ch);
    if (value < 0) continue;
    buffer = ((buffer << 6) | value) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return out;
}

/**
 * HOW MANY PAGES THE PDF ITSELF HOLDS. Reads the file's own page objects
 * (`/Type /Page`, never the `/Pages` tree node). Measured against every hosted
 * sheet we serve on 2026-12-22: 1..17 pages, the count agreeing with `/Count`
 * on every one, and Für Elise's hosted edition reads 4.
 */
export function pdfPageCount(base64: unknown): number {
  const binary = base64ToBinary(base64);
  const matches = binary.match(/\/Type\s*\/Page(?![A-Za-z])/g);
  return matches ? matches.length : 0;
}

export type PdfEditionProblem = 'not-pdf' | 'unreadable-page-count' | 'page-count-mismatch';

export interface PdfEditionCheck {
  ok: boolean;
  /** Pages the file itself holds (0 when it could not be read). */
  pages: number;
  /** The page count the catalogue row claims (null = not measured). */
  claimed: number | null;
  problem: PdfEditionProblem | null;
}

/**
 * THE ASSERTION BEFORE THE SHARE SHEET (owner direction 2026-12-22): the file
 * we are about to hand over must be a PDF, and when the catalogue row states a
 * page count the file's own page count must equal it. A 1-page excerpt can
 * therefore never be shared under a claim of a 4-page edition, and a file whose
 * pages cannot be read is not asserted to be anything — it is refused.
 */
export function pdfEditionCheck(
  claimedPages: unknown,
  pdfBase64: unknown,
): PdfEditionCheck {
  const claimed = pageCountOf(claimedPages);
  const isPdf = typeof pdfBase64 === 'string' && pdfBase64.startsWith('JVBERi0');
  if (!isPdf) return { ok: false, pages: 0, claimed, problem: 'not-pdf' };
  const pages = pdfPageCount(pdfBase64);
  if (claimed !== null && pages === 0) {
    return { ok: false, pages, claimed, problem: 'unreadable-page-count' };
  }
  if (claimed !== null && pages !== claimed) {
    return { ok: false, pages, claimed, problem: 'page-count-mismatch' };
  }
  if (pages === 0) return { ok: false, pages, claimed, problem: 'unreadable-page-count' };
  return { ok: true, pages, claimed, problem: null };
}
