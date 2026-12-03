/**
 * startupConnectivity.ts — THE APP'S OFFLINE START, ASKED HONESTLY (R15, owner 12-01).
 *
 * WHY IT EXISTS. R15 requires the app's own start to be one of the full-page error
 * surfaces: launching with no internet must show the ONE NoteSnap message (the
 * locked offline copy) with an "Error details" box, not a spinner that never ends
 * or a bare technical line. Nothing in the app could answer "is there a network
 * path right now?" before this module, so the question had no honest answer to
 * render.
 *
 * THE THREE RULES THAT KEEP THE CLAIM TRUE:
 *   1. ANY ANSWER IS ONLINE. A response — 200, 404, even a 500 — means the phone
 *      reached the internet. Only a THROWN request (the transport never got an
 *      answer) counts as offline, so the notice can never print "disconnected from
 *      the internet" because our own server was unhappy.
 *   2. FAIL OPEN. A missing URL, a missing fetch or an unexpected shape answers
 *      `online: true`. The offline page is the one screen that must never appear
 *      wrongly: an app that refuses to start on a good connection is worse than no
 *      offline page at all.
 *   3. IT NEVER BLOCKS FOR LONG. One bounded check with a deadline; the timeout is
 *      the deadline that fires, not an estimate, and the caller always gets an
 *      answer (and a way past the screen).
 *
 * The probe is handed its `fetch` and its URL (no imports, no network of its own),
 * so the gate can drive every branch without a handset — `scripts/
 * r15ErrorSurfaces.test.ts`.
 *
 * PURE: no react, no react-native, no expo, no global fetch of its own.
 */

/** How long the startup check may hold the screen before it is called dead. */
export const STARTUP_PROBE_TIMEOUT_MS = 4000;

/** The injected request function (the app passes React Native's `fetch`). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ProbeFetch = (url: string, init?: any) => Promise<unknown>;

export interface StartupProbe {
  /** True unless the request itself failed (no answer at all). */
  online: boolean;
  /** The technical line for the "Error details" reveal, or null when online. */
  detail: string | null;
}

/**
 * The technical line for a failed check: the error's own name and message, or the
 * deadline that fired. Never a guess, and never the same words as the headline.
 */
export function startupFailureDetail(
  error: unknown,
  timedOut: boolean,
  timeoutMs: number = STARTUP_PROBE_TIMEOUT_MS,
): string {
  if (timedOut) return `The connection check timed out after ${timeoutMs} ms.`;
  if (error instanceof Error) {
    const name = error.name || 'Error';
    return error.message ? `${name}: ${error.message}` : name;
  }
  if (typeof error === 'string' && error.length > 0) return error;
  return 'The connection check did not get an answer.';
}

/**
 * One bounded reachability check.
 *
 * Resolves `{ online: true }` on ANY response and `{ online: false }` only when the
 * request threw or the deadline fired. Never rejects.
 */
export async function probeStartupReachability(
  url: string | null | undefined,
  fetchImpl: ProbeFetch | null | undefined,
  timeoutMs: number = STARTUP_PROBE_TIMEOUT_MS,
): Promise<StartupProbe> {
  if (typeof url !== 'string' || url.trim().length === 0 || typeof fetchImpl !== 'function') {
    // Nothing to ask with — fail open (rule 2).
    return { online: true, detail: null };
  }
  const bound =
    typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? timeoutMs
      : STARTUP_PROBE_TIMEOUT_MS;
  const globalAny = globalThis as unknown as {
    AbortController?: new () => { abort: () => void; signal: unknown };
    setTimeout?: (fn: () => void, ms: number) => unknown;
    clearTimeout?: (handle: unknown) => void;
  };
  const controller =
    typeof globalAny.AbortController === 'function' ? new globalAny.AbortController() : null;
  let timedOut = false;
  let timer: unknown = null;
  if (controller && typeof globalAny.setTimeout === 'function') {
    timer = globalAny.setTimeout(() => {
      timedOut = true;
      try {
        controller.abort();
      } catch {
        // An abort that cannot be delivered is still a dead check.
      }
    }, bound);
  }
  try {
    await fetchImpl(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    // Rule 1: an answer arrived. The status is not our business here.
    return { online: true, detail: null };
  } catch (error) {
    return { online: false, detail: startupFailureDetail(error, timedOut, bound) };
  } finally {
    if (timer !== null && typeof globalAny.clearTimeout === 'function') {
      globalAny.clearTimeout(timer);
    }
  }
}
