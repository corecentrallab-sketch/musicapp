/**
 * Slice 5a guard — a row CANNOT claim "complete" without a human who read it,
 * and no surface may derive the claim from the closing barline alone.
 *
 * OWNER RULE (ratified 2026-12-11, FULLSCORE-RULE.md):
 *   "Full score" may be displayed only on an edition verified complete — page
 *   count, closing barline, and human review. Never from bar metadata, and never
 *   from a single double-barline. Serve no sheet music rather than a fragment.
 *
 * MEASURED BEFORE THIS CHANGE: `pieces` had no completeness column at all
 * (information_schema, 2026-12-11), so the app's fail-closed gate could never say
 * yes. This suite guards the two things that make the yes honest:
 *
 *   1. THE DATABASE REFUSES AN UNSUPPORTED CLAIM. `pieces.is_complete = true`
 *      with a NULL page count, closing barline, verification date or reader is
 *      rejected by the CHECK constraint `pieces_complete_requires_verification`.
 *      Proven live, not just read out of the migration file: the write is
 *      attempted and must be refused — and the SAME write with the fields filled
 *      in must be accepted, so a rejection caused by a typo cannot pass for the
 *      constraint doing its job. Both probes run inside a DO block, so the
 *      transaction is rolled back and no catalogue row is touched.
 *
 *   2. NO SURFACE DERIVES THE LABEL FROM THE CLOSING BARLINE. `/api/pieces` must
 *      copy `is_complete` through from the row; `closing_barline` is one signal a
 *      human weighed, never a derivation. The source scan below fails if the
 *      serializer computes the claim from the barline (or a page count).
 *
 * TWO STATES, NOT A NULL-ONLY SWEEP (corrected 2026-12-13). 5a shipped with every
 * label NULL, and this suite used to pin that. Slice 5b then legitimately labelled
 * Für Elise — so "every row is null" stopped being the invariant and started
 * asserting that a verified edition must be un-labelled. The invariant the owner
 * ruled (12-09) is: `complete` only where measured, silent otherwise, never
 * `false`, never a label without its evidence. That is what the last block in
 * this file now proves, on the live rows.
 *
 * Run with: bun test tests/completeness-constraint.test.ts
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { neon } from "@neondatabase/serverless";

import { PIECE_COLUMNS, serializePiece } from "../src/services/catalog-handler";

const HERE = decodeURIComponent(new URL(".", import.meta.url).pathname);
const REPO = join(HERE, "..");
const MIGRATION = join(REPO, "src", "db", "migrations", "008_piece_completeness.sql");
const HANDLER = join(REPO, "src", "services", "catalog-handler.ts");

const CONSTRAINT = "pieces_complete_requires_verification";

const COLUMNS = [
  "is_complete",
  "page_count",
  "closing_barline",
  "verified_at",
  "verified_by",
  "edition_source",
  "licence",
];

const db = () => {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set — this guard must be run with the database connected " +
        "(it proves the constraint live; a static read of the migration file is not proof)",
    );
  }
  return neon(url);
};

/**
 * Is a stored completeness label honest? Two states only (owner 12-09):
 * `complete` where a human measured it, silent (NULL) otherwise — there is no
 * `false`. And a `complete` claim needs all four supporting facts, with the
 * closing barline TRUE rather than merely present. Exported as a plain function
 * so the mutation probe can feed it the labels that must be refused.
 */
function labelIsSupported(row: {
  is_complete: boolean | null;
  page_count: number | null;
  closing_barline: boolean | null;
  verified_at: unknown;
  verified_by: string | null;
}): boolean {
  if (row.is_complete === null) return true; // unmeasured: silent, not a claim
  if (row.is_complete !== true) return false; // no third state
  return (
    row.page_count !== null &&
    row.closing_barline === true &&
    row.verified_at !== null &&
    row.verified_by !== null
  );
}

/**
 * Does a constraint DEFINITION enforce the rule? Requires all four supporting
 * facts, the closing barline being TRUE rather than merely present, and
 * `is_complete IS NOT TRUE` so NULL (unmeasured) is still allowed. Exported as a
 * plain function so the mutation probe below can feed it a weakened definition.
 */
function definitionEnforcesRule(definition: string): boolean {
  const def = definition.toLowerCase();
  if (!def.includes("check")) return false;
  if (!/is_complete\s+is\s+not\s+true/.test(def)) return false;
  for (const needed of ["page_count", "closing_barline", "verified_at", "verified_by"]) {
    if (!def.includes(needed)) return false;
  }
  // "closing_barline IS TRUE" — a NULL barline must not satisfy the rule.
  if (!/closing_barline\s+is\s+true/.test(def)) return false;
  // Non-null for each of the four, and the barline must be TRUE not just non-null.
  const nonNull = (def.match(/is\s+not\s+null/g) ?? []).length;
  return nonNull >= 3;
}

describe("5a — the migration carries the rule, not just the columns", () => {
  const sqlText = readFileSync(MIGRATION, "utf8");

  test("all seven columns are added, every one nullable with a NULL default", () => {
    for (const column of COLUMNS) {
      expect(sqlText).toContain(`ADD COLUMN IF NOT EXISTS ${column}`);
    }
    expect(sqlText).toContain(`${CONSTRAINT} CHECK`);
  });

  test("the constraint in the file enforces the rule", () => {
    const body = sqlText.slice(sqlText.indexOf(`ADD CONSTRAINT ${CONSTRAINT}`));
    expect(definitionEnforcesRule(body)).toBe(true);
  });

  test("MUTATION — drop verified_by from the constraint and the checker goes red", () => {
    const body = sqlText.slice(sqlText.indexOf(`ADD CONSTRAINT ${CONSTRAINT}`));
    const weakened = body.replace(/verified_by\s+IS\s+NOT\s+NULL/i, "TRUE");
    expect(weakened).not.toBe(body);
    expect(definitionEnforcesRule(weakened)).toBe(false);
  });

  test("MUTATION — accept a NULL barline and the checker goes red", () => {
    const body = sqlText.slice(sqlText.indexOf(`ADD CONSTRAINT ${CONSTRAINT}`));
    const weakened = body.replace(/closing_barline\s+IS\s+TRUE/i, "closing_barline IS NOT NULL");
    expect(weakened).not.toBe(body);
    expect(definitionEnforcesRule(weakened)).toBe(false);
  });
});

describe("5a — the live database refuses a claim no one read", () => {
  test("the constraint is installed, and it enforces the rule", async () => {
    const rows = (await db().query(
      `SELECT conname, pg_get_constraintdef(oid) AS def
         FROM pg_constraint
        WHERE conrelid = 'pieces'::regclass AND conname = $1`,
      [CONSTRAINT],
    )) as unknown as Array<{ conname: string; def: string }>;
    expect(rows.length).toBe(1);
    expect(definitionEnforcesRule(rows[0].def)).toBe(true);
  });

  test("all seven columns exist on pieces", async () => {
    const rows = (await db().query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'pieces'`,
    )) as unknown as Array<{ column_name: string }>;
    const present = new Set(rows.map((r) => r.column_name));
    for (const column of COLUMNS) expect(present.has(column)).toBe(true);
  });

  test("a claim with NO verification date and reader is REFUSED", async () => {
    // The DO block is one implicit transaction: whatever the inner statement did
    // is rolled back, so a missing constraint cannot leave a labelled row behind.
    const block = `
      DO $$
      DECLARE pid uuid;
      BEGIN
        SELECT id INTO pid FROM pieces ORDER BY id LIMIT 1;
        BEGIN
          UPDATE pieces
             SET is_complete = true, page_count = NULL, closing_barline = NULL,
                 verified_at = NULL, verified_by = NULL
           WHERE id = pid;
          RAISE EXCEPTION 'GUARD_FAILED: is_complete = true was ACCEPTED with no page count, barline, date or reader';
        EXCEPTION WHEN check_violation THEN
          NULL;  -- the constraint bit: this is the pass
        END;
      END $$;`;
    // If the constraint is missing, the block raises GUARD_FAILED and the driver
    // throws. If the constraint bites, the inner handler swallows the
    // check_violation and the block completes — nothing thrown, nothing written.
    let threw: unknown = null;
    try {
      await db().query(block);
    } catch (err) {
      threw = err;
    }
    const message = String((threw as { message?: string } | null)?.message ?? "");
    expect(threw === null ? "constraint bit" : message).toBe("constraint bit");
  });

  test("CONTROL — the same write WITH a page count, barline, date and reader is accepted", async () => {
    // Proves the refusal above is the constraint and not a broken statement. The
    // write is then rolled back by the sentinel raise, so nothing is persisted.
    const block = `
      DO $$
      DECLARE pid uuid; n int;
      BEGIN
        SELECT id INTO pid FROM pieces ORDER BY id LIMIT 1;
        BEGIN
          UPDATE pieces
             SET is_complete = true, page_count = 1, closing_barline = true,
                 verified_at = CURRENT_DATE, verified_by = 'guard',
                 edition_source = 'guard', licence = 'PD'
           WHERE id = pid;
          GET DIAGNOSTICS n = ROW_COUNT;
          IF n <> 1 THEN
            RAISE EXCEPTION 'GUARD_CONTROL_FAILED: the verified write touched % rows', n;
          END IF;
          RAISE EXCEPTION 'GUARD_ROLLBACK: verified write accepted, rolling back';
        EXCEPTION WHEN check_violation THEN
          RAISE EXCEPTION 'GUARD_CONTROL_FAILED: a fully verified row was REFUSED';
        END;
      END $$;`;
    let threw: unknown = null;
    try {
      await db().query(block);
    } catch (err) {
      threw = err;
    }
    const message = String((threw as { message?: string } | null)?.message ?? "");
    expect(message).toContain("GUARD_ROLLBACK");
    expect(message).not.toContain("GUARD_CONTROL_FAILED");
  });

  test("EVERY LABEL IS VERIFIED, AND FÜR ELISE IS THE FIRST ONE", async () => {
    // SUPERSEDES "every row is still null" (2026-12-13). Slice 5b legitimately
    // labelled Für Elise, so a zero-label assertion is now the wrong invariant —
    // and would only ever pass by un-labelling a verified edition. The real
    // invariant is the one the owner ruled on 12-09: TWO STATES, `complete` only
    // where measured and silent otherwise. So: no `false`, no label without its
    // evidence, and the edition we call a full score is still the edition we
    // measured.
    const labelledRows = (await db().query(
      `SELECT is_complete, page_count, closing_barline, verified_at, verified_by
         FROM pieces
        WHERE is_complete IS NOT NULL`,
    )) as unknown as Array<{
      is_complete: boolean | null;
      page_count: number | null;
      closing_barline: boolean | null;
      verified_at: unknown;
      verified_by: string | null;
    }>;

    // The label exists at all — an empty result would make the loop below
    // meaningless (a sweep that cannot fail is worse than no sweep).
    expect(labelledRows.length).toBeGreaterThan(0);
    for (const row of labelledRows) expect(labelIsSupported(row)).toBe(true);

    // The one edition we may call a full score: Für Elise, read page by page —
    // 4 pages, closing barline, a named reader. Pinned so a silent un-labelling,
    // or the label drifting off its evidence, fails here instead of in the store.
    const elise = (await db().query(
      `SELECT is_complete, page_count, closing_barline, verified_by
         FROM pieces
        WHERE title ILIKE '%elise%' AND composer ILIKE '%beethoven%'
          AND is_complete IS TRUE`,
    )) as unknown as Array<{
      page_count: number | null;
      closing_barline: boolean | null;
      verified_by: string | null;
    }>;
    expect(elise.length).toBeGreaterThan(0);
    expect(elise[0].page_count).toBe(4);
    expect(elise[0].closing_barline).toBe(true);
    expect(elise[0].verified_by).toBeTruthy();

    const total = (await db().query(
      `SELECT count(*)::int AS n FROM pieces`,
    )) as unknown as Array<{ n: number }>;
    expect(total[0].n).toBeGreaterThan(500);
  });

  test("MUTATION — a `false` label, or a label with no evidence, is caught", () => {
    const verified = {
      is_complete: true,
      page_count: 4,
      closing_barline: true,
      verified_at: "2026-12-09",
      verified_by: "owner",
    };
    expect(labelIsSupported(verified)).toBe(true);
    // The third state the owner ruled out.
    expect(labelIsSupported({ ...verified, is_complete: false })).toBe(false);
    // A complete claim whose evidence is missing — the defect the CHECK refuses.
    for (const field of [
      "page_count",
      "closing_barline",
      "verified_at",
      "verified_by",
    ] as const) {
      expect(labelIsSupported({ ...verified, [field]: null })).toBe(false);
    }
    // A NULL barline is not a closing barline.
    expect(labelIsSupported({ ...verified, closing_barline: false })).toBe(false);
  });
});

describe("5a — no surface derives the claim from the closing barline alone", () => {
  const source = readFileSync(HANDLER, "utf8");

  test("/api/pieces selects and copies is_complete from the row", () => {
    expect(PIECE_COLUMNS.split(",").map((c) => c.trim())).toContain("p.is_complete");
    expect(source).toContain("is_complete: row.is_complete ?? null");
  });

  test("the serializer never computes is_complete from the barline or a page count", () => {
    const derived = [
      /is_complete\s*:\s*[^,\n]*closing_barline/,
      /is_complete\s*:\s*[^,\n]*page_count/,
      /closing_barline\s*\?\s*(?:true|false)/,
    ];
    for (const pattern of derived) expect(pattern.test(source)).toBe(false);
  });

  test("MUTATION — a barline-derived label is caught", () => {
    const mutated = source.replace(
      "is_complete: row.is_complete ?? null",
      "is_complete: row.closing_barline ? true : null",
    );
    expect(mutated).not.toBe(source);
    expect(/is_complete\s*:\s*[^,\n]*closing_barline/.test(mutated)).toBe(true);
  });

  test("an unmeasured row serializes to null everywhere (the silent default)", () => {
    const piece = serializePiece({
      id: "741700db-72cf-4c6d-9b61-cf1e091621ef",
      title: "Bagatelle in A Minor (Fur Elise)",
      composer: "Ludwig van Beethoven",
      catalog: "WoO 59",
      genre: "Classical",
      difficulty: 6,
      is_public_domain: true,
      sheet_music_url: null,
      album_art_url: null,
      instrument: "piano",
      notes_url: null,
      is_complete: null,
      page_count: null,
      closing_barline: null,
      verified_at: null,
      verified_by: null,
      edition_source: null,
      licence: null,
    });
    expect(piece.is_complete).toBeNull();
    expect(piece.page_count).toBeNull();
    expect(piece.closing_barline).toBeNull();
    expect(piece.verified_at).toBeNull();
    expect(piece.verified_by).toBeNull();
    expect(piece.edition_source).toBeNull();
    expect(piece.licence).toBeNull();
  });

  test("a verified row's date reaches the API as YYYY-MM-DD", () => {
    const base = {
      id: "741700db-72cf-4c6d-9b61-cf1e091621ef",
      title: "Bagatelle in A Minor (Fur Elise)",
      composer: "Ludwig van Beethoven",
      catalog: "WoO 59",
      genre: "Classical",
      difficulty: 6,
      is_public_domain: true,
      sheet_music_url: null,
      album_art_url: null,
      instrument: "piano",
      notes_url: null,
      is_complete: true,
      page_count: 4,
      closing_barline: true,
      verified_by: "owner",
      edition_source: "IMSLP — Mutopia typeset, PD",
      licence: "PD",
    };
    expect(serializePiece({ ...base, verified_at: "2026-12-09" }).verified_at).toBe("2026-12-09");
    expect(serializePiece({ ...base, verified_at: new Date("2026-12-09T00:00:00Z") }).verified_at).toBe(
      "2026-12-09",
    );
  });
});
