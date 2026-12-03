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
 *  • The SEARCH ROUTE is DEVICE-PROVEN (owner, 2026-12-03): a real search on VSM
 *    from his phone produced
 *      https://www.virtualsheetmusic.com/cgi-bin/search/search2.php?k=fields+of+gold
 *    so the route is `/cgi-bin/search/search2.php`, the field is `k`, and spaces
 *    are `+`. The earlier guess (`/search/?q=`) is a RETIRED route — on a device
 *    it opens VSM's "this page has moved" notice. VSM still answers `403` to this
 *    box (Cloudflare), so the route can only ever be re-proven on a device.
 *  • The affiliate parameter is PROVEN on a device (owner, 11-27): VSM's link
 *    generator APPENDS `af=notesnap` to any URL on the domain, so the code below
 *    is the whole attribution rule. Still worth one click in the portal's Reports
 *    after the first real tap, because attribution is what pays.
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
/**
 * VSM's LIVE search route — DEVICE-PROVEN 2026-12-03.
 *
 * The owner ran a real search on VSM from his phone and read the address bar:
 *   https://www.virtualsheetmusic.com/cgi-bin/search/search2.php?k=fields+of+gold
 *
 * The previously-guessed `/search/?q=` is a RETIRED route: opened on a device it
 * lands on VSM's "this page has moved" notice. Never reinstate it.
 */
export const VSM_SEARCH_PATH = "/cgi-bin/search/search2.php";
/** VSM's own search field name (`k`, not `q`). */
export const VSM_SEARCH_QUERY_PARAM = "k";
/** The affiliate parameter VSM's link generator appends (device-proven 11-27). */
export const VSM_AFFILIATE_PARAM = "af";
/** Our affiliate code, signed with VSM (owner 11-27). */
export const VSM_AFFILIATE_CODE = "notesnap";

/** Retailer label — the registered name, with ®, as the agreement requires. */
export const VSM_RETAILER_NAME = "Virtual Sheet Music®";

/**
 * Encode a search value the way VSM's own form does: percent-encode everything
 * except spaces, which become `+`. The owner's real search URL reads
 * `?k=fields+of+gold`, so `+` is the proven encoding for this endpoint.
 */
export function encodeVsmQuery(query: string): string {
  return encodeURIComponent(query).replace(/%20/g, "+");
}

/**
 * VSM search link for a free-text query (a title, or a title and composer), or
 * undefined when there is nothing to search for. Always carries `af=notesnap`.
 */
export function vsmSearchUrl(query: string): string | undefined {
  const q = query.trim();
  if (q === "") return undefined;
  return (
    `${VSM_SEARCH_ORIGIN}${VSM_SEARCH_PATH}?${VSM_SEARCH_QUERY_PARAM}=` +
    `${encodeVsmQuery(q)}&${VSM_AFFILIATE_PARAM}=${VSM_AFFILIATE_CODE}`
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
