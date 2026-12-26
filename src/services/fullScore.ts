/**
 * fullScore.ts — WHICH SCORE DOES THIS SURFACE SHOW, AND WHAT MAY IT SAY ABOUT IT?
 *
 * THE DEFECT THIS FILE EXISTS FOR (owner brief 2026-12-13). *Für Elise* is a
 * verified complete edition — 4 pages, bars 1–101 — hosted at
 * `/api/sheets/<piece-id>.pdf`. Three surfaces (the Library piece page, the
 * full-screen reader and the notation editor) showed the app's own 16-bar
 * bundled MELODY instead, and said nothing about it. The owner read a melody
 * excerpt as a broken full score, on more than one build.
 *
 * THE RULE, ONE PLACE:
 *   1. A piece that carries a hosted score is presented as THAT score. The ABC
 *      excerpt never stands in for it.
 *   2. A piece with no hosted score says what it actually is and how long it is
 *      — "Bundled melody excerpt — 16 bars. Not the whole piece." — with the bar
 *      count read from the score itself.
 *   3. "Full score" remains a claim only a verified-complete edition may carry.
 *      It comes from `scoreHeadline` (services/scoreCompleteness.ts), which reads
 *      an explicit human statement and nothing else. This module never loosens
 *      that gate: a hosted score we have not verified is a "Hosted score".
 *
 * PURE: no react, no react-native, no network. Guarded by
 * scripts/fullScore.test.ts.
 */
import { countAbcBars } from './transposedScore';
import { scoreHeadline } from './scoreCompleteness';

/** What a surface may present for one piece. */
export type FullScoreMode = 'hosted' | 'excerpt' | 'none';

export interface FullScorePiece {
  /** The catalog row's own id, when the surface holds one. */
  pieceId?: string | null;
  /** The hosted score we already serve (`pieces.sheet_music_url`). */
  sheetMusicUrl?: string | null;
  /** `pieces.page_count` — only ever printed, never used to infer completeness. */
  pageCount?: number | null;
  /** `pieces.is_complete` — the row's explicit human verification statement. */
  isComplete?: boolean | null;
  /** The bundled ABC melody a surface may draw when there is no hosted score. */
  abc?: string | null;
  /** The score's own words about what it covers (`abcScores.ts` `scope`). */
  scope?: string | null;
  /**
   * `pieces.instrument` — what the hosted edition is written for (VC74 P1 #2).
   * Printed ONLY when the row carries one; a null field prints nothing.
   */
  instrument?: string | null;
  /** `pieces.edition_source` — which edition this is, or null (VC74 P1 #2). */
  editionSource?: string | null;
}

/** A trimmed, single-spaced scope value, or null when there is nothing to say. */
function scopeText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  return text === '' ? null : text;
}

export interface FullScorePlan {
  mode: FullScoreMode;
  /** The hosted score's URL — non-null ONLY in `hosted` mode. */
  url: string | null;
  /** The ABC a surface may draw — non-null ONLY in `excerpt` mode. */
  abc: string | null;
  /** The excerpt's own bar count (0 when there is no ABC). */
  bars: number;
  /** The one claim the surface may print above the score. */
  headline: string;
  /** One honest sentence naming what the score is and how long it is. */
  line: string;
}

/** The headline a hosted score may carry when the edition is NOT verified. */
export const HOSTED_SCORE_HEADLINE = 'Hosted score';

/** A hosted score's URL, or null. Only an http(s) URL counts as a score. */
export function hostedScoreUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const url = value.trim();
  if (!/^https?:\/\//i.test(url)) return null;
  return url;
}

/**
 * "The complete edition — 4 pages." / "The complete edition."
 *
 * VC74 P1 #2: the scope is no longer page count alone. When the row carries an
 * instrumentation and/or an edition source, the same sentence says so —
 * "The complete edition — 4 pages, for Guitar · Mutopia 1654." A null field
 * prints NOTHING (no placeholder, no guess), so an unmeasured row reads exactly
 * as it did before.
 */
export function hostedScoreLine(
  pages: number | null | undefined,
  complete: boolean,
  scope?: { instrument?: string | null; editionSource?: string | null } | null,
): string {
  const count = typeof pages === 'number' && Number.isFinite(pages) && pages > 0 ? Math.round(pages) : null;
  const body = complete ? 'The complete edition' : 'The edition we host';
  const instrument = scopeText(scope?.instrument);
  const edition = scopeText(scope?.editionSource);
  const pagesPart = count === null ? '' : ` — ${count} ${count === 1 ? 'page' : 'pages'}`;
  const forPart = instrument === null ? '' : `, for ${instrument}`;
  const editionPart = edition === null ? '' : ` · ${edition}`;
  return `${body}${pagesPart}${forPart}${editionPart}.`;
}

/** "Bundled melody excerpt — 16 bars. Not the whole piece." */
export function excerptLine(bars: number): string {
  const count = Number.isFinite(bars) && bars > 0 ? Math.round(bars) : 0;
  const size = count === 0 ? '' : ` — ${count} ${count === 1 ? 'bar' : 'bars'}`;
  return `Bundled melody excerpt${size}. Not the whole piece.`;
}

/**
 * THE DECISION. A hosted score wins over any ABC on the surface; an ABC with no
 * hosted score is an excerpt and says so; nothing at all is its own state.
 */
export function fullScorePlan(piece: FullScorePiece | null | undefined): FullScorePlan {
  const url = hostedScoreUrl(piece?.sheetMusicUrl);
  if (url) {
    const complete = piece?.isComplete === true;
    return {
      mode: 'hosted',
      url,
      abc: null,
      bars: 0,
      // The claim comes from the verified-complete gate, never from the URL.
      headline: complete ? scoreHeadline({ is_complete: true }) : HOSTED_SCORE_HEADLINE,
      line: hostedScoreLine(piece?.pageCount, complete, {
        instrument: piece?.instrument,
        editionSource: piece?.editionSource,
      }),
    };
  }

  const abc = typeof piece?.abc === 'string' ? piece.abc : '';
  if (abc.trim().length > 0) {
    const bars = countAbcBars(abc);
    return {
      mode: 'excerpt',
      url: null,
      abc,
      bars,
      headline: scoreHeadline({ scope: piece?.scope ?? undefined }),
      line: excerptLine(bars),
    };
  }

  return {
    mode: 'none',
    url: null,
    abc: null,
    bars: 0,
    headline: 'Score',
    line: 'No hosted score for this piece.',
  };
}
