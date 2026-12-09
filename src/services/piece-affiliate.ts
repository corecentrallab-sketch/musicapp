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

/**
 * The PRIMARY search text for a catalog piece: the TITLE ALONE (round-4 audit
 * F2). A composer token pushes SMD's matcher to zero results on a large share of
 * the catalog, so it never goes in the first query.
 */
export function pieceAffiliateTitleQuery(title: string): string {
  return cleanPart(title);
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
  const titleQuery = pieceAffiliateTitleQuery(title);
  if (titleQuery === "") return null;

  // The second attempt only exists when the composer actually adds a token.
  const fullQuery = pieceAffiliateQuery(title, composer);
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
