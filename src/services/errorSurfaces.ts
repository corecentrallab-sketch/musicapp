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

/** Every non-offline full-page error line, in one list for the gate to sweep. */
export const ERROR_SURFACE_COPY: readonly ErrorSurfaceCopy[] = [
  SCORE_OPEN_ERROR,
  SCORE_DRAW_ERROR,
  SCORE_WINDOW_EMPTY,
  TUNER_MIC_ERROR,
  SYNC_ERROR,
  RECOGNITION_ERROR,
];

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
