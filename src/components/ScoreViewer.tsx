/**
 * ScoreViewer — full-screen sheet music PDF/MusicXML viewer.
 *
 * Uses react-native-webview with embedded PDF.js (document built by
 * src/services/sheetViewerHtml.ts) for Expo Go compatibility.
 *
 * v21 (owner request 2026-09-18 — the sheet was "visually hard to read"):
 *   • IMMERSIVE MODE — the ⛶ button in the header hides the header, the audio
 *     chrome and the bottom bar so the sheet fills the display; a small
 *     translucent ✕/contract button floats top-right so the user can always get
 *     back out, and the page counter stays visible as a pill inside the page.
 *   • BIGGER PAGE — the WebView document now contain-fits the page to the whole
 *     container (min of width/height fit, capped at 3×) instead of a width-only
 *     fit with an 85% height cap.
 *   • AUTO PAGE-TURN — the shared BPM-linked AutoScrollControl drives
 *     nextPage() through injectJavaScript, pauses on a page tap, and stops
 *     honestly at the last page.
 *
 * All geometry/speed/copy math lives in src/services/sheetViewerFit.ts and is
 * unit-tested by scripts/sheetViewerFit.test.ts. This component holds none.
 *
 * Page turning still works via tap edges, swipe, and the bottom bar.
 */

import { useThemeMode, useThemedStyles } from '../services/themeStore';
import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { ScorePlayer } from './ScorePlayer';
import { AutoScrollControl } from './AutoScrollControl';
import { useAutoScroll, type AutoScrollStatus } from '../hooks/useAutoScroll';
// PAGE-TURNER SPEED PRESETS + PER-PIECE MEMORY (v47, audit defect D1). The
// presets were already built, stored and guarded — the only thing missing was
// HOSTING: this viewer rendered the shared control but never supplied
// `speedProfiles`, so `AutoScrollControl` skipped the preset row entirely and the
// score reader had no per-piece memory. Settings meanwhile told the user "Per
// piece — set it in the score reader" (settingsSpec AUTO_SCROLL_HONEST_SUB) —
// copy pointing at a control that was not on that surface. Same hook, same store,
// same key as the PDF reader (PdfViewerScreen) so the two readers behave
// identically; free, no paywall (plan 10-08: utilities free through launch).
import { usePageTurnSpeed } from '../hooks/usePageTurnSpeed';
import { buildSheetViewerHtml, sheetThemeScript } from '../services/sheetViewerHtml';
import {
  AUTO_TURN_TOGGLE_LABEL,
  IMMERSIVE_ENTER_LABEL,
  IMMERSIVE_EXIT_LABEL,
  autoTurnChipLabel,
  autoTurnEndedAtLastPage,
} from '../services/sheetViewerFit';
// THE TOGGLE'S WORD (VC74 P1 #3). This button hides the header, the score player
// and the bottom bar — the page is already contain-fit, so nothing is re-fitted.
// It is named by the shared header/footer-toggle constant, and its exit twin is
// IMMERSIVE_EXIT_LABEL ("Show header & footer").
// THE SCORE READER'S OWN ORIENTATION LOCK (owner device pass, A2/A3). App.tsx pins
// every handset to PORTRAIT_UP at startup and never releases it, so a reader that
// takes no lock of its own can never rotate — turning the phone changes nothing.
// The rule already exists (`services/scoreWindow.scoreWindowOrientationPlan`, the
// same one the full-screen score window uses); this reader was simply never wired
// to it.
import * as ScreenOrientation from 'expo-screen-orientation';
import { SCORE_WINDOW_RESTORE_LOCK, scoreWindowOrientationPlan } from '../services/scoreWindow';
import type { OrientationLockName } from '../services/orientationLockNames';
import { orientationLockName } from '../services/orientationLockNames';
import type { ScoreAudioSource } from '../hooks/useScoreAudio';
// ── R15: THE ONE ERROR SURFACE ────────────────────────────────────────────────
// A score that will not open is a full-page dead end, so it renders the app's
// shared notice (mark, headline, one sentence, a real retry, and the technical
// line behind "Error details") instead of this file's own ⚠️ + "Could not load
// sheet music". The copy is NOT the offline copy: the internet is not what broke.
import { DisconnectedNotice } from './DisconnectedNotice';
import { SCORE_OPEN_ERROR, webViewFailureDetail } from '../services/errorSurfaces';
// ── vc75 CHECK 3: THE READER'S OWN EXPORT CONTROL ─────────────────────────────
// The reader had no share/export control at all. It now carries a 44dp control
// in its chrome that hands the SAME hosted 4-page edition to the SAME device
// path the piece page and the notation editor use (`shareScorePdf`), gated on
// the ONE export decision (`readerExportDecision` → `scoreExportPlan`) and on
// the catalogue row the notation editor already resolves (`findHostedScore`).
// Stale/fragment states are refused with a sentence, never a silent dead tap.
import { searchPieces } from '../services/api';
import {
  findHostedScore,
  hostedEditionRef,
  type HostedScoreLookupResult,
  type HostedScoreRow,
} from '../services/hostedScore';
import { readerExportDecision } from '../services/scoreReaderPdf';
import { SCORE_PDF_CTA, SCORE_PDF_HOSTED_FAILED_MESSAGE, SCORE_PDF_HOSTED_HANDED_OVER } from '../services/scorePdf';
import { shareScorePdf } from '../services/scorePdfDevice';

interface ScoreViewerProps {
  /** URL to the PDF or MusicXML file. */
  url: string;
  /** Title of the piece. */
  title: string;
  /** Composer name. */
  composer: string;
  /** Called when the user closes the viewer. */
  onClose: () => void;
  /**
   * Optional score audio (public-domain ONLY) for the practice player.
   * Accepts a remote/local uri or a bundled asset id. When omitted there is NO
   * practice audio for this piece, so the audio chrome is not rendered at all —
   * nothing to read mid-piece (§E zero-promise, owner 10-02 Q5: the retired
   * "🎧 Practice audio coming soon" hint is gone; a promise is not a control).
   */
  audioSource?: ScoreAudioSource | null;
  /** Short honest descriptor for the audio (e.g. "Score audio" / "Preview"). */
  audioLabel?: string;
  /**
   * The piece's stable identity — the key the page-turner SPEED PRESETS are
   * remembered under (services/pageTurnSpeedStore, ONE AsyncStorage key, the same
   * one the PDF reader writes). Every host already holds it: the piece page's
   * `piece.id`, Home's Today's Piece `dailyChallenge.id`, and a recognition
   * match's `piece_id`. Optional so a viewer opened for something with no
   * identity still works — it then simply has no memory (`itemId ?? null`), which
   * is the honest behaviour: an unknown piece never inherits another's speed.
   */
  itemId?: string | null;
  /**
   * THE CC BY ATTRIBUTION for this score (vc74 CC-BY credit line), from
   * `fullScorePlan(...).credit`. Printed in the header, under the composer, so
   * the credit is on screen with the score it credits. Absent/null → no line
   * at all (every Public Domain and unmeasured edition).
   */
  credit?: string | null;
}

export const ScoreViewer: React.FC<ScoreViewerProps> = ({
  url,
  title,
  composer,
  onClose,
  audioSource,
  audioLabel,
  itemId,
  credit,
}) => {
  const { styles, theme } = useThemedStyles(baseStyles);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  /** R15: the technical line behind the notice's "Error details" reveal. */
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [pageInfo, setPageInfo] = useState({ page: 1, total: 0 });
  /** Full-screen (immersive) mode: native chrome hidden, sheet fills the screen. */
  const [immersive, setImmersive] = useState(false);
  /** Auto-turn bar expanded by the user (it also shows while running/paused). */
  const [autoTurnExpanded, setAutoTurnExpanded] = useState(false);
  /** Auto-turn reached the last page and stopped itself. */
  const [autoTurnEnded, setAutoTurnEnded] = useState(false);
  // react-native-webview declares `class WebView<P = undefined> extends
  // Component<WebViewProps & P>`. A bare `useRef<WebView>` pins P to its default
  // `undefined`, which makes the element's props `WebViewProps & undefined` —
  // i.e. `never` — so the `<WebView>` below cannot take a single prop. Naming the
  // type argument as `{}` restores the library's real props type.
  const webViewRef = useRef<WebView<{}>>(null);

  // v34b: the reader is themed like every other surface. `themeMode` comes from the
  // ONE app-wide binding (declared FIRST — the memo below runs during this render).
  const { mode: themeMode } = useThemeMode();
  // The document is built for the mode the reader opened under…
  const pdfHtml = useMemo(() => buildSheetViewerHtml(url, themeMode), [url]);
  // …and a live toggle (Settings) re-paints the OPEN reader through the document's own
  // setSheetTheme() — no rebuild, so the WebView keeps the page it was on.
  useEffect(() => {
    webViewRef.current?.injectJavaScript(sheetThemeScript(themeMode));
  }, [themeMode]);

  /**
   * ── THE READER TAKES ITS OWN ORIENTATION LOCK (A2), AND HANDS IT BACK (A3) ──
   * `App.tsx` locks every handset to PORTRAIT_UP once at startup and never
   * restores anything else, so without this effect the whole activity — and the
   * full-screen Modal this viewer draws in — is pinned upright for the life of
   * the process: the owner's "in Home the sheet music does not rotate".
   *
   * `unlockAsync()` is NOT the fix. It hands the decision back to the device's
   * auto-rotate setting, which is exactly what a phone locked upright has off
   * (`services/scoreWindow.ts` — the rule the full-screen score window already
   * learned the hard way). So the reader takes a real both-ways lock through the
   * SAME plan (`scoreWindowOrientationPlan` → ALL_BUT_UPSIDE_DOWN) and puts the
   * previous lock back on unmount, which is what makes the app return upright
   * when the reader closes.
   *
   * The read has its own `try`: an unreadable previous lock is "nothing to
   * restore", and must never cancel the lock this reader needs.
   */
  // The NAME of a member of the installed enum, never a string handed to
  // `lockAsync` (vc70): `plan.close` is always a real lock, and the fallback is the
  // app's own startup lock.
  const priorLock = useRef<OrientationLockName>(SCORE_WINDOW_RESTORE_LOCK);
  useEffect(() => {
    let cancelled = false;
    const takeReaderLock = async (): Promise<void> => {
      // `getOrientationLockAsync()` answers an `OrientationLock` — a NUMBER — so the
      // previous lock is read as `unknown` and validated by the plan (vc70). The old
      // read tested for a string, which no answer can satisfy, so the previous lock
      // was never actually put back.
      let prior: OrientationLockName | null = null;
      try {
        // The service answers the enum's NUMBER; the installed enum turns it back
        // into one of this app's names. The old code tested for a STRING, which no
        // answer can satisfy, so the previous lock was never restored (vc70).
        prior = orientationLockName(
          await ScreenOrientation.getOrientationLockAsync(),
          (name) => ScreenOrientation.OrientationLock[name],
        );
      } catch {
        // Nothing readable to restore — the honest answer is "nothing claimed".
        prior = null;
      }
      const plan = scoreWindowOrientationPlan(prior);
      if (!cancelled) priorLock.current = plan.close;
      try {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock[plan.open]);
      } catch (error) {
        // The surface still works without a lock — but a failure must be VISIBLE:
        // a swallowed throw is how a lock that never reached Android looked like a
        // lock that worked (vc70).
        console.warn('[orientation] score window lock failed', error);
      }
    };
    void takeReaderLock();
    return () => {
      cancelled = true;
      const restore = async (): Promise<void> => {
        try {
          // vc69 E / vc70: an EXPLICIT lock, never an unlock, and `priorLock.current`
          // is always a real enum member (`plan.close`), so this path cannot hand the
          // decision back to the device's auto-rotate switch — off on the owner's handset.
          await ScreenOrientation.lockAsync(
            ScreenOrientation.OrientationLock[priorLock.current],
          );
        } catch (error) {
          // Closing is never blocked by this — but it is reported, not swallowed (vc70).
          console.warn('[orientation] score window restore failed', error);
        }
      };
      void restore();
    };
  }, []);
  /** Inject one of the document's page-turn functions. */
  const turnPage = useCallback((direction: 'next' | 'prev') => {
    webViewRef.current?.injectJavaScript(
      direction === 'next' ? 'nextPage();' : 'prevPage();'
    );
  }, []);

  // Auto page-turn (BPM-linked): the shared hook owns the timer, the shared
  // control renders its state, and the viewer supplies the page turner — the
  // page count comes from the document's own 'loaded' message.
  const autoScroll = useAutoScroll({
    currentPage: pageInfo.page,
    pageCount: pageInfo.total,
    onTurnPage: useCallback(() => turnPage('next'), [turnPage]),
  });
  const {
    status: autoScrollStatus,
    toggle: toggleAutoScroll,
    stop: stopAutoScroll,
    secondsPerPage,
  } = autoScroll;

  // SPEED PRESETS + PER-PIECE MEMORY (v47 D1) — the SAME call shape as the PDF
  // reader (`PdfViewerScreen: usePageTurnSpeed(itemId, autoScroll)`), so a piece
  // opened here comes back at the speed it was left on and a piece never read
  // before opens at the engine's defaults. Nothing new is invented here: the
  // presets, the per-piece map and the debounced write-back are the shipped
  // v39 feature; this is only its missing host.
  const speedProfiles = usePageTurnSpeed(itemId ?? null, autoScroll);

  // ── vc75 CHECK 3: THE READER'S EXPORT ──────────────────────────────────────
  // WHICH EDITION IS ON SCREEN. The reader is handed a URL and a piece name; the
  // catalogue row that names this hosted edition (page count, verification
  // statement, edition tuple) is resolved through the SAME lookup the notation
  // editor uses, and cached by the service (a found edition is remembered; a
  // miss never is). It decides whether the export may run — never the title.
  const [hosted, setHosted] = useState<HostedScoreRow | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const hostedLookupRef = useRef<Promise<HostedScoreLookupResult> | null>(null);
  useEffect(() => {
    let cancelled = false;
    setHosted(null);
    // The query is the TITLE + COMPOSER, exactly as the notation editor resolves
    // it: the catalogue's search does not index ids (measured 2026-12-27:
    // `/api/pieces?q=<piece-id>` returns 0 rows), so asking by id would always
    // miss. The stale guard then proves the row found IS the sheet on screen —
    // its hosted path must equal the reader's URL's path.
    const pending = findHostedScore({ title, composer }, searchPieces);
    hostedLookupRef.current = pending;
    void pending.then((result) => {
      if (!cancelled && result.status === 'found') setHosted(result.row);
    });
    return () => {
      cancelled = true;
    };
  }, [itemId, title, composer]);

  /**
   * THE EXPORT: the hosted edition, through the device half (`shareScorePdf` →
   * download → prove the file on disk → expo-sharing). The decision is the pure
   * `readerExportDecision` (the ONE export decision + the stale/fragment guards),
   * so a fragment, a stale edition or a page that has not loaded is refused with
   * a sentence instead of a dead tap or an empty share sheet. Every outcome is
   * spoken — success and failure alike.
   */
  const handleSharePdf = useCallback(async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      // A tap during the catalogue lookup WAITS for that lookup rather than
      // refusing on a row that simply had not arrived yet.
      const lookup = await (hostedLookupRef.current ??
        findHostedScore({ title, composer }, searchPieces));
      const row = lookup.status === 'found' ? lookup.row : hosted;
      const decision = readerExportDecision({
        url,
        loading,
        error,
        hosted: row
          ? {
              url: row.url,
              pageCount: row.pageCount,
              isComplete: row.isComplete,
              edition: hostedEditionRef(row),
            }
          : null,
      });
      if (decision.action !== 'share') {
        Alert.alert('PDF', decision.message);
        return;
      }
      const outcome = await shareScorePdf({
        abc: '',
        title,
        // THE EDITION'S OWN NAME (vc79): the catalogue row this viewer resolved
        // owns the edition's name — the piece page's own — never the host's title.
        hostedTitle: row?.title ?? null,
        composer,
        keyLabel: '',
        offset: 0,
        score: { is_complete: row?.isComplete === true },
        hostedUrl: decision.url,
        edition: decision.edition,
        pageCount: decision.pageCount,
      });
      if (outcome.status === 'shared') {
        Alert.alert('PDF', SCORE_PDF_HOSTED_HANDED_OVER);
      } else {
        Alert.alert('PDF', outcome.message ?? SCORE_PDF_HOSTED_FAILED_MESSAGE);
      }
    } catch {
      Alert.alert('PDF', SCORE_PDF_HOSTED_FAILED_MESSAGE);
    } finally {
      setExportingPdf(false);
    }
  }, [composer, error, exportingPdf, hosted, loading, title, url]);

  // A tap on the page asks the viewer to decide (the document's tap zones post
  // {type:'tapPage'} and turn nothing themselves):
  //   • auto-turn running/paused → pause/resume and NO page turn (a tap can
  //     never double-advance past the turn the scheduler already made);
  //   • idle → the usual left edge = previous, right edge = next.
  // Held in a ref so the WebView message handler stays referentially stable.
  const tapRef = useRef<(zone: string) => void>(() => {});
  useEffect(() => {
    tapRef.current = (zone: string) => {
      if (autoScrollStatus !== 'idle') {
        toggleAutoScroll();
        return;
      }
      if (loading || error || pageInfo.total <= 0) return;
      turnPage(zone === 'left' ? 'prev' : 'next');
    };
  }, [
    autoScrollStatus,
    toggleAutoScroll,
    loading,
    error,
    pageInfo.total,
    turnPage,
  ]);

  // Re-assert immersive mode in the document after a (re)load — the ✕/⛶ state
  // must survive a reload triggered by the retry button.
  const immersiveRef = useRef(false);

  const handleMessage = useCallback((event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      switch (data.type) {
        case 'loaded':
          setLoading(false);
          setError(false);
          setErrorDetail(null);
          setPageInfo({ page: 1, total: data.totalPages });
          if (immersiveRef.current) {
            webViewRef.current?.injectJavaScript('setImmersive(true);');
          }
          break;
        case 'pageChange':
          setPageInfo({ page: data.page, total: data.total });
          break;
        case 'tapPage':
          tapRef.current(String(data.zone));
          break;
        case 'error':
          setLoading(false);
          setError(true);
          // R15: the document's own message is the technical line the reveal
          // shows. Nothing to show = no reveal (never an empty box).
          setErrorDetail(
            typeof data.message === 'string'
              ? data.message
              : typeof data.detail === 'string'
                ? data.detail
                : null,
          );
          break;
      }
    } catch {
      // Ignore malformed messages
    }
  }, []);

  // Hide/show the native chrome in the WebView document: it re-fits the page to
  // the taller container right away (and switches the page counter to its
  // compact immersive form).
  useEffect(() => {
    if (immersiveRef.current === immersive) return;
    immersiveRef.current = immersive;
    webViewRef.current?.injectJavaScript(`setImmersive(${immersive});`);
  }, [immersive]);

  // "Auto-turn stopped — last page": detect the running → idle transition on
  // the final page (the hook stops rather than overflowing), and clear the note
  // as soon as a new run starts or the user leaves the last page.
  const prevAutoScrollStatusRef = useRef<AutoScrollStatus>('idle');
  useEffect(() => {
    const previous = prevAutoScrollStatusRef.current;
    prevAutoScrollStatusRef.current = autoScrollStatus;
    if (
      autoTurnEndedAtLastPage(
        previous,
        autoScrollStatus,
        pageInfo.page,
        pageInfo.total
      )
    ) {
      setAutoTurnEnded(true);
    } else if (
      autoScrollStatus !== 'idle' ||
      pageInfo.total <= 0 ||
      pageInfo.page < pageInfo.total
    ) {
      setAutoTurnEnded(false);
    }
  }, [autoScrollStatus, pageInfo.page, pageInfo.total]);

  const handleRetry = useCallback(() => {
    setLoading(true);
    setError(false);
    setErrorDetail(null);
    webViewRef.current?.reload();
  }, []);

  /** Manual page navigation cancels auto-turn (same contract as the PDF viewer). */
  const handleManualTurn = useCallback(
    (direction: 'next' | 'prev') => {
      stopAutoScroll();
      turnPage(direction);
    },
    [stopAutoScroll, turnPage]
  );

  const showAutoTurnBar = autoTurnExpanded || autoScrollStatus !== 'idle';
  const atLastPage = pageInfo.total > 0 && pageInfo.page >= pageInfo.total;

  return (
    /* onRequestClose is REQUIRED on Android (v22 fix, kept): React Native's modal
       window consumes the BACK key press and hands it to the JS `onRequestClose`
       handler (ReactModalHostView.kt: "onRequestClose callback must be set if back
       key is expected to close the modal"). Without it the press can never reach
       JS, so a host's `showScoreViewer` flag would stay true.
       It is now ONE authority with the on-screen ✕ below (`onClose` for both) — a
       split between the two dismissals is what lets the host state drift.
       AND (owner-reported blank page, v22 → v24) RN raises onRequestClose only
       from an Android KEYCODE_BACK key event, which apps targeting SDK 36 no
       longer receive on Android 16 — plugins/withAndroidBackCompat.js opts this
       app back into the legacy dispatch, and
       src/services/backExitContract.ts fails the gate if that opt-out disappears.
       Belt and braces: every host now mounts this viewer as an OVERLAY inside its
       own body (never as a body-replacement return), so even a flag left true by
       a natively dismissed dialog can no longer leave a screen empty. */
    <Modal
      visible={true}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {/* Header bar — hidden in immersive mode (the floating exit button and
            the in-page counter take over). */}
        {!immersive && (
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.headerButton}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close sheet music"
            >
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
            <View style={styles.headerInfo}>
              <Text style={styles.headerTitle} numberOfLines={1}>
                {title}
              </Text>
              <Text style={styles.headerComposer} numberOfLines={1}>
                {composer}
              </Text>
              {/* THE CC BY CREDIT (vc74 CC-BY attribution): present only when the
                  hosted edition's licence requires attribution. */}
              {credit ? (
                <Text style={styles.headerCredit} numberOfLines={2}>
                  {credit}
                </Text>
              ) : null}
            </View>
            {/* vc75 CHECK 3: THE READER'S EXPORT CONTROL — 44×44 dp, the same
                `headerButton` box as close and expand, in the header chrome. It
                hands the hosted edition to the share sheet through the same
                device path the piece page and editor use. */}
            <View style={styles.headerActions}>
              <TouchableOpacity
                style={styles.headerButton}
                onPress={handleSharePdf}
                accessibilityRole="button"
                accessibilityLabel={SCORE_PDF_CTA}
                testID="score-viewer-share-pdf"
                disabled={exportingPdf}
              >
                {exportingPdf ? (
                  <ActivityIndicator size="small" color={theme.text} />
                ) : (
                  <Ionicons name="share-outline" size={22} color={theme.text} />
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.headerButton}
                onPress={() => setImmersive(true)}
                accessibilityRole="button"
                accessibilityLabel={IMMERSIVE_ENTER_LABEL}
              >
                <Ionicons name="expand-outline" size={22} color={theme.text} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* WebView PDF viewer */}
        <View style={styles.webviewContainer}>
          <WebView
            ref={webViewRef}
            source={{ html: pdfHtml }}
            style={styles.webview}
            originWhitelist={['*']}
            javaScriptEnabled={true}
            domStorageEnabled={true}
            allowFileAccess={true}
            mixedContentMode="always"
            onMessage={handleMessage}
            onError={(event) => {
              setLoading(false);
              setError(true);
              setErrorDetail(webViewFailureDetail(event.nativeEvent));
            }}
            onHttpError={(event) => {
              setLoading(false);
              setError(true);
              setErrorDetail(webViewFailureDetail(event.nativeEvent));
            }}
            androidLayerType={
              Platform.OS === 'android' ? 'hardware' : undefined
            }
          />

          {/* Native loading overlay */}
          {loading && (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color={theme.accent} />
              <Text style={styles.loadingText}>Loading sheet music...</Text>
            </View>
          )}

          {/* Native error overlay — R15: the app's ONE error surface. The
              headline and sentence come from services/errorSurfaces (this is a
              score that would not open, NOT a disconnection), the technical line
              sits behind "Error details", and the retry re-runs the same load. */}
          {error && (
            <View style={styles.errorOverlay}>
              <DisconnectedNotice
                title={SCORE_OPEN_ERROR.title}
                body={SCORE_OPEN_ERROR.body}
                detail={errorDetail}
                onRetry={handleRetry}
              />
            </View>
          )}

          {/* Immersive-only floating controls. The wrapper is box-none so only
              the two buttons take a tap; everything else falls through to the
              page (turn / pause) exactly as in normal mode. */}
          {immersive && (
            <View style={styles.immersiveOverlay} pointerEvents="box-none">
              <TouchableOpacity
                style={[styles.floatingButton, styles.floatingChip]}
                onPress={() => setAutoTurnExpanded((expanded) => !expanded)}
                accessibilityRole="button"
                accessibilityLabel={AUTO_TURN_TOGGLE_LABEL}
                accessibilityState={{ expanded: showAutoTurnBar }}
              >
                <Ionicons name="timer-outline" size={14} color={theme.text} />
                <Text style={styles.floatingChipText}>
                  {autoTurnChipLabel(autoScrollStatus, secondsPerPage)}
                </Text>
              </TouchableOpacity>

              {/* vc75 CHECK 3: the export control stays reachable in immersive
                  mode too — 44×44 dp, over the page, beside the exit control. */}
              <View style={styles.immersiveActions}>
                <TouchableOpacity
                  style={[styles.floatingButton, styles.floatingShare]}
                  onPress={handleSharePdf}
                  accessibilityRole="button"
                  accessibilityLabel={SCORE_PDF_CTA}
                  testID="score-viewer-share-pdf-immersive"
                  disabled={exportingPdf}
                >
                  {exportingPdf ? (
                    <ActivityIndicator size="small" color={theme.text} />
                  ) : (
                    <Ionicons name="share-outline" size={18} color={theme.text} />
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.floatingButton, styles.floatingExit]}
                  onPress={() => setImmersive(false)}
                  accessibilityRole="button"
                  accessibilityLabel={IMMERSIVE_EXIT_LABEL}
                  hitSlop={8}
                >
                  <Ionicons name="contract-outline" size={18} color={theme.text} />
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>

        {/* Practice player: score audio + loop + time-stretch. Rendered ONLY when
          this piece has its own curated audio; with none, the block is absent
          entirely (§E zero-promise — the retired practice-audio hint (its exact
          wording is pinned in scoreAudioSource.ts as the rejected marker) was a
          promise, not a control, and the owner's Q5 decision is that the label is
          gone rather than muted). Hidden in immersive mode (nothing plays
          under the sheet). */}
        {!immersive && audioSource ? (
          <ScorePlayer source={audioSource} label={audioLabel} />
        ) : null}

        {/* Auto page-turn (BPM-linked). Collapsible so it costs the sheet no
            space until the user wants it; always visible while running.
            `speedProfiles` is what renders the preset row (AutoScrollControl
            skips it when absent) — v47 D1: the score reader hosts the same
            presets and per-piece memory as the PDF reader. */}
        {showAutoTurnBar && (
          <AutoScrollControl
            autoScroll={autoScroll}
            disabled={pageInfo.total < 2}
            speedProfiles={speedProfiles}
          />
        )}

        {/* Honest stop at the end of the piece. */}
        {autoTurnEnded && (
          <View style={styles.autoTurnEndedBar}>
            <Ionicons name="flag-outline" size={14} color={theme.subtext} />
            <Text style={styles.autoTurnEndedText}>
              Auto-turn stopped — last page ({pageInfo.page} of {pageInfo.total})
            </Text>
          </View>
        )}

        {/* Bottom bar: page nav + indicator + auto-turn toggle. Hidden in
            immersive mode. */}
        {!immersive && (
          <View style={styles.bottomBar}>
            <TouchableOpacity
              style={styles.pageNavBtn}
              onPress={() => handleManualTurn('prev')}
              disabled={pageInfo.page <= 1}
              accessibilityRole="button"
              accessibilityLabel="Previous page"
            >
              <Text
                style={[
                  styles.pageNavArrow,
                  pageInfo.page <= 1 && styles.pageNavArrowDisabled,
                ]}
              >
                ‹
              </Text>
            </TouchableOpacity>

            <View style={styles.pageIndicatorContainer}>
              {!loading && !error && pageInfo.total > 0 ? (
                <Text style={styles.pageIndicator}>
                  Page {pageInfo.page} of {pageInfo.total}
                </Text>
              ) : (
                <Text style={styles.pageIndicator}>
                  {loading ? 'Loading...' : error ? 'Error' : '—'}
                </Text>
              )}
            </View>

            <TouchableOpacity
              style={[styles.autoTurnToggle, showAutoTurnBar && styles.autoTurnToggleOn]}
              onPress={() => setAutoTurnExpanded((expanded) => !expanded)}
              accessibilityRole="button"
              accessibilityLabel={AUTO_TURN_TOGGLE_LABEL}
              accessibilityState={{ expanded: showAutoTurnBar }}
            >
              <Ionicons
                name="timer-outline"
                size={16}
                color={showAutoTurnBar ? theme.text : theme.subtext}
              />
              <Text
                style={[
                  styles.autoTurnToggleText,
                  showAutoTurnBar && styles.autoTurnToggleTextOn,
                ]}
              >
                Auto-turn
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.pageNavBtn}
              onPress={() => handleManualTurn('next')}
              disabled={atLastPage}
              accessibilityRole="button"
              accessibilityLabel="Next page"
            >
              <Text
                style={[
                  styles.pageNavArrow,
                  atLastPage && styles.pageNavArrowDisabled,
                ]}
              >
                ›
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </Modal>
  );
};

const FLOATING_TOP = Platform.OS === 'ios' ? 56 : 32;

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1a1a2e',
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: FLOATING_TOP,
    paddingBottom: 12,
    paddingHorizontal: 16,
    backgroundColor: '#16213e',
    borderBottomWidth: 1,
    borderBottomColor: '#0f3460',
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1a1a2e',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // vc75 CHECK 3: the share + expand pair, each its own 44×44 dp target.
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  closeBtnText: {
    color: '#a0a0b8',
    fontSize: 20,
    fontWeight: '700',
  },
  headerInfo: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  headerTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  headerComposer: {
    color: '#a0a0b8',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 2,
  },
  // The CC BY credit under the composer (vc74 CC-BY attribution) — quieter than
  // the title, never a claim about the work.
  headerCredit: {
    color: '#a0a0b8',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 2,
  },

  // WebView
  webviewContainer: {
    flex: 1,
    position: 'relative',
  },
  webview: {
    flex: 1,
    backgroundColor: '#1a1a2e',
  },

  // Immersive floating controls
  immersiveOverlay: {
    ...StyleSheet.absoluteFillObject,
    paddingTop: FLOATING_TOP,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    // Above the loading/error overlays (zIndex 10): an error inside immersive
    // mode must never hide the only way out of it.
    zIndex: 20,
  },
  floatingButton: {
    backgroundColor: 'rgba(22, 33, 62, 0.72)',
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingChip: {
    flexDirection: 'row',
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
  },
  floatingChipText: {
    color: '#eaeaff',
    fontSize: 12,
    fontWeight: '700',
  },
  floatingExit: {
    width: 36,
    height: 36,
  },
  // vc75 CHECK 3: the immersive-mode pair (export + exit) — the export keeps the
  // 44 dp floor the header control has.
  immersiveActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  floatingShare: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },

  // Loading overlay (native fallback)
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#1a1a2e',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  loadingText: {
    color: '#a0a0b8',
    fontSize: 14,
    marginTop: 16,
  },

  // Error overlay (native fallback) — R15: the CONTENT is DisconnectedNotice, so
  // the old ⚠️/headline/body/retry styles are gone with the wording they styled.
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#1a1a2e',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    zIndex: 10,
  },

  // Bottom bar
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: '#16213e',
    borderTopWidth: 1,
    borderTopColor: '#0f3460',
    paddingBottom: Platform.OS === 'ios' ? 28 : 10,
  },
  autoTurnEndedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#16213e',
    borderTopWidth: 1,
    borderTopColor: '#0f3460',
  },
  autoTurnEndedText: {
    color: '#a0a0b8',
    fontSize: 12,
    fontWeight: '600',
  },
  pageNavBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1a1a2e',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageNavArrow: {
    color: '#e94560',
    fontSize: 28,
    fontWeight: '300',
    lineHeight: 30,
  },
  pageNavArrowDisabled: {
    color: '#3a3a5c',
  },
  autoTurnToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 40,
    paddingHorizontal: 10,
    borderRadius: 20,
    backgroundColor: '#1a1a2e',
    borderWidth: 1,
    borderColor: '#0f3460',
  },
  autoTurnToggleOn: {
    backgroundColor: '#3a3a5c',
    borderColor: '#e94560',
  },
  autoTurnToggleText: {
    color: '#a0a0b8',
    fontSize: 12,
    fontWeight: '700',
  },
  autoTurnToggleTextOn: {
    color: '#ffffff',
  },
  pageIndicatorContainer: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  pageIndicator: {
    color: '#c0c0d0',
    fontSize: 14,
    fontWeight: '600',
  },
});
