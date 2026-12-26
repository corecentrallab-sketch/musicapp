import { useThemedStyles } from '../services/themeStore';
import { colors, radius, spacing } from '../theme/tokens';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Pdf from 'react-native-pdf';
import type { RootStackParamList } from '../types';
import {
  getLibraryItem,
  updateLibraryItem,
} from '../services/libraryStore';
import { useAutoScroll } from '../hooks/useAutoScroll';
import { usePageTurnSpeed } from '../hooks/usePageTurnSpeed';
import { AutoScrollControl } from '../components/AutoScrollControl';
// THE FULL-SCREEN SCORE, IN PLACE (v43 fix batch, slice 3, item E11). A PDF page
// is the case where full screen helps most, and a second `<Pdf>` would hold a
// second decoded document in memory — so this surface goes IMMERSIVE instead:
// the same native page keeps its place, and only the chrome around it goes.
import { ExpandScoreButton } from '../components/ExpandScoreButton';
import { SCORE_EXPAND_CLOSE_LABEL } from '../services/scoreExpand';
// VC74 P1 #3: this button hides the header and the bottom bar — it is a
// header/footer toggle, not a fit change — so it carries the toggle's word
// rather than the full-screen modal expander's.
import { IMMERSIVE_ENTER_LABEL } from '../services/sheetViewerFit';
// ── R15: THE ONE ERROR SURFACE ────────────────────────────────────────────────
// The Library's own PDF reader had a bare centred line ("This PDF could not be
// opened.") plus an Alert. Both are gone: a score that will not open is a
// full-page dead end, so it renders the app's shared notice — honest line, the
// technical line behind "Error details", and the one real way out (back to the
// Library). It never claims the internet is down.
import { DisconnectedNotice } from '../components/DisconnectedNotice';
import { SCORE_OPEN_ERROR } from '../services/errorSurfaces';
// THE PDF READER'S OWN ORIENTATION LOCK (owner device pass, A2/A3). App.tsx pins
// every handset to PORTRAIT_UP at startup and never releases it, so a reader that
// takes no lock of its own can never rotate. The rule already exists
// (`services/scoreWindow.scoreWindowOrientationPlan`, the same one the full-screen
// score window uses) — this reader was never wired to it. Same effect as
// ScoreViewer.tsx, byte for byte, so the two readers behave identically.
import * as ScreenOrientation from 'expo-screen-orientation';
import { SCORE_WINDOW_RESTORE_LOCK, scoreWindowOrientationPlan } from '../services/scoreWindow';
import type { OrientationLockName } from '../services/orientationLockNames';
import { orientationLockName } from '../services/orientationLockNames';
import { screenChrome } from '../services/landscapeLayout';

type Props = NativeStackScreenProps<RootStackParamList, 'PdfViewer'>;

/**
 * v43 item B2 — THE HONEST ONE-PAGE LINE. Auto-scroll moves a document forward a
 * page at a time, so on a single-page PDF the control had nothing to do and was a
 * dead button (the owner's "the play button does nothing"). A one-page document
 * says so instead — the same treatment the scanned viewer already gives a photo
 * (`SCANNED_NO_AUTOSCROLL_LINE`). Two pages or more and the control is there.
 */
export const PDF_NO_AUTOSCROLL_LINE =
  'Auto-scroll needs more than one page — this PDF has one, so there is nothing to scroll.';

/**
 * Minimal PDF viewer (Phase 4a). Renders the imported PDF with swipe page
 * navigation (enablePaging), a page indicator, and prev/next + tap-to-turn
 * controls driven by the native setPage API. FEATURE BUILD 2 adds BPM-linked
 * auto-scroll: a toolbar control (BPM + beats/page steppers) and pause-on-tap
 * while auto-scrolling. Full reader polish (annotations) is a later phase.
 */
export const PdfViewerScreen: React.FC<Props> = ({ route, navigation }) => {
  const { styles, theme } = useThemedStyles(baseStyles);
  const { itemId } = route.params;
  const pdfRef = useRef<React.ElementRef<typeof Pdf>>(null);
  const [uri, setUri] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [failed, setFailed] = useState(false);
  /** R15: the technical line behind the notice's "Error details" reveal. */
  const [failedDetail, setFailedDetail] = useState<string | null>(null);
  const [viewWidth, setViewWidth] = useState(0);
  /**
   * IN-PLACE FULL SCREEN (v43 slice 3, item E11). NOT a second viewer: the SAME
   * `<Pdf>` instance stays mounted at the SAME `page`, so the user's place and the
   * document's decoded state are untouched — only the auto-scroll bar, the page
   * footer and the note row are hidden while it is on.
   */
  const [immersive, setImmersive] = useState(false);
  /**
   * ── R24: THE PAGE SURVIVES LANDSCAPE (owner 12-01) ─────────────────────────
   * The page already fits both ways (`fitPolicy={2}`), so what was left was the
   * CHROME: on a ~360dp-tall landscape window the auto-scroll bar, the note row
   * and the footer stacked up to a third of the screen and the document shrank
   * under them. Sideways they take the compact paddings below; the page keeps the
   * rest (Score-First). The one rule lives in services/landscapeLayout.ts.
   */
  const windowBox = useWindowDimensions();
  const chrome = screenChrome({ width: windowBox.width, height: windowBox.height });

  // Auto-scroll (BPM-linked): the hook owns the timer and the toolbar renders
  // its state; this screen only supplies the page turner.
  const pageRef = useRef(page);
  const goToPage = useCallback(
    (target: number) => {
      const clamped = Math.max(1, Math.min(target, pageCount || target));
      pdfRef.current?.setPage(clamped);
      setPage(clamped);
    },
    [pageCount]
  );
  const autoScroll = useAutoScroll({
    currentPage: page,
    pageCount,
    onTurnPage: useCallback(() => goToPage(pageRef.current + 1), [goToPage]),
  });
  const {
    status: autoScrollStatus,
    toggle: toggleAutoScroll,
    stop: stopAutoScroll,
  } = autoScroll;

  // SPEED PROFILES + PER-PIECE MEMORY (owner 10-10, backlog 7f64272f). Keyed on
  // the library item id, which is this PDF's stable identity — so reopening the
  // same piece comes back at the speed the user left it on, and a piece never
  // read before opens at the engine's defaults.
  const speedProfiles = usePageTurnSpeed(itemId, autoScroll);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: title || 'PDF',
    });
  }, [navigation, title]);

  // Keep the page ref fresh for the auto-scroll page turner.
  useEffect(() => {
    pageRef.current = page;
  }, [page]);

  /**
   * ── THE READER TAKES ITS OWN ORIENTATION LOCK (A2), AND HANDS IT BACK (A3) ──
   * `App.tsx` locks every handset to PORTRAIT_UP once at startup and never
   * restores anything else, so without this effect the whole activity is pinned
   * upright for the life of the process: "the sheet music does not rotate".
   *
   * `unlockAsync()` is NOT the fix. It hands the decision back to the device's
   * auto-rotate setting, which is exactly what a phone locked upright has off
   * (`services/scoreWindow.ts`). So the reader takes a real both-ways lock through
   * the SAME plan (`scoreWindowOrientationPlan` → ALL_BUT_UPSIDE_DOWN) and puts the
   * previous lock back on unmount, which is what makes the app return upright when
   * the reader is closed.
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

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const item = await getLibraryItem(itemId);
      if (cancelled) return;
      if (!item || item.kind !== 'pdf' || !item.fileUri) {
        setFailedDetail('This Library item has no PDF file stored on this device.');
        setFailed(true);
        return;
      }
      setUri(item.fileUri);
      setTitle(item.title);
      setFailedDetail(null);
      setFailed(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [itemId]);

  const handleLoadComplete = useCallback(
    (numberOfPages: number) => {
      setPageCount(numberOfPages);
      if (numberOfPages > 0) {
        // Persist the page count for the library list.
        updateLibraryItem(itemId, { pageCount: numberOfPages }).catch(() => {});
      }
    },
    [itemId]
  );

  const handlePageChanged = useCallback(
    (currentPage: number) => setPage(currentPage),
    []
  );

  const handleError = useCallback((error?: unknown) => {
    // R15: the renderer's own message is the technical line — and the Alert is
    // gone, because the page itself now says what happened.
    const message =
      error && typeof error === 'object' && typeof (error as { message?: unknown }).message === 'string'
        ? String((error as { message?: string }).message)
        : '';
    setFailedDetail(message.length > 0 ? message : null);
    setFailed(true);
  }, []);

  /**
   * Tap handling: while auto-scroll is active, ANY tap on the page toggles
   * pause/resume (pause on tap, tap again to resume). When idle, the usual
   * left-third → previous, right-two-thirds → next zones apply.
   */
  const handleSingleTap = useCallback(
    (currentPage: number, x: number) => {
      if (autoScrollStatus !== 'idle') {
        toggleAutoScroll();
        return;
      }
      if (pageCount === 0 || viewWidth === 0) return;
      const third = viewWidth / 3;
      if (x < third) {
        goToPage(currentPage - 1);
      } else {
        goToPage(currentPage + 1);
      }
    },
    [pageCount, viewWidth, goToPage, autoScrollStatus, toggleAutoScroll]
  );

  if (failed) {
    /* R15: the app's ONE error surface — the same mark, message shape and
       "Error details" box as every other full-page failure. */
    return (
      <View style={styles.centered}>
        <DisconnectedNotice
          title={SCORE_OPEN_ERROR.title}
          body={SCORE_OPEN_ERROR.body}
          detail={failedDetail}
          secondaryLabel="Back to library"
          onSecondary={() => navigation.goBack()}
        />
      </View>
    );
  }

  return (
    <View
      style={styles.container}
      onLayout={(e) => setViewWidth(e.nativeEvent.layout.width)}
    >
      {uri ? (
        <Pdf
          ref={pdfRef}
          source={{ uri }}
          onLoadComplete={handleLoadComplete}
          onPageChanged={handlePageChanged}
          onError={handleError}
          onPageSingleTap={handleSingleTap}
          page={page}
          enablePaging
          // FIT BOTH (owner device pass, A4). `0` is "fit width": with
          // `enablePaging` each page gets one full-page slot and there is no
          // vertical scroll inside it, so a portrait A4/Letter page (aspect
          // ≈ 1.414) is drawn taller than the reader box and everything below the
          // box — the bottom system of every page — is clipped, not scrolled.
          // `2` is "fit both", react-native-pdf's own default: the whole page is
          // visible in both orientations. The expander keeps this same `<Pdf>`,
          // so "full score" now shows the whole page too.
          fitPolicy={2}
          style={styles.pdf}
        />
      ) : (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.accent} />
        </View>
      )}

      {/* Auto-scroll control (FEATURE BUILD 2 + owner 10-10 speed presets).
          v43 item B2 — the control is rendered ONLY when the document has more
          than one page: with a single page there is nothing to scroll to, and a
          disabled play button on a one-page PDF reads as a broken feature. One
          page now says so plainly; zero pages (still loading) renders neither. */}
      {pageCount >= 2 ? (
        immersive ? null : (
        <AutoScrollControl
          autoScroll={autoScroll}
          disabled={pageCount < 2}
          speedProfiles={speedProfiles}
        />
        )
      ) : pageCount === 1 ? (
        immersive ? null : <Text style={[styles.autoScrollNote, chrome.landscape && styles.noteCompact]}>{PDF_NO_AUTOSCROLL_LINE}</Text>
      ) : null}

      {/* Page indicator + controls */}
      {immersive ? null : (
      <View style={[styles.footer, chrome.landscape && styles.rowCompact]}>
        <Pressable
          style={[styles.footerButton, page <= 1 && styles.footerButtonDisabled]}
          onPress={() => {
            stopAutoScroll();
            goToPage(page - 1);
          }}
          disabled={page <= 1}
          accessibilityLabel="Previous page"
        >
          <Ionicons name="chevron-up" size={20} color={colors.text.primary} />
        </Pressable>
        <Text style={styles.pageLabel}>
          Page {pageCount > 0 ? page : '–'} of {pageCount > 0 ? pageCount : '–'}
        </Text>
        <Pressable
          style={[
            styles.footerButton,
            pageCount > 0 && page >= pageCount && styles.footerButtonDisabled,
          ]}
          onPress={() => {
            stopAutoScroll();
            goToPage(page + 1);
          }}
          disabled={pageCount > 0 && page >= pageCount}
          accessibilityLabel="Next page"
        >
          <Ionicons name="chevron-down" size={20} color={colors.text.primary} />
        </Pressable>
      </View>
      )}

      {/* THE EXPANDER (v43 slice 3, item E11) — the shared affordance, top-right,
          floating over the page so it is reachable on a long document. */}
      {!immersive ? (
        <View style={styles.expandDock}>
          <ExpandScoreButton
            onPress={() => setImmersive(true)}
            label={IMMERSIVE_ENTER_LABEL}
            testID="pdf-expand"
          />
        </View>
      ) : (
        <View style={styles.expandDock}>
          <Pressable
            style={styles.immersiveExit}
            onPress={() => setImmersive(false)}
            accessibilityRole="button"
            accessibilityLabel={SCORE_EXPAND_CLOSE_LABEL}
            testID="pdf-expand-exit"
            hitSlop={8}
          >
            <Ionicons name="contract-outline" size={20} color={colors.text.primary} />
          </Pressable>
        </View>
      )}
    </View>
  );
};

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.canvas,
  },
  /** The floating expand / exit control (v43 slice 3, item E11). */
  expandDock: {
    position: 'absolute',
    top: spacing.s12,
    right: spacing.s12,
  },
  immersiveExit: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.circle,
    backgroundColor: colors.bg.surface,
    borderWidth: 1,
    borderColor: colors.border.control,
  },
  pdf: {
    flex: 1,
    backgroundColor: colors.bg.surface,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.canvas,
    gap: spacing.s16,
    padding: spacing.s24,
  },
  errorText: {
    color: colors.text.secondary,
    fontSize: 16,
    textAlign: 'center',
  },
  backButton: {
    backgroundColor: colors.brand.anchor,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: radius.pill,
    minHeight: 44,
    justifyContent: 'center',
  },
  backButtonText: {
    color: colors.bg.surface,
    fontWeight: '700',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: colors.bg.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border.subtle,
  },
  /** R24: sideways the footer gives back half its padding; the page keeps it. */
  rowCompact: { paddingVertical: spacing.s4 },
  noteCompact: { paddingVertical: spacing.s4 },
  footerButton: {
    width: 44,
    height: 44,
    borderRadius: radius.circle,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.canvas,
    borderWidth: 1,
    borderColor: colors.border.control,
  },
  footerButtonDisabled: {
    opacity: 0.35,
  },
  /* v43 item B2 — the honest one-page line, in the footer's own quiet type. */
  autoScrollNote: {
    color: colors.text.secondary,
    fontSize: 12,
    lineHeight: 17,
    paddingHorizontal: spacing.s16,
    paddingVertical: spacing.s8,
    textAlign: 'center',
  },
  pageLabel: {
    color: colors.text.secondary,
    fontSize: 14,
    fontWeight: '600',
  },
});
