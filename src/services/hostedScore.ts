/**
 * hostedScore.ts — FIND THE HOSTED EDITION FOR THE PIECE A SURFACE IS SHOWING.
 *
 * The notation editor and the full-screen reader hold a bundled ABC melody and
 * a title — nothing else. To serve the COMPLETE score for a piece we host (63
 * pieces today, Für Elise first among them) they need the catalog row's own
 * `sheet_music_url`, `page_count` and `is_complete`.
 *
 * THE MATCH IS DELIBERATELY CONSERVATIVE, and it fails closed. A hosted score
 * shown under the wrong title is worse than no hosted score at all: it is the
 * same class of defect as a fragment labelled "Full score". So a row matches
 * only when
 *   • it carries a real http(s) `sheet_music_url`, AND
 *   • its title folds to the same key as the piece's, or one title contains the
 *     other ("Für Elise" inside "Bagatelle in A Minor (Für Elise)"), AND
 *   • the composer's surname agrees.
 * Anything else — an offline request, a malformed body, a composer mismatch —
 * returns null, and the surface falls back to the honest excerpt line
 * (services/fullScore.ts). It never throws.
 *
 * NO CACHED WRONG ANSWER: results are cached per title key for the session so
 * the editor does not re-query on every key step.
 */
import { normalizePieceKey } from './pieceAbc';

export interface HostedScoreLookup {
  title?: string | null;
  composer?: string | null;
}

export interface HostedScoreRow {
  pieceId: string;
  url: string;
  pageCount: number | null;
  isComplete: boolean;
}

/** A row's hosted URL, whichever naming the payload used. */
function rowUrl(row: Record<string, unknown>): string | null {
  const raw = row.sheetMusicUrl ?? row.sheet_music_url;
  if (typeof raw !== 'string') return null;
  const url = raw.trim();
  return /^https?:\/\//i.test(url) ? url : null;
}

function rowPageCount(row: Record<string, unknown>): number | null {
  const raw = row.pageCount ?? row.page_count;
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
}

function rowIsComplete(row: Record<string, unknown>): boolean {
  return (row.isComplete ?? row.is_complete) === true;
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
 */
export function pickHostedRow(rows: unknown, input: HostedScoreLookup): HostedScoreRow | null {
  if (!Array.isArray(rows)) return null;
  const titleKey = normalizePieceKey(input?.title);
  if (!titleKey) return null;
  const composer = composerKey(input?.composer);

  const matches: HostedScoreRow[] = [];
  for (const entry of rows) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const url = rowUrl(row);
    if (!url) continue;

    const rowTitle = normalizePieceKey(typeof row.title === 'string' ? row.title : '');
    if (!rowTitle) continue;
    const related = rowTitle === titleKey || rowTitle.includes(titleKey) || titleKey.includes(rowTitle);
    if (!related) continue;

    // A title match alone is not the same piece: the composer must agree, unless
    // one side names no composer at all (then the title carries the match).
    const rowComposer = composerKey(row.composer);
    if (composer && rowComposer && rowComposer !== composer) continue;

    matches.push({
      pieceId: typeof row.id === 'string' ? row.id : '',
      url,
      pageCount: rowPageCount(row),
      isComplete: rowIsComplete(row),
    });
  }
  if (matches.length === 0) return null;
  return matches.find((row) => row.isComplete) ?? matches[0];
}

const cache = new Map<string, HostedScoreRow | null>();

/** Test seam: forget every cached answer. */
export function resetHostedScoreCache(): void {
  cache.clear();
}

/**
 * Ask the catalog for the hosted edition of this piece. NEVER throws: any
 * failure (offline, timeout, bad body) resolves to null, which every surface
 * reads as "no hosted score" — the honest excerpt state.
 */
export type HostedScoreSearch = (
  query: string,
  limit?: number,
) => Promise<{ pieces?: unknown } | null>;

export async function findHostedScore(
  input: HostedScoreLookup,
  search: HostedScoreSearch,
): Promise<HostedScoreRow | null> {
  const titleKey = normalizePieceKey(input?.title);
  if (!titleKey) return null;
  const key = `${titleKey}|${composerKey(input?.composer)}`;
  if (cache.has(key)) return cache.get(key) ?? null;
  try {
    const response = await search(String(input?.title ?? ''), 20);
    const found = pickHostedRow(response?.pieces, input);
    cache.set(key, found);
    return found;
  } catch {
    // Not cached: a network blip must not deny the piece its hosted score for
    // the rest of the session.
    return null;
  }
}
