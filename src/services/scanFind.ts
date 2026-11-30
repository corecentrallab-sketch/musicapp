/**
 * scanFind.ts — THE PHOTOGRAPHED PAGE'S WAY OUT OF THE SCANNER (v39 fix 1b, owner
 * 10-11; RE-POINTED BY THE OWNER'S 11-28 / 11-30 DECISIONS).
 *
 * WHAT THIS IS NOW. A user photographs their own paper score into their Library.
 * This module is the pure half of the panel under the camera: the copy, and the
 * ONE honest decision — the pages are already theirs, and the only thing that may
 * be searched is a title the USER types.
 *
 * WHAT IT NO LONGER IS (owner 11-28: "OCR is not a money path"; owner 11-30: the
 * scanner IMPORTS). The panel used to read the printed words on the photo, judge
 * the read against the catalog and offer the read's words as a query. That read is
 * GONE from this path — no recogniser call, no title taken off a photo, no catalog
 * corroboration, no search driven by a read, and no line that implies the scan
 * identified anything. A photographed page lands straight on the import state
 * below. The read cannot come back by accident: this model has no input for one,
 * so there is nowhere for a read's words to become a query.
 *
 * WHERE THE MONEY PATH IS (unchanged, one tap on): the typed title goes to the
 * app's ONE search (`FindPieceScreen`), which searches the free public-domain
 * catalog and then offers the official sheet music from the licensed retailers. A
 * title the catalog does not hold is not a dead end — that screen's own zero-match
 * state carries the retailers, which is why the panel says so before the tap.
 *
 * THE SCANNER IS FREE AND UNGATED (owner 11-30): nothing here asks whether the
 * user is Pro, and billing is off. There is no cap and no purchase surface.
 *
 * PURE: no react, no react-native, no camera, no fs — and no OCR either, so the
 * whole of it is provable before a build.
 */

/** The scan screen's own line about durability (v39 fix 1a). */
export const SCAN_SAVED_AS_YOU_GO_LINE =
  'Each page is saved to your Library the moment you take it, so leaving this screen cannot lose a page you have already captured.';

/** Where an unfinished scan is picked up again (v39 fix 1a). */
export const SCAN_SESSION_RESUMED_PREFIX = 'Unfinished scan picked up — ';
export const SCAN_SESSION_KEPT_LINE =
  'pages are already in your Library; carry on, or finish when you are ready.';

/** The finish action's label, from the real page count. */
export function scanFinishCta(pageCount: number): string {
  const count = Number.isFinite(pageCount) && pageCount > 0 ? Math.floor(pageCount) : 0;
  return count > 0 ? `Done (${count} ${count === 1 ? 'page' : 'pages'})` : 'Done';
}

/** The line that tells the user an unfinished scan is still on this device. */
export function scanSessionResumedLine(pageCount: number): string | null {
  const count = Number.isFinite(pageCount) && pageCount > 0 ? Math.floor(pageCount) : 0;
  if (count === 0) return null;
  return `${SCAN_SESSION_RESUMED_PREFIX}${count} ${count === 1 ? 'page' : 'pages'} — ${SCAN_SESSION_KEPT_LINE}`;
}

/** The on-disk name of a scan's page (1-based, zero-padded — the store's own). */
export function scanPageFileLabel(index0: number): string {
  const safe = Number.isFinite(index0) && index0 > 0 ? Math.floor(index0) : 0;
  return `page-${String(safe + 1).padStart(3, '0')}.jpg`;
}

/** The title a scan session is registered under, from the device's own date. */
export function scanSessionTitle(dateLabel: string): string {
  const label = typeof dateLabel === 'string' ? dateLabel.trim() : '';
  return label ? `Scanned score ${label}` : 'Scanned score';
}

// ─── THE CAMERA SCREEN'S OWN LINES ──────────────────────────────────────────

/**
 * WHAT THE CAMERA SCREEN SAYS, ALWAYS, BEFORE THE FIRST PHOTO.
 *
 * RE-POINTED BY THE OWNER'S 11-28 DECISION. This sentence used to be "Fit the
 * TITLE at the top of the score into the frame — not the whole page", because the
 * app then read that title and searched it. Nothing reads the photo any more, so
 * asking the user to frame a title would be an instruction for a step that no
 * longer happens — and the plan's rule is that no CTA may imply the scan
 * identified the piece. The instruction is now about the only thing framing still
 * decides: whether the page they keep is readable to THEM.
 */
export const SCAN_COVER_ONLY_HINT = 'Fit the whole page inside the frame — this photo is your copy of it.';

/** The durability note under it — the owner's own string (v44 #60), verbatim. */
export const SCAN_TAKE_SAVES_LINE = 'Your Take still saves to the library';

// ─── THE IMPORT PANEL'S COPY ────────────────────────────────────────────────

/**
 * The scanner's own label for opening this panel (the host renders it). It is an
 * invitation to SEARCH, not a claim that anything was recognised: the panel under
 * it is a title box the user fills in.
 */
export const SCAN_FIND_CTA = 'Find this music';

/**
 * WHAT THE PANEL IS HONEST ABOUT, FIRST. The owner's boundary in the user's own
 * words: the photo is imported, not interpreted. No read, no lookup, no "we found
 * it for you" — and the words "into a score" are kept because that is exactly the
 * line the app may not cross.
 */
export const SCAN_IMPORT_NOTE =
  'NoteSnap does not read your photo — not the words on it, and not the notes into a score. Your pages are imported as they are.';

/** The import state itself: the page is saved, and the title is the user's to type. */
export const SCAN_IMPORT_LINE =
  'Your pages are saved to your Library and read offline. Type the title you can already see, and we will search for it.';

/** No page yet — its own honest state, not an empty search. */
export const SCAN_FIND_NO_PAGE_LINE = 'Photograph a page first — there is nothing to search yet.';

/** The field's label: always the user's OWN words, never something we read. */
export const SCAN_FIND_TYPED_LABEL = 'Type the title you can see';

/** The field's hint — where the typed title actually goes. */
export const SCAN_FIND_TYPED_HINT =
  'Type the title (or the composer) printed on the page. We search our free public-domain library first, then show the official sheet music from licensed retailers.';

/** The one control: it searches exactly what the field holds. */
export const SCAN_FIND_TYPED_SEARCH_CTA = 'Search this title';

/** Nothing typed yet — the control's own reason, never a silent dead button. */
export const SCAN_FIND_NO_TITLE_LINE = 'Type a title first — there is nothing to search yet.';

/** Every page carries a sale point (plan rule), said plainly and before the tap. */
export const SCAN_FIND_SALE_POINT_LINE =
  'Not in our free library? The official sheet music from licensed retailers is on the result page.';

/** The way out of every state — take the photo again. */
export const SCAN_FIND_RETAKE_CTA = 'Retake photo';

// ─── THE ONE DECISION ───────────────────────────────────────────────────────

/**
 * THE PAGE THE PANEL SITS UNDER. Only its presence matters: a scan that has taken
 * at least one page has a URI. Nothing here describes what is printed on it,
 * because the app never looks.
 */
export interface ScanFindPage {
  uri?: string | null;
}

export interface ScanFindView {
  /** 'idle' — no page yet; 'import' — the page is already in the Library. */
  status: 'idle' | 'import';
  /** The honest line for this state, or null before any page. */
  line: string | null;
  /** The field's label. Always the user's own title: nothing read can fill it. */
  fieldLabel: string;
  /** TRUE only when the USER has typed a title to search. */
  canSearch: boolean;
}

export interface ScanFindActions {
  /** The field for the user's OWN typed title — the one way on. */
  offerTypedSearch: boolean;
  /** Take the photo again. */
  offerRetake: boolean;
}

/**
 * WHAT THE PANEL SHOWS, from the page and the user's own typing.
 *
 * THE STRUCTURAL RULE (owner 11-28). There is no read parameter and no field on
 * the view that could carry one, so a photographed page cannot become a query: the
 * only input that makes `canSearch` true is `typedTitle`. A surface cannot search
 * a read by forgetting a check, because there is no read to forget.
 */
export function scanFindView(
  page?: ScanFindPage | null,
  typedTitle?: string | null,
): ScanFindView {
  const hasPage = !!page && typeof page.uri === 'string' && page.uri.length > 0;
  const typed = typeof typedTitle === 'string' ? typedTitle.trim() : '';
  if (!hasPage) {
    return {
      status: 'idle',
      line: SCAN_FIND_NO_PAGE_LINE,
      fieldLabel: SCAN_FIND_TYPED_LABEL,
      canSearch: false,
    };
  }
  return {
    status: 'import',
    line: SCAN_IMPORT_LINE,
    fieldLabel: SCAN_FIND_TYPED_LABEL,
    canSearch: typed.length > 0,
  };
}

/**
 * WHAT THE PANEL OFFERS, from the view alone. Every state has a way forward (the
 * 09-28 no-dead-end rule): the typed title always, and a retake whenever there is
 * a page to retake.
 */
export function scanFindActions(view: ScanFindView | null | undefined): ScanFindActions {
  const nothing: ScanFindActions = { offerTypedSearch: false, offerRetake: false };
  if (!view) return nothing;
  if (view.status !== 'import') return nothing;
  return { offerTypedSearch: true, offerRetake: true };
}

/** The words to actually search with, or null when the user has typed nothing. */
export function scanFindQuery(
  page: ScanFindPage | null | undefined,
  typedTitle?: string | null,
): string | null {
  const view = scanFindView(page, typedTitle);
  if (!view.canSearch) return null;
  const typed = typeof typedTitle === 'string' ? typedTitle.trim() : '';
  return typed.length > 0 ? typed : null;
}
