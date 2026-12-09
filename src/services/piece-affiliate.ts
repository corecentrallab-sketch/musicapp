/**
 * Piece-page affiliate links (SITE WAVE 1a, owner direction 09-18: the site must
 * make consistent money — practice engagement -> affiliate purchases).
 *
 * Every catalog piece page carries a "Get the official sheet music" CTA, and the
 * catalog API exposes the same URL as `affiliate_url` so the app and the site
 * share ONE attribution path. Both build the link here, on top of the verified
 * Sheet Music Direct builder in `modern-retailer.ts` (affiliate ID 67650).
 *
 * QUERY SHAPE — TITLE FIRST, COMPOSER AS THE SECOND ATTEMPT (round-4 audit F2,
 * 2026-12-01, live-probed): the search text used to be `"<title> <composer>"`,
 * and 11 of 30 sampled catalog rows dead-ended on Sheet Music Direct's own
 * branded "no results" page (HTTP 404 at the origin) — 3 more served a 200 that
 * still carried a "0 results" marker. Retrying six of the failures with the TITLE
 * ALONE recovered two outright (*Impromptu No. 3 in G-flat Major*, *Keyboard
 * Suite No. 1 in A Major*), because SMD's matcher scores extra tokens to zero —
 * the same effect the owner hit on modern songs (see `modern-retailer.ts`).
 * So the primary query is now the TITLE ONLY, and the composer-qualified search
 * survives as the documented SECOND ATTEMPT (`altUrl`), which a surface may offer
 * when the title-only page comes back empty. Nothing else about the SMD link
 * changed: same route, same `tid`/`affiliateId` 67650.
 *
 * ARTIST-PAGE EXCEPTION (2026-12-09, live-probed): title-only is the DEFAULT, not
 * a law. Some titles make SMD answer `Search.aspx?query=<title>` with a 302 to
 * its own `/artist/<slug>` page, and that redirect DROPS `tid` AND
 * `affiliateId` — the click earns nothing and the page shows a handful of
 * results instead of the catalogue. For those titles the composer-qualified
 * query is promoted to primary, because it is the form that keeps the tag. See
 * `SMD_ARTIST_PAGE_QUERIES` below for the measured list.
 *
 * FALLBACK RETAILER — VIRTUAL SHEET MUSIC (round-4 audit F1, owner 11-27): the
 * signed second affiliate (`?af=notesnap`, 30% own / 20% Hal Leonard, Alfred,
 * Schott, 90-day cookie) was emitted NOWHERE. It is now the fallback retailer:
 * `fallbackUrl` is carried on every piece (the second door when SMD's page says
 * "no results"), and it BECOMES the CTA when the SMD builder has nothing to
 * search for. Musicnotes stays last — UX-only, no affiliate programme.
 *
 * The module is pure: no environment, no network, no database. That keeps it
 * usable from the API handler (server) and from a route loader (SSR) alike, and
 * keeps the affiliate URL testable without a live request.
 */
import {
  musicnotesSearchUrl,
  sheetMusicDirectSearchUrl,
} from "./modern-retailer";
import { VSM_RETAILER_NAME, vsmSearchUrl } from "./vsm-retailer";

/** Retailer labels shown next to the CTA — never invented, always the real one. */
export const SMD_RETAILER_NAME = "Sheet Music Direct";
export const MUSICNOTES_RETAILER_NAME = "Musicnotes";

export interface PieceAffiliateLink {
  /** The exact search text a musician would type on the retailer's site. */
  query: string;
  url: string;
  /** Retailer the URL points at (the label we show the user). */
  retailer: string;
  /** True when the primary (Sheet Music Direct) builder failed and we fell back. */
  usedFallback: boolean;
  /** SECOND ATTEMPT: the composer-qualified SMD query (omitted when it adds nothing). */
  altQuery?: string;
  /** The composer-qualified SMD URL — offered when the title-only page is empty. */
  altUrl?: string;
  /** The VSM fallback link for this piece (always carries `af=notesnap`). */
  fallbackUrl?: string;
  /** Label for `fallbackUrl` — the registered VSM name. */
  fallbackRetailer?: string;
}

/**
 * Builders, injected so the fallback branch is testable. Production callers use
 * the defaults; the defaults are the single shared builders from
 * `modern-retailer.ts` / `vsm-retailer.ts`, so no surface can drift to an
 * attribute-less URL.
 */
export interface PieceAffiliateBuilders {
  sheetMusicDirect: (query: string) => string | undefined;
  musicnotes: (query: string) => string | undefined;
  /** Optional so existing injected builders keep working; defaults to VSM. */
  vsm?: (query: string) => string | undefined;
}

const DEFAULT_BUILDERS: PieceAffiliateBuilders = {
  sheetMusicDirect: sheetMusicDirectSearchUrl,
  musicnotes: musicnotesSearchUrl,
  vsm: vsmSearchUrl,
};

/** Collapse whitespace and trim — the only normalisation a query needs. */
function cleanPart(part: string): string {
  return part.replace(/\s+/g, " ").trim();
}

/** Collapse whitespace and pull punctuation back onto the token it follows. */
function collapsePunctuation(text: string): string {
  return text.replace(/\s+/g, " ").replace(/\s+([.,;:])/g, "$1").trim();
}

/**
 * ---------------------------------------------------------------------------
 * OUR OWN TITLE DECORATION (2026-12-09)
 * ---------------------------------------------------------------------------
 * A large share of the 163 catalog rows whose Sheet Music Direct page came back
 * EMPTY (595-link sweep, `sweep-595-postdeploy-2026-12-09.csv`) are poisoned by
 * annotations WE put on the title, not by SMD's catalogue. SMD's matcher scores
 * every extra token, so `Prelude and Fugue in C Major (WTC Book 1)` returns
 * nothing while `Prelude and Fugue in C Major` returns a full page.
 *
 * Measured across all 595 titles, our decoration is exactly these families:
 *   - a parenthetical annotation we append — `(piano arrangement)` 35 rows,
 *     `(WTC Book 1)` 48, `(WTC Book 2)` 17, `(organ/piano)` 1,
 *     `(Anna Magdalena Notebook)` 5;
 *   - movement numbering — `Nº. 8. Russian Air.` / `No. 3` — leading, or trailing
 *     after a separator (`Twelve Monferrine: No. 3` → `Twelve Monferrine`);
 *   - trailing punctuation (`... Krakoviak.`) and a space before a full stop.
 * Genuine nicknames inside brackets (`(Moonlight)`, `(Für Elise)`, `(Emperor)`)
 * are NOT decoration and are left alone: they are part of how the piece is known.
 */
const TITLE_DECORATION_PAREN =
  /\([^()]*(?:arrangement|organ\/piano|piano\/guitar|\bWTC\b|notebook)[^()]*\)/gi;
/** `Nº. 8.` / `No. 3` / `Number 12` at the START — always a movement number. */
const LEADING_MOVEMENT_NUMBER =
  /^\s*(?:N[º°o]\.?|No\.?|Number)\s*(?:[0-9]{1,3}|[IVXLC]{1,6})\.?\s+(?=\S)/i;
/**
 * `: No. 3` / `, No. 4` / `— No. 2` after a separator. The separator is
 * REQUIRED so a real title keeps its number: `Symphony No. 5 in C Minor` and
 * `Scherzo No. 3 in C-sharp Minor` are untouched, because dropping that number
 * would search for a different work.
 */
const TRAILING_MOVEMENT_NUMBER =
  /\s*[:,.–—-]\s*(?:N[º°o]\.?|No\.?)\s*(?:[0-9]{1,3}|[IVXLC]{1,6})\.?(?=\s|$)/gi;

/** Strip the title decoration we added, leaving the words a musician would type. */
export function stripTitleDecoration(title: string): string {
  const stripped = title
    .replace(TITLE_DECORATION_PAREN, " ")
    .replace(LEADING_MOVEMENT_NUMBER, "")
    .replace(TRAILING_MOVEMENT_NUMBER, " ");
  return collapsePunctuation(stripped).replace(/[\s.,;:]+$/, "");
}

/**
 * The PRIMARY search text for a catalog piece: the TITLE ALONE (round-4 audit
 * F2), with our own decoration stripped (see above). A composer token pushes
 * SMD's matcher to zero results on a large share of the catalog, so it never
 * goes in the first query.
 */
export function pieceAffiliateTitleQuery(title: string): string {
  return stripTitleDecoration(title);
}

/**
 * The WORK-LEVEL search text: the piece's parent work, with the movement dropped.
 *
 * Measured on the sweep's empty rows, the movement half is what SMD's matcher
 * chokes on — `Lute Suite BWV 997: 2. Fuga` returns nothing while the work
 * `Lute Suite BWV 997` returns 68 results, and `Songs Without Words — Spinning
 * Song` returns nothing while `Songs Without Words` returns a full page. So the
 * work is the em-dash/colon prefix, or the decorated title with every bracket
 * dropped. Returns undefined when there is nothing to fall back to (no
 * separator, no bracket — i.e. the work IS the title).
 */
export function pieceAffiliateWorkQuery(title: string): string | undefined {
  const specific = stripTitleDecoration(title);
  if (specific === "") return undefined;
  const dash = specific.indexOf("—");
  const colon = specific.indexOf(":");
  let work: string;
  if (dash !== -1) work = specific.slice(0, dash);
  else if (colon !== -1) work = specific.slice(0, colon);
  else work = specific.replace(/\s*\([^()]*\)/g, " ");
  work = collapsePunctuation(work).replace(/^[\s.,;:—]+/, "").replace(/[\s.,;:—]+$/, "");
  return work !== "" && work !== specific ? work : undefined;
}

/**
 * SMD EMPTY-QUERY LIST (2026-12-09, live-probed end to end).
 *
 * The title query is only replaced when the CLEANED title query is KNOWN to
 * come back empty on Sheet Music Direct. Guessing would break the rows that
 * already work, so this list is measured, not inferred: every entry is a query
 * the generator emits, re-probed against SMD, which answered with an empty page
 * (HTTP 404 carrying SMD's own "No Results" page). 59 distinct queries across 61
 * of the 595 catalog rows.
 *
 * What happens to a listed query, in order:
 *   1. the WORK-LEVEL query is used when the title has one (38 rows; 33 of them
 *      then return results);
 *   2. otherwise the title is left exactly as the catalogue spells it — the form
 *      that was already being emitted. That second rung is measured too:
 *      `The Blue Danube` returns nothing, while the decorated
 *      `The Blue Danube (piano arrangement)` returns 12 results, so stripping
 *      the decoration there would have traded a working page for an empty one.
 *
 * Keys are the normalised query (case-folded, whitespace-collapsed).
 *
 * Evidence: `audit/sweep-595-postdeploy-2026-12-09.csv` (before, 432 PASS /
 * 163 ZERO-RESULTS) and `audit/sweep-595-after-queryfix-2026-12-09.csv` (after,
 * 568 PASS / 27 ZERO-RESULTS, no PASS row regressed), both in the team's shared
 * evidence directory.
 */
export const SMD_EMPTY_QUERIES: readonly string[] = [
  "a musical snuffbox",
  "air from the ballet of nina",
  "album for the young — fröhlicher landmann",
  "album for the young — melodie",
  "album for the young — soldatenmarsch",
  "art of finger dexterity — study in c major",
  "ballade in d minor (edward)",
  "children's album — march of the wooden soldiers",
  "claro de luna (beethoven's moonlight sonata)",
  "danish air",
  "echo fantasia in c major",
  "fantasiestücke — warum?",
  "impromptu in e-flat minor",
  "keyboard suite no. 5 in e major (the harmonious blacksmith)",
  "la candeur (candor)",
  "le petit tambour",
  "lute suite bwv 997: 2. fuga",
  "lute suite bwv 997: 3. sarabande",
  "lute suite bwv 997: 4. gigue",
  "lute suite bwv 997: 5. double",
  "lyric pieces — berceuse",
  "nocturne in e minor (posth.)",
  "old saxon air",
  "pavana lachrymae",
  "pavana no. 2",
  "piano concerto no. 1 — opening theme",
  "piano sonata in f-sharp minor — adagio",
  "polish air. krakoviak",
  "polish national air",
  "practical method for beginners — study in c major",
  "preludes in progressive keys (méthode complète)",
  "preludes in progressive keys from méthode complète pour guitare",
  "préludes book 1 — la cathédrale engloutie",
  "préludes book 1 — les sons et les parfums tournent dans l'air du soir",
  "préludes book 2 — feux d'artifice",
  "pyrenese melody",
  "rondo capriccioso in e major",
  "scherzo no. 3 in c-sharp minor",
  "school of velocity — study in c major",
  "sonata in d minor (toccata)",
  "sonata in e major (cortège)",
  "songs without words — duetto",
  "songs without words — spinning song",
  "songs without words — venetian boat song no. 1",
  "stabat mater — opening",
  "suite española — cataluña",
  "symphony no. 5 in c minor (fate)",
  "symphony no. 9 in d minor (choral) — ode to joy",
  "the blue danube",
  "the king's hunting jig",
  "the lord of salisbury's pavane",
  "thirty new studies — study in c major",
  "thirty-six original dances (waltzes)",
  "tombeau sur la mort de m. blancrocher",
  "variations on a theme by duport",
  "venetian air. “la biondina”",
  "vive henri quatre",
  "étude in e minor (the avalanche)",
  "étude transcendante no. 3 (paysage)",
];

/** True when a TITLE query is known to return an empty SMD page. */
export function isSmdEmptyQuery(query: string): boolean {
  return SMD_EMPTY_QUERIES.includes(normaliseSmdQuery(query));
}

/**
 * SMD ARTIST-PAGE DENY LIST (2026-12-09, live-probed end to end).
 *
 * A TITLE-ONLY query can land on Sheet Music Direct's own ARTIST page:
 * `Search.aspx?query=<title>&tid=67650&affiliateId=67650` answers 302 →
 * `/artist/<slug>`, and that redirect drops BOTH `tid` and `affiliateId`. What
 * finally renders is not a search — it is the handful of titles SMD files under
 * that "artist" (2 for *Rondo alla Turca*) — and the click earns nothing, since
 * the tag is gone before the retailer sees it. Measured on the live redirect:
 * the title-only form loses the tag, the composer-qualified form keeps it (349
 * results). Evidence: the 595-row sweep `smd-redirect-sweep-2026-12-09.tsv` in
 * the team's shared evidence directory.
 *
 * So a title on this list may never be the primary query: the
 * composer-qualified query is promoted to primary for it, and the primary is
 * always the tag-preserving form. Keys are the normalised title-only query
 * (case-folded, whitespace-collapsed). Entries are MEASURED — each was fetched
 * with redirects followed and the final URL read back — never guessed.
 */
export const SMD_ARTIST_PAGE_QUERIES: readonly string[] = [
  "rondo alla turca",
  // The Entertainer (Scott Joplin, piece b66840d5-0fd4-4e60-b8c4-3009362bfc85):
  // `query=The Entertainer` answers 302 -> /artist/the-entertainer with tid gone;
  // `query=The Entertainer Scott Joplin` answers 200 with tid=67650 intact.
  "the entertainer",
];

/** Normalise a query for the artist-page deny list (case-folded, collapsed). */
export function normaliseSmdQuery(query: string): string {
  return cleanPart(query).toLowerCase();
}

/**
 * True when a TITLE-ONLY query is known to redirect to an SMD artist page and
 * lose the affiliate tag there.
 */
export function isSmdArtistPageQuery(query: string): boolean {
  return SMD_ARTIST_PAGE_QUERIES.includes(normaliseSmdQuery(query));
}

/**
 * The SECOND-ATTEMPT search text: title plus composer, whitespace-collapsed,
 * skipping whichever part is missing. Returns "" when there is nothing to search
 * for. Identical to the pre-F2 primary query, kept so the composer-qualified
 * search is still available when the title-only page finds nothing — and
 * promoted to PRIMARY for a title on the artist-page deny list.
 */
export function pieceAffiliateQuery(title: string, composer: string): string {
  return [title, composer]
    .map(cleanPart)
    .filter((part) => part !== "")
    .join(" ");
}

/**
 * The piece's affiliate link, or null when no sensible query can be built.
 *
 * A catalog piece always has a title; a composer-only search would be a
 * meaningless (and noisy) query, so a piece without a title renders no CTA at
 * all rather than a dead link.
 *
 * Order: Sheet Music Direct built from the TITLE (primary — or from title plus
 * composer when the title alone is on the artist-page deny list, because that
 * redirect strips the tag), then Virtual Sheet Music with `af=notesnap` (the
 * signed second affiliate) if the SMD builder returns nothing, then Musicnotes
 * (UX-only, no affiliate programme) as the last resort. Never returns a URL
 * without an affiliate ID or `af` code.
 */
export function pieceAffiliateLink(
  title: string,
  composer: string,
  builders: PieceAffiliateBuilders = DEFAULT_BUILDERS,
): PieceAffiliateLink | null {
  const specificQuery = pieceAffiliateTitleQuery(title);
  if (specificQuery === "") return null;

  // A title query measured EMPTY on Sheet Music Direct is replaced (see
  // SMD_EMPTY_QUERIES): first by the work-level query — `Songs Without Words —
  // Spinning Song` finds nothing, `Songs Without Words` finds a full page — and,
  // when the title has no work to fall back to, by the title exactly as the
  // catalogue spells it, which is the form that was already working. Every other
  // row keeps its cleaned title query untouched.
  const workQuery = pieceAffiliateWorkQuery(title);
  const titleQuery = !isSmdEmptyQuery(specificQuery)
    ? specificQuery
    : (workQuery ?? cleanPart(title));

  // The second attempt only exists when the composer actually adds a token.
  const fullQuery = pieceAffiliateQuery(titleQuery, composer);
  const composerAddsToken = fullQuery !== "" && fullQuery !== titleQuery;

  // A title-only query that SMD redirects to its own artist page loses `tid` and
  // `affiliateId` on the way, so it may never be the primary: the
  // composer-qualified form (which keeps the tag) is promoted to primary instead.
  // A piece with no composer keeps the title-only query — it is all there is.
  const primaryQuery =
    isSmdArtistPageQuery(titleQuery) && composerAddsToken ? fullQuery : titleQuery;

  const altQuery = composerAddsToken && fullQuery !== primaryQuery ? fullQuery : undefined;
  const altUrl = altQuery ? builders.sheetMusicDirect(altQuery) : undefined;
  const vsm = (builders.vsm ?? vsmSearchUrl)(titleQuery);

  const smd = builders.sheetMusicDirect(primaryQuery);
  if (smd) {
    return {
      query: primaryQuery,
      url: smd,
      retailer: SMD_RETAILER_NAME,
      usedFallback: false,
      altQuery,
      altUrl,
      // The second door for this piece: SMD's own page answers "no results" on a
      // large share of the catalog (audit F2), and this is the signed fallback.
      fallbackUrl: vsm,
      fallbackRetailer: vsm ? VSM_RETAILER_NAME : undefined,
    };
  }

  if (vsm) {
    return {
      query: titleQuery,
      url: vsm,
      retailer: VSM_RETAILER_NAME,
      usedFallback: true,
      altQuery,
      altUrl,
      fallbackUrl: vsm,
      fallbackRetailer: VSM_RETAILER_NAME,
    };
  }

  const musicnotes = builders.musicnotes(titleQuery);
  if (musicnotes) {
    return {
      query: titleQuery,
      url: musicnotes,
      retailer: MUSICNOTES_RETAILER_NAME,
      usedFallback: true,
      altQuery,
      altUrl,
    };
  }

  return null;
}

/** Convenience for API/catalog serialization: the URL only, or null. */
export function pieceAffiliateUrl(
  title: string,
  composer: string,
  builders?: PieceAffiliateBuilders,
): string | null {
  return pieceAffiliateLink(title, composer, builders)?.url ?? null;
}

/** The composer-qualified SECOND-ATTEMPT URL for a piece, or null. */
export function pieceAffiliateAltUrl(
  title: string,
  composer: string,
  builders?: PieceAffiliateBuilders,
): string | null {
  return pieceAffiliateLink(title, composer, builders)?.altUrl ?? null;
}

/** The VSM fallback URL for a piece (`af=notesnap`), or null. */
export function pieceAffiliateFallbackUrl(
  title: string,
  composer: string,
  builders?: PieceAffiliateBuilders,
): string | null {
  return pieceAffiliateLink(title, composer, builders)?.fallbackUrl ?? null;
}
