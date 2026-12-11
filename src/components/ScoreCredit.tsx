/**
 * The credit line for a hosted score whose licence requires attribution
 * (slice 5b, 2026-12-11). Renders nothing when no credit is owed, so it is safe
 * to place unconditionally next to the score action.
 *
 * The copy is DERIVED from the row (`edition_source` + `licence`) by
 * `scoreCreditLine` — never typed into the page — so the line cannot drift from
 * the data beside it, and a score hosted without a recorded licence shows
 * nothing rather than an invented credit.
 */
import { scoreCreditLine, type CreditPieceLike } from "~/services/score-credit";

export default function ScoreCredit({ piece }: { piece: CreditPieceLike }) {
  const line = scoreCreditLine(piece);
  if (line === null) return null;
  return (
    <p
      className="mt-3 max-w-prose text-xs leading-relaxed text-stone-500"
      data-testid="score-credit"
    >
      {line}
    </p>
  );
}
