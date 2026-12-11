-- Migration: persisted score completeness (slice 5a, owner rule 2026-12-11)
--
-- OWNER RULE (FULLSCORE-RULE.md, ratified 2026-12-11):
--   "Full score" may be displayed only on an edition verified complete — page
--   count, closing barline, and human review. Never from bar metadata, and never
--   from a single double-barline. Serve no sheet music rather than a fragment.
--
-- Before this migration `pieces` had NO completeness column at all, so the app's
-- fail-closed gate (`isVerifiedComplete()`, shipped in slice 1) could never say
-- yes: every hosted score was silent. That was correct, but permanently so. This
-- migration makes the yes POSSIBLE; it does not grant it.
--
-- THREE STATES, and the default is the silent one:
--   is_complete IS NULL   → unmeasured. Nothing may be claimed. (every row today)
--   is_complete = true    → a human read this edition end to end and it is the work.
--   is_complete = false   → measured, and it is NOT the whole work.
--
-- The check constraint below is the point of the slice: a row cannot claim to be
-- complete unless a page count, a closing barline and a named human with a date
-- are all present. A convention would drift; this cannot. It fires on INSERT and
-- on UPDATE, so no code path — API, script or psql — can write the claim alone.
--
-- The closing barline is ONE SIGNAL, never sufficient: it is required alongside
-- the human verification, never in place of it. The 14 rows the old
-- double-barline heuristic called "complete" are NOT promoted here — the signal
-- fails in both directions, so they stay null until someone reads them.

ALTER TABLE pieces
    ADD COLUMN IF NOT EXISTS is_complete    BOOLEAN DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS page_count     INTEGER DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS closing_barline BOOLEAN DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS verified_at    DATE DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS verified_by    TEXT DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS edition_source TEXT DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS licence        TEXT DEFAULT NULL;

COMMENT ON COLUMN pieces.is_complete IS
    'NULL = unmeasured (the default, and every row today). TRUE = a human verified this edition is the complete work. FALSE = measured and not the complete work. The only input to the app''s "Full score" claim.';
COMMENT ON COLUMN pieces.page_count IS
    'Pages in the hosted PDF, counted by the human who read it. NULL = unmeasured.';
COMMENT ON COLUMN pieces.closing_barline IS
    'TRUE where the last page ends on a closing barline. One signal, NEVER sufficient on its own — the check constraint requires it together with the human verification.';
COMMENT ON COLUMN pieces.verified_at IS
    'The date a human last read this edition end to end. NULL = never read.';
COMMENT ON COLUMN pieces.verified_by IS
    'Who read it. NULL = never read.';
COMMENT ON COLUMN pieces.edition_source IS
    'Where the edition came from, e.g. "IMSLP — Mutopia typeset, PD". NULL = unrecorded.';
COMMENT ON COLUMN pieces.licence IS
    'PD or CC-BY (credit owed). CC-BY-SA is out everywhere. NULL = unrecorded, which is not a licence.';

-- THE INVARIANT, in the database rather than in a convention: no row may say
-- "complete" without a page count, a closing barline, a date and a named reader.
-- `IS NOT TRUE` (not `= false`) so NULL — unmeasured — passes: silence is legal,
-- an unsupported claim is not.
ALTER TABLE pieces DROP CONSTRAINT IF EXISTS pieces_complete_requires_verification;
ALTER TABLE pieces
    ADD CONSTRAINT pieces_complete_requires_verification CHECK (
        is_complete IS NOT TRUE
        OR (
            page_count IS NOT NULL
            AND closing_barline IS TRUE
            AND verified_at IS NOT NULL
            AND verified_by IS NOT NULL
        )
    );
