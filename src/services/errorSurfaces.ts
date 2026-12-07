/**
 * errorSurfaces.ts — THE HONEST LINE FOR EVERY FULL-PAGE ERROR (R15, owner 12-01).
 *
 * WHY THIS MODULE EXISTS. R14 gave the app one error surface (`components/
 * DisconnectedNotice`) whose copy was locked for the OFFLINE case. R15 puts that
 * surface on every full-page error and dead end — a score that will not load, a
 * microphone that will not start, a failed sync, a failed recognition — and each
 * one has to say what really happened. So the sentences live HERE, in a pure
 * module the gate can read, instead of being typed into each screen.
 *
 * THE RULE, and the reason this file is worth having: a headline may only claim
 * the internet is down when it really is. The locked offline copy
 * (`DisconnectedNotice.DISCONNECTED_TITLE` / `_BODY`) belongs to the offline case
 * ALONE — the retailer shell's failed load and the app's own offline start. Every
 * other surface's copy below must survive `claimsNoInternet()` returning FALSE,
 * and `scripts/r15ErrorSurfaces.test.ts` asserts exactly that for every entry in
 * `ERROR_SURFACE_COPY`. A mic failure that said "disconnected from the internet"
 * would be a lie the user can catch out by pressing a button.
 *
 * WHAT IS NOT HERE: the locked offline copy (it lives in the component, where R14
 * put it, so it cannot drift), inline chips, and per-button failure alerts — those
 * are not full-page dead ends.
 *
 * PURE: no react, no react-native, no expo, no network. Asserted by
 * scripts/r15ErrorSurfaces.test.ts.
 */
import {
  SMD_SEARCH_ORIGIN,
  musicnotesSearchUrl,
  normalizeSearchQuery,
  sheetMusicDirectSearchUrl,
} from './searchExternal';

export interface ErrorSurfaceCopy {
  /** The surface this sentence belongs to (for the gate's failure messages). */
  surface: string;
  /** The headline the notice renders. */
  title: string;
  /** The one sentence under it. */
  body: string;
}

/** A score (PDF) that the in-app reader could not open. */
export const SCORE_OPEN_ERROR: ErrorSurfaceCopy = {
  surface: 'score-pdf',
  title: 'NoteSnap could not open this score',
  body: 'The file may be unavailable, or in a format this device cannot show. Try again, or open the piece again from your Library.',
};

/** A score (ABC notation) that the in-app renderer could not draw. */
export const SCORE_DRAW_ERROR: ErrorSurfaceCopy = {
  surface: 'score-draw',
  title: 'NoteSnap could not draw this score',
  body: 'The notes could not be drawn on this device. Try again, or open the piece again from your Library.',
};

/** The full-screen score window opened with no score handed to it. */
export const SCORE_WINDOW_EMPTY: ErrorSurfaceCopy = {
  surface: 'score-window',
  title: 'There is no score in this window',
  body: 'Close the window and open the piece again from your Library.',
};

/** The tuner's microphone (or its on-device note reader) failed. */
export const TUNER_MIC_ERROR: ErrorSurfaceCopy = {
  surface: 'tuner-mic',
  title: 'NoteSnap could not take a reading',
  body: 'The microphone did not give NoteSnap a note it could read. Another app may be using it, or microphone access may be off for NoteSnap — check your phone’s settings, then try again.',
};

/** A cloud sync pass failed and changed nothing. */
export const SYNC_ERROR: ErrorSurfaceCopy = {
  surface: 'cloud-sync',
  title: 'NoteSnap could not finish that sync',
  body: 'Nothing in your Library was changed. Try the sync again — your cloud copy is untouched.',
};

/** A recognition pass ended in an error rather than a match or a miss. */
export const RECOGNITION_ERROR: ErrorSurfaceCopy = {
  surface: 'recognition',
  title: 'NoteSnap could not finish that recognition',
  body: 'Your recording did not reach an answer, and nothing was lost. Try again, or search for the piece by name.',
};

/**
 * The retailer shell was handed NO address at all — a link we could not build for
 * this piece, so the tap opened nothing. (vc69 fix A: this used to print the
 * locked offline sentence, which is a lie on a connected phone.)
 */
export const RETAILER_NO_ADDRESS: ErrorSurfaceCopy = {
  surface: 'retailer-no-address',
  title: 'NoteSnap has no store page for this piece',
  body: 'Nothing opened, and nothing was charged. Try again, or go back and search for the piece by name.',
};

/**
 * The retailer page did not open — a slow page, a bot check, a dropped load, a
 * dead tap. None of those is the internet being down, so this surface says what
 * happened and keeps a real way to a buyer (retry, and the second retailer's
 * search for the same piece).
 */
export const RETAILER_LOAD_FAILED: ErrorSurfaceCopy = {
  surface: 'retailer-load',
  title: 'NoteSnap could not open that store page',
  body: 'The page did not finish loading, and nothing was charged. Try again, or use the search below for the same piece.',
};

/** Every non-offline full-page error line, in one list for the gate to sweep. */
export const ERROR_SURFACE_COPY: readonly ErrorSurfaceCopy[] = [
  SCORE_OPEN_ERROR,
  SCORE_DRAW_ERROR,
  SCORE_WINDOW_EMPTY,
  TUNER_MIC_ERROR,
  SYNC_ERROR,
  RECOGNITION_ERROR,
  RETAILER_NO_ADDRESS,
  RETAILER_LOAD_FAILED,
];

// ── vc69 fix A — THE RETAILER SHELL'S NOTICE, DECIDED IN ONE PLACE ──────────
//
// THE DEFECT (owner, vc68 steps 7 / 9 / 15-NB): on a phone that was ONLINE, the
// result page's "Get the Official Sheet Music", the scan no-match card's Sheet
// Music Direct AND Musicnotes links, and all five Home family cards' "official
// sheet music" each landed on "NoteSnap is disconnected from the internet".
//
// THE REAL PATH (found, not guessed): those seven taps share ONE shell —
// `components/PurchaseWebView.tsx` — and its two failure branches rendered
// `<DisconnectedNotice detail={…} />` with NO title and NO body. The technical
// line went behind "Error details", but the HEADLINE the user reads was the
// component's default, which is the locked offline sentence. So every load
// failure, every ~12 s timeout and every empty address printed a disconnection
// claim that the shell could not back up.
//
// THE INVARIANT, as code: the locked offline copy may be printed ONLY when the
// device is genuinely offline — and the shell can only know that from a request
// that got no answer at all (`services/startupConnectivity`, the app's own
// offline oracle, which fails OPEN). Everything else gets its own honest line
// above, and `retailerNotice()` is the one decision both branches go through.

/** Why the retailer shell has nothing to show. */
export type RetailerNoticeKind = 'no-address' | 'load-failed';

export interface RetailerNotice {
  /** The headline to print. NULL = the component's locked offline headline. */
  title: string | null;
  /** The sentence to print. NULL = the component's locked offline body. */
  body: string | null;
  /** The technical line behind "Error details". */
  detail: string | null;
  /** True only when the locked offline copy is printed. */
  usesLockedCopy: boolean;
}

/**
 * THE DECISION. `offline` must be strictly `true` — the answer of a reachability
 * check that got no answer at all — for the locked sentence to be printed.
 * Anything else (false, undefined, a check that never ran) fails OPEN onto the
 * surface's own honest line, so a missing signal can never manufacture a
 * disconnection claim.
 */
export function retailerNotice(
  kind: RetailerNoticeKind,
  input: { offline?: boolean; detail?: string | null } = {},
): RetailerNotice {
  const raw = input?.detail;
  const detail = typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null;
  if (input?.offline === true) {
    return { title: null, body: null, detail, usesLockedCopy: true };
  }
  const copy = kind === 'no-address' ? RETAILER_NO_ADDRESS : RETAILER_LOAD_FAILED;
  return { title: copy.title, body: copy.body, detail, usesLockedCopy: false };
}

/** The second door's two labels, one place. */
export const RETAILER_ALTERNATE_LABELS = {
  /** Offered when the PRIMARY (affiliate) retailer is the one that failed. */
  secondary: 'Search Musicnotes instead',
  /** Offered when any other store page is the one that failed. */
  primary: 'Search Sheet Music Direct instead',
} as const;

/**
 * THE SECOND DOOR INSIDE THE FAILURE PANEL. When the store page that failed
 * belongs to one retailer, the other one's SEARCH for the same words is a real
 * route to a buyer — built by the two builders the app already uses and probes,
 * never hand-written here. Null when there is nothing to search for.
 */
export function alternateRetailerUrl(
  failedUrl: unknown,
  query: unknown,
): { url: string; label: string } | null {
  const q = normalizeSearchQuery(query);
  if (q === '') return null;
  const failed = typeof failedUrl === 'string' ? failedUrl.trim() : '';
  // No hostname is written here: the SMD builder's own origin constant decides.
  const failedWasPrimary = failed.indexOf(SMD_SEARCH_ORIGIN) >= 0;
  const url = failedWasPrimary ? musicnotesSearchUrl(q) : sheetMusicDirectSearchUrl(q);
  if (!url) return null;
  return {
    url,
    label: failedWasPrimary
      ? RETAILER_ALTERNATE_LABELS.secondary
      : RETAILER_ALTERNATE_LABELS.primary,
  };
}

/**
 * Does this sentence claim the internet is down (or that the user is offline)?
 *
 * The ONE test the non-offline surfaces must fail. It is deliberately broad — a
 * connection, a network, a signal, being offline, being disconnected — because a
 * false offline claim is the specific lie R15 exists to prevent, and a missed
 * word is worse than a reworded sentence.
 */
export function claimsNoInternet(text: string | null | undefined): boolean {
  const value = typeof text === 'string' ? text : '';
  if (value.trim().length === 0) return false;
  return /internet|on-?line|off-?line|disconnect|connection|network|wi-?fi|signal/i.test(
    value,
  );
}

/**
 * A WebView failure, as one readable technical line for the "Error details"
 * reveal. The WebView's own description is the useful part; the code and the URL
 * say where it happened. Null when there is nothing at all to show (no reveal
 * rather than an empty one).
 */
export function webViewFailureDetail(event: {
  description?: unknown;
  code?: unknown;
  url?: unknown;
  statusCode?: unknown;
} | null | undefined): string | null {
  const source = event && typeof event === 'object' ? event : null;
  if (!source) return null;
  const description =
    typeof source.description === 'string' && source.description.trim().length > 0
      ? source.description.trim()
      : '';
  const code =
    typeof source.code === 'number' || typeof source.code === 'string'
      ? String(source.code)
      : '';
  const status =
    typeof source.statusCode === 'number' ? String(source.statusCode) : '';
  const url = typeof source.url === 'string' && source.url.length > 0 ? source.url : '';
  const parts = [
    description,
    code ? `code ${code}` : '',
    status ? `HTTP ${status}` : '',
    url,
  ].filter((part) => part.length > 0);
  return parts.length > 0 ? parts.join(' · ') : null;
}
