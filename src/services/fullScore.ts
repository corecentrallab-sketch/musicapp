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
  /**
   * `pieces.licence` — the hosted edition's licence as the row serves it
   * ("CC BY 3.0", "Public Domain"). A CC BY edition must carry its attribution
   * wherever we distribute the score, so this is what earns the credit line
   * (`hostedScoreCredit`). Null/absent prints nothing.
   */
  licence?: string | null;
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
  /**
   * THE ONE SENTENCE A SURFACE PRINTS: headline + scope line, with a leading
   * clause the headline already states never repeated (`scoreScopeSentence`).
   * "Full score — 4 pages · IMSLP #249954 — …", never
   * "Full score — The complete edition — 4 pages · …".
   */
  sentence: string;
  /**
   * THE CC BY ATTRIBUTION (vc74 CC-BY credit line): non-null ONLY for a hosted
   * score whose licence requires attribution — the licence name plus the row's
   * own `edition_source`. Null for every other state, so nothing else changes.
   */
  credit: string | null;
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
 * THE HOSTED LINE'S LEADING CLAUSE — the half that restates the headline.
 *
 * `hostedScoreLine` opens with "The complete edition" / "The edition we host"
 * because it is also read on its own; printed after the headline it doubles
 * ("Full score — The complete edition — 4 pages."). `scoreScopeSentence` drops
 * exactly these two clauses and nothing else.
 */
const HOSTED_SCOPE_BODIES = ['The complete edition', 'The edition we host'] as const;

/**
 * THE SCOPE SENTENCE, DEDUPED (vc74 CC-BY / scope copy).
 *
 * The piece page and the notation editor print the headline and the scope line
 * as ONE sentence. Before this, a verified complete edition read
 *
 *   "Full score — The complete edition — 4 pages · IMSLP #249954 — typeset …"
 *
 * — the completeness claim twice and three dashes in a row. Now the leading
 * clause is dropped when it is one the headline already made:
 *
 *   "Full score — 4 pages · IMSLP #249954 — typeset …"
 *   "Full score."                                (complete, no pages measured)
 *   "Hosted score — 4 pages."                    (unverified)
 *
 * Any other line (an excerpt's "Bundled melody excerpt — 16 bars. …") is
 * joined unchanged. Pure.
 */
export function scoreScopeSentence(headline: string, line: string): string {
  const head = scopeText(headline) ?? '';
  const body = scopeText(line) ?? '';
  if (head === '') return body;
  if (body === '') return head;
  let rest = body;
  for (const clause of HOSTED_SCOPE_BODIES) {
    if (body === `${clause}.`) {
      rest = '';
      break;
    }
    if (body.startsWith(`${clause} — `)) {
      rest = body.slice(clause.length + 3);
      break;
    }
  }
  return rest === '' ? `${head}.` : `${head} — ${rest}`;
}

/**
 * THE CC BY LICENCE NAME, from the row's own licence value — or null.
 *
 * Only a plain Creative Commons Attribution licence earns a credit line: the
 * `CC BY <version>` form ("CC BY 3.0", "CC BY 4.0"). Share-alike, non-commercial
 * and no-derivatives variants do NOT match (CC-BY-SA is out of NoteSnap
 * everywhere), and neither does "Public Domain" or any unmeasured value — so the
 * credit line fails closed on everything but an attribution licence.
 */
export function ccByLicenceName(licence: unknown): string | null {
  const text = scopeText(licence);
  if (text === null) return null;
  const match = /^cc[\s-]*by[\s-]+(\d+(?:\.\d+)?)$/i.exec(text);
  if (!match) return null;
  return `Creative Commons Attribution ${match[1]}`;
}

/**
 * THE CREDIT LINE for a hosted score whose licence requires attribution.
 *
 * CC BY requires attribution to accompany distribution, and the hosted PDFs
 * carry no licence text of their own — so the app prints it beside the score:
 * the licence as the row serves it, its full name, and the row's own
 * `edition_source` (who to credit).
 *
 *   "Credit: CC BY 3.0 (Creative Commons Attribution 3.0) · IMSLP #249954 — typeset …"
 *
 * Called with `alreadyPrinted` (the scope sentence the surface shows beside the
 * credit) it drops the edition source when that sentence already names it, so
 * the typeset string is never printed twice (vc75 Check 13):
 *
 *   "Credit: CC BY 3.0 (Creative Commons Attribution 3.0)"
 *
 * Returns null for any licence that is not CC BY (a Public Domain row prints
 * nothing) and for a null/blank licence. Pure.
 */
export function hostedScoreCredit(
  licence: unknown,
  editionSource: unknown,
  alreadyPrinted?: string | null,
): string | null {
  const name = ccByLicenceName(licence);
  if (name === null) return null;
  const served = scopeText(licence) ?? name;
  const source = scopeText(editionSource);
  const licencePart = `${served} (${name})`;
  // vc75 Check 13: the edition source is already IN the scope sentence printed
  // beside the score ("Full score — 4 pages · IMSLP #249954 — typeset …"), so
  // the credit line must not print that same typeset string a second time.
  // `alreadyPrinted` is the sentence the surface shows with the credit; when it
  // already names the edition source, the credit carries the licence alone.
  const printed = scopeText(alreadyPrinted);
  const sourceAlreadyPrinted =
    source !== null && printed !== null && printed.indexOf(source) >= 0;
  return source === null || sourceAlreadyPrinted
    ? `Credit: ${licencePart}`
    : `Credit: ${licencePart} · ${source}`;
}

/**
 * THE DECISION. A hosted score wins over any ABC on the surface; an ABC with no
 * hosted score is an excerpt and says so; nothing at all is its own state.
 */
export function fullScorePlan(piece: FullScorePiece | null | undefined): FullScorePlan {
  const url = hostedScoreUrl(piece?.sheetMusicUrl);
  if (url) {
    const complete = piece?.isComplete === true;
    // The claim comes from the verified-complete gate, never from the URL.
    const headline = complete ? scoreHeadline({ is_complete: true }) : HOSTED_SCORE_HEADLINE;
    const line = hostedScoreLine(piece?.pageCount, complete, {
      instrument: piece?.instrument,
      editionSource: piece?.editionSource,
    });
    const sentence = scoreScopeSentence(headline, line);
    return {
      mode: 'hosted',
      url,
      abc: null,
      bars: 0,
      headline,
      line,
      sentence,
      // CC BY attribution accompanies the hosted score; every other licence
      // prints no credit line at all. The sentence beside it already names the
      // edition source, so the credit never repeats that string (vc75 Check 13).
      credit: hostedScoreCredit(piece?.licence, piece?.editionSource, sentence),
    };
  }

  const abc = typeof piece?.abc === 'string' ? piece.abc : '';
  if (abc.trim().length > 0) {
    const bars = countAbcBars(abc);
    const headline = scoreHeadline({ scope: piece?.scope ?? undefined });
    const line = excerptLine(bars);
    return {
      mode: 'excerpt',
      url: null,
      abc,
      bars,
      headline,
      line,
      sentence: scoreScopeSentence(headline, line),
      credit: null,
    };
  }

  const headline = 'Score';
  const line = 'No hosted score for this piece.';
  return {
    mode: 'none',
    url: null,
    abc: null,
    bars: 0,
    headline,
    line,
    sentence: scoreScopeSentence(headline, line),
    credit: null,
  };
}
