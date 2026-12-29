/**
 * Public catalog API — GET /api/pieces (search) and GET /api/pieces/:id (detail).
 *
 * Search: ?q=<title-or-composer-substring> (case-insensitive AND
 * diacritic-insensitive, matches title OR composer), ?composer=<composer
 * substring> (same folding, narrows the search), ?limit=<1-50> (default 20,
 * capped at 50), ?offset=<non-negative> (default 0). All filters combine with
 * AND.
 *
 * Catalog numbers and nicknames (owner GO 2026-10-10, backlog 69688f6a): `q`
 * ALSO matches the `catalog` column, including separator-free forms
 * ("BWV 1068" ≡ "bwv1068" ≡ "Op. 27 No. 2" ≡ "op.27 no.2" — the query and the
 * column are both squashed to bare alphanumerics before comparison), and a
 * small curated alias table resolves real-world nicknames the rows do not
 * contain ("Well-Tempered Clavier" → the rows titled "(WTC Book 1)"). Before
 * this, `?q=BWV 1068` returned total 0 while `?q=Air` found the piece: a dead
 * end for the user who knows the piece by number, which the 09-28 no-dead-end
 * rule forbids. Both mechanisms live in `catalog-search-terms.ts`; the predicate
 * they feed is the pure, unit-tested `buildCatalogWhere` below. No schema
 * change, no migration, no fabricated catalog numbers.
 *
 * Diacritic tolerance (owner-reported discovery gap, 2026-09-18): a musician
 * types "fur elise" and "prelude", not "Fur Elise" and "Prelude" with accents,
 * yet before this change `?q=fur` returned nothing from a catalog whose piece is
 * titled "Bagatelle in A Minor (Fur Elise)" — with an umlaut. Both sides of every
 * search comparison are therefore folded with Postgres' `unaccent` extension
 * (installed by scripts/enable-unaccent.ts). The extension is probed once per
 * server process and cached: if a database ever lacks it the endpoint degrades to
 * plain case-insensitive matching instead of failing, so search keeps working —
 * it just stops being accent-tolerant until the extension is reinstalled. The endpoint is PUBLIC — no auth or
 * entitlement checks — and by the owner's standing rule it only ever returns
 * public-domain pieces (is_public_domain = true), never copyrighted works.
 *
 * Detail: /api/pieces/<uuid> returns the same piece shape plus the piece's
 * sheet_music_sources list (the curation table keyed by piece_id), ordered with
 * the primary arrangement first.
 *
 * Both endpoints also carry `affiliate_url` — the Sheet Music Direct search link
 * for the piece (affiliate ID 67650), built by the shared pure builder in
 * `piece-affiliate.ts`. The site's piece pages use the same builder, so app and
 * site share one attributable CTA path; the field is populated for every piece,
 * including those with no score of our own (`sheet_music_available: false`).
 *
 * Both endpoints use the same field conventions as /api/daily-challenge:
 * difficulty_label is derived from the catalog's 1-10 grade, and
 * sheet_music_available / sheet_music_url are computed from the actual row —
 * never invented.
 *
 * NOTES + INSTRUMENT (Stage 1 guitar build, 2026-11-04): both endpoints also
 * carry `instrument: string | null` (the instrument the piece is written for,
 * from `pieces.instrument`) and `notes_available` / `notes_url` for a stored
 * Standard MIDI File (`piece_notes`, joined LEFT so an unscored piece keeps its
 * row). Before this build the catalogue stored no notes at all and a TAB engine
 * had nothing to render; `notes_url` points at the site's own proxy
 * (`/api/notes/<id>.mid`, see notes-handler.ts), never at a raw R2 URL. All
 * three fields are additive and null/absent-safe, so older app builds keep
 * working.
 *
 * `genre` (v45 slice 3a, owner all-genres scope 2026-10-26): every piece object
 * from BOTH endpoints now carries `genre: string | null` — the era bucket
 * stored on `pieces.genre` (Renaissance / Baroque / Classical / Romantic /
 * Impressionist / Modern), null when the row has none. It is additive, so older
 * app builds keep working. The five style families the Discover surface shows
 * (classical; early jazz & blues; folk & traditional; patriotic & holiday;
 * vaudeville/opera/parlor) are a CLIENT-side taxonomy layered over these eras —
 * this API deliberately does not store or return a family, because the family a
 * piece belongs to is a presentation decision that will keep changing, while
 * the era is a fact about the piece. Both SELECTs share `PIECE_COLUMNS`, so the
 * list and the detail endpoint can no longer disagree about which fields exist.
 */
import { sql } from "~/db";
import { difficultyLabel } from "./daily-challenge-handler";
import {
  pieceAffiliateAltUrl,
  pieceAffiliateFallbackUrl,
  pieceAffiliateUrl,
} from "./piece-affiliate";
import { lookupCatalogAlias, squashCatalogTerm } from "./catalog-search-terms";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept",
};

/**
 * EDGE CACHE FOR THE PUBLIC CATALOG (owner 2026-12-29, NEON-SPEND-ALERT).
 *
 * Before this, `/api/pieces` answered `cache-control: public, max-age=0,
 * must-revalidate` with `x-vercel-cache: MISS` on every call, so every library
 * page view and every app catalogue load ran a SQL query and woke Neon compute
 * (~5.3 compute hours/day on a 595-row catalogue). The catalogue is static
 * data — it changes only when a piece is added. The Vercel edge may keep a
 * response for 300s and serve it stale for up to 600s while it revalidates;
 * the browser still revalidates every time (max-age=0).
 *
 * Applied ONLY to the 200 success responses (handleCatalogList and
 * handleCatalogDetail). A 4xx/5xx must never be cached at the edge.
 */
export const CATALOG_CACHE_CONTROL =
  "public, max-age=0, s-maxage=300, stale-while-revalidate=600";

/** Response headers for a catalog JSON reply: CORS always, Cache-Control when cacheable. */
export function catalogResponseHeaders(cacheable: boolean): Record<string, string> {
  return cacheable
    ? { ...CORS_HEADERS, "Cache-Control": CATALOG_CACHE_CONTROL }
    : { ...CORS_HEADERS };
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
/**
 * Longest accepted `q` / `composer` filter. A search is a substring match, so
 * anything past this is a client bug (or an attempt to make the ILIKE scan
 * expensive); 200 characters is far beyond any real title or composer name.
 */
const MAX_QUERY_CHARS = 200;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INT_RE = /^\d+$/;

/** Shape of a pieces row as selected by the shared catalog queries. */
export interface PieceRow {
  id: string;
  title: string;
  composer: string;
  catalog: string | null;
  genre: string | null;
  difficulty: number | null;
  is_public_domain: boolean | null;
  sheet_music_url: string | null;
  album_art_url: string | null;
  /** Instrument the piece is written for (Stage 1 guitar build). Null when not recorded. */
  instrument: string | null;
  /** Public URL of the stored Standard MIDI File, from `piece_notes`. Null when no notes. */
  notes_url: string | null;
  /**
   * Persisted completeness (slice 5a, owner rule 2026-12-11). NULL = unmeasured,
   * TRUE = a human verified this edition is the complete work, FALSE = measured
   * and not complete. The ONLY input to the app's "Full score" claim.
   */
  is_complete: boolean | null;
  /** Pages in the hosted PDF, counted by the human who read it. NULL = unmeasured. */
  page_count: number | null;
  /** Last page ends on a closing barline. One signal, never sufficient on its own. */
  closing_barline: boolean | null;
  /** The date a human last read this edition end to end. NULL = never read. */
  verified_at: Date | string | null;
  /** Who read it. NULL = never read. */
  verified_by: string | null;
  /** Where the edition came from, e.g. "IMSLP — Mutopia typeset, PD". */
  edition_source: string | null;
  /** `PD` or `CC-BY` (credit owed). CC-BY-SA is out everywhere. NULL = unrecorded. */
  licence: string | null;
}

/**
 * The columns both catalog queries select, in one place so the list and the
 * detail endpoint can never drift apart again.
 *
 * `p.genre` was missing here until v45 slice 3a: the column has existed on
 * `pieces` all along and is already read by the daily-challenge, matching and
 * landmark-matching services, but the public catalog API simply never selected
 * it — so the app had no way to build a genre surface from /api/pieces. It is
 * the ERA granularity stored in the database (Renaissance / Baroque / Classical
 * / Romantic / Impressionist / Modern), NOT one of the five public style
 * families the Discover surface groups them into: that mapping is a client-side
 * taxonomy (owner 2026-10-26), so this API must never pre-bake it and the DB
 * keeps eras. Nullable — a row with no era is served as `genre: null`, never
 * invented.
 */
export const PIECE_COLUMNS =
  "p.id, p.title, p.composer, p.catalog, p.genre, p.difficulty, p.is_public_domain, p.sheet_music_url, p.album_art_url, p.instrument, p.is_complete, p.page_count, p.closing_barline, p.verified_at, p.verified_by, p.edition_source, p.licence, n.public_url AS notes_url";

/**
 * The FROM clause both catalog queries use. `piece_notes` is LEFT JOINed so a piece with no
 * stored notes still returns a row (`notes_url: null`) — the 445 unscored catalogue rows must
 * keep resolving honestly, and an inner join would silently delete them from search.
 *
 * The join is why `notes_url` lives in `PIECE_COLUMNS` as `n.public_url` rather than on the
 * pieces row: the notes' location is a fact about the notes artefact (it is written by the
 * ingest together with its sha256 and licence evidence), and duplicating it onto `pieces` would
 * let the two drift apart. One copy, one truth.
 */
export const PIECE_FROM = "pieces p LEFT JOIN piece_notes n ON n.piece_id = p.id";

/** Shape of a sheet_music_sources row (curated arrangements for a piece). */
interface SheetSourceRow {
  id: string;
  piece_id: string;
  source_platform: string;
  source_url: string;
  format: string;
  arrangement_type: string;
  rating: number | null;
  vote_count: number | null;
  download_count: number | null;
  source_trust: number | null;
  curation_score: number | null;
  is_primary: boolean;
  is_flagged: boolean;
  flag_reason: string | null;
  curated_at: Date | string;
  created_at: Date | string;
}

function corsJson(body: Record<string, unknown>, status = 200, cacheable = false): Response {
  return Response.json(body, { status, headers: catalogResponseHeaders(cacheable) });
}

/** Escape LIKE wildcards so user input matches literally, never as patterns. */
function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (m) => `\\${m}`);
}

/**
 * Whether the database has Postgres' `unaccent` extension — probed once per
 * server process, then cached (null = not probed yet). The probe is a plain
 * read, so it is safe on a cold start; a probe failure means "no folding",
 * never a 5xx.
 */
let unaccentReady: boolean | null = null;
async function hasUnaccent(): Promise<boolean> {
  if (unaccentReady !== null) return unaccentReady;
  try {
    const rows = (await sql().query(
      `SELECT count(*)::int AS n FROM pg_extension WHERE extname = 'unaccent'`,
    )) as unknown as Array<{ n: number }>;
    unaccentReady = (rows[0]?.n ?? 0) > 0;
    if (!unaccentReady) {
      console.warn(
        "[catalog] unaccent extension missing — search is not accent-tolerant",
      );
    }
  } catch (err) {
    console.warn("[catalog] unaccent probe failed:", err);
    unaccentReady = false;
  }
  return unaccentReady;
}

/**
 * Wrap a SQL expression (a column name) in the accent folder when the database
 * supports it. Applied to BOTH sides of every search comparison, so an accented
 * query and an unaccented one behave identically.
 */
function folded(expr: string, fold: boolean): string {
  return fold ? `unaccent(${expr})` : expr;
}

/**
 * A bound search parameter ($1, $2, ...), text-cast and optionally folded.
 *
 * The `text` cast is not optional: an untyped placeholder inside `unaccent(...)`
 * leaves the parameter type for the serverless driver to infer, and it infers
 * `integer`, which fails at parse time with
 * `function unaccent(integer) does not exist` (42883) — reproduced against the
 * live database on 2026-09-18, after which this cast was added.
 */
function foldedParam(index: number, fold: boolean): string {
  return folded("$" + index + "::text", fold);
}

/**
 * A `date` column as a plain `YYYY-MM-DD` string, or null. The serverless driver
 * may hand back a JS Date (midnight, server timezone) or the string Postgres
 * sent; both become the same calendar day, so a client never has to guess a
 * timezone for "when a human last read this edition".
 */
function dateOnly(value: Date | string | null): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value);
  return text.length >= 10 ? text.slice(0, 10) : text;
}

/** Map a DB row to the public piece shape shared by list and detail endpoints. */
export function serializePiece(row: PieceRow): Record<string, unknown> {
  const sheetAvailable = !!row.sheet_music_url && row.sheet_music_url !== "";
  const notesUrl = row.notes_url && row.notes_url !== "" ? row.notes_url : null;
  return {
    id: row.id,
    title: row.title,
    composer: row.composer,
    catalog: row.catalog ?? null,
    // Era bucket (v45 slice 3a). Additive field: older clients ignore it, and
    // the five-family grouping is the app's job, never this API's.
    genre: row.genre ?? null,
    difficulty: row.difficulty ?? null,
    difficulty_label: difficultyLabel(row.difficulty),
    is_public_domain: !!row.is_public_domain,
    sheet_music_available: sheetAvailable,
    sheet_music_url: sheetAvailable ? row.sheet_music_url : null,
    album_art_url: row.album_art_url ?? null,
    // Instrument the piece is written for (Stage 1 guitar build, 2026-11-04). Additive:
    // older clients ignore it. Null for the ~500 rows where we have not recorded it —
    // never guessed from the title.
    instrument: row.instrument ?? null,
    // Stored NOTES (Standard MIDI File) for this piece. `notes_available` is computed
    // from the row so a client can gate the TAB/notes surface without parsing the URL,
    // and `notes_url` is the site's own proxy route (/api/notes/<id>.mid), never a raw
    // R2 URL — R2 answers 400 to an anonymous GET.
    notes_available: notesUrl !== null,
    notes_url: notesUrl,
    // Persisted completeness (slice 5a, owner rule 2026-12-11). These are FACTS
    // FROM THE ROW, copied through verbatim — never derived here. In particular
    // `is_complete` is NOT computed from `closing_barline` (or from a page count,
    // or from a bar count): the closing barline is one signal the human weighed,
    // and a surface that turned it into a claim on its own would be the exact
    // inference the owner's rule outlaws. Null everywhere means unmeasured, which
    // is what every row is today, so the app's header stays silent.
    is_complete: row.is_complete ?? null,
    page_count: row.page_count ?? null,
    closing_barline: row.closing_barline ?? null,
    verified_at: dateOnly(row.verified_at),
    verified_by: row.verified_by ?? null,
    edition_source: row.edition_source ?? null,
    licence: row.licence ?? null,
    // Retailing (WAVE 1a, owner direction 09-18): the Sheet Music Direct search
    // link for this piece, built by the same shared builder the piece pages use,
    // so the app and the site carry one attributable CTA path. Present for every
    // piece — including the ~85% with no score of our own, which is exactly where
    // "get the official sheet music" is the only thing we can honestly offer.
    // Null only when there is nothing to search for.
    // TITLE-ONLY since round-4 audit F2 (11 of 30 sampled rows dead-ended on
    // SMD's "no results" page with the composer in the query).
    affiliate_url: pieceAffiliateUrl(row.title, row.composer),
    // The composer-qualified SECOND ATTEMPT — offered when the title-only SMD
    // page comes back empty. Null when the composer adds nothing.
    affiliate_url_alt: pieceAffiliateAltUrl(row.title, row.composer),
    // The signed VSM fallback (always carries `af=notesnap`): the second retailer
    // door for the same piece, and the CTA when SMD has nothing to search for.
    affiliate_fallback_url: pieceAffiliateFallbackUrl(row.title, row.composer),
  };
}

/**
 * The squashed form of the catalog column: diacritics folded (only when the
 * database has `unaccent`), case-insensitive, with every non-alphanumeric
 * dropped — so "BWV 1068", "bwv1068" and "Op. 27 No. 2"/"op.27 no.2" all
 * compare equal on both sides. NULL catalogs stay NULL (the branch is false,
 * never an error).
 */
function squashedCatalog(fold: boolean): string {
  return `regexp_replace(${folded("p.catalog", fold)}, '[^A-Za-z0-9]', '', 'g')`;
}

export interface CatalogWhereClause {
  whereSql: string;
  params: Array<string | number>;
}

/**
 * Build the WHERE clause and its bound parameters for a catalog search.
 *
 * Pure and DB-free on purpose: the predicate is the part that was wrong
 * (backlog 69688f6a — the `catalog` column was never searched, so
 * `?q=BWV 1068` was a dead end), and being able to assert its exact shape in a
 * unit test is the only cheap way to keep it fixed. `fold` is the caller's
 * one-shot `unaccent` probe result, so accent handling stays byte-identical to
 * the behaviour it replaced.
 *
 * `q` matches title OR composer OR catalog, in three forms: verbatim, catalog
 * squashed (separator/case-insensitive), and — when `q` is a curated nickname —
 * each of the alias's real title/catalog fragments. All filters combine with
 * AND, every value is a bound parameter, and the only interpolated text is the
 * fixed filter skeleton plus the fixed `unaccent(...)` / `regexp_replace(...)`
 * wrappers (never user input).
 */
export function buildCatalogWhere({
  q,
  composer,
  fold,
}: {
  q: string;
  composer: string;
  fold: boolean;
}): CatalogWhereClause {
  const where: string[] = ["p.is_public_domain = true"];
  const params: Array<string | number> = [];

  /** One bound pattern, matched against title, composer AND catalog. */
  const termBranch = (term: string): string => {
    params.push(`%${escapeLike(term)}%`);
    const p = foldedParam(params.length, fold);
    return (
      `(${folded("p.title", fold)} ILIKE ${p}` +
      ` OR ${folded("p.composer", fold)} ILIKE ${p}` +
      ` OR ${folded("p.catalog", fold)} ILIKE ${p})`
    );
  };

  if (q !== "") {
    const branches: string[] = [termBranch(q)];
    // Catalog-number form: "BWV1068" and "bwv 1068" must find the same row.
    const squashed = squashCatalogTerm(q);
    if (squashed !== "") {
      params.push(`%${escapeLike(squashed)}%`);
      branches.push(`${squashedCatalog(fold)} ILIKE ${foldedParam(params.length, fold)}`);
    }
    // Curated nickname (exact whole-query match only — see catalog-search-terms.ts).
    const alias = lookupCatalogAlias(q);
    if (alias) {
      for (const term of alias.terms) branches.push(termBranch(term));
    }
    where.push(`(${branches.join(" OR ")})`);
  }
  if (composer !== "") {
    params.push(`%${escapeLike(composer)}%`);
    where.push(
      `${folded("p.composer", fold)} ILIKE ${foldedParam(params.length, fold)}`,
    );
  }

  return { whereSql: where.join(" AND "), params };
}

/** Map a sheet_music_sources row to JSON (timestamps coerced to strings). */
function serializeSource(row: SheetSourceRow): Record<string, unknown> {
  return {
    id: row.id,
    piece_id: row.piece_id,
    source_platform: row.source_platform,
    source_url: row.source_url,
    format: row.format,
    arrangement_type: row.arrangement_type,
    rating: row.rating ?? null,
    vote_count: row.vote_count ?? null,
    download_count: row.download_count ?? null,
    source_trust: row.source_trust ?? null,
    curation_score: row.curation_score ?? null,
    is_primary: !!row.is_primary,
    is_flagged: !!row.is_flagged,
    flag_reason: row.flag_reason ?? null,
    curated_at: String(row.curated_at),
    created_at: String(row.created_at),
  };
}

/**
 * Parse a limit/offset query param. Returns the parsed value, or an error
 * message when the value is present but not a valid non-negative integer.
 */
function parsePageParam(
  raw: string | null,
  fallback: number,
  label: string,
): { value: number } | { error: string } {
  if (raw === null || raw === "") return { value: fallback };
  if (!INT_RE.test(raw)) {
    return { error: `${label} must be a non-negative integer` };
  }
  return { value: Number(raw) };
}

/** GET /api/pieces — public catalog search. */
export async function handleCatalogList(req: Request): Promise<Response> {
  if (req.method !== "GET") {
    return corsJson(
      { success: false, error: "Method not allowed. Use GET." },
      405,
    );
  }

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const composer = (url.searchParams.get("composer") ?? "").trim();

  if (q.length > MAX_QUERY_CHARS || composer.length > MAX_QUERY_CHARS) {
    return corsJson(
      {
        success: false,
        error: `q and composer must be ${MAX_QUERY_CHARS} characters or fewer`,
      },
      400,
    );
  }

  const limitParsed = parsePageParam(
    url.searchParams.get("limit"),
    DEFAULT_LIMIT,
    "limit",
  );
  if ("error" in limitParsed) {
    return corsJson({ success: false, error: limitParsed.error }, 400);
  }
  const offsetParsed = parsePageParam(url.searchParams.get("offset"), 0, "offset");
  if ("error" in offsetParsed) {
    return corsJson({ success: false, error: offsetParsed.error }, 400);
  }
  // Provided limits clamp into [1, MAX_LIMIT]; the default stays DEFAULT_LIMIT.
  const limit = Math.min(Math.max(limitParsed.value, 1), MAX_LIMIT);
  const offset = offsetParsed.value;

  // WHERE is built from user input but every value is a bound parameter; the
  // only interpolated text is the fixed filter skeleton plus the `unaccent(...)`
  // wrapper (a fixed function name, never user input). The builder is a pure
  // exported function so its exact shape is unit-tested (see
  // catalog-handler.test.ts) — the predicate is where the catalog-number dead
  // end lived (backlog 69688f6a).
  const fold = await hasUnaccent();
  const { whereSql, params } = buildCatalogWhere({ q, composer, fold });

  try {
    const countRows = (await sql().query(
      `SELECT count(*)::int AS total FROM pieces p WHERE ${whereSql}`,
      params,
    )) as unknown as Array<{ total: number }>;
    const total = countRows[0]?.total ?? 0;

    const rows = (await sql().query(
      `SELECT ${PIECE_COLUMNS}
       FROM ${PIECE_FROM}
       WHERE ${whereSql}
       ORDER BY p.title, p.id
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    )) as unknown as PieceRow[];

    // 200 success only: edge-cacheable (s-maxage=300, see CATALOG_CACHE_CONTROL).
    return corsJson(
      {
        success: true,
        total,
        offset,
        limit,
        pieces: rows.map(serializePiece),
      },
      200,
      true,
    );
  } catch (err) {
    console.error("[catalog] search failed:", err);
    return corsJson({ success: false, error: "catalog unavailable" }, 503);
  }
}

/** GET /api/pieces/:id — public catalog detail with curated sheet sources. */
export async function handleCatalogDetail(req: Request): Promise<Response> {
  if (req.method !== "GET") {
    return corsJson(
      { success: false, error: "Method not allowed. Use GET." },
      405,
    );
  }

  const { pathname } = new URL(req.url);
  const match = pathname.match(/^\/api\/pieces\/([0-9a-f-]{36})$/i);
  if (!match || !UUID_RE.test(match[1])) {
    return corsJson({ success: false, error: "piece id must be a UUID" }, 400);
  }
  const id = match[1].toLowerCase();

  try {
    const rows = (await sql().query(
      `SELECT ${PIECE_COLUMNS}
       FROM ${PIECE_FROM}
       WHERE p.id = $1 AND p.is_public_domain = true`,
      [id],
    )) as unknown as PieceRow[];
    if (rows.length === 0) {
      return corsJson({ success: false, error: "piece not found" }, 404);
    }

    const sources = (await sql().query(
      `SELECT s.id, s.piece_id, s.source_platform, s.source_url, s.format,
              s.arrangement_type, s.rating, s.vote_count, s.download_count,
              s.source_trust, s.curation_score, s.is_primary, s.is_flagged,
              s.flag_reason, s.curated_at, s.created_at
       FROM sheet_music_sources s
       WHERE s.piece_id = $1
       ORDER BY s.is_primary DESC, s.curation_score DESC NULLS LAST,
                s.source_trust DESC, s.source_url`,
      [id],
    )) as unknown as SheetSourceRow[];

    // 200 success only: edge-cacheable (s-maxage=300, see CATALOG_CACHE_CONTROL).
    return corsJson(
      {
        success: true,
        piece: {
          ...serializePiece(rows[0]),
          sheet_music_sources: sources.map(serializeSource),
        },
      },
      200,
      true,
    );
  } catch (err) {
    console.error("[catalog] detail lookup failed:", err);
    return corsJson({ success: false, error: "catalog unavailable" }, 503);
  }
}
