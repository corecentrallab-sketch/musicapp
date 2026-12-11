/**
 * Slice 5b guard — a hosted edition that owes attribution carries its credit
 * line, and the line is derived from the row rather than typed into the page.
 *
 * THE EDITION (owner upload, read end to end by the lead 2026-12-11): IMSLP file
 * #249954, "Bagatelle in A Minor (Für Elise)" (piece
 * 741700db-72cf-4c6d-9b61-cf1e091621ef), 4 pages, bars 1–101 continuous, closing
 * barline at bar 101, 60,454 bytes. Licence: **CC BY 3.0** — allowed by the
 * 2026-12-09 rule (CC-BY-SA is out everywhere), but ONLY with credit.
 *
 * WHAT THIS ASSERTS:
 *   1. `scoreCreditLine` produces the Faiman / IMSLP #249954 / CC BY 3.0 line for
 *      the exact field values written to that row, and returns null where no
 *      credit is owed (no hosted score, no recorded licence, public domain).
 *   2. `ScoreCredit` RENDERS that line into markup (react-dom/server), and renders
 *      nothing at all for a public-domain or unlicensed piece — the licence
 *      condition is satisfied by the HTML, not by a comment.
 *   3. The piece page actually renders the component (source-scan of the route):
 *      deleting `<ScoreCredit …>` from the page turns this red, because the
 *      credit would then be owed and not shown.
 *   4. `toPiece` in catalog-client carries `licence` and `edition_source` through
 *      from the API — the fields the credit is built from. A narrowed mapping that
 *      dropped them would silently blank every credit line.
 *
 * Run with: bun test tests/score-credit.test.ts
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import ScoreCredit from "../src/components/ScoreCredit";
import {
  isAttributionLicence,
  scoreCreditLine,
} from "../src/services/score-credit";

const HERE = decodeURIComponent(new URL(".", import.meta.url).pathname);
const PIECE_PAGE = join(HERE, "..", "src", "routes", "library.$pieceId.tsx");
const CATALOG_CLIENT = join(HERE, "..", "src", "lib", "catalog-client.ts");

/** The exact values written to the Für Elise row (slice 5b, 2026-12-11). */
const FURELISE = {
  sheet_music_url:
    "https://site-notesnap.vercel.app/api/sheets/741700db-72cf-4c6d-9b61-cf1e091621ef.pdf",
  edition_source:
    "IMSLP #249954 — typeset Jonathan Faiman (Faiman Music, ASCAP), 2012",
  licence: "CC BY 3.0",
};

function render(piece: Parameters<typeof ScoreCredit>[0]["piece"]): string {
  return renderToStaticMarkup(createElement(ScoreCredit, { piece }));
}

describe("isAttributionLicence — which licences owe credit", () => {
  test("Creative Commons Attribution, in the forms a row may store", () => {
    for (const licence of ["CC BY 3.0", "cc-by", "CC-BY-4.0", "CC BY-SA 4.0"]) {
      expect(isAttributionLicence(licence)).toBe(true);
    }
  });

  test("public domain and an unrecorded licence owe nothing", () => {
    for (const licence of ["PD", "public domain", "", null, undefined]) {
      expect(isAttributionLicence(licence as string | null)).toBe(false);
    }
  });

  test("a word that merely starts with 'cc' is not a CC-BY licence", () => {
    expect(isAttributionLicence("CC0")).toBe(false);
  });
});

describe("scoreCreditLine — the line for the Für Elise edition", () => {
  test("names the typesetter, the IMSLP file and the licence", () => {
    const line = scoreCreditLine(FURELISE);
    expect(line).not.toBeNull();
    expect(line!).toContain("IMSLP #249954");
    expect(line!).toContain("Jonathan Faiman");
    expect(line!).toContain("Faiman Music, ASCAP");
    expect(line!).toContain("CC BY 3.0");
    expect(line!).toContain("attribution required");
  });

  test("no hosted score → no credit (we serve nothing, so nothing is owed)", () => {
    expect(scoreCreditLine({ ...FURELISE, sheet_music_url: null })).toBeNull();
    expect(scoreCreditLine({ ...FURELISE, sheet_music_url: "" })).toBeNull();
  });

  test("no recorded licence → no credit (an unrecorded licence is not a licence)", () => {
    expect(scoreCreditLine({ ...FURELISE, licence: null })).toBeNull();
    expect(scoreCreditLine({ ...FURELISE, licence: "" })).toBeNull();
  });

  test("public domain → no credit", () => {
    expect(scoreCreditLine({ ...FURELISE, licence: "PD" })).toBeNull();
  });

  test("a CC-BY licence with no recorded source invents nothing", () => {
    expect(scoreCreditLine({ ...FURELISE, edition_source: null })).toBeNull();
  });

  test("the 532 unlabelled rows produce no line at all", () => {
    // A row as it exists before slice 5b: hosted or not, no completeness fields.
    expect(
      scoreCreditLine({
        sheet_music_url: "https://site-notesnap.vercel.app/api/sheets/x.pdf",
        edition_source: null,
        licence: null,
      }),
    ).toBeNull();
  });
});

describe("ScoreCredit — the credit reaches the markup", () => {
  test("Für Elise renders the credit line", () => {
    const html = render(FURELISE);
    expect(html).toContain('data-testid="score-credit"');
    expect(html).toContain("IMSLP #249954");
    expect(html).toContain("Jonathan Faiman");
    expect(html).toContain("CC BY 3.0");
  });

  test("a public-domain score renders nothing", () => {
    expect(render({ ...FURELISE, licence: "PD" })).toBe("");
  });

  test("an unmeasured row renders nothing", () => {
    expect(
      render({
        sheet_music_url: null,
        edition_source: null,
        licence: null,
      }),
    ).toBe("");
  });
});

describe("wiring — the page and the API mapping carry the credit", () => {
  const page = readFileSync(PIECE_PAGE, "utf8");
  const client = readFileSync(CATALOG_CLIENT, "utf8");

  test("the piece page imports ScoreCredit and renders it with the piece", () => {
    expect(page).toContain('from "~/components/ScoreCredit"');
    expect(page).toContain("<ScoreCredit piece={piece} />");
  });

  test("catalog-client passes licence and edition_source through toPiece", () => {
    expect(client).toContain("licence: typeof value.licence");
    expect(client).toContain("edition_source:");
    expect(client).toContain("value.edition_source");
  });
});
