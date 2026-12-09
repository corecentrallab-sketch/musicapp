/**
 * Guards for the sheet-music CLAIM (S14/S16/S18, 2026-12-09).
 *
 * The defect this locks down: the site promised a free PDF on pages that had no
 * score at all — `/library` said "every score is hosted by NoteSnap and free to
 * view" (true for 63 of 595 catalogue rows) and a piece page's SEO title said
 * "Sheet Music — Free PDF" while its own body said "Score coming soon". The
 * false half was the half Google indexed.
 *
 * Two layers, because either one alone is blind:
 *  1. the pure copy builders — no score ⇒ no PDF/download/free promise;
 *  2. a source scan of the two routes — the literals are gone AND the routes
 *     actually derive their copy from `sheet-copy` (a test that only checked
 *     the helper would pass while a route kept its own typed literal).
 *
 * Run with: bun test src/services/sheet-copy.test.ts
 */
import { describe, test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  LIBRARY_INDEX_INTRO,
  LIBRARY_INDEX_META,
  pieceMetaDescription,
  pieceMetaTitle,
  primarySheetUrl,
  type SheetClaimPiece,
} from "./sheet-copy";

const ROUTES = join(import.meta.dir, "..", "routes");
const LIBRARY_INDEX = readFileSync(join(ROUTES, "library", "index.tsx"), "utf8");
const PIECE_PAGE = readFileSync(join(ROUTES, "library.$pieceId.tsx"), "utf8");

const WITH_SCORE: SheetClaimPiece = {
  title: "Minute Waltz",
  composer: "Frédéric Chopin",
  sheet_music_available: true,
  sheet_music_url: "https://site-notesnap.vercel.app/api/sheets/abc.pdf",
};

const NO_SCORE: SheetClaimPiece = {
  title: "A Musical Snuffbox",
  composer: "Anatoly Lyadov",
  sheet_music_available: false,
  sheet_music_url: null,
};

/** A promise a page with no hosted score cannot keep. */
const PROMISES_A_SCORE = /\bPDF\b|\bdownload\b|\bfree\b/i;

describe("primarySheetUrl — the one predicate", () => {
  test("available + URL ⇒ the URL", () => {
    expect(primarySheetUrl(WITH_SCORE)).toBe(WITH_SCORE.sheet_music_url);
  });

  test("not available ⇒ null even when a URL is present", () => {
    expect(
      primarySheetUrl({ sheet_music_available: false, sheet_music_url: WITH_SCORE.sheet_music_url }),
    ).toBeNull();
  });

  test("available with no URL ⇒ null (never a link to nothing)", () => {
    expect(primarySheetUrl({ sheet_music_available: true, sheet_music_url: null })).toBeNull();
  });
});

describe("piece page copy — derived from the predicate", () => {
  test("with a hosted score, title and description may promise the free PDF", () => {
    expect(pieceMetaTitle(WITH_SCORE)).toBe(
      "Minute Waltz Sheet Music — Free PDF | Frédéric Chopin | NoteSnap",
    );
    expect(pieceMetaDescription(WITH_SCORE)).toContain("download the score as a PDF");
  });

  test("with NO hosted score, neither the title nor the description promises one", () => {
    const title = pieceMetaTitle(NO_SCORE);
    const description = pieceMetaDescription(NO_SCORE);
    expect(title).toBe("A Musical Snuffbox Sheet Music | Anatoly Lyadov | NoteSnap");
    expect(PROMISES_A_SCORE.test(title)).toBe(false);
    expect(PROMISES_A_SCORE.test(description)).toBe(false);
    // The money path must survive the honest state — no dead ends.
    expect(description).toContain("official published edition");
    expect(description).toContain("licensed retailer");
  });

  test("a piece with no composer does not print a dangling separator", () => {
    const anonymous: SheetClaimPiece = { ...NO_SCORE, composer: "" };
    expect(pieceMetaTitle(anonymous)).toBe("A Musical Snuffbox Sheet Music | NoteSnap");
    expect(pieceMetaDescription(anonymous)).not.toContain(" by ");
  });
});

describe("/library copy — true for the whole catalogue, no typed score count", () => {
  test("intro does not claim every score is hosted or downloadable", () => {
    expect(LIBRARY_INDEX_INTRO).not.toContain("every score is hosted");
    // "free to read here" is true of a hosted score; a PDF promise is not.
    expect(LIBRARY_INDEX_INTRO).not.toMatch(/\bPDF\b|\bdownload\b/i);
    // Where we hold no score the page still points at the retailer route.
    expect(LIBRARY_INDEX_INTRO).toContain("official published edition");
  });

  test("SEO/OG copy promises no free PDF and quotes no score count", () => {
    const all = [
      LIBRARY_INDEX_META.title,
      LIBRARY_INDEX_META.description,
      LIBRARY_INDEX_META.ogTitle,
      LIBRARY_INDEX_META.ogDescription,
    ];
    for (const text of all) {
      expect(text).not.toContain("500+");
      expect(text).not.toContain("Download free PDFs");
      expect(text).not.toMatch(/\bPDF\b/);
      // Genre-neutral: the catalogue is five style families, not "classical".
      expect(text.toLowerCase()).not.toContain("classical");
    }
  });
});

describe("the routes derive the claim instead of typing it", () => {
  const RETIRED = [
    "every score is hosted by NoteSnap",
    "500+",
    "Download free PDFs",
    "Free Public-Domain Classical Scores",
    "download the score as a PDF",
  ];

  test("no retired claim survives in either route", () => {
    for (const [name, source] of [
      ["library/index.tsx", LIBRARY_INDEX],
      ["library.$pieceId.tsx", PIECE_PAGE],
    ] as const) {
      for (const phrase of RETIRED) {
        expect(`${name}:${source.includes(phrase)}`).toBe(`${name}:false`);
      }
    }
  });

  test("/library renders the shared copy", () => {
    expect(LIBRARY_INDEX).toContain("LIBRARY_INDEX_INTRO");
    expect(LIBRARY_INDEX).toContain("LIBRARY_INDEX_META");
    expect(LIBRARY_INDEX).toContain("~/services/sheet-copy");
  });

  test("the piece page's head uses the shared builders", () => {
    expect(PIECE_PAGE).toContain("pieceMetaTitle(piece)");
    expect(PIECE_PAGE).toContain("pieceMetaDescription(piece)");
    // One predicate: the body must not re-derive its own availability test.
    expect(PIECE_PAGE).not.toContain("sheet_music_available &&");
  });
});
