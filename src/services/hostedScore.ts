/**
 * hostedScore.ts — FIND THE HOSTED EDITION FOR THE PIECE A SURFACE IS SHOWING.
 *
 * The notation editor and the full-screen reader hold a bundled ABC melody and
 * a title — nothing else. To serve the COMPLETE score for a piece we host (64
 * pieces today, Für Elise first among them) they need the catalog row's own
 * `sheet_music_url`, `page_count`, `is_complete` and `verified_at`.
 *
 * THE MATCH IS DELIBERATELY CONSERVATIVE, and it fails closed. A hosted score
 * shown under the wrong title is worse than no hosted score at all: it is the
 * same class of defect as a fragment labelled "Full score". So a row matches
 * only when
 *   • it carries a real http(s) `sheet_music_url`, AND
 *   • (when the catalog id is known) its id IS that piece id — identity, not a
 *     title guess, AND
 *   • otherwise its title folds to the same key as the piece's, or one title
 *     contains the other ("Für Elise" inside "Bagatelle in A Minor (Für Elise)"),
 *     AND the composer's surname agrees.
 *
 * THE TWO DEFECTS THIS FILE SHIPPED IN vc73 AND NOW CLOSES (owner device pass
 * 2026-12-22, vc74 P0 — the 1-page Für Elise export):
 *
 *   1. A NULL ANSWER WAS CACHED FOR THE SESSION. `cache.set(key, found)` ran
 *      even when the search returned 20 rows and none matched — so one miss (a
 *      slow request, a title the user renamed in their Library, a row the
 *      search did not rank) made the piece "no hosted score" for the rest of
 *      the session, and every surface correctly, and wrongly, exported the ABC
 *      excerpt. NOW: only a FOUND row is ever cached. A miss is an answer, not
 *      a fact about the piece, and it is never remembered.
 *   2. ANY ERROR RESOLVED TO NULL SILENTLY, which every surface read as "no
 *      hosted score". NOW: the lookup says what happened —
 *      `found` / `miss` / `error` — and a previously found edition is returned
 *      from the cache before any request is made, so a network blip or a
 *      catalogue miss can NEVER downgrade a verified-complete piece to an
 *      excerpt. A failure is reported as a failure, never as an absence.
 *
 * IDENTITY. A found row is keyed by the edition tuple `(pieceId, editionKind,
 * scoreRevision)` (services/scoreEdition.ts) — never by title. Once found, a
 * later lookup for the same piece answers from that key without asking again.
 */
import { normalizePieceKey } from './pieceAbc';
import {
  editionKey,
  hostedEditionRefFor,
  type ScoreEditionRef,
} from './scoreEdition';

export interface HostedScoreLookup {
  /** The catalog row's id, when the caller knows it — an exact identity match. */
  pieceId?: string | null;
  title?: string | null;
  composer?: string | null;
}

export interface HostedScoreRow {
  /** The catalog row's own id — the hosted asset is `/api/sheets/<pieceId>.pdf`. */
  pieceId: string;
  /**
   * THE CATALOGUE ROW'S OWN TITLE (vc79). The hosted edition is named by the row
   * that hosts it — "Bagatelle in A Minor (Für Elise)", not the bundled ABC's
   * "Für Elise" — so the editor and the reader export the same name as the piece
   * page (`scoreEdition.hostedExportTitle`). Null when the payload had none.
   */
  title: string | null;
  url: string;
  pageCount: number | null;
  isComplete: boolean;
  /** `pieces.verified_at` — the date a human read this edition (or null). */
  verifiedAt: string | null;
  /**
   * `pieces.licence` — the hosted edition's licence ("CC BY 3.0" / "Public
   * Domain") or null. A CC BY row earns the credit line beside the score.
   */
  licence: string | null;
  /** `pieces.edition_source` — which edition this is, or null. */
  editionSource: string | null;
  /** Always 'hosted': this row IS the edition the catalogue hosts. */
  editionKind: 'hosted';
  /** Stable revision of this edition's own facts (services/scoreEdition.ts). */
  scoreRevision: string;
}

/**
 * The tuple identity of a found hosted row — the only key a file is named by.
 * vc78: ONE derivation (`hostedEditionRefFor`), shared with the piece page.
 */
export function hostedEditionRef(row: HostedScoreRow): ScoreEditionRef {
  return hostedEditionRefFor({
    pieceId: row.pieceId,
    url: row.url,
    pageCount: row.pageCount,
    isComplete: row.isComplete,
    verifiedAt: row.verifiedAt,
  });
}

/** A row's hosted URL, whichever naming the payload used. */
function rowUrl(row: Record<string, unknown>): string | null {
  const raw = row.sheetMusicUrl ?? row.sheet_music_url;
  if (typeof raw !== 'string') return null;
  const url = raw.trim();
  return /^https?:\/\//i.test(url) ? url : null;
}

function rowId(row: Record<string, unknown>): string {
  const raw = row.id ?? row.pieceId ?? row.piece_id;
  return typeof raw === 'string' ? raw.trim() : '';
}

function rowPageCount(row: Record<string, unknown>): number | null {
  const raw = row.pageCount ?? row.page_count;
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
}

function rowIsComplete(row: Record<string, unknown>): boolean {
  return (row.isComplete ?? row.is_complete) === true;
}

function rowVerifiedAt(row: Record<string, unknown>): string | null {
  const raw = row.verifiedAt ?? row.verified_at;
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null;
}

/** A trimmed string field, whichever spelling the payload used — or null. */
function rowText(row: Record<string, unknown>, camel: string, snake: string): string | null {
  const raw = row[camel] ?? row[snake];
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null;
}

/** The composer's surname, folded — the one word two spellings agree on. */
function composerKey(composer: unknown): string {
  const key = normalizePieceKey(typeof composer === 'string' ? composer : '');
  if (!key) return '';
  const parts = key.split(' ');
  return parts[parts.length - 1] ?? '';
}

/**
 * THE MATCH. `rows` is `/api/pieces`' own array (camelCase from the parser or
 * snake_case from the raw body — both are accepted). Returns the FIRST row that
 * is the same piece AND has a hosted score, preferring a verified-complete
 * edition when two rows carry one.
 *
 * With a `pieceId` the match is the id and nothing else: a title guess under a
 * known identity is exactly the wrong-edition risk this module exists to stop.
 */
export function pickHostedRow(rows: unknown, input: HostedScoreLookup): HostedScoreRow | null {
  if (!Array.isArray(rows)) return null;
  const pieceId = typeof input?.pieceId === 'string' ? input.pieceId.trim() : '';
  const titleKey = normalizePieceKey(input?.title);
  if (!pieceId && !titleKey) return null;
  const composer = composerKey(input?.composer);

  const matches: HostedScoreRow[] = [];
  for (const entry of rows) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const url = rowUrl(row);
    if (!url) continue;

    const id = rowId(row);
    if (pieceId) {
      // IDENTITY: the catalog id is the piece, never a title comparison.
      if (id !== pieceId) continue;
    } else {
      const rowTitle = normalizePieceKey(typeof row.title === 'string' ? row.title : '');
      if (!rowTitle) continue;
      const related = rowTitle === titleKey || rowTitle.includes(titleKey) || titleKey.includes(rowTitle);
      if (!related) continue;

      // A title match alone is not the same piece: the composer must agree, unless
      // one side names no composer at all (then the title carries the match).
      const rowComposer = composerKey(row.composer);
      if (composer && rowComposer && rowComposer !== composer) continue;
    }

    const pageCount = rowPageCount(row);
    const isComplete = rowIsComplete(row);
    const verifiedAt = rowVerifiedAt(row);
    matches.push({
      pieceId: id,
      // THE EDITION'S OWN NAME (vc79): the catalogue row's title, whichever
      // spelling the payload used — the export title both surfaces read.
      title: rowText(row, 'title', 'title'),
      url,
      pageCount,
      isComplete,
      verifiedAt,
      // THE EDITION'S LICENCE AND SOURCE (vc74 CC-BY credit line): carried so the
      // reader and the notation editor can print the CC BY attribution beside the
      // hosted score. Absent → null, and no credit prints.
      licence: rowText(row, 'licence', 'licence'),
      editionSource: rowText(row, 'editionSource', 'edition_source'),
      editionKind: 'hosted',
      scoreRevision: hostedEditionRefFor({
        pieceId: id,
        url,
        pageCount,
        isComplete,
        verifiedAt,
      }).scoreRevision,
    });
  }
  if (matches.length === 0) return null;
  return matches.find((row) => row.isComplete) ?? matches[0];
}

// ─── THE CACHE: FOUND EDITIONS ONLY, KEYED BY THE TUPLE ─────────

/** Found editions by their tuple identity — NEVER a null, NEVER a miss. */
const foundByEdition = new Map<string, HostedScoreRow>();
/** A lookup key (catalog id, or folded title+composer) → that edition's tuple key. */
const editionOfLookup = new Map<string, string>();

/** Test seam: forget every cached answer. */
export function resetHostedScoreCache(): void {
  foundByEdition.clear();
  editionOfLookup.clear();
}

/** The lookup keys this query can be answered by, most specific first. */
function lookupKeysFor(input: HostedScoreLookup): string[] {
  const keys: string[] = [];
  const pieceId = typeof input?.pieceId === 'string' ? input.pieceId.trim() : '';
  if (pieceId) keys.push(`id:${pieceId}`);
  const titleKey = normalizePieceKey(input?.title);
  if (titleKey) keys.push(`title:${titleKey}|${composerKey(input?.composer)}`);
  return keys;
}

/** A previously FOUND edition for any of this query's keys, if we hold one. */
function cachedEdition(input: HostedScoreLookup): HostedScoreRow | null {
  for (const key of lookupKeysFor(input)) {
    const edition = editionOfLookup.get(key);
    if (!edition) continue;
    const row = foundByEdition.get(edition);
    if (row) return row;
  }
  return null;
}

/** Remember a found edition under its tuple AND under the keys it answered. */
function rememberEdition(row: HostedScoreRow, input: HostedScoreLookup): void {
  const key = editionKey(hostedEditionRef(row));
  if (!key || key.startsWith('|')) return;
  foundByEdition.set(key, row);
  for (const lookup of lookupKeysFor(input)) editionOfLookup.set(lookup, key);
  if (row.pieceId) editionOfLookup.set(`id:${row.pieceId}`, key);
}

export type HostedScoreSearch = (
  query: string,
  limit?: number,
) => Promise<{ pieces?: unknown } | null>;

/**
 * WHAT THE LOOKUP ACTUALLY FOUND — three states, never collapsed into one.
 *   • `found` the catalogue's own row for this piece (verified or not).
 *   • `miss`  the catalogue answered and none of its rows is this hosted piece.
 *   • `error` the catalogue could not be reached / answered junk — an outage,
 *             not an absence. Nothing is cached; the next call asks again.
 */
export type HostedScoreLookupResult =
  | { status: 'found'; row: HostedScoreRow }
  | { status: 'miss' }
  | { status: 'error' };

/**
 * Ask the catalog for the hosted edition of this piece. NEVER throws.
 *
 * A cached FOUND edition answers first — so a network blip or a search that
 * stops ranking the row can never downgrade a verified-complete piece to an
 * excerpt for the rest of the session. A miss and an error are reported as
 * themselves, and neither is ever cached.
 */
export async function findHostedScore(
  input: HostedScoreLookup,
  search: HostedScoreSearch,
): Promise<HostedScoreLookupResult> {
  const keys = lookupKeysFor(input);
  if (keys.length === 0) return { status: 'miss' };

  const cached = cachedEdition(input);
  if (cached) return { status: 'found', row: cached };

  const pieceId = typeof input?.pieceId === 'string' ? input.pieceId.trim() : '';
  const query = pieceId || String(input?.title ?? '');
  try {
    const response = await search(query, 20);
    const found = pickHostedRow(response?.pieces, input);
    if (!found) return { status: 'miss' };
    rememberEdition(found, input);
    return { status: 'found', row: found };
  } catch {
    // An outage is not an absence: report it as one, cache nothing.
    return { status: 'error' };
  }
}
