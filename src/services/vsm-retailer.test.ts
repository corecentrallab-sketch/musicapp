/**
 * Regression tests for the Virtual Sheet Music fallback builder (round-4 audit
 * F1: `af=notesnap` was emitted nowhere; owner 11-27 signed the programme).
 *
 * The emitted URL shape is pinned here — origin, search route, `q`, and
 * `af=notesnap` — because VSM cannot be probed from our infrastructure
 * (Cloudflare 403) and the shape is only provable on a device.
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
  vsmSearchUrl,
} from "./vsm-retailer";

describe("vsmSearchUrl", () => {
  test("carries the search query AND af=notesnap", () => {
    expect(vsmSearchUrl("Für Elise")).toBe(
      "https://www.virtualsheetmusic.com/search/?q=F%C3%BCr%20Elise&af=notesnap",
    );
  });

  test("trims and encodes — never a raw space or a bare code", () => {
    const url = vsmSearchUrl("  Clair de Lune  ")!;
    expect(url).toContain(`q=${encodeURIComponent("Clair de Lune")}`);
    expect(url).not.toContain(" ");
  });

  test("nothing to search for -> no link", () => {
    expect(vsmSearchUrl("")).toBeUndefined();
    expect(vsmSearchUrl("   ")).toBeUndefined();
  });

  test("the shape constants are the ones the audit pins", () => {
    expect(VSM_SEARCH_ORIGIN).toBe("https://www.virtualsheetmusic.com");
    expect(VSM_SEARCH_PATH).toBe("/search/");
    expect(VSM_SEARCH_QUERY_PARAM).toBe("q");
    expect(VSM_AFFILIATE_PARAM).toBe("af");
    expect(VSM_AFFILIATE_CODE).toBe("notesnap");
    expect(VSM_RETAILER_NAME).toBe("Virtual Sheet Music®");
  });
});

describe("auditVsmAffiliateUrl", () => {
  test("accepts the emitted link", () => {
    expect(auditVsmAffiliateUrl(vsmSearchUrl("Adelita")!).ok).toBe(true);
  });

  test("rejects a link without af=notesnap (unattributed = no commission)", () => {
    expect(
      auditVsmAffiliateUrl(
        `${VSM_SEARCH_ORIGIN}${VSM_SEARCH_PATH}?q=Adelita`,
      ).ok,
    ).toBe(false);
  });

  test("rejects another host and a missing query", () => {
    expect(
      auditVsmAffiliateUrl("https://example.com/search/?q=A&af=notesnap").ok,
    ).toBe(false);
    expect(
      auditVsmAffiliateUrl(
        `${VSM_SEARCH_ORIGIN}${VSM_SEARCH_PATH}?af=notesnap`,
      ).ok,
    ).toBe(false);
  });
});
