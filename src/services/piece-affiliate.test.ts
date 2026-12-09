/**
 * Regression tests for the piece-page affiliate link builder (SITE WAVE 1a).
 *
 * Owner direction 09-18: every piece page carries an affiliate CTA, and the
 * catalog API exposes the same URL as `affiliate_url`, so app and site share one
 * attribution path. Sheet Music Direct (affiliate ID 67650) is primary; the
 * Musicnotes fallback must never be the normal path.
 *
 * Run with: bun test src/services/piece-affiliate.test.ts
 */
import { describe, test, expect } from "bun:test";
import {
  MUSICNOTES_RETAILER_NAME,
  SMD_RETAILER_NAME,
  pieceAffiliateAltUrl,
  pieceAffiliateFallbackUrl,
  pieceAffiliateLink,
  pieceAffiliateQuery,
  pieceAffiliateTitleQuery,
  pieceAffiliateUrl,
  isSmdArtistPageQuery,
} from "./piece-affiliate";
import {
  MUSICNOTES_SEARCH_ORIGIN,
  MUSICNOTES_SEARCH_PATH,
  MUSICNOTES_SEARCH_QUERY_PARAM,
  sheetMusicDirectSearchUrl,
} from "./modern-retailer";
import {
  VSM_AFFILIATE_CODE,
  VSM_RETAILER_NAME,
  VSM_SEARCH_ORIGIN,
  VSM_SEARCH_PATH,
  auditVsmAffiliateUrl,
  vsmSearchUrl,
} from "./vsm-retailer";
import {
  SMD_AFFILIATE_ID,
  SMD_SEARCH_PATH,
  auditSmdAffiliateUrl,
  isDeadSmdSearchUrl,
} from "./affiliate-url-contract";

describe("pieceAffiliateQuery", () => {
  test("joins title and composer", () => {
    expect(
      pieceAffiliateQuery("Bagatelle in A Minor (Fur Elise)", "Ludwig van Beethoven"),
    ).toBe("Bagatelle in A Minor (Fur Elise) Ludwig van Beethoven");
  });

  test("skips a missing composer instead of leaving a trailing space", () => {
    expect(pieceAffiliateQuery("Greensleeves", "")).toBe("Greensleeves");
    expect(pieceAffiliateQuery("Greensleeves", "   ")).toBe("Greensleeves");
  });

  test("collapses whitespace and trims both parts", () => {
    expect(pieceAffiliateQuery("  Clair   de  Lune ", " Claude  Debussy ")).toBe(
      "Clair de Lune Claude Debussy",
    );
  });

  test("empty title and composer -> empty query", () => {
    expect(pieceAffiliateQuery("", "")).toBe("");
    expect(pieceAffiliateQuery("   ", "")).toBe("");
  });

  test("pieceAffiliateTitleQuery drops the composer (round-4 audit F2)", () => {
    expect(pieceAffiliateTitleQuery("  Clair   de  Lune ")).toBe("Clair de Lune");
    expect(pieceAffiliateTitleQuery("")).toBe("");
  });
});

describe("pieceAffiliateLink (Sheet Music Direct primary)", () => {
  test("classical piece -> SMD deep link carrying affiliate ID 67650", () => {
    const link = pieceAffiliateLink("Für Elise", "Ludwig van Beethoven");
    expect(link).not.toBeNull();
    expect(link!.retailer).toBe(SMD_RETAILER_NAME);
    expect(link!.usedFallback).toBe(false);
    expect(link!.url).toContain(
      `https://www.sheetmusicdirect.com${SMD_SEARCH_PATH}`,
    );
    // ROUND-4 AUDIT F2: the PRIMARY query is the TITLE ALONE. The composer token
    // is what pushed SMD's matcher to its "no results" page on 11 of 30 sampled
    // catalogue rows.
    expect(link!.url).toContain(`query=${encodeURIComponent("Für Elise")}`);
    expect(link!.url).not.toContain("Beethoven");
    expect(link!.url).toContain(`tid=${SMD_AFFILIATE_ID}`);
    expect(link!.url).toContain(`affiliateId=${SMD_AFFILIATE_ID}`);
    expect(auditSmdAffiliateUrl(link!.url).ok).toBe(true);
  });

  test("the composer-qualified search survives as the SECOND ATTEMPT", () => {
    const link = pieceAffiliateLink("Für Elise", "Ludwig van Beethoven");
    expect(link!.altQuery).toBe("Für Elise Ludwig van Beethoven");
    expect(link!.altUrl).toContain(
      `query=${encodeURIComponent("Für Elise Ludwig van Beethoven")}`,
    );
    expect(link!.altUrl).toContain(`tid=${SMD_AFFILIATE_ID}`);
    expect(auditSmdAffiliateUrl(link!.altUrl!).ok).toBe(true);
    expect(pieceAffiliateAltUrl("Für Elise", "Ludwig van Beethoven")).toBe(
      link!.altUrl!,
    );
    // No composer -> there is no second attempt to offer.
    expect(pieceAffiliateLink("Greensleeves", "")!.altUrl).toBeUndefined();
    expect(pieceAffiliateAltUrl("Greensleeves", "   ")).toBeNull();
  });

  test("a title that redirects to an SMD artist page is NEVER the primary", () => {
    // LIVE DEFECT 2026-12-09 (Rondo alla Turca): `query=Rondo alla Turca` answers
    // 302 -> /artist/rondo-alla-turca, which DROPS tid + affiliateId and shows 2
    // results. The composer-qualified form keeps the tag and shows 349.
    const link = pieceAffiliateLink("Rondo alla Turca", "Wolfgang Amadeus Mozart");
    expect(link).not.toBeNull();
    expect(link!.usedFallback).toBe(false);
    expect(link!.url).toContain(
      `query=${encodeURIComponent("Rondo alla Turca Wolfgang Amadeus Mozart")}`,
    );
    expect(link!.url).toContain(`tid=${SMD_AFFILIATE_ID}`);
    expect(link!.url).toContain(`affiliateId=${SMD_AFFILIATE_ID}`);
    expect(auditSmdAffiliateUrl(link!.url).ok).toBe(true);
    // The title-only form must appear NOWHERE in what we emit — it is the form
    // that loses the tag, so it cannot survive as the second attempt either.
    expect(link!.url).not.toContain(
      `query=${encodeURIComponent("Rondo alla Turca")}&`,
    );
    expect(link!.altUrl).toBeUndefined();
    // Case/whitespace variants of the same title are the same deny-list entry, so
    // they get the composer-qualified primary too (the emitted text keeps the
    // caller's own casing — the lookup is what is normalised).
    expect(isSmdArtistPageQuery("  rondo   ALLA turca ")).toBe(true);
    expect(isSmdArtistPageQuery("Rondo alla Turca ")).toBe(true);
    expect(isSmdArtistPageQuery("Fur Elise")).toBe(false);
    expect(
      pieceAffiliateLink("  rondo   ALLA turca ", "Wolfgang Amadeus Mozart")!.query,
    ).toContain("Wolfgang Amadeus Mozart");
    // A composerless piece on the list keeps the title-only query: all there is.
    expect(pieceAffiliateLink("Rondo alla Turca", "")!.query).toBe("Rondo alla Turca");
  });

  test("The Entertainer keeps the tag: composer-qualified primary, never the artist page", () => {
    // LIVE DEFECT 2026-12-09 (The Entertainer, piece
    // b66840d5-0fd4-4e60-b8c4-3009362bfc85): `query=The Entertainer` answers
    // 302 -> /artist/the-entertainer, which DROPS tid + affiliateId.
    // `query=The Entertainer Scott Joplin` answers 200 with tid=67650 intact.
    const link = pieceAffiliateLink("The Entertainer", "Scott Joplin");
    expect(link).not.toBeNull();
    expect(link!.usedFallback).toBe(false);
    expect(link!.retailer).toBe(SMD_RETAILER_NAME);
    expect(link!.query).toBe("The Entertainer Scott Joplin");
    expect(link!.url).toContain(
      `query=${encodeURIComponent("The Entertainer Scott Joplin")}`,
    );
    expect(link!.url).toContain(`tid=${SMD_AFFILIATE_ID}`);
    expect(link!.url).toContain(`affiliateId=${SMD_AFFILIATE_ID}`);
    expect(auditSmdAffiliateUrl(link!.url).ok).toBe(true);
    // The title-only form must appear NOWHERE in what we emit — it is the form
    // that loses the tag, so it cannot survive as the second attempt either.
    expect(link!.url).not.toContain(
      `query=${encodeURIComponent("The Entertainer")}&`,
    );
    expect(link!.altUrl).toBeUndefined();
    // Case/whitespace variants are the same deny-list entry.
    expect(isSmdArtistPageQuery("  the   ENTERTAINER ")).toBe(true);
    expect(
      pieceAffiliateLink("  the   ENTERTAINER ", "Scott Joplin")!.query,
    ).toContain("Scott Joplin");
  });

  test("title-only piece (no composer) still builds an SMD link", () => {
    const link = pieceAffiliateLink("Greensleeves", "");
    expect(link!.usedFallback).toBe(false);
    expect(link!.query).toBe("Greensleeves");
    expect(link!.url).toBe(sheetMusicDirectSearchUrl("Greensleeves")!);
  });

  test("no title -> null (no CTA, never a dead link)", () => {
    expect(pieceAffiliateLink("", "Anonymous")).toBeNull();
    expect(pieceAffiliateUrl("", "Anonymous")).toBeNull();
  });

  test("every piece carries the VSM fallback with af=notesnap (audit F1)", () => {
    const link = pieceAffiliateLink("Für Elise", "Ludwig van Beethoven");
    expect(link!.fallbackRetailer).toBe(VSM_RETAILER_NAME);
    expect(link!.fallbackUrl).toBe(vsmSearchUrl("Für Elise")!);
    expect(link!.fallbackUrl).toContain(`af=${VSM_AFFILIATE_CODE}`);
    expect(link!.fallbackUrl).toContain(
      `${VSM_SEARCH_ORIGIN}${VSM_SEARCH_PATH}?k=F%C3%BCr+Elise`,
    );
    expect(auditVsmAffiliateUrl(link!.fallbackUrl!).ok).toBe(true);
    expect(pieceAffiliateFallbackUrl("Für Elise", "Ludwig van Beethoven")).toBe(
      link!.fallbackUrl!,
    );
  });

  test("SMD builder fails -> VSM (af=notesnap) becomes the CTA", () => {
    const link = pieceAffiliateLink("Any Piece", "Any Composer", {
      sheetMusicDirect: () => undefined,
      musicnotes: () => undefined,
      vsm: vsmSearchUrl,
    });
    expect(link).not.toBeNull();
    expect(link!.usedFallback).toBe(true);
    expect(link!.retailer).toBe(VSM_RETAILER_NAME);
    expect(auditVsmAffiliateUrl(link!.url).ok).toBe(true);
    expect(link!.url).toContain("af=notesnap");
  });

  test("musicnotes fallback is used only when the SMD and VSM builders fail", () => {
    const link = pieceAffiliateLink("Any Piece", "Any Composer", {
      sheetMusicDirect: () => undefined,
      // A stand-in for the injected backup builder — deliberately the live shape
      // (the retired `w` tag is banned by a source scan; see
      // `affiliate-url-contract.test.ts` and owner bug 09-25).
      musicnotes: () =>
        `${MUSICNOTES_SEARCH_ORIGIN}${MUSICNOTES_SEARCH_PATH}?${MUSICNOTES_SEARCH_QUERY_PARAM}=Any`,
      vsm: () => undefined,
    });
    expect(link).not.toBeNull();
    expect(link!.usedFallback).toBe(true);
    expect(link!.retailer).toBe(MUSICNOTES_RETAILER_NAME);
    expect(link!.url).toContain("musicnotes.com");
  });

  test("all builders failing -> null", () => {
    const link = pieceAffiliateLink("Any Piece", "Any Composer", {
      sheetMusicDirect: () => undefined,
      musicnotes: () => undefined,
      vsm: () => undefined,
    });
    expect(link).toBeNull();
  });

  test("every default-path URL is affiliate-attributed and on the live route", () => {
    const titles = [
      ["Für Elise", "Ludwig van Beethoven"],
      ["Air on the G String", "Johann Sebastian Bach"],
      ["Greensleeves", ""],
    ] as const;
    for (const [title, composer] of titles) {
      const url = pieceAffiliateUrl(title, composer);
      expect(url).toContain(`tid=${SMD_AFFILIATE_ID}`);
      expect(url).toContain(`affiliateId=${SMD_AFFILIATE_ID}`);
      expect(isDeadSmdSearchUrl(url!)).toBe(false);
      expect(auditSmdAffiliateUrl(url!).ok).toBe(true);
    }
  });
});
