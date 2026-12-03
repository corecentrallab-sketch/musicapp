/**
 * Virtual Sheet Music (VSM) — the SECOND signed affiliate (owner 11-27), and the
 * fallback retailer for a catalog piece when Sheet Music Direct has nothing to
 * search for (round-4 audit F1: `af=notesnap` was emitted NOWHERE).
 *
 * WHAT IS PROVEN, AND WHAT IS NOT:
 *  • The attribution parameter is PROVEN on a device (owner, 11-27). The owner
 *    generated a link in the VSM affiliate portal and opened it on a phone:
 *      https://www.virtualsheetmusic.com/score/HL-180761.html?af=notesnap
 *    The generator APPENDS the parameter — it does not mint a per-link code — so
 *    `af=notesnap` is the whole attribution rule for any VSM URL. Commission
 *    terms: 30% VSM's own catalogue, 20% Hal Leonard / Alfred / Schott, 90-day
 *    cookie (VSM Affiliate Agreement §3/§4; `/home/team/shared/VSM-AFFILIATE-STATUS.md`).
 *  • The SEARCH PATH below (`/search/` + `q`) is NOT probe-verified. VSM sits
 *    behind Cloudflare and answers `403 "Just a moment..."` to every request from
 *    our infrastructure (re-tested 2026-12-01, both `/` and `/search/`). The path
 *    is therefore the portal's documented "Search Results" template — the
 *    cheapest shape that covers all 595 rows with one string, which is why the
 *    plan calls for it first — and it stays a FALLBACK, never the primary CTA.
 *    DEVICE-PROOF STEP (release gate, owner phone): open an emitted VSM URL, see
 *    VSM's own search results page for the title, and confirm the `af` cookie /
 *    one click in the portal's Reports. If the path is wrong, the only edit is
 *    `VSM_SEARCH_PATH` + its test — no other module builds a VSM URL.
 *
 * COMPLIANCE (contractually binding, VSM agreement §10/§11/§2/§12/§11):
 *  • never embed, iframe or proxy a VSM page — the URL opens VSM's own page;
 *  • outbound VSM links in public HTML carry `rel="nofollow"`;
 *  • the retailer is named "Virtual Sheet Music®" wherever we print it;
 *  • no PPC on VSM keywords, never submit an `af`-tagged page to a search engine.
 *
 * Pure by design: no environment, no network, no database.
 */

/** VSM origin — the only host this module emits. */
export const VSM_SEARCH_ORIGIN = "https://www.virtualsheetmusic.com";
/** VSM's search-results route (portal template; NOT probe-verified — see header). */
export const VSM_SEARCH_PATH = "/search/";
/** VSM's own search field name. */
export const VSM_SEARCH_QUERY_PARAM = "q";
/** The affiliate parameter VSM's link generator appends (device-proven 11-27). */
export const VSM_AFFILIATE_PARAM = "af";
/** Our affiliate code, signed with VSM (owner 11-27). */
export const VSM_AFFILIATE_CODE = "notesnap";

/** Retailer label — the registered name, with ®, as the agreement requires. */
export const VSM_RETAILER_NAME = "Virtual Sheet Music®";

/**
 * VSM search link for a free-text query (a title, or a title and composer), or
 * undefined when there is nothing to search for. Always carries `af=notesnap`.
 */
export function vsmSearchUrl(query: string): string | undefined {
  const q = query.trim();
  if (q === "") return undefined;
  return (
    `${VSM_SEARCH_ORIGIN}${VSM_SEARCH_PATH}?${VSM_SEARCH_QUERY_PARAM}=` +
    `${encodeURIComponent(q)}&${VSM_AFFILIATE_PARAM}=${VSM_AFFILIATE_CODE}`
  );
}

/**
 * True when `url` is a VSM URL carrying our affiliate code — the one audit the
 * emitted fallback must pass (mirrors `auditSmdAffiliateUrl` for SMD).
 */
export function auditVsmAffiliateUrl(url: string): { ok: boolean; reason?: string } {
  if (!url.startsWith(`${VSM_SEARCH_ORIGIN}${VSM_SEARCH_PATH}`)) {
    return { ok: false, reason: "not the VSM search route" };
  }
  if (!url.includes(`${VSM_AFFILIATE_PARAM}=${VSM_AFFILIATE_CODE}`)) {
    return { ok: false, reason: "missing af=notesnap" };
  }
  if (!url.includes(`${VSM_SEARCH_QUERY_PARAM}=`)) {
    return { ok: false, reason: "missing the search query" };
  }
  return { ok: true };
}
