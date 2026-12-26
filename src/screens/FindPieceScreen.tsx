/**
 * FindPieceScreen — "Find a piece": search the NoteSnap catalog by title or
 * composer, straight from the live catalog endpoint `GET /api/pieces?q=`.
 *
 * Why this screen exists: recognition (audio + hum) needs the user to already
 * have the music in the room or in their head. A learner who simply knows the
 * name of a piece — "Für Elise", "Beethoven" — had no way in. This is that way
 * in, and it is also how the sheet-music-ready part of the catalog gets
 * discovered (real curated scores → the piece page → practice).
 *
 * THE SEARCH BOX NOW RESOLVES TO A MONEY PATH (owner direction 10-01): "the front
 * page search box should show results for everything in both internal results of
 * search and external affiliate results for search from notesnap". So while a
 * non-empty query is active the screen shows TWO result sets:
 *   • our own public-domain / classical catalog (the free, in-app offer), and
 *   • an "Official sheet music" section — the licensed retailers, deep-linked
 *     with the query the user typed (Sheet Music Direct with the affiliate id,
 *     plus the UX-only Musicnotes CTA), opened in the shared in-app browser shell
 *     on an explicit tap only.
 * The section is gated on the QUERY, never on our own results: a song our library
 * does not hold at all ("Fields of Gold") is exactly the case the money path
 * exists for, so the zero-match state points straight at it instead of stopping
 * at "no match" (plan 09-28: "any search in NoteSnap should not be a dead end").
 *
 * Behaviour:
 *   • empty query → the catalog's own first page (the browse state), no external
 *     section (nothing to search for);
 *   • ~300 ms debounce per settled query, newest response wins (a slow request
 *     for "fur" can never overwrite the results for "für elise");
 *   • no match  → "No pieces match — try another title or composer" PLUS the
 *     retailer section with the honest "not in our free library" hint — but only
 *     after the TYPO LADDER has been tried (v33 §F3): the user's own words first,
 *     then the model's variants of them, re-run through this same catalog search;
 *     when a variant is what matched, `retryNoticeLine` says so above the list and
 *     the honesty of the empty state is preserved when nothing matched;
 *   • failure   → honest error with a Retry button (never an empty list);
 *   • sheet badge → "🎼 Sheet music" only when the catalog really has a
 *     curated score, otherwise "Coming soon" (no invented links);
 *   • tapping a row opens PieceDetailScreen in place, exactly like History and
 *     the hum flow do, and best-effort fills in the catalog's coach data;
 *   • tapping a retailer card opens that retailer's OWN search page (previews +
 *     checkout live there) inside our app shell — we host and cache nothing.
 *
 * The logic (parsing, sorting, URL building, row → detail mapping, and the
 * external-section decision) lives in services/catalogSearch.ts and
 * services/searchExternal.ts and is unit-tested; this screen is a thin caller.
 * The wiring itself is guarded by services/searchExternalContract.ts.
 */
import { useThemedStyles } from '../services/themeStore';
import { colors, radius, spacing } from '../theme/tokens';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Keyboard,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fetchPieceById, searchPieces } from '../services/api';
import { PUBLIC_DOMAIN_ABC_SCORES } from '../data/abcScores';
import { MelodyExcerptRow } from '../components/MelodyExcerptRow';
import {
  MELODY_EXCERPT_SECTION_HINT,
  matchingMelodyExcerpts,
  melodyExcerptResultsHeader,
  melodyExcerptRows,
  type MelodyExcerpt,
} from '../services/melodyExcerpts';
import {
  CATALOG_SEARCH_DEBOUNCE_MS,
  NO_MATCH_MESSAGE,
  SEARCH_ERROR_MESSAGE,
  catalogPieceToDetail,
  normalizeQuery,
  resultsHeaderText,
  sheetBadgeLabel,
  sortPiecesForDisplay,
} from '../services/catalogSearch';
// Typo tolerance (v33 §F3, owner 10-04: "Toccata & Fugue does not surface, even
// when typed as a common misspelling like 'toccatta and fugue'"). The ladder and
// the honest notice come from the model — this screen may not invent either.
import { queryVariants, rankFuzzyMatches, retryNoticeLine, SUBSTITUTE_MIN_SCORE } from '../services/fuzzySearch';
import {
  EXTERNAL_NO_MATCH_HINT,
  externalSearchSection,
  sheetMusicDirectSearchUrl,
} from '../services/searchExternal';
import { SearchExternalSection } from '../components/SearchExternalSection';
// v49 — THE SEARCH KEY IS ALWAYS AN ACTION (owner report 11-03: "Find a Piece does
// not work on home page and second page… Dead on both"). The field used to bind
// `onSubmitEditing` to `undefined` for every TYPED query, so the keyboard's Search
// key was a silent no-op. The decision now lives in services/searchSubmit.ts
// (pure, tier1-tested) and the zero-match copy in services/searchNoMatch.ts, so
// neither can drift back into the screen. Guarded by services/searchSubmitContract.ts.
import { planSearchSubmit } from '../services/searchSubmit';
import { noMatchState } from '../services/searchNoMatch';
// v51 (owner item 12) — the zero-match CTA now carries its OWN affiliate
// disclosure directly beneath it, as a sibling of the button: the CTA moved above
// the explanation, and the disclosure must still render outside the tap target.
// Same constant the rest of the money path uses (one spelling, one place).
import { AFFILIATE_DISCLOSURE } from '../services/v471bMoneyCta';
// The affiliate CTR pair: `find_piece` for THIS screen's own zero-match CTA, and
// the caller-supplied door (`entrySurface`) for the retailer panel's card.
import { trackAffiliateCta, type AffiliateCtaSurface } from '../services/affiliateCtaEvents';
// ── v46 CORRECTIVE: THIS SCREEN **IS** DISCOVER ──────────────────────────────
// The ratified v45 design puts the genre surface HERE, not on Home: "Home
// (minimal) → Discover (five families + money rows) → family screen", and
// V45-HOME-NOTES.md:199 spells Discover out as "FindPieceScreen, extended" —
// title row, search field, BROWSE BY STYLE, the five family tiles, then the money
// rows ("Any song — official sheet music", "Browse the free library").
//
// v45 slice 3b shipped that block inside HomeScreen's ScrollView instead, so the
// owner's device pass read the door as "home and discover are on one page". It
// moved here in v46, handlers, real counts and family-screen mount included.
// Everything rendered below still comes from services/genreFamilies.ts (pure,
// tier1-tested) — this screen wires it and invents no copy, no count and no URL.
// The hosting is guarded in BOTH directions by services/v46DiscoverHosting.ts:
// the gate fails if these markers come back to HomeScreen, AND it fails if this
// screen loses the grid, the money chips or the family-screen mount.
import { DiscoverStyles } from '../components/DiscoverStyles';
import { FamilyScreen } from '../components/FamilyScreen';
import { DISCOVER_LAYOUT, type EraCounts, type FamilyId } from '../services/genreFamilies';
import { loadGenreCounts } from '../services/genreCountsStore';
import {
  BROWSE_LIBRARY_ACCESSIBILITY_LABEL,
  BROWSE_LIBRARY_HINT,
  BROWSE_LIBRARY_LABEL,
  FRONT_DOOR_BETA_NOTE,
  bandFacets,
  FRONT_DOOR_FACET_FLAGS,
} from '../services/frontDoorBands';
// v43 ITEM C4 — THE CAMERA DOOR IS GONE FROM THIS SCREEN (owner decision 10-20).
// The app has ONE way to photograph a score: Library "+" → Add Music → Scan
// score, which saves the pages to the library AND resolves a cover's title. The
// "📷 Scan a cover" row, its modal mount, its handlers and its label were
// removed here, so there is no second camera surface and no second search path.
import { PurchaseWebView } from '../components/PurchaseWebView';
import { mergeCatalogIntoDetail } from '../services/historyPiece';
import { PieceDetailScreen } from './PieceDetailScreen';
import { useHardwareBack } from '../hooks/useHardwareBack';
import {
  OCR_PREFILL_EMPTY_NOTE,
  OCR_PREFILL_SEARCH_CTA,
  OCR_PREFILL_WAITING_LINE,
  canConfirmOcrPrefill,
  initialOcrPrefillState,
  ocrPrefillNote,
} from '../services/ocrPrefill';
import type { CatalogPiece, DailyChallengePiece, RootStackParamList } from '../types';

type Status = 'prefill' | 'loading' | 'ready' | 'empty' | 'error';

interface FindPieceScreenProps {
  /**
   * The way OUT of an in-place mount (Home's door, the Library's "Browse online
   * library" row, a scan's lookup). OPTIONAL since VC73 P1: this screen is also a
   * TOP-LEVEL TAB ("Find a Piece"), and a tab has nothing to close. When no
   * handler is passed the Back control is not rendered at all — a lever with no
   * destination is not a lever (§E.1.1) — and hardware BACK falls through to the
   * navigator instead of being swallowed.
   */
  onClose?: () => void;
  /**
   * ADDITIVE (v39 fix 1b): the words a scanned page produced, when the caller is
   * the scan flow. Optional, so every existing door is unchanged; a caller that
   * passes nothing gets the same empty search box it always had.
   */
  initialQuery?: string;
  /**
   * ADDITIVE (v45 slice 4, owner 2026-10-26 — "scan → OCR → auto-search"). The
   * scan flow's lookup: when the classifier proved this photo is a COVER, the read
   * is good, and it named a piece we hold, the words below are a CONFIRMED title
   * rather than a proposal, so this screen searches them straight away.
   *
   * It is never silent. The plan carries the headline ("Looking up “X” for you")
   * and the dismiss label, both printed above the results, and the dismiss puts the
   * user back on the camera with the resolve page still open. Nothing here touches
   * a retailer: a store is only ever reached by tapping a result row, which is the
   * 08-24 no-auto-redirect rule.
   */
  autoSearchNotice?: { headline: string; dismissLabel: string } | null;
  /** The way out of a lookup the app started: back to the scan, in control. */
  onDismissAutoSearch?: () => void;
  /**
   * v46 DEFECT FIX (owner 10-28) — "Browse what is free now" STAYS IN DISCOVER.
   *
   * The row lives on this screen (the Discover surface) and used to be handed a
   * caller-owned handler that closed the search and ran `navigation.navigate(
   * 'Library')` — so asking for the free public-domain scores landed the user in
   * their own saved library, a screen holding none of them. The destination is
   * this screen's OWN browse state (an empty query, which loads the catalog's
   * first page = the free scores), so the row now needs no injected handler at
   * all: `handleBrowseFreeScores` clears the family/query and scrolls that list
   * into view. There is deliberately NO `onBrowseLibrary` prop any more — a caller
   * cannot re-point the free-scores lever at a non-free-scores surface.
   *
   * ── v46 CORRECTIVE — whether this mount is a DISCOVER surface at all ──
   *
   * Default TRUE (omit it): the Home door's hand-off, where the design says
   * Discover = this screen. Pass FALSE to get the plain search screen.
   *
   * The scan / OCR flows do not need to pass anything and are not disturbed:
   * they hand in a query (`initialQuery` and, when the app started the lookup,
   * `autoSearchNotice`), and the Discover block only renders on an EMPTY query —
   * the browse state. A query means the user is searching, so the results (and
   * the retailer section that always accompanies them) get the screen.
   */
  showDiscover?: boolean;
  /**
   * WHICH DOOR OPENED THIS SCREEN (affiliate measurement).
   *
   * The Sheet Music Direct card in this screen's retailer section is the same
   * component wherever it is rendered, so the DOOR is the only thing that makes
   * the affiliate number readable: `home_front_door` (Home's "Find a song" bar),
   * `cover_scan` (a photographed cover's lookup) or `search_external` (the
   * library's own search door — the default, so an un-updated caller is labelled
   * honestly rather than mislabelled). It labels the panel's CTA only; the
   * zero-match CTA below is this screen's OWN surface (`find_piece`).
   */
  entrySurface?: AffiliateCtaSurface;
}

export const FindPieceScreen: React.FC<FindPieceScreenProps> = ({
  onClose,
  initialQuery,
  autoSearchNotice,
  onDismissAutoSearch,
  showDiscover = true,
  entrySurface = 'search_external',
}) => {
  const { styles, theme } = useThemedStyles(baseStyles);
  /**
   * A query handed in by the caller (v39 fix 1b: a scanned page's own words).
   *
   * IT IS A PROPOSAL, NOT A QUERY (v42 fix D — owner, v41 device pass 10-20: a
   * photographed Bohemian Rhapsody score prefilled the box with
   * "a-thy,Be-cause I'm Freddie Mercury" and the screen searched it immediately,
   * landing on "No Match" for words the user never typed). `prefillPending` is
   * TRUE while the field holds words the app read off a photo: the debounced
   * search below refuses to run in that state, an honest line says where the
   * words came from, and the one control (`OCR_PREFILL_SEARCH_CTA`) turns them
   * into a search — after the user has had a chance to SEE and EDIT them.
   *
   * A caller that passes nothing (every other door: the Home search, the library,
   * the cover-scan confirm on a typed flow) starts with `pending: false` and gets
   * exactly the type-ahead screen it always had.
   */
  const [query, setQuery] = useState(() => initialOcrPrefillState(initialQuery).query);
  /**
   * v45 SLICE 4 — THE ONE EXCEPTION TO THE PROPOSAL STEP, and it is not silent.
   * A prefilled read starts PENDING (v42 fix D) so a photo's words never become an
   * invisible query. The scan flow may hand in an `autoSearchNotice` only when
   * services/scanClassify's gate fired — the photo is a COVER, the read is 'good',
   * AND it named a piece we hold — so the words are a confirmed title, not a
   * proposal: this starts unpending and the lookup runs. The notice above the
   * results says so and cancels it.
   */
  const [prefillPending, setPrefillPending] = useState(() =>
    autoSearchNotice ? false : initialOcrPrefillState(initialQuery).pending,
  );
  const [pieces, setPieces] = useState<CatalogPiece[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<Status>('loading');
  // The honest "which query actually found these" line (v33 §F3). Set ONLY when
  // the user's own words found nothing and a variant of them did — never on a
  // first-try hit, where there is nothing to explain.
  const [retryNotice, setRetryNotice] = useState<string | null>(null);
  // Bumped by the Retry button to re-run the current query.
  const [reloadToken, setReloadToken] = useState(0);
  /**
   * v49 — THE VISIBLE ANSWER TO AN EMPTY SUBMIT. A submit always produces a state
   * change; when there is nothing to search for, the change is this line (plus the
   * cursor going back in the field). Without it an empty submit would be the same
   * silent no-op the owner reported, just on a different input.
   */
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);
  /**
   * v49 — "RUN IT NOW". Raised by the submit handler, read once by the debounced
   * effect below: an explicit submit must not wait out the type-ahead debounce (a
   * user who presses Search is not still typing). Cleared the moment it is read,
   * so typing afterwards is debounced exactly as before.
   */
  const searchImmediatelyRef = useRef(false);
  // Full-screen piece page for a tapped row (rendered in place, like History).
  const [showDetail, setShowDetail] = useState<DailyChallengePiece | null>(null);
  // The licensed retailer the user tapped (opened in the in-app shell). Never
  // set by anything but a tap — no auto-redirect (owner 08-24).
  const [retailerUrl, setRetailerUrl] = useState<string | null>(null);
  // v33 §H: the cover-photo flow (camera → confirm → THIS screen's search). It is
  // opened only by the affordance's own tap, and it adds no second search: the
  // confirmed text is written into `query`, the field the user types into.
  // Guards against a stale response replacing newer results.
  const searchRequestRef = useRef(0);
  const detailRequestRef = useRef(0);
  // v46: the field's own ref, so a Discover money row can put the cursor in it
  // when there is nothing to search yet (no invented query, no store redirect).
  const searchInputRef = useRef<TextInput>(null);
  // v49 — the one results scroller (declared here because the submit handler,
  // defined below, returns the user to the top of the answer on every submit).
  const resultsScrollRef = useRef<ScrollView>(null);

  // ── v46 CORRECTIVE: the Discover surface's real numbers (moved from Home) ──
  // `familyCounts` starts null and stays null if the catalog cannot be read, so
  // every count on a tile is OPTIONAL by construction: no data → no numbers.
  const [familyCounts, setFamilyCounts] = useState<{
    total: number;
    eras: EraCounts | null;
  } | null>(null);
  // The family whose screen is open, or null. One in-place flow, one family.
  const [selectedFamily, setSelectedFamily] = useState<FamilyId | null>(null);
  // The facet chips whose backing content exists today (the guitar facet stays
  // OFF: frontDoorBands.guitarContentAvailable is false until a screen surfaces
  // the audited PD guitar batch — an absent facet beats a "coming soon" chip).
  const facets = bandFacets(FRONT_DOOR_FACET_FLAGS);

  // ─── Bundled melody excerpts (vc74 P1 #4) ────────────────────
  //
  // The eight ABC melodies built into the app (src/data/abcScores.ts) are NOT
  // catalogue rows — the live catalogue holds none of "Twinkle", "Greensleeves",
  // "Jingle Bells", "Happy Birthday" or "Anvil Chorus", so a search for them
  // answered "No pieces match" while the excerpt sat in the app unfound. They
  // are matched here from the user's own words (title or composer, accents
  // folded) and drawn with the shared MelodyExcerptRow — every row labelled
  // "Bundled melody excerpt — N bars. Not the whole piece.", never the
  // catalogue's "Sheet music" badge. A tap opens the bundled score in the
  // notation editor by its own id. On an empty query (the browse state) all
  // eight are listed, so they are discoverable without knowing a title.
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const trimmedQuery = query.trim();
  const melodyExcerpts = useMemo(
    () =>
      prefillPending
        ? []
        : trimmedQuery.length === 0
          ? melodyExcerptRows(PUBLIC_DOMAIN_ABC_SCORES)
          : matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, trimmedQuery),
    [prefillPending, trimmedQuery]
  );

  const handleOpenMelodyExcerpt = useCallback(
    (excerpt: MelodyExcerpt) => {
      navigation.navigate('NotationEditor', { sourcePieceId: excerpt.id });
    },
    [navigation]
  );

  // Debounced catalog search: one request per settled query.
  useEffect(() => {
    // THE OCR GATE (v42 fix D): words the app READ are never searched until the
    // user has acted on them. This is the one place a prefilled query could have
    // become an invisible auto-query — it returns before the request is even
    // scheduled, so nothing leaves the device for a proposal.
    if (prefillPending) {
      setStatus('prefill');
      return;
    }
    const trimmed = normalizeQuery(query);
    const typed = trimmed;
    const token = ++searchRequestRef.current;
    setStatus('loading');

    // v49 — AN EXPLICIT SUBMIT SKIPS THE WAIT, IT DOES NOT SKIP THE SEARCH.
    // The debounce exists for TYPING (one request per settled query); a user who
    // pressed the keyboard's Search key has finished typing, so the request goes
    // out at once. The flag is consumed here, so the next keystroke is debounced
    // exactly as before — and because the token is bumped above, a submit on
    // unchanged words is still a fresh request rather than a silent no-op.
    const immediate = searchImmediatelyRef.current;
    searchImmediatelyRef.current = false;

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await searchPieces(trimmed);
          if (token !== searchRequestRef.current) return;
          const sorted = sortPiecesForDisplay(res.pieces);

          // ── The typo ladder (v33 §F3) ──
          // The user's own words are always tried FIRST (above). Only when they
          // find nothing does the screen re-run the SAME catalog search with the
          // model's variants, in the model's order, and rank what comes back. The
          // winner is what the user sees, and the notice names the query that
          // actually matched — no silent substitution, no invented results.
          //
          // v39 fix 1 (owner 10-11, the money path): the ranking is against THE
          // USER'S OWN WORDS and a substitute must clear `SUBSTITUTE_MIN_SCORE`.
          // Ranked against the variant, the single-token rung scored every row of
          // a common word 1.0 — so a cover scan whose read matched nothing could
          // come back holding a DIFFERENT piece, and that row is what carries the
          // retailer link. A substitute that answers only one of the user's words
          // is now no result at all: the honest empty state stands.
          if (sorted.length === 0 && typed.length > 0) {
            for (const variant of queryVariants(typed)) {
              if (variant === typed) continue;
              const retry = await searchPieces(variant);
              if (token !== searchRequestRef.current) return;
              const ranked = rankFuzzyMatches(typed, sortPiecesForDisplay(retry.pieces), {
                minScore: SUBSTITUTE_MIN_SCORE,
              });
              if (ranked.length > 0) {
                const matched = ranked.map((entry) => entry.item);
                setPieces(matched);
                setTotal(matched.length);
                setRetryNotice(retryNoticeLine(typed, variant));
                setStatus('ready');
                return;
              }
            }
            // Every variant came up empty too: the honest empty state stands, with
            // the retailers below it (the no-dead-end rule from 09-28).
            setPieces([]);
            setTotal(0);
            setRetryNotice(null);
            setStatus('empty');
            return;
          }

          setPieces(sorted);
          setTotal(res.total);
          setRetryNotice(null);
          setStatus(sorted.length === 0 ? 'empty' : 'ready');
        } catch {
          if (token !== searchRequestRef.current) return;
          setPieces([]);
          setTotal(0);
          setRetryNotice(null);
          setStatus('error');
        }
      })();
    }, immediate ? 0 : CATALOG_SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query, reloadToken, prefillPending]);

  // v49 — the empty-submit notice belongs to the empty field it was raised on: the
  // moment the user types anything it has been answered and must go.
  useEffect(() => {
    setSubmitNotice(null);
  }, [query]);

  /**
   * Open a search result on the piece page. The row already carries the
   * catalog's identity, difficulty and curated sheet URL, so the page opens
   * instantly; the /api/pieces/:id lookup afterwards only fills in what the
   * search row does not carry (the coach's ABC reference melody). A failed
   * lookup leaves the page as it is — never an error, never a blocked tap.
   */
  const handleOpenPiece = useCallback((piece: CatalogPiece) => {
    const token = ++detailRequestRef.current;
    setShowDetail(catalogPieceToDetail(piece));
    void fetchPieceById(piece.id).then((info) => {
      if (!info || token !== detailRequestRef.current) return;
      setShowDetail((current) =>
        current && current.id === piece.id
          ? mergeCatalogIntoDetail(current, info)
          : current,
      );
    });
  }, []);

  const handleCloseDetail = useCallback(() => {
    detailRequestRef.current++;
    setShowDetail(null);
  }, []);

  const handleClearQuery = useCallback(() => {
    setQuery('');
    // Clearing the field also ends the proposal: an empty box is a normal empty
    // search box, not a read that is waiting to be agreed to (v42 fix D).
    setPrefillPending(false);
  }, []);

  /**
   * THE ONE SUBMIT — the keyboard's Search key, and the prefill card's "Search
   * these words" control (v49, owner report 11-03).
   *
   * WHAT WAS WRONG: the field bound `onSubmitEditing` to `undefined` whenever
   * `prefillPending` was false — i.e. for every query a human TYPED — so pressing
   * Search did nothing at all. The owner typed "heroes by David Bowie" and the app
   * answered with silence, on both doors (Home's "Find a Piece" card and Discover,
   * which are the same screen).
   *
   * WHAT IT DOES NOW, on every submit, in this order:
   *   1. drop the keyboard — the results live under it, and the shipped build left
   *      it up, so even a real answer was hidden behind the keys;
   *   2. put the scroller back at the top, so the answer (results, or the
   *      zero-match state and its retailer CTA) is on screen, not above it;
   *   3. plan it (`planSearchSubmit`, pure and tested): an empty field leaves the
   *      honest notice and the cursor in the field; anything else searches NOW
   *      (bypassing the type-ahead debounce), confirms an OCR proposal (the v42
   *      fix-D agreement — the AUTOMATIC path stays gated), and bumps the reload
   *      token so pressing Search twice asks twice instead of doing nothing.
   *
   * The v42 fix-D gate is untouched: this is the explicit user action that gate
   * was always waiting for, and nothing here searches a read on its own.
   */
  const handleSubmitSearch = useCallback(() => {
    const plan = planSearchSubmit({ query, prefillPending });
    Keyboard.dismiss();
    resultsScrollRef.current?.scrollTo({ y: 0, animated: true });
    if (plan.kind === 'empty') {
      setSubmitNotice(plan.notice);
      searchInputRef.current?.focus();
      return;
    }
    setSubmitNotice(null);
    setPrefillPending(false);
    searchImmediatelyRef.current = true;
    setReloadToken((n) => n + 1);
  }, [query, prefillPending]);

  /**
   * THE USER AGREED TO THE READ WORDS (v42 fix D). Their tap — and now the
   * keyboard's search key — is the ONLY thing that turns a prefilled read into a
   * query. It is the same handler as above on purpose: one submit path, two doors,
   * so the two can never disagree about what "search" means.
   */
  const handleSubmitPrefill = handleSubmitSearch;

  /**
   * Open a retailer card in the in-app browser shell. Tap-driven only: this is
   * the ONLY writer of `retailerUrl`, so no code path can redirect the user to a
   * store on its own (the owner's 08-24 no-auto-redirect rule).
   */
  const handleOpenRetailer = useCallback((url: string) => {
    setRetailerUrl(url);
  }, []);

  const handleCloseRetailer = useCallback(() => {
    setRetailerUrl(null);
  }, []);

  // ── v46 CORRECTIVE: the Discover style surface's REAL numbers ──
  // One fire-and-forget walk of the catalog, cached for the session by
  // services/genreCountsStore. It NEVER blocks the screen and never fails loudly:
  // no data means the tiles and the era chips render their names without counts,
  // which is exactly what a backend that has not shipped `genre` yet produces.
  useEffect(() => {
    let alive = true;
    void loadGenreCounts().then((counts) => {
      if (!alive || !counts) return;
      setFamilyCounts({ total: counts.total, eras: counts.eras });
    });
    return () => {
      alive = false;
    };
  }, []);

  // ── v46 CORRECTIVE: every family tile opens its family screen ──
  // ONE handler for all five tiles, carrying the family id from the table — a
  // tile is never a no-op and never opens something generic. The screen decides
  // what an empty family resolves to (money path first, free library under it),
  // so this handler cannot disagree with the design.
  const handleOpenFamily = useCallback((id: FamilyId) => {
    setSelectedFamily(id);
  }, []);

  // ── THE FREE-SCORES LANDING (v46 defect fix, owner 10-28) ──
  // The catalog list inside the one results scroller. Its laid-out y is the
  // landing point for "Browse what is free now": on the browse state the
  // Discover block (tiles, chips, money rows) sits ABOVE it, so scrolling to the
  // top would leave the user looking at the same tiles they just left. The y is
  // MEASURED (onLayout) rather than computed from style constants, so it stays
  // right on every screen size.
  // v49: the scroller's own ref is declared ABOVE the submit handler, which puts
  // the user back at the top of the answer on every submit.
  const freeListYRef = useRef(0);
  const pendingFreeListScrollRef = useRef(false);
  const scrollToFreeList = useCallback(() => {
    resultsScrollRef.current?.scrollTo({
      y: Math.max(0, freeListYRef.current - 8),
      animated: true,
    });
  }, []);
  // The list's own layout: remember where it starts, and consume a pending
  // free-scores jump (the family screen's row sets it, because the list is
  // unmounted while that screen is open and re-lays-out when it closes).
  const handleFreeListLayout = useCallback(
    (event: { nativeEvent: { layout: { y: number } } }) => {
      freeListYRef.current = event.nativeEvent.layout.y;
      if (pendingFreeListScrollRef.current) {
        pendingFreeListScrollRef.current = false;
        scrollToFreeList();
      }
    },
    [scrollToFreeList],
  );

  // "Browse what is free now" — THE FREE SCORES, IN PLACE (v46 defect fix,
  // owner 10-28). The two lever sites (the Discover free-library row and the
  // family screen's free row) both land on the catalog's own browse state: this
  // screen with NO family open and NO query, which is the free public-domain
  // list, scrolled into view.
  //
  // What it must never do again: call a caller-injected handler. In v46 that
  // handler was HomeScreen's `navigation.navigate('Library')`, so the row
  // promised free scores and delivered the user's personal library. There is no
  // prop that can restore that — the destination is decided here, once.
  const handleBrowseFreeScores = useCallback(() => {
    pendingFreeListScrollRef.current = true;
    setSelectedFamily(null);
    handleClearQuery();
    // Already on the browse state (the Discover row, with no family open): the
    // list is laid out, so go there now. When the family screen is what called
    // us the list is not mounted yet; its own onLayout consumes the pending flag
    // and scrolls the moment it is laid out (no timer, no guessing).
    scrollToFreeList();
  }, [handleClearQuery, scrollToFreeList]);

  /**
   * THE MONEY FACET ON THE DISCOVER SURFACE (v46).
   *
   * "🛒 Any song → official sheet music" used to be a chip that opened THIS
   * screen from Home. The screen hosts it now, so the chip does the job the
   * door's tap used to do — put the user one tap from the licensed search:
   *   • a query is typed → the retailer's OWN search for those words opens in the
   *     in-app shell, built by services/searchExternal's affiliate builder (SMD,
   *     67650) — the same URL the results-section card carries, never a
   *     hand-written one, and never with a recording/ISRC code;
   *   • nothing is typed yet → no invented query and no store redirect: the cursor
   *     goes in the field, and typing anything produces the retailer section.
   */
  const handleOpenAnySongOfficial = useCallback(() => {
    const url = sheetMusicDirectSearchUrl(query);
    if (!url) {
      searchInputRef.current?.focus();
      return;
    }
    handleOpenRetailer(url);
  }, [query, handleOpenRetailer]);

  /** The free facet: back to the free public-domain browse (clears the query). */
  const handleBrowseFreeCatalog = useCallback(() => {
    handleClearQuery();
    searchInputRef.current?.focus();
  }, [handleClearQuery]);

  /**
   * ONE dispatch for the chip row, so every chip has a real destination: the
   * money facet runs the licensed search, every other facet returns to the free
   * catalog browse. No chip is decorative and none is a no-op.
   */
  const handleFacetChip = useCallback(
    (id: string) => {
      if (id === 'any-song') {
        handleOpenAnySongOfficial();
        return;
      }
      handleBrowseFreeCatalog();
    },
    [handleOpenAnySongOfficial, handleBrowseFreeCatalog],
  );

  /**
   * The external half of the results — a licensed-retailer search for whatever
   * the user typed. SIMPLE dependency on the query (and the internal match count,
   * which only changes the honest subtitle): no request, no debounce, nothing
   * that can fail, so it is present even when our own catalog timed out or
   * matched nothing. Empty query → `visible: false` → the section renders nothing.
   */
  const external = externalSearchSection(query, pieces.length);
  /**
   * v49 — THE ZERO-MATCH STATE'S COPY AND ITS MONEY PATH, decided once, pure and
   * tested (services/searchNoMatch.ts). It quotes the user's own words back (proof
   * the search ran), says plainly that this piece is not in the free library, and
   * carries the licensed-retailer link built by the shared builder — so a famous
   * modern title ("heroes by David Bowie") resolves to a real destination instead
   * of reading as a dead screen.
   */
  const noMatch = noMatchState(query, external);

  /**
   * affiliate_cta_viewed — THIS SCREEN'S OWN SMD CTA WAS PUT IN FRONT OF THE USER.
   *
   * The zero-match block's "Search the licensed edition for “…”" button is a
   * different surface from the retailer panel below it (it is the results state's
   * money path, v49/v51), so it reports `find_piece` rather than the door. Keyed
   * on whether the button is SHOWN, so a keystroke that keeps it on screen is one
   * view, not one per character.
   */
  const showsNoMatchCta = noMatch.showRetailer && !!noMatch.retailerUrl;
  useEffect(() => {
    if (!showsNoMatchCta) return;
    trackAffiliateCta('find_piece', 'viewed');
  }, [showsNoMatchCta]);

  const renderItem = ({ item }: { item: CatalogPiece }) => {
    const meta = [item.composer, item.catalog].filter(
      (part): part is string => !!part && part.length > 0,
    );
    return (
      <TouchableOpacity
        style={styles.itemCard}
        onPress={() => handleOpenPiece(item)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.title} by ${item.composer}`}
      >
        <View style={styles.itemInfo}>
          <Text style={styles.itemTitle} numberOfLines={2}>
            {item.title}
          </Text>
          {meta.length > 0 ? (
            <Text style={styles.itemComposer} numberOfLines={1}>
              {meta.join(' · ')}
            </Text>
          ) : null}
          {item.difficultyLabel ? (
            <Text style={styles.itemDifficulty}>{item.difficultyLabel}</Text>
          ) : null}
        </View>
        <Text
          style={[
            styles.badge,
            item.sheetMusicAvailable ? styles.badgeReady : styles.badgeSoon,
          ]}
          numberOfLines={1}
        >
          {sheetBadgeLabel(item.sheetMusicAvailable)}
        </Text>
      </TouchableOpacity>
    );
  };

  // Android hardware BACK (in-place flow — owner bug class 09-23). Find-a-Piece
  // replaces its host tab's whole body, so nothing else consumes the BACK press:
  // without this it reaches React Navigation, which has no route to pop and
  // finishes the activity (the app "exits"). Unwind ONE level: out of the opened
  // piece first, then back to whoever opened the search. Guarded by
  // src/services/backExitContract.ts.
  useHardwareBack(() => {
    if (showDetail) {
      handleCloseDetail();
      return true;
    }
    // A TAB mount has no door to close: return false so the press reaches the
    // navigator (which is what handles BACK on every other tab).
    if (!onClose) return false;
    onClose();
    return true;
  });
  // Full-screen piece page for a tapped row (same in-place pattern as History).
  if (showDetail) {
    return <PieceDetailScreen piece={showDetail} onBack={handleCloseDetail} />;
  }

  // ── v46 CORRECTIVE: THE FAMILY SCREEN (one of the five style families) ──
  // Moved here from HomeScreen with the tiles that open it. It is the destination
  // of EVERY Discover style tile, rendered in place exactly like the piece page
  // above, and it owns its own BACK handling (FamilyScreen → useHardwareBack) so
  // a hardware BACK returns to this search screen, never out of the app. Its
  // first row is the money path for a family with no free scores; the free
  // library is always the row beneath it.
  if (selectedFamily) {
    return (
      <FamilyScreen
        family={selectedFamily}
        freeCount={familyCounts ? familyCounts.total : null}
        eraCounts={familyCounts ? familyCounts.eras : null}
        onClose={() => setSelectedFamily(null)}
        onBrowseFreeScores={handleBrowseFreeScores}
      />
    );
  }

  const header = resultsHeaderText(total, query, pieces.length);

  return (
    <View style={styles.container}>
      {/* Header. The Back control exists only where there is somewhere to go
          back TO (VC73 P1): as a top-level tab this screen has no door to close,
          so it renders none — never a Back button that does nothing. */}
      <View style={styles.header}>
        {onClose ? (
          <TouchableOpacity
            style={styles.backBtn}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close search"
            hitSlop={8}
          >
            <Text style={styles.backText}>‹ Back</Text>
          </TouchableOpacity>
        ) : null}
        <Text style={styles.headerTitle}>Find a piece</Text>
      </View>

      {/* ── THE LOOKUP THE APP STARTED FOR YOU (v45 slice 4) ────────────────────
          A scan whose read proved it was a cover, was good, and named a piece we
          hold opens this screen already searching that title. The app moved first,
          so it says so in words ("Looking up “X” for you"), in the same strip as
          the one control that undoes it — "Not now" returns the user to the camera
          with the resolve page still open. No retailer is opened by any of this:
          the money path is still the user's own tap on a result row. */}
      {autoSearchNotice ? (
        <View style={styles.autoSearchCard}>
          <Text style={styles.autoSearchHeadline}>{autoSearchNotice.headline}</Text>
          <TouchableOpacity
            style={styles.autoSearchDismiss}
            onPress={onDismissAutoSearch}
            accessibilityRole="button"
            accessibilityLabel={autoSearchNotice.dismissLabel}
            hitSlop={8}
          >
            <Text style={styles.autoSearchDismissText}>
              {autoSearchNotice.dismissLabel}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Query field — focused on open so the keyboard is ready for a title. */}
      <View style={styles.searchRow}>

        <Text style={styles.searchIcon}>🔎</Text>
        <TextInput
          ref={searchInputRef}
          style={styles.searchInput}
          value={query}
          // EDITING NEVER SEARCHES BY ITSELF WHILE A READ IS PENDING (v42 fix D):
          // the user is correcting what the app read, and the words only become a
          // query when they say so (the control below, or the search key here).
          onChangeText={setQuery}
          placeholder="Search by title or composer"
          placeholderTextColor={theme.subtext}
          autoFocus
          autoCorrect={false}
          autoCapitalize="words"
          returnKeyType="search"
          // v49 — THE SEARCH KEY IS ALWAYS A REAL HANDLER. It used to be
          // `prefillPending ? handleSubmitPrefill : undefined`, i.e. a silent no-op
          // for every query a human typed (the owner's "does not search at all",
          // 11-03). One handler, both modes; the v42 fix-D gate lives in the
          // debounced effect, never in whether this key works.
          onSubmitEditing={handleSubmitSearch}
          blurOnSubmit
          accessibilityLabel="Search the catalog by title or composer"
        />
        {query.length > 0 ? (
          <TouchableOpacity
            style={styles.clearBtn}
            onPress={handleClearQuery}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={8}
          >
            <Text style={styles.clearBtnText}>✕</Text>
          </TouchableOpacity>
        ) : null}
      </View>


      <Text style={styles.subtitle}>
        Free public-domain and classical pieces — search, then open the score.
      </Text>

      {/* v49 — AN EMPTY SUBMIT STILL ANSWERS. Pressing search on an empty field
          says what to do (and the cursor goes back in the field) instead of
          doing nothing, which is the exact defect the owner reported. */}
      {submitNotice ? (
        <Text style={styles.submitNotice} accessibilityLiveRegion="polite">
          {submitNotice}
        </Text>
      ) : null}

      {/* ── WHAT THE APP READ OFF YOUR PHOTO (v42 fix D) ───────────────────────
          The recogniser's own words are in the field above and NOTHING has been
          searched. This strip says so, and its one control runs the search — the
          owner's rule from the v41 pass: the user must be able to see AND edit the
          read text before any query leaves the device. It disappears the moment
          the proposal is confirmed (the screen then behaves exactly as before). */}
      {prefillPending ? (
        <View style={styles.prefillCard}>
          <Text style={styles.prefillNote}>{ocrPrefillNote({ query, pending: true })}</Text>
          {/* v44 #59 — THE WORDS THE CONTROL WILL SEARCH, PRINTED IN BOLD. The
              owner's report: the "Search these words" box "showed nothing in
              bold" — the words lived only in the field above, so at the moment of
              tapping the user could not see what was about to be searched. They are
              printed here, from the SAME `query` the control submits, so the search
              shown is the search that runs. */}
          {canConfirmOcrPrefill({ query, pending: true }) ? (
            <Text style={styles.prefillWords} numberOfLines={3}>
              {query}
            </Text>
          ) : null}
          {canConfirmOcrPrefill({ query, pending: true }) ? (
            <TouchableOpacity
              style={styles.prefillCta}
              onPress={handleSubmitPrefill}
              accessibilityRole="button"
              accessibilityLabel={OCR_PREFILL_SEARCH_CTA}
            >
              {/* The ink is the palette's accentInk, read INLINE: white on the red
                  pill in BOTH modes. As a StyleSheet `#ffffff` it was repainted to
                  the light palette's near-black text token and vanished on the red
                  (v44 #59). */}
              <Text style={[styles.prefillCtaText, { color: theme.accentInk }]}>
                {OCR_PREFILL_SEARCH_CTA}
              </Text>
            </TouchableOpacity>
          ) : (
            /* The honest EMPTY state: no words were read, so there is nothing to
               search and nothing pretends otherwise. */
            <Text style={styles.prefillNote}>{OCR_PREFILL_EMPTY_NOTE}</Text>
          )}
        </View>
      ) : null}

      {/* What actually matched (v33 §F3): shown only when the user's own words
          found nothing and a variant of them did. It sits above the results so
          the list can never look like a first-try hit for a typo'd query. */}
      {retryNotice ? (
        <Text style={styles.retryNotice}>{retryNotice}</Text>
      ) : null}

      {/* ── THE ONE RESULTS SCROLLER (v41 item 3) ─────────────────────────────
          ONE scrollable column holds the internal state AND the licensed-retailer
          cards. Before this, the no-match block was a `flex: 1` sibling of a
          `flexGrow: 0, maxHeight: 340` retailer frame: on the no-match state the
          retailers were pushed below the bottom of a screen that could not
          scroll, so the money path was BUILT and INVISIBLE (owner 10-18: scanned
          the cover of "Every Time I Think of You" → "No Match", both retailer
          links live, neither reachable). Every block below is a natural-height
          child of this ONE scroller, so the retailer cards sit directly under the
          no-match sentence and are always one swipe away — on no-match, while the
          catalog loads, and on error alike. */}
      <ScrollView
        ref={resultsScrollRef}
        style={styles.resultsScroll}
        contentContainerStyle={styles.resultsContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── v46 CORRECTIVE: THE DISCOVER SURFACE (BROWSE BY STYLE + money rows) ──
            This block lived inside HomeScreen's ScrollView in v45, which put the
            Discover surface on the door and is exactly what the owner saw on
            device ("home and discover are on one page"). The ratified design is
            "Home (minimal) → Discover (five families + money rows) → family
            screen", with Discover = THIS screen extended (V45-HOME-NOTES.md:64 and
            :199), so the block renders here, after the search field and BEFORE any
            result row, as the first child of the one results scroller.

            WHY THE SCROLLER AND NOT A FIXED BLOCK ABOVE IT: the tiles, the era
            chips and the two money rows are taller than the space left under the
            field on a 390 dp phone. Fixed above the scroller they would squeeze
            the results (and the retailer cards under them) into a sliver; here
            they scroll away naturally and the money path is never pushed off a
            screen that cannot scroll (the v41 rule that put the retailers in this
            same scroller).

            WHEN IT SHOWS: only on the BROWSE state (`showDiscover` and an empty
            query). A typed query means the user is searching, so the results and
            the retailer section get the screen — and the scan/OCR flows always
            hand in words, so their lookup flow is untouched. */}
        {showDiscover && !prefillPending && query.trim().length === 0 ? (
          <View style={styles.discoverBlock}>
            {/* BROWSE BY STYLE: the five style families, from the table in
                services/genreFamilies.ts — never a classical-only grid. Four
                families hold no free scores today; their tiles look exactly like a
                populated one, say "Official sheet music", and open a family screen
                whose first row is the live official-editions search (money path)
                with the free library one row below it. No toast, no grey-out, no
                no-op tile — every family resolves. Counts render only when
                genreCountsStore derived them from real rows. */}
            <DiscoverStyles
              layout={DISCOVER_LAYOUT}
              freeCount={familyCounts ? familyCounts.total : null}
              eraCounts={familyCounts ? familyCounts.eras : null}
              onOpenFamily={handleOpenFamily}
            />

            {/* The facet chips the band-C fold moved to Discover (v45 slice 2),
                money facet included. Two are live today; the guitar facet stays
                off until a screen surfaces the audited PD guitar batch. Each chip
                has a REAL destination (the money one runs the licensed search for
                the typed words, the rest return to the free catalog browse) — the
                S2 rule is that money rows survive, not that they merely render. */}
            {facets.length > 0 ? (
              <View style={styles.bandChipRow}>
                {facets.map((facet) => (
                  <TouchableOpacity
                    key={facet.id}
                    style={styles.bandChip}
                    onPress={() => handleFacetChip(facet.id)}
                    activeOpacity={0.6}
                    accessibilityRole="button"
                    accessibilityLabel={facet.label}
                  >
                    <Text style={styles.bandChipText}>{facet.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {/* The free library — the hook (free content earns the trust the paid
                paths live on). Same destination the modern interstitial's own
                "browse the free library" lever uses. The honest library-size note
                travels WITH this row: it left the hero in v45 slice 1 and may not
                be dropped on the way into Discover. */}
            <TouchableOpacity
              style={styles.browseLibraryRow}
              onPress={handleBrowseFreeScores}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={BROWSE_LIBRARY_ACCESSIBILITY_LABEL}
            >
              <Text style={styles.browseLibraryEmoji}>📚</Text>
              <View style={styles.browseLibraryInfo}>
                <Text style={styles.browseLibraryTitle}>{BROWSE_LIBRARY_LABEL}</Text>
                <Text style={styles.browseLibraryHint}>{BROWSE_LIBRARY_HINT}</Text>
                <Text style={styles.browseLibraryBetaNote}>{FRONT_DOOR_BETA_NOTE}</Text>
              </View>
              <Text style={styles.browseLibraryChevron}>›</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {status === 'prefill' ? (
          <View style={styles.stateBlock}>
            <Text style={styles.emptyEmoji}>✍️</Text>
            <Text style={styles.emptyTitle}>Not searched yet</Text>
            <Text style={styles.emptyText}>{OCR_PREFILL_WAITING_LINE}</Text>
          </View>
        ) : null}

        {status === 'loading' && pieces.length === 0 ? (
          <View style={styles.stateBlock}>
            <ActivityIndicator size="large" color={theme.accent} />
            <Text style={styles.centerSubtext}>Searching the catalog...</Text>
          </View>
        ) : null}

        {status === 'error' ? (
          <View style={styles.stateBlock}>
            <Text style={styles.emptyEmoji}>⚠️</Text>
            <Text style={styles.emptyTitle}>Couldn't load the catalog</Text>
            <Text style={styles.emptyText}>{SEARCH_ERROR_MESSAGE}</Text>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => setReloadToken((n) => n + 1)}
              accessibilityRole="button"
              accessibilityLabel="Retry the catalog search"
            >
              <Text style={styles.primaryBtnText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {status === 'empty' && melodyExcerpts.length === 0 ? (
          /* ── THE ZERO-MATCH STATE (v49, owner report 11-03) ──────────────────
             It used to be one grey line: "No match — try another title or
             composer". For a song our free public-domain library will never hold
             that reads as a broken screen, which is exactly how the owner read it.
             It now says the three things the 09-28 no-dead-end rule requires, in
             order: the SEARCH RAN (their own words quoted back), there is NO FREE
             SCORE (a fact about our catalogue, not an error), and the LICENSED
             EDITION is one tap away — a prominent CTA carrying the user's own
             words, built by services/searchExternal.ts (affiliate 67650) and
             opened only by this tap. The fuller two-retailer section follows
             below, still outside every status branch. */
          <View style={styles.stateBlock} testID="no-match-block">
            <Text style={styles.emptyEmoji}>🔍</Text>
            <Text style={styles.emptyTitle}>{noMatch.headline}</Text>
            <Text style={styles.emptyText}>{noMatch.searchedLine}</Text>
            {/* ── THE MONEY PATH COMES FIRST (v51, owner item 12) ────────────────
                The owner's report: "when I typed something not found, the no-match
                message is at the top, then a long public-domain explanation, and the
                red retailer button is below the fold — I have to close the keyboard
                to reach it."

                The order inside this block is now: PROOF the search ran (headline +
                searched line) → the LICENSED EDITION, immediately → its affiliate
                disclosure, as a SIBLING of the button and never a child of it →
                the short explanation → the retry hint. The CTA is the fourth row of
                a block that is the first child of the one results scroller, so it
                lands above the keyboard on a 390 dp phone, and the scroller already
                sets `keyboardShouldPersistTaps="handled"`, so the tap is not
                swallowed by the keyboard's dismissal.

                ONE GATE, TWO ELEMENTS (a fragment, not a second condition): the
                disclosure must appear exactly when the button does. Duplicating the
                `noMatch.showRetailer && noMatch.retailerUrl` gate would also have
                blunted the v49 mutation probe that deletes this block — the gate
                string would survive in the copy, the probe would inspect a screen
                that still "has" the CTA, and it would pass. */}
            {noMatch.showRetailer && noMatch.retailerUrl ? (
              <>
                <TouchableOpacity
                  style={styles.emptyRetailerCta}
                  onPress={() => {
                    // affiliate_cta_clicked — the zero-match money CTA was TAPPED,
                    // recorded beside the real work (opening the retailer URL).
                    trackAffiliateCta('find_piece', 'clicked');
                    handleOpenRetailer(noMatch.retailerUrl as string);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={noMatch.retailerCtaLabel}
                >
                  <Text
                    style={[styles.emptyRetailerCtaText, { color: theme.accentInk }]}
                  >
                    {noMatch.retailerCtaLabel}
                  </Text>
                </TouchableOpacity>
                {/* Outside the tap target, per the standing money-path rule. */}
                <Text style={styles.noMatchDisclosure}>{AFFILIATE_DISCLOSURE}</Text>
              </>
            ) : null}
            <Text style={styles.emptyText}>{NO_MATCH_MESSAGE}</Text>
            <Text style={styles.emptyText}>{noMatch.honestyLine}</Text>
            {external.visible ? (
              <Text style={styles.emptyText}>{EXTERNAL_NO_MATCH_HINT}</Text>
            ) : null}
          </View>
        ) : null}

        {status === 'ready' ? (
          <View onLayout={handleFreeListLayout} testID="free-scores-list">
            {header.length > 0 ? (
              <Text style={styles.listHeader}>{header}</Text>
            ) : null}
            {pieces.map((item) => (
              <View key={item.id}>{renderItem({ item })}</View>
            ))}
          </View>
        ) : null}

        {/* ── BUNDLED MELODY EXCERPTS (vc74 P1 #4) ─────────────────────────────
            The app's own eight ABC melodies, found by the user's words (or all
            eight on the browse state). Independent of `status`: a query that
            matches only an excerpt ("twinkle") leaves the catalogue empty and
            this block is the answer — which is why the "No pieces match" block
            above is gated on there being no excerpt either. Every row is the
            shared MelodyExcerptRow: labelled "Bundled melody excerpt — N bars.
            Not the whole piece." and NEVER the catalogue's "Sheet music" badge.
            A tap opens the bundled score in the notation editor by its own id. */}
        {melodyExcerpts.length > 0 ? (
          <View style={styles.excerptBlock} testID="melody-excerpt-results">
            <Text style={styles.listHeader}>
              {melodyExcerptResultsHeader(melodyExcerpts.length, trimmedQuery)}
            </Text>
            <Text style={styles.excerptHint}>{MELODY_EXCERPT_SECTION_HINT}</Text>
            {melodyExcerpts.map((excerpt) => (
              <MelodyExcerptRow
                key={excerpt.id}
                excerpt={excerpt}
                onPress={handleOpenMelodyExcerpt}
              />
            ))}
          </View>
        ) : null}

        {/* ── EXTERNAL RESULTS — the licensed retailers (owner direction 10-01) ──
            Rendered whenever the QUERY is non-empty, deliberately OUTSIDE every
            internal-status branch (it is a sibling of the status blocks inside the
            shared scroller, never conditioned on `status`). That placement is the
            whole no-dead-end rule: "Fields of Gold" matches nothing in our
            public-domain library, and that zero-match case is exactly the one this
            section exists for — so it survives `empty`, and it stays available
            while our catalog is still loading or has failed outright. Since v41 it
            also shares the scroller, so it can never be laid out below the fold of
            a screen that does not scroll. Tap-through only (each card opens the
            retailer in the shell below); we host and cache nothing. */}
        {external.visible ? (
          <View style={styles.externalBlock}>
            <SearchExternalSection section={external} onOpen={handleOpenRetailer} surface={entrySurface} />
          </View>
        ) : null}
      </ScrollView>

      {/* The retailer's own search page (previews + checkout), in the shared
          in-app shell: Modal root, BACK / "← Back to NoteSnap" return HERE, and
          it only ever opens from a tap. */}

      <PurchaseWebView
        url={retailerUrl}
        title={
          external.query
            ? `Official sheet music · ${external.query}`
            : 'Official sheet music'
        }
        searchQuery={external.query}
        onClose={handleCloseRetailer}
      />
    </View>
  );
};

const baseStyles = StyleSheet.create({
  // ── v46 CORRECTIVE: the Discover surface's styles ──
  // Carried over VERBATIM from HomeScreen's StyleSheet, where the block used to
  // render. Every colour is an existing palette literal, so the light-theme
  // remap repaints them with no new token.
  discoverBlock: {
    width: '100%',
  },
  // A wrapping row of small chips: the facet labels are long on purpose and must
  // reflow rather than clip on a 360 dp screen.
  bandChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.s8,
    marginTop: spacing.s12,
  },
  bandChip: {
    backgroundColor: colors.bg.canvas,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border.control,
    paddingVertical: 6,
    paddingHorizontal: spacing.s12,
  },
  bandChipText: {
    color: colors.text.secondary,
    fontSize: 12,
    fontWeight: '600',
  },
  // The free-library row — a row, not a chip: it is the hook the paid paths live
  // on, so it keeps the quiet card treatment.
  browseLibraryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border.control,
    paddingVertical: spacing.s12,
    paddingHorizontal: 14,
    marginTop: 10,
    minHeight: 56,
  },
  browseLibraryEmoji: {
    fontSize: 20,
    marginRight: spacing.s12,
  },
  browseLibraryInfo: {
    flex: 1,
  },
  browseLibraryTitle: {
    color: colors.text.primary,
    fontSize: 15,
    fontWeight: '700',
  },
  browseLibraryHint: {
    color: colors.text.secondary,
    fontSize: 12,
    marginTop: 2,
  },
  browseLibraryChevron: {
    color: colors.accent.secondary,
    fontSize: 22,
    fontWeight: '700',
    marginLeft: spacing.s8,
  },
  // The relocated beta note: small and quiet, under the row's own hint.
  browseLibraryBetaNote: {
    color: colors.text.secondary,
    fontSize: 10.5,
    lineHeight: 15,
    marginTop: spacing.s4,
  },

  container: {
    flex: 1,
    backgroundColor: colors.bg.canvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: spacing.s8,
  },
  backBtn: {
    marginRight: spacing.s12,
  },
  backText: {
    color: colors.brand.anchor,
    fontSize: 16,
    fontWeight: '600',
  },
  headerTitle: {
    color: colors.text.primary,
    fontSize: 18,
    fontWeight: '700',
  },

  /* v45 SLICE 4 — THE LOOKUP THE APP STARTED, SAID OUT LOUD. One strip: what is
     being looked up, and the control that stops it. Palette literals for the same
     reason as the prefill card (v40 fix B): these colours must read in BOTH modes,
     and `#16213e` is the palette's own `surface` in each. */
  autoSearchCard: {
    marginHorizontal: 20,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  autoSearchHeadline: {
    flexShrink: 1,
    color: colors.text.primary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  autoSearchDismiss: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.s8,
  },
  autoSearchDismissText: {
    color: colors.text.secondary,
    fontSize: 13,
    fontWeight: '700',
  },

  // THE READ-FROM-A-PHOTO STRIP (v42 fix D): the words are a proposal until the
  // user agrees, so the card is quiet — a note and ONE control, never a result.
  prefillCard: {
    marginHorizontal: 20,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: spacing.s12,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
    gap: 10,
  },
  prefillNote: {
    color: colors.text.secondary,
    fontSize: 12,
    lineHeight: 17,
  },
  /* v44 #59 — the words this control will search, in bold, before the tap. */
  prefillWords: {
    color: colors.text.primary,
    fontSize: 14,
    fontWeight: '800',
    marginTop: 6,
  },
  prefillCta: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: spacing.s8,
    borderRadius: radius.pill,
    backgroundColor: colors.brand.anchor,
  },
  prefillCtaText: {
    color: colors.bg.surface,
    fontSize: 13,
    fontWeight: '800',
  },


  // The "what actually matched" line for a typo'd query (v33 §F3): quiet, above
  // the list, never a warning — it explains the results, it does not scold.
  retryNotice: {
    color: colors.text.secondary,
    fontSize: 13,
    lineHeight: 19,
    marginHorizontal: 20,
    marginTop: 10,
  },

  // Search field
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border.control,
    marginHorizontal: 20,
    marginTop: spacing.s12,
    paddingHorizontal: spacing.s12,
  },
  searchIcon: {
    fontSize: 16,
    marginRight: spacing.s8,
  },
  searchInput: {
    flex: 1,
    color: colors.text.primary,
    fontSize: 16,
    paddingVertical: spacing.s12,
  },
  clearBtn: {
    width: 28,
    height: 28,
    borderRadius: radius.circle,
    backgroundColor: colors.bg.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border.control,
  },
  clearBtnText: {
    color: colors.brand.anchor,
    fontSize: 13,
    fontWeight: '700',
  },
  subtitle: {
    color: colors.text.secondary,
    fontSize: 12,
    lineHeight: 17,
    marginHorizontal: 20,
    marginTop: 10,
  },
  /* v49 — the answer to an EMPTY submit. It sits directly under the field (where
     the user is looking) and uses the palette's accent so it reads as an answer,
     not as decoration. */
  submitNotice: {
    color: colors.brand.anchor,
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '700',
    marginHorizontal: 20,
    marginTop: spacing.s8,
  },

  // ── States (v41 item 3) ──────────────────────────────────────
  // The ONE results scroller. It was a FlatList + a bounded, non-scrolling
  // retailer frame; now every result block (state, list, retailers) is a child of
  // this single scroller, so the retailer CTAs can never be laid out below the
  // fold of a screen that does not scroll.
  resultsScroll: {
    flexGrow: 1,
    flexShrink: 1,
  },
  resultsContent: {
    paddingHorizontal: 20,
    paddingTop: spacing.s16,
    paddingBottom: spacing.s40,
  },
  // A state block takes its NATURAL height and never `flex: 1`: a flexible block
  // is what used to push the retailer cards off the bottom of the screen.
  stateBlock: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.s4,
    paddingTop: 20,
    paddingBottom: spacing.s8,
  },
  centerSubtext: {
    color: colors.text.secondary,
    marginTop: spacing.s12,
    fontSize: 14,
  },
  emptyEmoji: {
    fontSize: 48,
    marginBottom: spacing.s12,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: 6,
    // v49: the zero-match headline now quotes the user's own (possibly long)
    // words, so a wrapped title must centre like the lines under it.
    textAlign: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: colors.text.secondary,
    textAlign: 'center',
    lineHeight: 21,
  },
  /* v49 — THE PROMINENT LICENSED-EDITION CTA on the zero-match state. It is the
     state's primary action, not a footnote: full-width, accent-filled, 52 dp tall
     (a comfortable target), and it carries the user's own words in its label. The
     ink is applied INLINE from the palette's accentInk (white on the red pill in
     BOTH themes) — the same v44 #59 rule the prefill CTA follows. */
  emptyRetailerCta: {
    alignSelf: 'stretch',
    minHeight: 52,
    marginTop: spacing.s16,
    borderRadius: radius.pill,
    backgroundColor: colors.brand.anchor,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  emptyRetailerCtaText: {
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 21,
  },
  /* v51 — the affiliate disclosure that sits DIRECTLY under that CTA, as its
     sibling (never inside the TouchableOpacity): the money-path rule is that the
     line always renders outside the tap target. `#8a8aa3` is an existing palette
     literal the light-theme remap already knows (→ subtext), the same one
     SearchExternalSection's own disclosure uses. */
  noMatchDisclosure: {
    fontSize: 11,
    color: colors.text.secondary,
    lineHeight: 15,
    marginTop: spacing.s8,
    textAlign: 'center',
  },
  primaryBtn: {
    backgroundColor: colors.brand.anchor,
    borderRadius: radius.pill,
    paddingVertical: spacing.s12,
    paddingHorizontal: 28,
    marginTop: 18,
  },
  primaryBtnText: {
    color: colors.bg.surface,
    fontSize: 15,
    fontWeight: '700',
  },

  // Results (inside resultsScroll now).
  listHeader: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.brand.anchor,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg.surface,
    borderRadius: radius.card,
    padding: spacing.s16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  itemInfo: {
    flex: 1,
    marginRight: 10,
  },
  itemTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text.primary,
  },
  itemComposer: {
    fontSize: 14,
    color: colors.text.secondary,
    marginTop: 2,
  },
  itemDifficulty: {
    fontSize: 12,
    color: colors.text.secondary,
    fontWeight: '600',
    marginTop: 6,
  },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.s8,
    paddingVertical: spacing.s4,
    overflow: 'hidden',
  },
  badgeReady: {
    color: colors.text.secondary,
    backgroundColor: colors.bg.canvas,
    borderWidth: 1,
    borderColor: colors.accent.secondary,
  },
  badgeSoon: {
    color: colors.text.secondary,
    backgroundColor: colors.bg.canvas,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },

  // External (licensed-retailer) results — the money path, now INSIDE the one
  // results scroller (v41 item 3). No bounded frame and no maxHeight: the cards
  // flow directly under the internal results / the no-match sentence and scroll
  // with them, which is what makes them reachable on a no-match.
  externalBlock: {
    paddingTop: spacing.s12,
    paddingBottom: 20,
  },

  // Bundled melody excerpts (vc74 P1 #4) — under the catalogue results and
  // above the retailers, inside the same one scroller.
  excerptBlock: {
    paddingTop: spacing.s12,
  },
  excerptHint: {
    color: colors.text.secondary,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: spacing.s12,
  },
});
