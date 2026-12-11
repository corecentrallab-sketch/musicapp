/**
 * scoreCompleteness.ts — MAY THIS SCORE BE CALLED THE WHOLE PIECE?
 *
 * OWNER ARCHITECTURAL RULE (ratified 2026-12-11, slice 1):
 *
 *   "Full score" may be displayed only on an edition verified complete — page
 *   count, closing barline, and human review. It may never be inferred from bar
 *   metadata or a single double-barline signal. Where a genuine complete edition
 *   is not sourced, serve no sheet music at all — never a fragment.
 *
 * WHY THIS FILE CHANGED. It used to DERIVE completeness from the score's own bar
 * count (`countAbcBars` against `SAMPLE_EXCERPT_MAX_BARS`). That made a long
 * transcription read as "Full score" — a claim about the WORK, made from a
 * measurement of the TRANSCRIPTION. Bars are not proof: a 24-bar transcription
 * of an opening theme is still an opening theme, and a 4-bar file can be a whole
 * tune. The owner's rule outlaws exactly that inference.
 *
 * ONE GATE, ONE PLACE. `isVerifiedComplete(score)` is the only thing in the app
 * that may permit the words "Full score" or "the whole piece, every bar". It
 * reads an EXPLICIT statement — `verifiedComplete === true` — and nothing else:
 * no bar count, no excerpt limit, no `countAbcBars`, no double barline.
 *
 * IT FAILS CLOSED, TWICE OVER.
 *   1. No flag → not complete. Nothing in the catalogue carries the flag today,
 *      so nothing in the app may print the claim.
 *   2. Flag present but the score's own `scope` says it is a theme, an opening,
 *      a chorus or a sample → not complete either. The catalogue's own words
 *      outrank a flag.
 *
 * THE THREE STATES, NONE OF THEM DERIVED FROM BARS:
 *   • `complete`    verified complete (and its scope does not deny it).
 *   • `excerpt`     the score's own scope says it is part of the work.
 *   • `unverified`  anything else: no claim either way, so the surface says
 *                   something neutral rather than something unearned.
 *
 * Every surface asks this module and holds no copy of the words:
 * `scoreHeadline` / `wholeWorkNote` here, `scorePdfHint` in services/scorePdf.ts,
 * and the reader's default window title (services/v39ReaderContract.ts).
 * Guarded by `scripts/scoreHonesty.test.ts`.
 *
 * PURE: no react, no react-native, no fs, no network. Compiled and run by
 * `tsconfig.tier1.json`.
 */

/** What the score's own record proves about its completeness. */
export type ScoreCompleteness = 'complete' | 'excerpt' | 'unverified';

/**
 * The record a caller hands in. A surface that only has the ABC hands in the
 * string — which carries no verification statement, so it earns no claim.
 */
export interface ScoreEdition {
  /** The ABC the surface is showing, when the caller passes the whole record. */
  abc?: unknown;
  /**
   * TRUE only where a human verified THIS edition is the complete work: page
   * count, closing signal, review. Absent or false = not verified.
   *
   * This is the in-app record field slice 1 shipped. The catalogue row's own
   * field is `is_complete` (below) — both are explicit statements, and the gate
   * accepts either, because an edition may reach a surface from the bundled
   * catalogue (this name) or from `/api/pieces` (the row's name).
   */
  verifiedComplete?: boolean;
  /**
   * THE ROW FIELD (slice 5a, 2026-12-11): `pieces.is_complete` as `/api/pieces`
   * serves it. TRUE only where the database holds a page count, a verification
   * date and a named reader for this edition — the CHECK constraint
   * `pieces_complete_requires_verification` refuses the claim without them, so a
   * TRUE here is a human's statement, not an inference. NULL (unmeasured) and
   * FALSE both mean "no claim".
   */
  is_complete?: boolean;
  /** What the score is, in the catalogue's own words (`abcScores.ts` `scope`). */
  scope?: string;
}

/**
 * The scope words that declare a score is PART of a work. They outrank any
 * verification flag: an edition labelled "the opening theme" is not the work,
 * however carefully it was verified.
 */
const PARTIAL_SCOPE = /(theme|opening|chorus|excerpt|sample|not the complete|part of|first (?:bars|page))/i;

/** Does this score's own scope say it is part of a work? */
export function scopeDeclaresPartial(scope: unknown): boolean {
  return typeof scope === 'string' && PARTIAL_SCOPE.test(scope);
}

/** The scope string a caller handed in, if any. */
function scopeOf(score: unknown): string | undefined {
  if (!score || typeof score !== 'object' || Array.isArray(score)) return undefined;
  const scope = (score as ScoreEdition).scope;
  return typeof scope === 'string' ? scope : undefined;
}

/**
 * THE GATE. True ONLY where the score carries an explicit verified-complete
 * statement — the row's `is_complete` or the record's `verifiedComplete` — AND
 * its own scope does not declare it part of a work.
 *
 * Every other input — a bare ABC string, null, `{}`, `is_complete: null` (the
 * state of every row today), an explicit false, a truthy non-boolean, an edition
 * whose scope says "the opening theme" — is false. There is no other way to make
 * this function say true. In particular the closing signal alone, a page count
 * and a bar count are NOT inputs here: the database only sets `is_complete` after
 * a human read the edition, so this gate reads the human's statement and never
 * re-derives it.
 */
export function isVerifiedComplete(score: unknown): boolean {
  if (!score || typeof score !== 'object' || Array.isArray(score)) return false;
  const edition = score as ScoreEdition;
  if (edition.verifiedComplete !== true && edition.is_complete !== true) return false;
  return !scopeDeclaresPartial(edition.scope);
}

/** THE STATE. Verified, or the scope's own word for it, or nothing claimed. */
export function scoreCompleteness(score: unknown): ScoreCompleteness {
  if (isVerifiedComplete(score)) return 'complete';
  return scopeDeclaresPartial(scopeOf(score)) ? 'excerpt' : 'unverified';
}

// ─── The words the surfaces render ──────────────────────────────
//
// The complete-only wording is kept (the app must be able to say the true thing
// once a verified edition exists) but NO surface may render it directly: each
// one calls the derivation below with the score it is showing.

/** The reader's headline — printed ONLY for a verified-complete edition. */
export const SCORE_HEADLINE_COMPLETE = 'Full score';
/** The headline for a score whose own scope says it is part of a work. */
export const SCORE_HEADLINE_EXCERPT = 'Score excerpt';
/** The headline when nothing is verified: it claims nothing at all. */
export const SCORE_HEADLINE_UNVERIFIED = 'Score';

/** The reader's promise — printed ONLY for a verified-complete edition. */
export const WHOLE_WORK_NOTE_COMPLETE = 'The whole piece, every bar — scroll to the end.';
/** The same line for a score its own scope calls part of a work: a denial. */
export const WHOLE_WORK_NOTE_EXCERPT =
  'A short excerpt — not the whole piece. Scroll to the end.';

/** THE HEADLINE, DERIVED. "Full score" only through `isVerifiedComplete`. */
export function scoreHeadline(score: unknown): string {
  switch (scoreCompleteness(score)) {
    case 'complete':
      return SCORE_HEADLINE_COMPLETE;
    case 'excerpt':
      return SCORE_HEADLINE_EXCERPT;
    default:
      return SCORE_HEADLINE_UNVERIFIED;
  }
}

/**
 * THE LINE UNDER THE SCORE, DERIVED. Null where nothing is verified and nothing
 * is declared: a surface prints no claim rather than an unearned one.
 */
export function wholeWorkNote(score: unknown): string | null {
  switch (scoreCompleteness(score)) {
    case 'complete':
      return WHOLE_WORK_NOTE_COMPLETE;
    case 'excerpt':
      return WHOLE_WORK_NOTE_EXCERPT;
    default:
      return null;
  }
}
