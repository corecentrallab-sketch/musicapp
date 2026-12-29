/**
 * excerptTap.ts — WHAT TAPPING THE EXCERPT BADGE DOES (vc76 item 1).
 *
 * THE OWNER'S FINDING (vc75 device pass, 2026-12-26): on Für Elise's piece page
 * the `Sample · 4-bar excerpt` badge is plain text with no press handler —
 * tapping it does nothing. vc75 Check 13 moved it out of the crimson pill into
 * its own block; this module decides whether that block is a CONTROL and where
 * the tap goes.
 *
 * THE RULE. A tap may only be offered where it really opens the excerpt the
 * badge is describing. That is two facts, both checked here:
 *
 *   1. THERE IS AN EXCERPT — the resolved ABC (`services/pieceAbc.ts`
 *      `resolvePieceAbc`) is non-empty and short enough to be badged at all
 *      (`sampleBadgeLabel` returns words). When there is none the badge renders
 *      nothing and no control exists.
 *   2. THE NOTATION EDITOR CAN OPEN IT — the excerpt's own seed id
 *      (`resolvePieceAbc(...).seed.pieceId`, e.g. `fur-elise`) is one of the
 *      bundled scores the editor matches `sourcePieceId` against
 *      (`src/data/abcScores.ts` `PUBLIC_DOMAIN_ABC_SCORES`). An id the editor
 *      does not know would fall through to the editor's first bundled score —
 *      the WRONG piece — so it is never offered as a tap target; the badge
 *      stays the plain-text label it is today.
 *
 * THREE STATES, no fourth:
 *   • `open`        — tap opens `NotationEditor` on `sourcePieceId`.
 *   • `unavailable` — the badge renders but nothing can be opened for it (the
 *                     excerpt has no editor-openable id): plain text, NO press
 *                     handler, no tap claim.
 *   • `none`        — no excerpt, so no badge and no control at all.
 *
 * The badge's LIBRARY claim (`libraryState`: "… this is the whole score in the
 * free library") is deliberately NOT an input: tapping opens the EXCERPT, never
 * the full piece, so this module can never turn on the "· tap for the full
 * piece" clause (services/sampleBadge.ts).
 *
 * PURE: no react, no react-native, no fs, no network — compiled and run by
 * `tsconfig.tier1.json` and guarded by `scripts/vc76ExcerptTap.test.ts`.
 */
import { PUBLIC_DOMAIN_ABC_SCORES } from '../data/abcScores';
import { sampleBadgeLabel } from './sampleBadge';

/** What a tap on the excerpt badge can do, from what the page can prove. */
export type ExcerptTapState = 'open' | 'unavailable' | 'none';

export interface ExcerptTapPlan {
  state: ExcerptTapState;
  /** The `NotationEditor` route param when `state === 'open'`; null otherwise. */
  sourcePieceId: string | null;
}

/** The score ids the Notation Editor can actually open by `sourcePieceId`. */
export const EXCERPT_EDITOR_OPENABLE_IDS: readonly string[] = PUBLIC_DOMAIN_ABC_SCORES.map(
  (score) => score.id,
);

/**
 * Decide what tapping the excerpt badge does.
 *
 * `abc` is the resolved excerpt text (`resolvePieceAbc(...).abc`);
 * `seedPieceId` is the seed id that produced it (`resolvePieceAbc(...).seed?.pieceId`)
 * — both handed over, never guessed here. `openableIds` exists so a test can
 * prove the gate bites without depending on the bundle's current contents.
 */
export function excerptTapPlan(input: {
  abc: unknown;
  seedPieceId?: string | null;
  isSample?: boolean;
  openableIds?: readonly string[];
}): ExcerptTapPlan {
  const label = sampleBadgeLabel({ abc: input?.abc, isSample: input?.isSample });
  if (label === null) return { state: 'none', sourcePieceId: null };
  const id = typeof input?.seedPieceId === 'string' ? input.seedPieceId.trim() : '';
  const openable = input?.openableIds ?? EXCERPT_EDITOR_OPENABLE_IDS;
  if (id.length > 0 && openable.indexOf(id) >= 0) {
    return { state: 'open', sourcePieceId: id };
  }
  return { state: 'unavailable', sourcePieceId: null };
}
