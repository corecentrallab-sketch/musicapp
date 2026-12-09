/**
 * The sheet-music CLAIM, derived from data — /library and /library/:pieceId.
 *
 * 2026-12-09 (FULL-SCORE-LABEL-FIX-PLAN.md step 1, surfaces S14/S16/S18): the
 * site told every visitor "every score is hosted by NoteSnap and free to view",
 * and told Google "500+ Free … Scores" / "Download free PDFs". Measured that
 * day: 595 catalogue rows, 63 with a hosted score. So a page for the other 532
 * promised a PDF it could not deliver, while its own body said "Score coming
 * soon" — and the false half was the half in the search index.
 *
 * The rule now: ONE predicate (`primarySheetUrl`) decides whether a piece has a
 * score of ours, and every user-facing claim about it — body copy, SEO title,
 * meta description — is derived from that predicate at render time. A typed
 * literal is how the claim drifted from the data in the first place.
 *
 * Where there is no hosted score the copy still carries the money path (the
 * official published edition), so "no dead ends" survives the honest state.
 * Copy stays genre-neutral: the catalogue is five style families, not one.
 */

/** The minimum a piece must carry for its score claim to be decidable. */
export interface SheetClaimPiece {
  title: string;
  composer: string;
  sheet_music_available: boolean;
  sheet_music_url: string | null;
}

/**
 * The one predicate. A hosted score exists only when the API says it is
 * available AND names a URL — never on the flag alone, never on the URL alone.
 */
export function primarySheetUrl(
  piece: Pick<SheetClaimPiece, "sheet_music_available" | "sheet_music_url">,
): string | null {
  return piece.sheet_music_available && piece.sheet_music_url
    ? piece.sheet_music_url
    : null;
}

/**
 * SEO/OG title for a piece page. "Free PDF" is a promise, so it appears only
 * when the page can serve one.
 */
export function pieceMetaTitle(piece: SheetClaimPiece): string {
  const composer = piece.composer.trim();
  const composerSuffix = composer === "" ? "" : ` | ${composer}`;
  return primarySheetUrl(piece)
    ? `${piece.title} Sheet Music — Free PDF${composerSuffix} | NoteSnap`
    : `${piece.title} Sheet Music${composerSuffix} | NoteSnap`;
}

/**
 * Meta description for a piece page. With a hosted score: the free PDF. Without
 * one: what the page actually offers — difficulty rating, reference melody, and
 * the official published edition from a licensed retailer.
 */
export function pieceMetaDescription(piece: SheetClaimPiece): string {
  const composer = piece.composer.trim();
  const by = composer === "" ? "" : ` by ${composer}`;
  return primarySheetUrl(piece)
    ? `Free ${piece.title} sheet music${by} — download the score as a PDF, check the difficulty rating, and practice with NoteSnap's built-in tools.`
    : `${piece.title} sheet music${by} — see the difficulty rating and hear the reference melody, then get the official published edition from a licensed retailer.`;
}

/**
 * /library intro paragraph. Says what the catalogue is and what happens where
 * we hold no score, with no count typed by hand (the catalogue grows; a typed
 * "500+" or "63" starts lying the day after it is written).
 */
export const LIBRARY_INDEX_INTRO =
  "Public-domain works for piano and guitar. Where we hold a typeset score it is free to read here; where we don't, the piece page links you to the official published edition. Search by title or composer.";

/** /library SEO + OG copy. Same rule: no score count, no promise of a PDF. */
export const LIBRARY_INDEX_META = {
  title: "Sheet Music Library — Public-Domain Works for Piano and Guitar | NoteSnap",
  description:
    "Browse NoteSnap's sheet music library: public-domain works for piano and guitar, with typeset scores where we hold them and the official published edition wherever we don't. Search by title or composer and open any piece to practise.",
  ogTitle:
    "Sheet Music Library — Public-Domain Works for Piano and Guitar | NoteSnap",
  ogDescription:
    "Public-domain works for piano and guitar — typeset scores where we hold them, the official published edition wherever we don't.",
} as const;
