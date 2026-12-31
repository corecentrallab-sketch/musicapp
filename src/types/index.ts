/**
 * Core type definitions for NoteSnap.
 */

import type { SavedCaptureTake } from '../services/midiExport';
import type { PracticeVideoRef } from '../services/practiceVideoRef';

/**
 * The personal-melody marker on a History row (melody capture, owner 10-02).
 *
 * A row carrying this is the USER'S OWN tune — hummed, whistled or sung into the
 * capture window and kept on their device — not a recognized piece. That is why
 * it exists as its own block rather than as a flag on `capture`: the row is
 * re-openable as a MELODY (the capture window shows the take again) instead of
 * being sent to the piece page, where a melody id resolves to nothing at all.
 *
 * Honesty rules:
 *   • `audioUri` is the saved recording's own file in the app's documents
 *     directory (`melodyStore.persistMelodyAudio`) — or null when that copy
 *     could not be made, in which case the surface says the sound was not kept
 *     rather than promising a replay it cannot deliver;
 *   • `capturedAt` is the take's own capture time (the same stamp the row's
 *     `savedAt` carries), so the id, the row and the take can never disagree.
 */
export interface PersonalMelodyRef {
  audioUri: string | null;
  capturedAt: string;
}

/** Represents a recognized piece of music saved to History. */
export interface SavedPiece {
  id: string;
  title: string;
  composer: string;
  /** ISO date string when the piece was recognized/saved. */
  savedAt: string;
  /** Optional genre tag (e.g., "Classical", "Baroque", "Romantic"). */
  genre?: string;
  /** Optional difficulty rating 1-10. */
  difficulty?: number;
  /**
   * ADDITIVE (MIDI export Batch A): the user's own captured take, when this row
   * came from a hum/whistle/sing capture that was exported as MIDI. Absent on
   * every other row (and on every row saved before Batch A), so the History
   * "Export MIDI" action only ever appears where a real take exists.
   */
  capture?: SavedCaptureTake;
  /**
   * ADDITIVE (History dead-end sprint, owner 10-01): the licensed retailer links
   * a MODERN-song recognition was saved WITH, so the History row can still reach
   * the sheet music that was on offer when the user recognized it.
   *
   * This exists because the row used to carry identity only: the modern-match
   * retailer URLs were dropped at save time (a modern ISRC is not a catalog piece
   * id, so `GET /api/pieces/:id` returns nothing and nothing merged), and tapping
   * the saved row landed on the piece page's honest "🎼 Sheet music coming soon"
   * — a dead end at the exact moment the user wanted to buy (owner: "pressing the
   * sheet-music card must take the user AUTOMATICALLY TO PURCHASE").
   *
   * Honesty rules — the whole reason this is a SAVED value and not a lookup:
   *   • present ONLY on rows whose recognition actually carried a retailer URL,
   *     built by `modernPurchaseUrls()` (never invented, never guessed);
   *   • never filled in from the catalog — `mergeCatalogIntoDetail` cannot supply
   *     one (CatalogPieceInfo has no such field) and never clears one;
   *   • absent/null on public-domain, hum and find-a-piece saves: those rows keep
   *     today's behaviour, and on every row saved before this change.
   */
  purchaseUrls?: PurchaseUrls | null;
  /**
   * ADDITIVE (melody capture, owner 10-02): present ONLY on a row that came from
   * the melody-capture window — one of the user's OWN takes, kept on their device
   * ("stores the sound in history for the user to come back to it"). See
   * PersonalMelodyRef. Absent on every recognition row, so a row's tap routes to
   * the piece page exactly as before, and a melody row can never be mistaken for
   * a catalog piece (a melody id is not a piece id).
   */
  personalMelody?: PersonalMelodyRef | null;
  /**
   * ADDITIVE (practice video, owner GO 10-10, backlog a49fbe2d): present ONLY on
   * a row that came from filming a practice take — the video the user filmed,
   * paired (decision 5) with the take's own notes and audio that this row already
   * carries.
   *
   * Honesty rules — the whole reason the video is a PAIR and not a single file:
   *   • the notes are NEVER transcribed from the video. They come from the audio
   *     take (`capture`) exactly as every other take does; the video is the
   *     picture, and the surface says so (decision 4, own-take-only);
   *   • `uri` points at a file in the app's DOCUMENTS directory
   *     (`practiceVideoStore.persistPracticeVideo`) — never the recorder's cache,
   *     which is evictable and would leave this row pointing at a dead file;
   *   • the block is optional and additive, so deleting the video leaves the take,
   *     its notation and its PDF/MIDI exports working (the pair is independent);
   *   • absent on every recognition, hum and find-a-piece row, and on every row
   *     saved before this feature.
   */
  practiceVideo?: PracticeVideoRef | null;
  /**
   * ADDITIVE (v39 fix 3, owner 10-11): the USER'S OWN WORDS for one of their own
   * takes — "Notes" / "Name the take" on the History card, so a stack of their
   * recordings can be told apart later.
   *
   * Honesty rules, the same shape as the fields above:
   *   • it is only ever text the user typed (nothing generates it, nothing
   *     translates it) and it is normalised by `services/takeNotes.ts` before it is
   *     written, so a row holds either a real note or nothing at all;
   *   • it is present only on rows that ARE one of the user's takes (a melody row,
   *     a filmed take, or a row carrying a take's notes) — a recognized piece of
   *     published music has no take and gets no note;
   *   • absent on every row saved before this change, which keeps rendering exactly
   *     as it did.
   */
  takeNote?: string | null;
}

// ─── API types ─────────────────────────────────────────────────

/**
 * Purchase link URLs for a matched piece, keyed by retailer.
 *
 * The backend emits the OWNER-APPROVED retailers only, in priority order:
 * `sheetmusicdirect` (Sheet Music Direct, affiliate ID 67650 — PRIMARY, the
 * money path) and `musicnotes` (the BACKUP). Sheet Music Plus was dropped and JW
 * Pepper is not approved, so neither may appear here.
 *
 * A CTA must resolve through `primaryPurchaseUrl()` (src/services/purchaseCta.ts)
 * rather than naming a key — the app used to read `.musicnotes` by name, which
 * sent every in-app purchase to the backup retailer no matter what the backend
 * emitted. Both keys are optional because the backend omits one when it cannot
 * build it (the primary builder returns nothing for an empty query).
 *
 * A type alias (not an interface) on purpose: it carries an implicit index
 * signature, so the map can be passed straight to `primaryPurchaseUrl()`.
 */
export type PurchaseUrls = {
  sheetmusicdirect?: string;
  musicnotes?: string;
};

/** A single match result from the recognition API. */
export interface RecognitionMatch {
  piece_id: string;
  title: string;
  composer: string;
  catalog: string | null;
  confidence: number;
  album_art_url: string | null;
  sheet_music_url: string | null;
  tab_url: string | null;
  matched_at_s: number;
  /** True for public-domain pieces — these never get a purchase redirect. */
  is_public_domain: boolean;
  /** True only when a quality-gated score is served (PD pieces). */
  sheet_music_available: boolean;
  /** Null for public-domain pieces (we already serve the score). */
  purchase_url: PurchaseUrls | null;
  /**
   * The SECONDARY action for a LIBRARY/public-domain result (owner Q2/Q7,
   * ratified 10-02): the affiliate SEARCH link for this work's printed
   * arrangement, when the backend supplied one (the PD cross-check's
   * `affiliate_url`). It is never a primary purchase claim — for a public-domain
   * work `purchase_url` stays null and the FREE hosted score stays the offer; this
   * link is a quieter "get a printed arrangement" line beside it. Absent on every
   * other match, and never built by the app.
   */
  affiliate_url?: string | null;
}

/** Successful response from POST /api/recognize. */
export interface RecognitionResponse {
  success: true;
  matches: RecognitionMatch[];
  query_duration_ms: number;
  db_available: boolean;
  /** Fallback purchase link when no matches found. */
  purchase_url?: PurchaseUrls;
  /**
   * Present when the server declined to name a piece (evidence existed but was
   * ambiguous or too weak to present confidently). Empty matches + this reason
   * = honest "no confident match", never a wrong title.
   */
  no_confident_match_reason?: string;
  /**
   * Diagnostic echo from the server describing the audio it actually received
   * and decoded. Lets us compare what the phone uploaded vs what the server got
   * (byte size, decoded duration, decoded sample rate) to localise capture-path
   * defects. Absent on older/error responses.
   */
  received_audio?: {
    bytes: number;
    duration_s: number;
    sample_rate: number;
    format: string | null;
  };
  /**
   * ADDITIVE (bundle A, owner 10-02): which pass produced this success payload,
   * when it was NOT the microphone's ambient pass. The hum/whistle/sing fallback
   * maps its match into this same response shape
   * (`frontDoor.humMatchToResultResponse()`), and the ONE result surface reads the
   * marker to show the honest provenance kicker ("You hummed it — here it is")
   * instead of claiming it heard the music. A client-side marker in the same
   * spirit as `pd_routed_from`: it is set by US, never received from the server,
   * and absent means the ambient library pass.
   */
  result_provenance?: 'hum';
}

/** Error response from POST /api/recognize. */
export interface RecognitionError {
  success: false;
  error: string;
}

export type RecognitionResult = RecognitionResponse | RecognitionError;

// ─── Tier-1: Hum/whistle/sing-to-search (POST /api/hum) ───────

/** A single matched piece from the hum/whistle/sing-to-search API. The backend
 *  gates on "no confident-wrong": an empty matches array is an honest no-match,
 *  never a fabricated title. */
export interface HumMatch {
  piece_id: string;
  title: string;
  composer: string;
  /** 0-1 rounded confidence. */
  confidence: number;
}

/** Diagnostic contour stats echoed by POST /api/hum (how much melody was heard). */
export interface HumContourStats {
  notes: number;
  deltas: number;
  voiced_frames: number;
  total_frames: number;
  extracted_pitches?: number[];
  extracted_deltas?: number[];
}

/** Successful response from POST /api/hum. */
export interface HumResponse {
  success: true;
  matches: HumMatch[];
  query_duration_ms: number;
  db_available: boolean;
  contour_stats?: HumContourStats;
  /** Present when the server declined to name a piece (too weak/short) — the
   *  honest "hum a longer/clearer phrase" reason. */
  no_confident_match_reason?: string;
  /** On a NO-MATCH ONLY: the single best pre-gate similarity (0..1) against
   *  any skeleton, so the UI can band its feedback ("we were close" vs "we're
   *  not sure") WITHOUT a raw percentage. A bare score, never a title — the
   *  server never names a candidate it wouldn't confidently match. Absent on
   *  a successful match. */
  closestMatchConfidence?: number;
}

// ─── Tier-1: Modern-song recognition (POST /api/recognize-modern) ──

/** A recognized copyrighted song, with a retailer purchase URL for the
 *  official sheet music. We never host/provide a copyrighted file — only
 *  identity + metadata + a licensed-retailer link. */
export interface ModernMatch {
  song: string;
  artist: string;
  album?: string;
  isrc?: string;
  /**
   * THE REAL GENRE from the music-ID provider's own metadata ("Hard Rock",
   * "Modern Jazz", "Ambient"), mapped server-side from AudD's Apple Music /
   * Spotify blocks (owner request 09-25 — the result card used to hardcode
   * "Modern song"). ABSENT when the provider carried no genre; the app then
   * resolves through modernGenreLabel() and shows its honest generic category.
   */
  genre?: string;
  albumArtUrl?: string;
  composer?: string;
  matchConfidence: number;
  source: string;
  /**
   * The PRIMARY retailer page for this song (Sheet Music Direct, affiliate ID
   * 67650) — built by the backend, never by the app. Opened in our own in-app
   * shell on an explicit tap; a modern-song match NEVER auto-redirects.
   */
  retailerUrl?: string;
  /**
   * The SECONDARY retailer page (Musicnotes), also built by the backend — the
   * "Try Musicnotes" button on the interstitial. Attribution belongs to
   * `retailerUrl`; this is a backup path, not the money path.
   */
  musicnotesUrl?: string;
}

/** Successful response from POST /api/recognize-modern.
 *  `modern` is null and `recognized` is "none" when no song was matched. */
/**
 * The PD-library cross-check the BACKEND attaches to a modern recognition
 * (build #3, owner 09-25). The licensed provider identifies a RECORDING; when
 * that recording is of a public-domain work our own catalog holds (Lang Lang's
 * Für Elise), its free score is what the user came for — and the work must never
 * be presented as a modern song to buy. The server reaches that verdict by
 * matching the AudD title + composer surname against the pieces table and sends
 * this block ONLY when the mapping is confident (an ambiguous mapping is absent,
 * so the modern card stays honest).
 *
 * Every field is optional and unvalidated on the wire: `pdMatchFromModernResponse`
 * (src/services/pdRouting.ts) is the only reader, and it refuses anything it
 * cannot prove. Fields are snake_case because this is the server's payload.
 */
export interface PdMatchWire {
  id?: string;
  title?: string;
  composer?: string;
  catalog?: string;
  genre?: string;
  difficulty_label?: string;
  sheet_music_available?: boolean;
  sheet_music_url?: string;
  album_art_url?: string;
  affiliate_url?: string;
  confidence?: number;
  match_confidence?: number;
  /** Explicit PD flag; `false` vetoes the route (a future server veto). */
  is_public_domain?: boolean;
}

export interface ModernResponse {
  success: true;
  modern: ModernMatch | null;
  recognized: "modern" | "none";
  source: string;
  query_duration_ms: number;
  /**
   * The PD-library mapping for this recording, when the backend's cross-check
   * was confident. Present ⇒ the app renders OUR library card (free score) for
   * the work instead of the modern interstitial. ABSENT ⇒ an honest modern
   * match (never a guess).
   */
  pd_match?: PdMatchWire;
}

/** The states a recognition session can be in. */
export type RecognitionState =
  | "idle"
  | "recording"
  | "uploading"
  | "processing"
  | "success"
  | "no_match"
  | "error";

export interface CheckoutSessionResponse {
  url?: string;
  error?: string;
}

/** Navigation param list for the tab navigator. */
export type RootTabParamList = {
  Home: undefined;
  History: undefined;
  /** VC73 P1: the catalog search has its own top-level door. */
  FindPiece: undefined;
  Library: undefined;
  Editor: undefined;
  Settings: undefined;
};

/** Navigation param list for the root stack (tabs + full-screen readers). */
export type RootStackParamList = {
  Tabs: undefined;
  PdfViewer: { itemId: string };
  ScannedViewer: { itemId: string };
  ScanScore: undefined;
  CloudSync: undefined;
  Metronome: undefined;
  /**
   * Notation editor (transpose v1). Reachable from the Editor tab card and from
   * an `abc` row in the Library; both params are optional so either entry point
   * can pass only what it has:
   * - `sourcePieceId` — a bundled public-domain piece (src/data/abcScores.ts).
   * - `itemId` — a saved ABC library item, loaded as the piece to transpose.
   */
  NotationEditor: { sourcePieceId?: string; itemId?: string } | undefined;
  /**
   * The practice-video screen (owner GO 10-10, backlog a49fbe2d): the record
   * mode when opened from Practice Tools, and the playback/overlay surface when
   * a History row is named.
   */
  PracticeVideo: { rowId?: string } | undefined;
  /**
   * The tuner (owner APPROVED 10-10, backlog 2bbbbc8f). A practice tool with no
   * parameters: it opens on the microphone loop, reads one note at a time from
   * the device, and is reachable from the Practice Tools hub beside the
   * metronome.
   */
  Tuner: undefined;
  /**
   * THE FULL-SCORE READER (v39 Part 2, owner direction 10-11, backlog
   * 5e3dffd3): the entire transposed piece — every bar, start to finish — in its
   * own full-screen scrollable window, opened from the notation editor's
   * transposed view.
   *
   * Every param is serialisable on purpose (React Navigation requires it) and the
   * ABC travels as TEXT rather than as a reference: the score the user is looking
   * at in the editor is the score the reader must show, even if the library copy
   * changes underneath it. The labels the reader shows — the sample's bar count in
   * particular — are re-derived from `abc` itself (services/transposedScore.ts),
   * never passed in as a string that could drift from the score.
   */
  TransposedScoreReader: {
    /** The transposed ABC to render (the score itself). */
    abc: string;
    /** The piece's title; the saved copy's title adds the key and the shift. */
    title: string;
    /** The key the reader is showing (the ABC `K:` label). */
    keyLabel: string;
    /** Semitones from the original (0 = the piece's own key). */
    offset: number;
    /** Whether the caller says this score is a short bundled excerpt. */
    isSample: boolean;
    /**
     * THE HOSTED EDITION THIS PIECE CARRIES (owner brief 2026-12-13). The
     * catalog row's own `sheet_music_url` / `page_count` / `is_complete`, looked
     * up by the notation editor (services/hostedScore.ts). Present ⇒ the reader
     * serves the complete hosted score instead of the bundled melody; absent ⇒
     * the melody is shown, labelled as the excerpt it is.
     */
    hostedScoreUrl?: string | null;
    hostedPages?: number | null;
    hostedComplete?: boolean;
    /**
     * THE HOSTED EDITION'S IDENTITY (vc74 P0): `(pieceId, editionKind,
     * scoreRevision)`. The reader's share URI is keyed by it — never by the
     * title — and the hosted export is refused without it.
     */
    hostedEdition?: {
      pieceId: string;
      editionKind: 'hosted' | 'excerpt';
      scoreRevision: string;
    } | null;
    /**
     * THE CATALOGUE ROW'S OWN TITLE FOR THE HOSTED EDITION (vc79). The hosted
     * export is named by the row that hosts it ("Bagatelle in A Minor (Für
     * Elise)"), never by the bundled ABC's title, so the reader exports the same
     * name as the piece page. Absent/null → the reader's own `title` is used.
     */
    hostedTitle?: string | null;
    /**
     * THE HOSTED EDITION'S LICENCE AND SOURCE (vc74 CC-BY credit line): the
     * catalog row's `licence` and `edition_source`, looked up by the notation
     * editor alongside the hosted URL. A CC BY edition prints its credit line
     * over the hosted score; absent/null prints nothing.
     */
    hostedLicence?: string | null;
    hostedEditionSource?: string | null;
    /** The piece's composer, for the hosted score's own header. */
    composer?: string;
  };
};

// ─── Library (Phase 4a: import + local sheet music library) ──

/** Supported kinds of items in the local library. */
export type LibraryKind =
  | 'pdf'
  | 'musicxml'
  | 'midi'
  | 'guitarpro'
  | 'scanned'
  /**
   * ABC notation text (`.abc`) — the notation editor's save format. The score
   * text lives in the item's `fileUri` (like every other single-file kind), so
   * abc copies rename/share/sync/delete through the same paths as the rest.
   */
  | 'abc';

/** A persistent entry in the local sheet music library. */
export interface LibraryItem {
  id: string;
  kind: LibraryKind;
  /** Display title (derived from filename, or user-supplied). */
  title: string;
  /** Single file (pdf/musicxml/midi/guitarpro/abc), stored in app documents. */
  fileUri?: string;
  /** Ordered page images for a scanned score. */
  pageUris?: string[];
  /** PDF page count or scanned page count. 0 until known (pdf). */
  pageCount: number;
  /** First page thumbnail (scanned scores). */
  thumbnailUri?: string;
  /** Total file size in bytes. */
  sizeBytes: number;
  /** ISO date string when the item was imported. */
  createdAt: string;
  /**
   * ADDITIVE (v39 fix 1a, owner 10-11: "after taking a photo the app minimises
   * itself back to the menu — the photo never persists"): true while a camera
   * scan is STILL OPEN. Each captured page is written into the library the moment
   * it is taken, so the item is real and visible even if the capture screen goes
   * away; this flag is what lets the scan screen offer to carry on with the scan
   * the user started instead of leaving a half-made score looking finished.
   * Absent (undefined) = a finished scanned score, and every pre-v39 row.
   */
  scanSessionOpen?: boolean;
  /**
   * ADDITIVE (v37 item 4, backlog d9d458bb): the CATALOG PIECE this row is a copy
   * of, when the row was written by "Save to library" on a public-domain result
   * card or piece page (services/pieceLibrarySave.ts) rather than picked, scanned
   * or synced.
   *
   * It exists so the save action can be idempotent and honest: the surface reads
   * the registry for this id and shows its real "Saved to library" state, and a
   * second tap can never write a duplicate row. Absent on every imported, scanned
   * and synced item, which keep exactly the behaviour they had.
   */
  sourcePieceId?: string;
  /**
   * ADDITIVE (owner 2026-11-24, option A): the practice TAKE this row is a copy
   * of, when the row was written by "Save to library" on a take result card or on
   * a History row (`addAbcToLibrary` with a `takeId`).
   *
   * History keeps every take the user plays; Library keeps only the ones they
   * deliberately save. This field is what makes the take's save action
   * idempotent — the registry is read for this id, the surface shows the real
   * "Saved to library" state, and a second tap (or a save from the other
   * surface) can never write a duplicate. Absent on every other row.
   */
  sourceTakeId?: string;
}

// ─── Catalog search ("Find a piece", GET /api/pieces?q=) ──────

/**
 * One catalog row from `GET /api/pieces?q=` — the live public-domain/classical
 * catalog search behind the "Find a piece" screen. This is a browse/search
 * shape, not a recognition result: it carries no confidence (nothing was
 * heard), only what the catalog knows about the piece.
 *
 * All fields mirror the API's own JSON one-to-one (raw snake_case is mapped in
 * services/catalogSearch.ts). `sheetMusicUrl` is null whenever the catalog has
 * no curated, quality-gated score — the UI must say "Coming soon" rather than
 * offer a link.
 */
export interface CatalogPiece {
  id: string;
  title: string;
  composer: string;
  /**
   * The catalog's era tag (e.g. "Baroque", "Romantic"), or null when the row
   * carries none. OPTIONAL on purpose (v45 slice 3b): the field is served by
   * /api/pieces only once the backend's 3a slice is live, so every reader must
   * treat "absent" exactly like "null" — never default it to a value.
   */
  genre?: string | null;
  /** Catalog number (e.g. "WoO 59", "BWV 971"), or null when unknown. */
  catalog: string | null;
  /** Raw catalog grade 1-10, or null when the catalog has none. */
  difficulty: number | null;
  /** Human label ("Beginner" | "Intermediate" | "Advanced"), or null. */
  difficultyLabel: string | null;
  isPublicDomain: boolean;
  /**
   * `pieces.is_complete` as `/api/pieces` serves it (slice 5a, vc74 P0): TRUE
   * only where a human verified THIS edition is the complete work. Null means
   * unmeasured — never a claim, and never a denial.
   */
  isComplete?: boolean | null;
  /** `pieces.page_count` — the row's own page count, or null when unmeasured. */
  pageCount?: number | null;
  /** `pieces.verified_at` — the date a human read this edition, or null. */
  verifiedAt?: string | null;
  /**
   * `pieces.instrument` — what the hosted edition is written for ("Guitar",
   * "Piano"), or null when the row carries none (VC74 P1 #2).
   */
  instrument?: string | null;
  /** `pieces.edition_source` — which edition this is, or null (VC74 P1 #2). */
  editionSource?: string | null;
  /**
   * `pieces.licence` — the hosted edition's licence as `/api/pieces` serves it
   * ("CC BY 3.0", "Public Domain"), or null when the row carries none. A CC BY
   * row earns the credit line on the piece page (`hostedScoreCredit`).
   */
  licence?: string | null;
  sheetMusicAvailable: boolean;
  sheetMusicUrl: string | null;
  albumArtUrl: string | null;
  /**
   * ADDITIVE (audit F2): the row's SECOND retailer door — a Virtual Sheet Music
   * SEARCH pre-filled with this row's own title, tagged `af=notesnap`, built by
   * the BACKEND (`affiliate_fallback_url` on every `/api/pieces` row) and never
   * by the app. It exists because Sheet Music Direct does not stock ~37% of the
   * catalogue, so the primary search can dead-end.
   *
   * Absent/null when the catalog carries none — the piece page then renders no
   * second line at all (never a dead link).
   */
  affiliateFallbackUrl?: string | null;
}

/** Represents a music recommendation shown in the Home feed. */
export interface Recommendation {
  id: string;
  title: string;
  composer: string;
  /** Plain-language reason this was recommended. */
  reason: string;
  /** Cover art URL (freely licensed). */
  coverArtUrl?: string;
}

// ─── Onboarding ───────────────────────────────────────────────

export type Instrument = 'piano' | 'guitar' | 'both';
export type SkillLevel = 'beginner' | 'intermediate' | 'advanced';
export type Genre = 'classical' | 'jazz-ragtime' | 'folk-traditional';

export interface OnboardingAnswers {
  instrument: Instrument;
  level: SkillLevel;
  genres: Genre[];
  completedAt: string; // ISO date string
}

// ─── Streaks ──────────────────────────────────────────────────

export interface StreakData {
  currentStreak: number;
  lastPracticeDate: string | null; // ISO date string (YYYY-MM-DD)
  bestStreak: number;
}

// ─── Achievements ─────────────────────────────────────────────

export interface Badge {
  id: string;
  name: string;
  description: string;
  emoji: string;
  earnedAt?: string; // ISO date string, set when earned
}

// ─── Weekly Goals ─────────────────────────────────────────────

export interface WeeklyGoal {
  target: number;
  current: number;
  weekStart: string; // ISO date string (Monday)
}

// ─── Daily Challenge ──────────────────────────────────────────

export interface DailyChallengePiece {
  id: string;
  title: string;
  composer: string;
  genre: string;
  difficulty: string; // "Beginner" | "Intermediate" | "Advanced"
  description?: string;
  /** Optional URL to sheet music PDF (served via the api/sheets proxy). */
  sheetMusicUrl?: string;
  /**
   * Optional ABC reference melody for the practice coach (slice 3). Populated
   * by the backend when the catalog has note-level data for the piece
   * (`melody_skeletons.abc`); when absent the coach falls back to the bundled
   * public-domain seeds and, failing that, says so honestly.
   */
  abc?: string | null;
  /**
   * Optional URL to a public-domain score audio preview for the practice
   * player (loop + time-stretch). Populated by the backend when available;
   * null/absent means "no curated audio yet".
   */
  audioUrl?: string;
  /** Honest availability signals from the catalog (never invented client-side). */
  isPublicDomain?: boolean;
  sheetMusicAvailable?: boolean;
  /** Raw catalog grade (1-10) when the catalog has one. */
  difficultyGrade?: number | null;
  /** Catalog number, e.g. BWV 846. */
  catalog?: string | null;
  /** `pieces.instrument` — what a hosted edition is for, or null (VC74 P1 #2). */
  instrument?: string | null;
  /** `pieces.edition_source` — which edition is hosted, or null (VC74 P1 #2). */
  editionSource?: string | null;
  /**
   * `pieces.licence` — the hosted edition's licence ("CC BY 3.0", "Public
   * Domain"), or null when the row carries none. A CC BY row earns the credit
   * line beside the hosted score.
   */
  licence?: string | null;
  /**
   * `pieces.page_count` and `pieces.is_complete` — the hosted edition's own
   * page count and its explicit human verification statement, as the catalog
   * row serves them. Null/absent = unmeasured: no claim, and no page count.
   */
  pageCount?: number | null;
  isComplete?: boolean | null;
  /** The date this piece was featured for (YYYY-MM-DD). */
  challengeDate?: string;
  /**
   * ADDITIVE (History dead-end sprint, owner 10-01): the licensed retailer links
   * the piece was saved with, when it came from a MODERN-song recognition.
   *
   * The piece page needs them for two surfaces that would otherwise be dead ends:
   * the sheet-music card (a modern song has no curated score we may host, so the
   * card becomes the purchase link — owner: "pressing the sheet-music card must
   * take the user AUTOMATICALLY TO PURCHASE") and the coached-practice card's
   * reference-melody state (we never host a copyrighted melody; the official page
   * plays it). Absent on every public-domain / catalog / daily-challenge piece
   * and on rows saved before this change, which keep their honest states.
   */
  purchaseUrls?: PurchaseUrls | null;
  /**
   * ADDITIVE (audit F2): the piece page's SECOND retailer door — the row's own
   * backend-built Virtual Sheet Music search (`affiliate_fallback_url`), tagged
   * `af=notesnap`. Rendered as a quiet line under the primary money CTA, through
   * the same in-app shell, and validated by `services/vsmFallbackDoor.ts`.
   *
   * Present only when the catalog supplied one (every `/api/pieces` row does);
   * absent/null on a modern-song save, a hum row and a find-a-piece row that
   * carried none — the page then renders no second line at all.
   */
  affiliateFallbackUrl?: string | null;
}
