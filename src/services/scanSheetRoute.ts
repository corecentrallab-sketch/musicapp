/**
 * scanSheetRoute.ts — THE MONEY LADDER UNDER A PHOTOGRAPHED SCORE (C5).
 *
 * THE OWNER'S FINDING (11-27, his words): after a photo of sheet music is
 * captured, the scanner gives no reliable money path to find a score for that
 * image. The resolve page could read the printed words and it could hand them to
 * the app's own search — but that search is a DOOR, not a route: the user lands
 * on a results screen with no piece in it, no retailer named, and nothing that
 * says "here is how to get this sheet music". That is a dead end by this team's
 * own release-gate standard.
 *
 * SO THE PHOTO GETS AN ORDERED LADDER, in this exact order, from the OCR title
 * candidates the read already produced:
 *
 *   1. catalogue — our own 595-row public-domain catalogue, searched with the
 *      photo's own words. It is FREE, it is in the app, and it is always first:
 *      a piece we hold is the best outcome and it must never be behind a
 *      retailer tap.
 *   2. vsm — Virtual Sheet Music's own search for the same words, with our
 *      affiliate id (`?q=<title>&af=notesnap`). R4-2: VSM was named as the
 *      secondary retailer and wired nowhere; this is the surface that uses it.
 *   3. smd — Sheet Music Direct's search (affiliate 67650, the paying primary),
 *      through the ONE existing builder in services/searchExternal.ts so the
 *      `tid`/`affiliateId` tail can never be lost here.
 *
 * THE NO-DEAD-END RULE, stated as code: for ANY non-empty set of words the
 * ladder has all three steps and both retailer URLs — never one, never a
 * catalogue-only answer, and never a step that is a label with nothing behind
 * it. Empty words (a debris read, a page of printed music, a fresh field) make
 * the ladder invisible, because there is nothing to search for; the resolve page
 * still carries its editable field and its retake, which is where the words come
 * from.
 *
 * WE HOST NOTHING AND WE INVENT NOTHING. The words searched are the ones the
 * read produced and the user can correct — the same string the resolve page's
 * own search CTA prints in bold. No recording/ISRC code is ever appended (the
 * owner's 09-22 "No Results" bug), and the app writes no retailer URL of its own.
 *
 * Pure by design — no react / react-native / expo / fs imports — so the tier1
 * gate compiles and runs it under plain Node.
 */
import {
  normalizeSearchQuery,
  sheetMusicDirectSearchUrl,
  vsmSearchUrl,
} from './searchExternal';

/** The three rungs, in the order they are offered. */
export type ScanSheetStepKind = 'catalogue' | 'vsm' | 'smd';

/** One rung of the ladder. */
export interface ScanSheetStep {
  kind: ScanSheetStepKind;
  /** 1-based position — the ladder is ORDERED, never a pile of cards. */
  order: number;
  /** The control's own words. */
  label: string;
  /** What the tap will do, in one honest line. */
  hint: string;
  /** The retailer URL. Absent on the catalogue rung, which stays in the app. */
  url?: string;
}

/** What the resolve page renders (or does not) for this photo's words. */
export interface ScanSheetRoute {
  /** True when there is something to search — the ladder must render then. */
  visible: boolean;
  /** The normalised words every rung searches (the user's, echoed back). */
  query: string;
  /** catalogue → vsm → smd. All three whenever `visible`. */
  steps: ScanSheetStep[];
  vsmUrl?: string;
  smdUrl?: string;
}

/** Heading over the ladder. */
export const SCAN_SHEET_LADDER_TITLE = 'Find this score';
/** The line under the heading: why three doors and not one. */
export const SCAN_SHEET_LADDER_NOTE =
  'Start with the free public-domain scores we hold. If this piece is not one of them, the licensed retailers search for the same words.';

export const SCAN_SHEET_CATALOGUE_LABEL = 'Search our free library';
export const SCAN_SHEET_CATALOGUE_HINT =
  'Public-domain scores inside NoteSnap — free, and yours to keep.';
export const SCAN_SHEET_VSM_LABEL = 'Search Virtual Sheet Music';
export const SCAN_SHEET_VSM_HINT = 'Official editions from a licensed retailer.';
export const SCAN_SHEET_SMD_LABEL = 'Search Sheet Music Direct';
export const SCAN_SHEET_SMD_HINT = 'Official editions from a licensed retailer.';

/**
 * THE DECISION — one pure function, so the page cannot render a partial ladder.
 *
 * `rawQuery` is whatever the read produced (or the user corrected): the same
 * string the page's own search CTA submits, so the ladder and the CTA can never
 * search different words.
 */
export function scanSheetRoute(rawQuery: unknown): ScanSheetRoute {
  const query = normalizeSearchQuery(rawQuery);
  const vsmUrl = vsmSearchUrl(query);
  const smdUrl = sheetMusicDirectSearchUrl(query);
  // Both retailer links exist exactly when the words do; a rung whose URL failed
  // to build is dropped rather than rendered dead, and `visible` then stays
  // false so the page never shows a ladder with a hole in it.
  const steps: ScanSheetStep[] = [];
  if (query !== '') {
    steps.push({
      kind: 'catalogue',
      order: 1,
      label: SCAN_SHEET_CATALOGUE_LABEL,
      hint: SCAN_SHEET_CATALOGUE_HINT,
    });
    if (vsmUrl) {
      steps.push({
        kind: 'vsm',
        order: 2,
        label: SCAN_SHEET_VSM_LABEL,
        hint: SCAN_SHEET_VSM_HINT,
        url: vsmUrl,
      });
    }
    if (smdUrl) {
      steps.push({
        kind: 'smd',
        order: steps.length + 1,
        label: SCAN_SHEET_SMD_LABEL,
        hint: SCAN_SHEET_SMD_HINT,
        url: smdUrl,
      });
    }
  }
  const visible = query !== '' && !!vsmUrl && !!smdUrl && steps.length === 3;
  return {
    visible,
    query,
    // Invisible means nothing to render: an empty query must not leave a heading
    // and a rung behind, which is the "ladder with a hole" the guard forbids.
    steps: visible ? steps : [],
    vsmUrl: visible ? vsmUrl : undefined,
    smdUrl: visible ? smdUrl : undefined,
  };
}
