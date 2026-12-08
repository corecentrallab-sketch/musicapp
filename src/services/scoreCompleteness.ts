/**
 * scoreCompleteness.ts — MAY THIS SCORE BE CALLED THE WHOLE PIECE? (vc69 B/C, S1+S8)
 *
 * WHY IT EXISTS. The owner's vc68 screenshots caught the app contradicting itself
 * on one page: the Anvil Chorus reader printed "Bars 1–3 of 3" and the badge
 * "Sample · 3-bar excerpt — not the whole piece", and then, under the same score,
 * "The whole piece, every bar — scroll to the end." — plus a "Full score" header
 * over those three bars. Two hard-coded captions were making a claim about the
 * work that the score's own data denies.
 *
 * THE RULE. A whole-work claim ("the whole piece", "full score") is DERIVED from
 * the score itself — its own bar count against the app's one excerpt limit
 * (`SAMPLE_EXCERPT_MAX_BARS`, the same number the badge and the length line use).
 * Nothing else may decide it, and no surface may pass the words in:
 *
 *   • `excerpt`   the score is short enough to be a sample → the words say so.
 *   • `complete`  the score holds more bars than the excerpt limit → it is the
 *                 score's own data that permits "the whole piece".
 *   • `unknown`   no readable music → no claim at all (null / neutral wording),
 *                 because a score with no bars proves nothing.
 *
 * So the caption, the header and the badge cannot disagree: they read the same
 * bar count out of the same score. A score whose bars the app cannot read is
 * never called complete.
 *
 * PURE: no react, no react-native, no fs, no network. Compiled and run by
 * `tsconfig.tier1.json` and guarded by `scripts/scoreHonesty.test.ts`.
 */
import { SAMPLE_EXCERPT_MAX_BARS, countAbcBars } from './transposedScore';

/** What a score's own data proves about its completeness. */
export type ScoreCompleteness = 'complete' | 'excerpt' | 'unknown';

/**
 * The state, from the score's own bar count. Never from a title, a flag the
 * caller passes in, or a piece of catalogue metadata.
 */
export function scoreCompleteness(abc: unknown): ScoreCompleteness {
  const bars = countAbcBars(abc);
  if (bars <= 0) return 'unknown';
  return bars <= SAMPLE_EXCERPT_MAX_BARS ? 'excerpt' : 'complete';
}

/** The reader's headline for a score that really is the whole work. */
export const SCORE_HEADLINE_COMPLETE = 'Full score';
/** The headline for a score its own bar count calls an excerpt (S8). */
export const SCORE_HEADLINE_EXCERPT = 'Score excerpt';
/** The headline when the score holds nothing readable — no claim either way. */
export const SCORE_HEADLINE_UNKNOWN = 'Score';

/** The reader's promise, for a complete score (the owner's own words). */
export const WHOLE_WORK_NOTE_COMPLETE = 'The whole piece, every bar — scroll to the end.';
/** The same line for an excerpt: it says what the reader is looking at. */
export const WHOLE_WORK_NOTE_EXCERPT =
  'A short excerpt — not the whole piece. Scroll to the end.';

/**
 * THE HEADLINE, DERIVED. "Full score" only where the score's own bars allow it;
 * otherwise the surface says what it is showing.
 */
export function scoreHeadline(abc: unknown): string {
  switch (scoreCompleteness(abc)) {
    case 'complete':
      return SCORE_HEADLINE_COMPLETE;
    case 'excerpt':
      return SCORE_HEADLINE_EXCERPT;
    default:
      return SCORE_HEADLINE_UNKNOWN;
  }
}

/**
 * THE LINE UNDER THE SCORE, DERIVED. Null when there is nothing to measure: a
 * surface prints no claim rather than an unearned one.
 */
export function wholeWorkNote(abc: unknown): string | null {
  switch (scoreCompleteness(abc)) {
    case 'complete':
      return WHOLE_WORK_NOTE_COMPLETE;
    case 'excerpt':
      return WHOLE_WORK_NOTE_EXCERPT;
    default:
      return null;
  }
}
