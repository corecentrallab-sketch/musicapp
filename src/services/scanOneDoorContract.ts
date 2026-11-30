/**
 * scanOneDoorContract.ts — THERE IS EXACTLY ONE WAY TO SCAN A PAGE, AND IT READS
 * NOTHING (v43 item C6; RE-POINTED BY THE OWNER'S 11-28 DECISION).
 *
 * WHY A GUARD AT ALL. v33 put a "Scan a cover" camera row on the find-a-piece
 * search bar, and the Library scanner grew a second read of the same kind of
 * photo. Two doors meant two behaviours. v43 retired the search-bar door. These
 * guards are what keep it retired — and, since 11-28, what keep the surviving door
 * from reading the page at all:
 *
 *   1. the scan panel NEVER reads the photo, and the pure model has no input for a
 *      read, so a read's words have nowhere to become a query;
 *   2. no screen mounts the retired modal;
 *   3. the find-a-piece screen carries no cover-scan affordance of any kind;
 *   4. the ONLY thing that can be searched is a title the user types;
 *   5. the camera screen TELLS the user how to frame the shot, before the first
 *      photo — and promises nothing the app no longer does.
 *
 * Every function takes SOURCE TEXT or the pure model, so the tier1 suite can run
 * it against the real files without an emulator.
 */
import { maskComments } from './modalBackContract';
import {
  SCAN_IMPORT_LINE,
  scanFindActions,
  scanFindQuery,
  scanFindView,
} from './scanFind';

/** How many times `readCoverText(` is CALLED in a source (the import is not a call). */
export function readCoverTextCallSites(source: string): number {
  const text = typeof source === 'string' ? source : '';
  return (text.match(/readCoverText\(/g) ?? []).length;
}

/**
 * THE VOCABULARY OF A READ. If any of these appears in the scan panel or in its
 * pure model, the read has crept back: a recogniser call, the title logic, the
 * classifier, or the cover scan's own query decision.
 */
export const SCAN_READ_TOKENS: readonly string[] = [
  'readCoverText(',
  'readTitleCandidates(',
  'classifyScanPhoto(',
  'coverQueryFromScan(',
  'coverScanOcr',
];

/**
 * 1. THE SCAN PATH NEVER READS THE PHOTO (owner 11-28: "OCR is not a money path").
 *
 * The panel under the camera is an IMPORT surface. It calls no recogniser, takes
 * no title off the page, corroborates nothing against the catalog — and the pure
 * model carries no read at all (no blocks, no image size, no photo kind), so a
 * read's words cannot reach a query even if some future code handed one in. What
 * it does instead is hand the USER'S OWN typed title to the host's one search.
 */
export function theScanPathNeverReadsThePhoto(sources: {
  section: string;
  model: string;
}): boolean {
  const section = maskComments(sources?.section ?? '');
  const model = maskComments(sources?.model ?? '');
  if (section.length < 1200 || model.length < 800) return false;
  for (const token of SCAN_READ_TOKENS) {
    if (section.indexOf(token) >= 0) return false;
    if (model.indexOf(token) >= 0) return false;
  }
  // THE STRUCTURAL HALF: the model has no place to put a read.
  for (const shape of ['blocks', 'imageSize', 'photoKind', 'ocrText', 'ocrFailed']) {
    if (model.indexOf(shape) >= 0) return false;
  }
  // …and the panel still makes its one decision from the pure model and hands the
  // typed title on.
  if (section.indexOf('scanFindView(') < 0) return false;
  if (section.indexOf('scanFindActions(') < 0) return false;
  return section.indexOf('onSearch(query)') >= 0;
}

/** 2. NOTHING MOUNTS THE RETIRED MODAL. */
export function noScreenMountsTheRetiredModal(sources: readonly string[]): boolean {
  if (!Array.isArray(sources) || sources.length === 0) return false;
  return sources.every(
    (source) => typeof source === 'string' && source.indexOf('<CoverScanModal') < 0,
  );
}

/** 3. THE FIND-A-PIECE SCREEN HAS NO COVER-SCAN AFFORDANCE. */
export function findPieceHasNoCoverScanAffordance(source: string): boolean {
  if (typeof source !== 'string' || source.length < 3000) return false;
  if (source.indexOf('coverScanAffordanceLabel(') >= 0) return false;
  if (source.indexOf('setShowCoverScan') >= 0) return false;
  if (source.indexOf('<CoverScanModal') >= 0) return false;
  return true;
}

/**
 * 4. ONLY THE USER'S OWN TITLE CAN BE SEARCHED (the 11-28 rule, decided by the
 * PURE model so no surface can search a read by forgetting a check).
 *
 *   • no page            → nothing to search, and the panel says so;
 *   • a page, no typing  → the import state, still nothing to search;
 *   • a page + a title   → exactly that title, trimmed, and the way out (retake)
 *                          always exists.
 */
export function onlyTheUsersOwnTitleCanBeSearched(): boolean {
  // No page: the query cannot exist, whatever the user might type later.
  const idle = scanFindView(null, 'Für Elise');
  if (idle.status !== 'idle') return false;
  if (idle.canSearch) return false;
  if (scanFindQuery(null, 'Für Elise') !== null) return false;
  // A page and no typing: the import state, and still no query.
  const page = { uri: 'file:///library/scanned/page-001.jpg' };
  const untitled = scanFindView(page, '   ');
  if (untitled.status !== 'import') return false;
  if (untitled.line !== SCAN_IMPORT_LINE) return false;
  if (untitled.canSearch) return false;
  if (scanFindQuery(page, '   ') !== null) return false;
  // A page and a typed title: that title, and nothing else.
  const typed = scanFindView(page, '  Für Elise  ');
  if (typed.canSearch !== true) return false;
  if (scanFindQuery(page, '  Für Elise  ') !== 'Für Elise') return false;
  // …and the way out always exists (the 09-28 no-dead-end rule).
  const actions = scanFindActions(typed);
  return actions.offerTypedSearch && actions.offerRetake;
}

/** 5. THE CAMERA SCREEN CARRIES THE FRAMING NOTICE, PERMANENTLY. */
export function captureScreenShowsTheFramingNotice(scanScreenSource: string): boolean {
  if (typeof scanScreenSource !== 'string' || scanScreenSource.length < 3000) return false;
  if (scanScreenSource.indexOf('{SCAN_COVER_ONLY_HINT}') < 0) return false;
  if (scanScreenSource.indexOf('pointerEvents="none"') < 0) return false;
  return scanScreenSource.indexOf('scanFramingHintTop(') >= 0;
}

/**
 * 5b. …AND IT PROMISES NOTHING THE APP NO LONGER DOES (owner 11-28). The line used
 * to ask the user to fit the TITLE, because the app then read that title and
 * matched it. Nothing reads the page now, so a framing line that talks about
 * titles, matching or identifying would be an instruction for a step that does not
 * happen — and a CTA implying the scan identified the piece is exactly what the
 * owner ruled out.
 */
export const SCAN_FRAMING_BANNED_PROMISES: readonly string[] = [
  'title',
  'match',
  'identif',
  'recognis',
  'recogniz',
];

export function framingHintPromisesNoLookup(hint: string): boolean {
  const line = (typeof hint === 'string' ? hint : '').toLowerCase();
  if (line.length < 20) return false;
  return SCAN_FRAMING_BANNED_PROMISES.every((promise) => line.indexOf(promise) < 0);
}

// ─── v44 #58 / #59 / #60 — THE THREE OWNER DEFECTS, PINNED ───────────────────
//
// Each of these is a source-or-model predicate, so the tier1 suite can prove the
// fix is still in place WITHOUT an emulator — and each has an in-suite mutation in
// scripts/scanOneDoor.test.ts that tries to undo the fix at runtime.

/** The owner's exact durability line (v44 #60, backlog 33732422). */
export const SCAN_TAKE_SAVES_COPY = 'Your Take still saves to the library';

/** 6. THE FRAMING TIP SAYS THE OWNER'S WORDS, NOT THE HALF-READ OLD ONES. */
export function framingTipCarriesTheOwnerCopy(screenSource: string, takeLine: string): boolean {
  if (typeof screenSource !== 'string' || screenSource.length < 3000) return false;
  if (takeLine !== SCAN_TAKE_SAVES_COPY) return false;
  // …rendered as its own text, from the named constant, so it cannot be the half
  // of a longer sentence that a layout cuts off.
  return screenSource.indexOf('{SCAN_TAKE_SAVES_LINE}') >= 0;
}

/**
 * 7. THE TIP IS NEVER CLIPPED (v44 #60). No `maxHeight` on its panel, and the font
 * scale is capped at the model's own limit so the measured room still holds.
 */
export function framingTipIsNeverClipped(screenSource: string): boolean {
  if (typeof screenSource !== 'string' || screenSource.length < 3000) return false;
  const panel = styleBlockOf(screenSource, 'framingHintPanel');
  if (panel.length === 0) return false;
  if (/maxHeight\s*:/.test(panel)) return false;
  const capped = (screenSource.match(/maxFontSizeMultiplier=\{SCAN_TIP_MAX_FONT_SCALE\}/g) ?? []).length;
  return capped >= 3;
}

/**
 * 8. THE TIP'S INK CANNOT BE REPAINTED BLACK-ON-BLACK (v44 #58, bdb27d6c). The
 * panel carries NO colour literal of its own (a literal is what the themed
 * StyleSheet repaint turned near-black while the fill stayed dark), and the screen
 * paints it from the overlay palette instead.
 */
export function framingTipColoursCannotInvert(screenSource: string): boolean {
  if (typeof screenSource !== 'string' || screenSource.length < 3000) return false;
  const panel = styleBlockOf(screenSource, 'framingHintPanel');
  const title = styleBlockOf(screenSource, 'framingHintTitle');
  const body = styleBlockOf(screenSource, 'framingHintText');
  if (panel.length === 0 || title.length === 0 || body.length === 0) return false;
  const colourLiteral = /(color|backgroundColor|borderColor)\s*:\s*['"](rgba?\(|#)/;
  if ([panel, title, body].some((block) => colourLiteral.test(block))) return false;
  // …and every one of the three is painted inline from the model's palette.
  return (
    screenSource.indexOf('backgroundColor: SCAN_TIP_SCRIM') >= 0 &&
    screenSource.indexOf('color: SCAN_TIP_INK') >= 0 &&
    screenSource.indexOf('color: SCAN_TIP_TITLE_INK') >= 0
  );
}

/**
 * 9. THE IMPORT PANEL OFFERS THE TYPED TITLE AND THE RETAILER HAND-OFF — never a
 * search of something the app read (v44 #59's "Auio - Metal" case, now impossible
 * rather than merely refused). Read from the panel's own source: one field, one
 * control, the user's words printed in it, the sale point said before the tap,
 * and no retailer URL built on this surface.
 */
export function importPanelOffersTheTypedSearch(sectionSource: string): boolean {
  const src = maskComments(sectionSource);
  if (src.length < 1200) return false;
  if ((src.match(/<TextInput/g) ?? []).length !== 1) return false;
  if (src.indexOf('onChangeText={setText}') < 0) return false;
  if (src.indexOf('SCAN_FIND_TYPED_SEARCH_CTA') < 0) return false;
  if (src.indexOf('SCAN_FIND_SALE_POINT_LINE') < 0) return false;
  if (src.indexOf('styles.searchWordsBold') < 0) return false;
  // …and it builds no retailer link of its own (the one search owns that).
  return src.indexOf('https://') < 0;
}

/** The body of a StyleSheet entry, from `<name>: {` to its closing `},`. */
function styleBlockOf(source: string, name: string): string {
  const marker = `${name}: {`;
  const start = source.indexOf(marker);
  if (start < 0) return '';
  const end = source.indexOf('\n  },', start);
  return end < 0 ? '' : source.slice(start, end);
}
