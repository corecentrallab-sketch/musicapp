/**
 * NoteSnap API client.
 *
 * Communicates with the site server for recognition and checkout.
 * The base URL defaults to the production site; override for local dev.
 */
import type {
  RecognitionResponse,
  RecognitionError,
  DailyChallengePiece,
  HumResponse,
  ModernResponse,
} from "../types";
import { parseHumResponse, parseModernResponse } from "./tier1";
import type { CatalogPieceInfo } from "./historyPiece";
import {
  CATALOG_SEARCH_LIMIT,
  SEARCH_ERROR_MESSAGE,
  buildSearchPath,
  parseCatalogSearchResponse,
  type CatalogSearchResponse,
} from "./catalogSearch";
import { getDeviceId } from "./device";
// THE BILLING SWITCH (services/billingMode): one build-time constant decides
// whether this build can sell anything. It gates the checkout call below and
// chooses which free-limit sentence ships — see the module's own comment for
// why the closed test ships with no purchase surface at all.
import { BILLING_ENABLED, BILLING_DISABLED_MESSAGE } from "./billingMode";
// The on-device capture diagnostics (V26, owner 09-25) ride along as request
// HEADERS so the server can log what the phone actually captured. The header
// builder and its field names live in the pure captureFeedback module, together
// with the no-match card copy that surfaces the same numbers to the user.
import { captureDiagnosticHeaders, type CaptureNumbers } from "./captureFeedback";
// A catalog piece with no genre in the payload is "Uncategorised" — the honest
// answer — resolved by the module that owns these strings.
import { UNCATEGORISED_GENRE } from "./resultGenre";

/** Production NoteSnap site URL (stable — the Vercel production alias; every deploy lands here). Set EXPO_PUBLIC_API_URL to override for local dev. */
let BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ??
  "https://site-notesnap.vercel.app";

export function setApiBaseUrl(url: string): void {
  BASE_URL = url.replace(/\/+$/, "");
}

export function getApiBaseUrl(): string {
  return BASE_URL;
}

/** Map a file extension to a sensible MIME type for the recognition upload. */
const MIME_BY_EXT: Record<string, string> = {
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  caf: 'audio/x-caf',
  wav: 'audio/wav',
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  '3gp': 'audio/3gpp',
};

/** Lower-case extension (no dot, no query string) of a local file URI. */
function extensionOf(uri: string): string {
  const tail = (uri.split('/').pop() ?? uri).split('?')[0];
  const m = /\.([a-zA-Z0-9]+)$/.exec(tail);
  return m ? m[1].toLowerCase() : '';
}

/**
 * Build the multipart file part for a recorded clip using the REAL extension
 * and a matching MIME type taken from the file, rather than a hardcoded label.
 * The recorder always produces a .m4a AAC clip today, but deriving it from the
 * actual URI keeps the label honest if that ever changes — and the backend
 * additionally sniffs the bytes, so the label is informational, not trusted.
 */
function buildAudioFilePart(
  audioUri: string,
): { uri: string; name: string; type: string } {
  const ext = extensionOf(audioUri);
  const tail = (audioUri.split('/').pop() ?? 'recording').split('?')[0];
  // Preserve the real filename if present; otherwise fall back to recording.<ext>.
  const name = /\./.test(tail) && tail.length > 0 ? tail : `recording.${ext || 'm4a'}`;
  const type = MIME_BY_EXT[ext] ?? 'audio/mp4';
  return { uri: audioUri, name, type };
}

/**
 * THE FREE-LIMIT SENTENCE, in two versions, chosen by the ONE billing constant.
 *
 * The 429 body comes from our own server and has offered "Upgrade to Pro for
 * unlimited" since the Stripe build. With billing OFF that sentence is a
 * purchase offer inside a store build that has nothing for sale, so the client
 * stops passing the server's text through and states only the facts: the
 * allowance is used up, and it comes back next month. With billing ON the
 * behaviour is exactly what shipped before.
 */
const FREE_LIMIT_MESSAGE_WITH_BILLING =
  "You've reached your free recognition limit for this month. Upgrade to Pro for unlimited, or try again next month.";
const FREE_LIMIT_MESSAGE_NO_BILLING =
  "You've reached your free recognition limit for this month. Your free allowance resets next month.";

const FREE_LIMIT_MESSAGE: string = BILLING_ENABLED
  ? FREE_LIMIT_MESSAGE_WITH_BILLING
  : FREE_LIMIT_MESSAGE_NO_BILLING;

/**
 * The message a quota-exhausted recognition shows. While the app sells
 * something the server's own wording wins (it is the more specific text and it
 * is the shipped behaviour); while it does not, the purchase-free sentence is
 * used whatever the server says.
 */
function freeLimitMessage(serverMessage?: string): string {
  if (!BILLING_ENABLED) return FREE_LIMIT_MESSAGE;
  return serverMessage || FREE_LIMIT_MESSAGE;
}

/**
 * Thrown when the free-tier monthly recognition quota is exhausted
 * (backend HTTP 429). The UI MUST surface this as an explicit "limit reached"
 * state — never as a generic "No Match Found" or a bare network error.
 * Backend error message (e.g. "Monthly recognition limit reached (5/month).
 * Upgrade to Pro for unlimited.") is preserved verbatim as the message.
 */
export class RecognitionLimitError extends Error {
  readonly statusCode = 429;
  constructor(message: string) {
    super(message);
    this.name = "RecognitionLimitError";
  }
}

/** Narrowing guard so callers can branch on the quota-exhausted error. */
export function isRecognitionLimitError(
  err: unknown,
): err is RecognitionLimitError {
  return err instanceof RecognitionLimitError;
}

/**
 * The request headers for an audio upload: our identity plus the capture
 * diagnostics (V26, owner 09-25) — `x-capture-duration-ms`,
 * `x-capture-peak-dbfs`, `x-capture-bytes`. Only measured values are sent, and
 * the server only logs them (never a response body). One helper for both upload
 * paths, so the numbers can never go missing on one of them silently.
 */
function uploadHeaders(
  deviceId: string,
  diagnostics?: CaptureNumbers | null,
): Record<string, string> {
  return {
    Accept: "application/json",
    "x-user-id": deviceId,
    ...captureDiagnosticHeaders(diagnostics),
  };
}

/**
 * Upload an audio recording for recognition.
 * Sends the anonymous device id as x-user-id so the server can apply
 * subscription-based (Pro) limits instead of per-IP limits.
 *
 * The multipart field MUST be `audio` on this route (the server reads
 * formData.get("audio")). Field names are pinned by src/services/uploadFieldContract.ts.
 */
export async function recognizeAudio(
  audioUri: string,
  diagnostics?: CaptureNumbers | null,
): Promise<RecognitionResponse> {
  const formData = new FormData();
  const filePart = buildAudioFilePart(audioUri);
  formData.append("audio", filePart as unknown as Blob);

  const deviceId = await getDeviceId();

  // 30s cap so a stalled server fails fast instead of hanging the spinner.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}/api/recognize`, {
      method: "POST",
      body: formData,
      headers: uploadHeaders(deviceId, diagnostics),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("Recognition took too long. Please try again.");
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    // Prefer the backend's JSON error (e.g. 400 "Could not process audio");
    // fall back to a generic message when the body isn't JSON (502/HTML).
    let errBody: RecognitionError | null = null;
    try {
      errBody = (await response.json()) as RecognitionError;
    } catch {
      errBody = null;
    }
    // 429 = free-tier monthly quota exhausted. Throw the dedicated limit error
    // so the UI can render an explicit, honest "limit reached" modal instead of
    // a generic failure. NEVER let this path look like "No Match Found".
    // The sentence itself comes from freeLimitMessage(), so a build with no
    // purchase surface cannot repeat the server's "Upgrade to Pro" wording.
    if (response.status === 429) {
      throw new RecognitionLimitError(freeLimitMessage(errBody?.error));
    }
    throw new Error(errBody?.error || "Something went wrong. Please try again.");
  }

  let json: RecognitionResponse | RecognitionError;
  try {
    json = await response.json();
  } catch {
    throw new Error("Something went wrong. Please try again.");
  }

  if (!json.success) {
    throw new Error(json.error || "Recognition failed");
  }

  return json;
}

/**
 * Shared multipart upload for the Tier-1 endpoints (/api/hum and
 * /api/recognize-modern). Builds the same audio file part, device-id header and
 * capture-diagnostic headers as recognizeAudio, POSTs to `path` with the given
 * multipart `fieldName`, then returns the parsed JSON body (raw) or throws a
 * user-facing Error. A 429 is surfaced as a RecognitionLimitError so the UI can
 * show the honest free-tier limit state for these flows too.
 *
 * THE FIELD NAME IS THE ROUTE'S CONTRACT and differs per route: `/api/hum` takes
 * `audio`, `/api/recognize-modern` takes `file`. A drift is a silent 400 on
 * device, so both call sites are pinned by src/services/uploadFieldContract.ts.
 */
async function postAudioMultipart(
  audioUri: string,
  path: string,
  fieldName: string,
  diagnostics?: CaptureNumbers | null,
): Promise<unknown> {
  const formData = new FormData();
  const filePart = buildAudioFilePart(audioUri);
  formData.append(fieldName, filePart as unknown as Blob);

  const deviceId = await getDeviceId();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method: "POST",
      body: formData,
      headers: uploadHeaders(deviceId, diagnostics),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("Request took too long. Please try again.");
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    let errBody: RecognitionError | null = null;
    try {
      errBody = (await response.json()) as RecognitionError;
    } catch {
      errBody = null;
    }
    if (response.status === 429) {
      throw new RecognitionLimitError(freeLimitMessage(errBody?.error));
    }
    throw new Error(errBody?.error || "Something went wrong. Please try again.");
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new Error("Something went wrong. Please try again.");
  }
  return json;
}

/**
 * POST /api/hum — hum/whistle/sing-to-search (the SoundHound-style Tier-1
 * differentiator). Uploads the recorded clip as multipart field `audio` (the
 * same field name as /api/recognize) and returns the normalized response. The
 * honest match/no-match decision lives in tier1.ts.
 */
export async function humToSearch(
  audioUri: string,
  diagnostics?: CaptureNumbers | null,
): Promise<HumResponse> {
  const json = await postAudioMultipart(audioUri, "/api/hum", "audio", diagnostics);
  const parsed = parseHumResponse(json);
  if (!parsed) {
    throw new Error("Couldn't read the hum-to-search result. Please try again.");
  }
  return parsed;
}

/**
 * POST /api/recognize-modern — modern-song recognition (the Tier-1
 * recognize→buy funnel). IMPORTANT GOTCHA: this endpoint expects the multipart
 * field named `file` (NOT `audio`). Returns normalized metadata for a
 * recognized copyrighted song (or an honest no-match). We never host or
 * provide any copyrighted file — only identity + metadata + a retailer link.
 */
export async function recognizeModernSong(
  audioUri: string,
  diagnostics?: CaptureNumbers | null,
): Promise<ModernResponse> {
  const json = await postAudioMultipart(
    audioUri,
    "/api/recognize-modern",
    "file",
    diagnostics,
  );
  const parsed = parseModernResponse(json);
  if (!parsed) {
    throw new Error("Couldn't read the recognition result. Please try again.");
  }
  return parsed;
}

/**
 * GET /api/daily-challenge — today's deterministic featured piece from the live
 * catalog. Returns null (never throws) when the endpoint is unreachable or the
 * response is malformed, so the Home card can show a retry state instead of a
 * placeholder piece.
 */
export async function fetchDailyChallenge(): Promise<DailyChallengePiece | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${BASE_URL}/api/daily-challenge`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const json: unknown = await response.json();
    if (!json || typeof json !== "object") return null;
    const d = json as Record<string, unknown>;
    if (!d.piece_id || !d.title) return null;
    return {
      id: String(d.piece_id),
      title: String(d.title),
      composer: String(d.composer ?? ""),
      genre: d.genre ? String(d.genre) : UNCATEGORISED_GENRE,
      difficulty: d.difficulty_label
        ? String(d.difficulty_label)
        : "Intermediate",
      sheetMusicUrl: d.sheet_music_url ? String(d.sheet_music_url) : undefined,
      // Practice-coach reference melody (slice 3). Absent from the catalog
      // today; the coach falls back to its bundled public-domain seeds.
      abc: d.abc ? String(d.abc) : null,
      audioUrl: d.audio_url ? String(d.audio_url) : undefined,
      isPublicDomain: !!d.is_public_domain,
      sheetMusicAvailable: !!d.sheet_music_available,
      difficultyGrade:
        typeof d.difficulty === "number" ? d.difficulty : null,
      catalog: d.catalog ? String(d.catalog) : null,
      challengeDate: d.date ? String(d.date) : undefined,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * GET /api/pieces/:id — the catalog's own record for one piece.
 *
 * Used by the History tab: a saved recognition stores only identity + date, so
 * tapping the row asks the catalog for the curated sheet URL (and the honest
 * public-domain / difficulty / ABC signals) to fill the piece page in. The
 * endpoint returns the SAME `sheet_music_url` the recognition response carries,
 * which is what makes a saved piece's sheet identical to a recognised one.
 *
 * Returns null — never throws — when the request fails, the response is
 * malformed, or the id is not a catalog id (modern-song saves use an ISRC or a
 * title, so the catalog has nothing for them). A null result means "the piece
 * page keeps its honest coming-soon/no-sheet state"; it is not an error the UI
 * should surface.
 */
export async function fetchPieceById(
  pieceId: string,
): Promise<CatalogPieceInfo | null> {
  if (!pieceId) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(
      `${BASE_URL}/api/pieces/${encodeURIComponent(pieceId)}`,
      {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      },
    );
    if (!response.ok) return null;
    const json: unknown = await response.json();
    if (!json || typeof json !== "object") return null;
    const body = json as Record<string, unknown>;
    if (body.success === false) return null;
    const piece = body.piece;
    if (!piece || typeof piece !== "object") return null;
    const p = piece as Record<string, unknown>;
    return {
      sheetMusicUrl: p.sheet_music_url ? String(p.sheet_music_url) : undefined,
      difficultyLabel: p.difficulty_label
        ? String(p.difficulty_label)
        : undefined,
      difficultyGrade: typeof p.difficulty === "number" ? p.difficulty : null,
      isPublicDomain:
        typeof p.is_public_domain === "boolean" ? p.is_public_domain : undefined,
      sheetMusicAvailable:
        typeof p.sheet_music_available === "boolean"
          ? p.sheet_music_available
          : undefined,
      catalog: p.catalog ? String(p.catalog) : null,
      abc: p.abc ? String(p.abc) : null,
      // THE HOSTED EDITION'S OWN FACTS (vc74 scope copy + CC-BY credit): the
      // same row fields `/api/pieces` serves, so a piece opened from History
      // reads the same scope sentence and the same CC BY credit as one opened
      // from search. Absent stays null — nothing is invented.
      pageCount:
        typeof p.page_count === "number" && Number.isFinite(p.page_count) && p.page_count > 0
          ? Math.round(p.page_count)
          : null,
      isComplete: typeof p.is_complete === "boolean" ? p.is_complete : null,
      instrument: p.instrument ? String(p.instrument) : null,
      editionSource: p.edition_source ? String(p.edition_source) : null,
      licence: p.licence ? String(p.licence) : null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * GET /api/pieces?q= — catalog search ("Find a piece").
 *
 * The query is typed by the user, so this is a plain catalog browse: no
 * confidence, no recognition. An empty/blank query is legal and returns the
 * catalog's own first page (the browse state).
 *
 * Throws a user-facing Error — carrying SEARCH_ERROR_MESSAGE — when the request
 * fails or the body is not a usable `/api/pieces` payload, so the screen can
 * show an honest error state with Retry. A successful response with zero rows is
 * NOT an error: it is the honest "no pieces match" state.
 */
export async function searchPieces(
  query: string,
  limit: number = CATALOG_SEARCH_LIMIT,
): Promise<CatalogSearchResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${BASE_URL}${buildSearchPath(query, limit)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(SEARCH_ERROR_MESSAGE);

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new Error(SEARCH_ERROR_MESSAGE);
    }

    // A malformed body is an error (Retry); an empty `pieces` array is a real
    // zero-result answer and is returned as such.
    const parsed = parseCatalogSearchResponse(json);
    if (!parsed) throw new Error(SEARCH_ERROR_MESSAGE);
    return parsed;
  } catch (err) {
    // Offline, DNS failure, abort/timeout and a bad body all collapse into the
    // one honest, retryable catalog error the screen knows how to render.
    if (err instanceof Error && err.message === SEARCH_ERROR_MESSAGE) throw err;
    throw new Error(SEARCH_ERROR_MESSAGE);
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * GET /api/pieces?limit=&offset= — ONE page of the catalog, for a caller that
 * needs the whole library rather than a search (v45 slice 3b: the Discover
 * style counts are derived from real rows, and a single page capped at 50 can
 * never describe a 536-piece catalog honestly).
 *
 * Same failure contract as `searchPieces`: a thrown Error carries
 * SEARCH_ERROR_MESSAGE so the caller can degrade to "no counts" instead of
 * showing a wrong number. The offset is appended here rather than added to
 * `buildSearchPath` so that helper's tested shape (and every existing caller of
 * it) is untouched.
 */
export async function searchPiecePage(
  query: string,
  limit: number = CATALOG_SEARCH_LIMIT,
  offset: number = 0,
): Promise<CatalogSearchResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  const safeOffset =
    Number.isFinite(offset) && offset > 0 ? Math.floor(offset) : 0;
  const path = `${buildSearchPath(query, limit)}${
    safeOffset > 0 ? `&offset=${safeOffset}` : ''
  }`;
  try {
    const response = await fetch(`${BASE_URL}${path}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(SEARCH_ERROR_MESSAGE);
    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new Error(SEARCH_ERROR_MESSAGE);
    }
    const parsed = parseCatalogSearchResponse(json);
    if (!parsed) throw new Error(SEARCH_ERROR_MESSAGE);
    return parsed;
  } catch (err) {
    if (err instanceof Error && err.message === SEARCH_ERROR_MESSAGE) throw err;
    throw new Error(SEARCH_ERROR_MESSAGE);
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Start a Stripe Checkout session for the given plan (price id) and device.
 * Returns the hosted checkout URL to open in a browser.
 *
 * BILLING MODE OFF → THIS FUNCTION CANNOT REACH STRIPE. The refusal is here,
 * in the only function that knows the endpoint, rather than in the screens: a
 * screen-level check is one new call site away from being bypassed, and a store
 * build that can still open a Stripe checkout for a digital good is the exact
 * submission Play's payments policy rejects. `src/services/billingModeGuard.ts`
 * fails the tier1 gate if this gate is removed, moved after the request, or if
 * any other module names the endpoint.
 */
export async function createCheckoutSession(
  priceId: string,
  deviceId: string,
): Promise<string> {
  if (!BILLING_ENABLED) {
    throw new Error(BILLING_DISABLED_MESSAGE);
  }
  const response = await fetch(`${BASE_URL}/api/create-checkout-session`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      priceId,
      deviceId,
      successUrl: `${BASE_URL}/subscription/success`,
      cancelUrl: `${BASE_URL}/subscription/cancel`,
    }),
  });

  const json = (await response.json()) as { url?: string; error?: string };
  if (!response.ok || !json.url) {
    throw new Error(json.error || "Could not start checkout.");
  }
  return json.url;
}

/** Entitlement state returned by GET /api/entitlement. */
export interface EntitlementStatus {
  pro: boolean;
  plan: string | null;
  currentPeriodEnd: string | null;
}

/** Check whether the device currently has an active (Pro) subscription. */
export async function checkEntitlement(
  deviceId: string,
): Promise<EntitlementStatus> {
  const response = await fetch(
    `${BASE_URL}/api/entitlement?device=${encodeURIComponent(deviceId)}`,
    { headers: { Accept: "application/json" } },
  );
  const json = (await response.json()) as EntitlementStatus & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(json.error || "Could not check subscription status.");
  }
  return { pro: !!json.pro, plan: json.plan ?? null, currentPeriodEnd: json.currentPeriodEnd ?? null };
}
