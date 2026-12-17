/**
 * piecePrimaryAction.ts — THE ONE PRIMARY PILL ON A PIECE PAGE, IN WORDS.
 *
 * OWNER BRIEF (VC73 P1, 2026-12-15): "One primary pill: 'Open full score' when
 * the state is `complete` (per VC73-SCORECOMPLETENESS-CONTRACT.md); otherwise
 * the honest reader action."
 *
 * The label is DERIVED from the same plan the page renders (services/fullScore.ts),
 * which in turn takes its completeness from `scoreCompleteness.ts` — the one gate
 * that may permit the words "Full score". So a button can never claim more than
 * the score behind it, and there is no second copy of the wording to drift.
 *
 * THREE STATES, THREE LABELS, AND ONE SILENCE:
 *   complete + hosted  → "Open full score"      (the verified-complete edition)
 *   hosted, unverified → "Open hosted score"    (a real score, no completeness claim)
 *   excerpt            → "Open melody excerpt"  (the bundled melody, named as such)
 *   none               → null — NO pill at all. A page that holds no score has the
 *                        partner-store CTA (services/partnerStore.ts) as its
 *                        action, and a primary pill that opened nothing would be
 *                        a dead control.
 *
 * PURE: no react, no react-native, no network. Guarded by
 * scripts/vc73PieceActions.test.ts.
 */
import { SCORE_HEADLINE_COMPLETE } from './scoreCompleteness';
import type { FullScorePlan } from './fullScore';

/** What the page's one primary pill says, and what tapping it opens. */
export interface PiecePrimaryAction {
  label: string;
  /** 'hosted' opens the hosted edition; 'excerpt' opens the bundled melody. */
  opens: 'hosted' | 'excerpt';
}

/** The complete edition's label — the only place "full score" is a button. */
export const OPEN_FULL_SCORE_CTA = 'Open full score';
/** A hosted score nobody has verified as the complete work. */
export const OPEN_HOSTED_SCORE_CTA = 'Open hosted score';
/** The bundled melody, named for what it is. */
export const OPEN_EXCERPT_CTA = 'Open melody excerpt';

/** THE DECISION. Null where the page holds nothing to open. */
export function piecePrimaryAction(
  plan: FullScorePlan | null | undefined,
): PiecePrimaryAction | null {
  if (!plan) return null;
  if (plan.mode === 'hosted') {
    return {
      label: plan.headline === SCORE_HEADLINE_COMPLETE ? OPEN_FULL_SCORE_CTA : OPEN_HOSTED_SCORE_CTA,
      opens: 'hosted',
    };
  }
  if (plan.mode === 'excerpt') {
    return { label: OPEN_EXCERPT_CTA, opens: 'excerpt' };
  }
  return null;
}
