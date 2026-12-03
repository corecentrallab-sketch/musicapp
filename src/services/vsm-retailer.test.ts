/**
 * Regression tests for the Virtual Sheet Music fallback builder (round-4 audit
 * F1: `af=notesnap` was emitted nowhere; owner 11-27 signed the programme).
 *
 * The emitted URL shape is pinned here — origin, search route, `k`, and
 * `af=notesnap` — because VSM cannot be probed from our infrastructure
 * (Cloudflare 403) and the shape is only provable on a device.
 *
 * THE SHAPE WAS WRONG ONCE AND A DEVICE CAUGHT IT (2026-12-03). The first
 * version emitted `/search/?q=`, which lands on VSM's "this page has moved"
 * notice. The owner ran a real search on VSM and read the address bar:
 *   https://www.virtualsheetmusic.com/cgi-bin/search/search2.php?k=fields+of+gold
 * So the route, the field name and the space encoding are all pinned below, and
 * one test exists only to stop the retired route coming back.
 *
 * Run with: bun test src/services/vsm-retailer.test.ts
 */
import { describe, test, expect } from "bun:test";
import {
  VSM_AFFILIATE_CODE,
  VSM_AFFILIATE_PARAM,
  VSM_RETAILER_NAME,
  VSM_SEARCH_ORIGIN,
  VSM_SEARCH_PATH,
  VSM_SEARCH_QUERY_PARAM,
  auditVsmAffiliateUrl,
  encodeVsmQuery,
  vsmSearchUrl,
} from "./vsm-retailer";

describe("vsmSearchUrl", () => {
  test("carries the search query AND af=notesnap", () => {
    expect(vsmSearchUrl("Für Elise")).toBe(
      "https://www.virtualsheetmusic.com/cgi-bin/search/search2.php?k=F%C3%BCr+Elise&af=notesnap",
    );
  });

  test("encodes the value the way VSM's own form does: spaces are +", () => {
    const url = vsmSearchUrl("Fields of Gold")!;
    expect(url).toContain(`k=Fields+of+Gold`);
    expect(url).not.toContain("%20");
    expect(url).not.toContain(" ");
  });

  test("trims, and still percent-encodes characters that need it", () => {
    const url = vsmSearchUrl("  Clair de Lune  ")!;
    expect(url).toContain(`k=${encodeVsmQuery("Clair de Lune")}`);
    expect(encodeVsmQuery("Für Elise")).toBe("F%C3%BCr+Elise");
  });

  test("nothing to search for -> no link", () => {
    expect(vsmSearchUrl("")).toBeUndefined();
    expect(vsmSearchUrl("   ")).toBeUndefined();
  });

  test("the shape constants are the ones a device proved", () => {
    expect(VSM_SEARCH_ORIGIN).toBe("https://www.virtualsheetmusic.com");
    expect(VSM_SEARCH_PATH).toBe("/cgi-bin/search/search2.php");
    expect(VSM_SEARCH_QUERY_PARAM).toBe("k");
    expect(VSM_AFFILIATE_PARAM).toBe("af");
    expect(VSM_AFFILIATE_CODE).toBe("notesnap");
    expect(VSM_RETAILER_NAME).toBe("Virtual Sheet Music®");
  });

  test("the RETIRED route is never emitted again", () => {
    const url = vsmSearchUrl("Adelita")!;
    // `/search/` is what shipped first and dead-ended on VSM's moved-page notice.
    // Match origin + route, because the live path contains "search" twice.
    expect(url).not.toContain(`${VSM_SEARCH_ORIGIN}/search/`);
    expect(url).not.toContain("?q=");
  });
});

describe("auditVsmAffiliateUrl", () => {
  test("accepts the emitted link", () => {
    expect(auditVsmAffiliateUrl(vsmSearchUrl("Adelita")!).ok).toBe(true);
  });

  test("rejects a link without af=notesnap (unattributed = no commission)", () => {
    expect(
      auditVsmAffiliateUrl(
        `${VSM_SEARCH_ORIGIN}${VSM_SEARCH_PATH}?${VSM_SEARCH_QUERY_PARAM}=Adelita`,
      ).ok,
    ).toBe(false);
  });

  test("rejects another host, a missing query, and the retired route", () => {
    expect(
      auditVsmAffiliateUrl("https://example.com/search/?q=A&af=notesnap").ok,
    ).toBe(false);
    expect(
      auditVsmAffiliateUrl(
        `${VSM_SEARCH_ORIGIN}${VSM_SEARCH_PATH}?af=notesnap`,
      ).ok,
    ).toBe(false);
    expect(
      auditVsmAffiliateUrl(
        `${VSM_SEARCH_ORIGIN}/search/?q=Adelita&af=notesnap`,
      ).ok,
    ).toBe(false);
  });
});
