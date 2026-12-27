/**
 * scoreReaderPdf.ts — THE FULL-SCREEN READER'S EXPORT DECISION (vc75 Check 3).
 *
 * THE DEFECT (owner device pass vc74, 2026-12-26). The full-screen score reader
 * (`components/ScoreViewer`, opened from Home's Today's Piece card and from the
 * piece page's "Open full score" pill) had NO share/export control at all — the
 * hosted 4-page edition could be exported from the piece page and the notation
 * editor, and nowhere from the reader the user was actually reading it in.
 *
 * THE RULE THIS KEEPS (VC73 contract §3, lead-locked):
 *   • the export is the ONE export decision — `scoreExportPlan` in
 *     services/scorePdf.ts — never a condition typed here;
 *   • a hosted file is handed over ONLY for an edition the catalogue row says is
 *     verified complete, and only when the row's hosted URL is the file the
 *     reader is actually showing;
 *   • the file name / share URI is keyed by the edition tuple
 *     `(pieceId, editionKind, scoreRevision)` (services/scoreEdition.ts).
 *
 * AND THE STALE / FRAGMENT GUARDS the brief asks for:
 *   • STALE  — the reader is still loading, or failed to load, or the catalogue
 *              row's hosted URL is a different sheet from the one on screen
 *              (the catalogue moved on while the reader was open) → refuse and
 *              say why; nothing is downloaded or shared.
 *   • FRAGMENT — the row is not a verified-complete edition (an excerpt, or an
 *              unmeasured row): the reader holds no ABC to fall back to, so
 *              there is nothing honest to hand over → refuse and say why. A
 *              fragment can never travel as the edition this reader claims.
 *
 * PURE: no react, no react-native, no fs, no network. Compiled by
 * tsconfig.tier1.json and guarded by scripts/vc75ReaderPdf.test.ts.
 */
import { scoreExportPlan } from './scorePdf';
import type { ScoreEditionRef } from './scoreEdition';

/** Said when the reader has not finished loading its page (nothing to export). */
export const SCORE_PDF_READER_NOT_READY_MESSAGE =
  'The score has not finished loading, so there is nothing to share yet. Please try again.';
/** Said when the catalogue could not confirm the hosted edition for this piece. */
export const SCORE_PDF_READER_UNCONFIRMED_MESSAGE =
  "We could not confirm this piece's hosted edition with the catalogue, so nothing was shared. Please try again.";
/** Said when the reader is showing a different file than the catalogue's edition. */
export const SCORE_PDF_READER_STALE_MESSAGE =
  'The score on screen is not the edition the catalogue hosts, so nothing was shared. Reopen the score and try again.';
/** Said when the edition is not verified complete (a fragment / unmeasured row). */
export const SCORE_PDF_READER_NOT_VERIFIED_MESSAGE =
  'This hosted score has not been verified as the complete edition, so nothing was shared from the reader.';

/** The catalogue row's hosted edition, as the reader resolved it. */
export interface ReaderHostedEditionFacts {
  /** The row's own `sheet_music_url`. */
  url: string;
  /** `pieces.page_count` (null when unmeasured). */
  pageCount: number | null;
  /** `pieces.is_complete === true` — a human's statement, never inferred. */
  isComplete: boolean;
  /** The edition tuple `(pieceId, editionKind, scoreRevision)`. */
  edition: ScoreEditionRef;
}

export interface ReaderExportFacts {
  /** The URL the reader is displaying right now. */
  url: string | null | undefined;
  /** The reader's own page-load state. */
  loading: boolean;
  /** …and whether that load failed. */
  error: boolean;
  /** The catalogue row resolved for this reader's piece, or null when none did. */
  hosted: ReaderHostedEditionFacts | null;
}

export type ReaderExportDecision =
  | {
      action: 'share';
      /** The hosted URL that will be downloaded and proved before the share. */
      url: string;
      /** The edition tuple the file name and share URI are keyed by. */
      edition: ScoreEditionRef;
      /** The row's own page count (the file's pages must equal it). */
      pageCount: number | null;
    }
  | { action: 'refuse'; message: string };

/**
 * THE SHEET A URL POINTS AT — its path, host-independent.
 *
 * The catalogue row and the reader can name the same hosted sheet through
 * different hosts (notesnap.app / site-notesnap.vercel.app), so the comparison
 * is the PATH: `/api/sheets/<piece-id>.pdf`. Anything that is not an http(s)
 * URL has no sheet path at all.
 */
export function hostedSheetPath(url: unknown): string {
  const text = typeof url === 'string' ? url.trim() : '';
  if (!/^https?:\/\//i.test(text)) return '';
  const match = /^https?:\/\/[^/?#]+(\/[^?#]*)?/i.exec(text);
  const path = match && match[1] ? match[1] : '/';
  return path;
}

/** Is this URL an http(s) URL at all? */
function isHttpUrl(url: unknown): boolean {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

/**
 * MAY THE READER HAND THIS SCORE TO THE SHARE SHEET, AND AS WHAT?
 *
 * Every refusal carries the sentence the reader speaks; the share branch carries
 * the hosted URL, the edition tuple and the row's page count — everything
 * `shareScorePdf` needs, and nothing typed by hand.
 */
export function readerExportDecision(facts: ReaderExportFacts): ReaderExportDecision {
  if (facts.loading || facts.error) {
    return { action: 'refuse', message: SCORE_PDF_READER_NOT_READY_MESSAGE };
  }
  const shown = typeof facts.url === 'string' ? facts.url.trim() : '';
  if (!isHttpUrl(shown)) {
    return { action: 'refuse', message: SCORE_PDF_READER_UNCONFIRMED_MESSAGE };
  }
  const hosted = facts.hosted;
  if (!hosted || !isHttpUrl(hosted.url)) {
    return { action: 'refuse', message: SCORE_PDF_READER_UNCONFIRMED_MESSAGE };
  }
  // STALE: the reader is showing a different sheet than the catalogue's edition.
  if (hostedSheetPath(hosted.url) !== hostedSheetPath(shown)) {
    return { action: 'refuse', message: SCORE_PDF_READER_STALE_MESSAGE };
  }
  // THE ONE EXPORT DECISION. A verified-complete hosted edition exports the
  // hosted file; anything else is refused here (the reader has no ABC to offer).
  const plan = scoreExportPlan({ is_complete: hosted.isComplete === true }, hosted.url);
  if (plan.target !== 'hosted' || !plan.url) {
    return {
      action: 'refuse',
      message: plan.notice ?? SCORE_PDF_READER_NOT_VERIFIED_MESSAGE,
    };
  }
  return {
    action: 'share',
    url: plan.url,
    edition: hosted.edition,
    pageCount: hosted.pageCount,
  };
}
