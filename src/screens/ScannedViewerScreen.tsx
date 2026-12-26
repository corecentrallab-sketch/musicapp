import { useThemedStyles } from '../services/themeStore';
import { colors, spacing } from '../theme/tokens';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../types';
import type { LibraryItem } from '../types';
import { getLibraryItem } from '../services/libraryStore';
import { screenChrome } from '../services/landscapeLayout';
import { ScanFindSection } from '../components/ScanFindSection';
import { FindPieceScreen } from './FindPieceScreen';
// THE FULL-SCREEN SCAN (v43 fix batch, slice 3, item E12). A photographed page is
// the surface where full screen helps most: the same page images, contain-fit,
// starting at the page the user is already on — and no OMR/score-following claim
// is made by any of it.
import { FullScreenScore } from '../components/FullScreenScore';
import { ExpandScoreButton } from '../components/ExpandScoreButton';
import {
  SCAN_PAGE_ZOOM_IN_LABEL,
  SCAN_PAGE_ZOOM_OUT_LABEL,
  pinchScanZoom,
  scanPageFrame,
  tapScanZoom,
  touchDistance,
} from '../services/scanPageZoom';

type Props = NativeStackScreenProps<RootStackParamList, 'ScannedViewer'>;

/**
 * THE LINE THAT REPLACED THE DEAD CONTROLS (v42 fix C). Exported so the gate
 * asserts the words the user actually reads, and so the reason can never be
 * deleted while the controls stay away.
 */
export const SCANNED_NO_AUTOSCROLL_LINE =
  'Swipe to turn pages. Auto-scroll needs a score the app can read — this page is a photo.';

/**
 * Simple paged viewer for scanned scores (a group of page images).
 * Swipe between pages; the page counter tracks the current one.
 *
 * NO AUTO-SCROLL ON THIS SURFACE (v42 fix C — owner, v41 device pass 10-20: "the
 * Play button does nothing and the BPM Autoscroll control does not work off the
 * scanned score").
 *
 * THE HONEST-SCOPE RULE (business plan, 09-28: the app must never pretend). A
 * scanned score is a PHOTO. The app reads printed WORDS off it on device (see
 * ScanFindSection) but it does NOT read notes — there is no OMR, no score
 * following, and no audio for a raw page image. BPM auto-scroll is a
 * score-FOLLOWING control: it exists to advance a page when the music reaches the
 * end of it. Off a photo it can only turn pages on a timer that is blind to the
 * music, which is exactly why it read as broken to the owner, and a Play button
 * that turns nothing (a single-page scan, a timer the user cannot hear) reads as a
 * dead control.
 *
 * SO IT IS GONE FROM HERE, not disabled: a greyed-out control on a page that can
 * never honestly use it is still a promise. The page swipe and the page counter
 * stay, and the line below says why there is nothing to start. The PDF reader
 * (PdfViewerScreen) KEEPS the same control: its pages are real pages of a
 * document the app lays out itself, and the page-turn presets were built for it —
 * this is a per-surface decision, not the feature's removal.
 */
/**
 * ── THE FULL-SCREEN PAGE, AND THE TAP/PINCH THAT ENLARGES IT (vc74) ──────────
 * THE OWNER'S REPORT: *"the page image is bounded by a large white header and
 * footer top and bottom, so the music is not full screen, and tapping the page
 * does not enlarge the image."*
 *
 * Two things were wrong with the full-screen scan and both are fixed here:
 *
 *   • IT WAS CONTAIN-FITTED IN A WHITE BOX. The page painted the surface white
 *     and letterboxed the photo inside it, so a portrait photo on a tall phone
 *     showed a white band above and below the music. Now the page is WIDTH-FIRST
 *     (`scanPageFrame`): as wide as the window at zoom 1, its height from its own
 *     aspect ratio, and anything it does not cover is the window's dark backdrop
 *     — never a white slab. A page taller than the screen scrolls.
 *   • NOTHING COULD ENLARGE IT. A tap toggles fit ↔ 2× (`tapScanZoom`) and a
 *     two-finger pinch scales with the fingers' spread (`pinchScanZoom`, clamped
 *     to the ceiling). The app ships no gesture library, so the pinch is a
 *     `PanResponder` that claims the touch ONLY when two fingers are down.
 *
 * The enlargement is the SAME image at a bigger frame — the page is a photo the
 * app cannot read, so there is no re-render, no fake sharpening and no claim.
 */
interface ScanZoomPageProps {
  uri: string;
  /** The window the page is shown in (the full-bleed modal body). */
  width: number;
  height: number;
  /** The current enlargement; the screen owns it so paging can step aside. */
  zoom: number;
  onZoom: (zoom: number) => void;
  testID?: string;
}

const ScanZoomPage: React.FC<ScanZoomPageProps> = ({ uri, width, height, zoom, onZoom, testID }) => {
  // The photo's own size, once the platform has measured it (null = not yet / unreadable).
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  // Refs so the PanResponder created ONCE always reads the live zoom and the live callback.
  const liveZoom = useRef(zoom);
  liveZoom.current = zoom;
  const liveOnZoom = useRef(onZoom);
  liveOnZoom.current = onZoom;
  const pinchStart = useRef({ distance: 0, zoom: 1 });

  useEffect(() => {
    let cancelled = false;
    setNatural(null);
    Image.getSize(
      uri,
      (w, h) => {
        if (!cancelled) setNatural({ width: w, height: h });
      },
      () => {
        if (!cancelled) setNatural(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [uri]);

  const panResponder = useRef(
    PanResponder.create({
      // Claim the touch ONLY when a second finger lands: one finger stays the
      // ScrollView's (pan) and the pager's (turn the page), and a tap stays a tap.
      onStartShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length >= 2,
      onMoveShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length >= 2,
      onPanResponderGrant: (e) => {
        pinchStart.current = {
          distance: touchDistance(e.nativeEvent.touches),
          zoom: liveZoom.current,
        };
      },
      onPanResponderMove: (e) => {
        const touches = e.nativeEvent.touches;
        if (touches.length < 2) return;
        liveOnZoom.current(
          pinchScanZoom(
            pinchStart.current.zoom,
            pinchStart.current.distance,
            touchDistance(touches),
          ),
        );
      },
      onPanResponderTerminationRequest: () => false,
    }),
  ).current;

  const frame = scanPageFrame({
    containerWidth: width,
    containerHeight: height,
    imageWidth: natural?.width,
    imageHeight: natural?.height,
    zoom,
  });

  const handleTap = () => liveOnZoom.current(tapScanZoom(liveZoom.current));

  return (
    <View style={[baseStyles.zoomViewport, { width, height }]} {...panResponder.panHandlers}>
      <ScrollView
        contentContainerStyle={baseStyles.zoomContent}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        {/* The tap target covers the whole viewport even when the page is shorter
            than the screen, so a tap anywhere on the page enlarges it. */}
        <Pressable
          style={[
            baseStyles.zoomTapTarget,
            { width: Math.max(frame.width, width), height: Math.max(frame.height, height) },
          ]}
          onPress={handleTap}
          accessibilityRole="button"
          accessibilityLabel={zoom > 1 ? SCAN_PAGE_ZOOM_OUT_LABEL : SCAN_PAGE_ZOOM_IN_LABEL}
          testID={testID}
        >
          <Image
            source={{ uri }}
            style={{ width: frame.width, height: frame.height }}
            resizeMode="contain"
          />
        </Pressable>
      </ScrollView>
    </View>
  );
};

export const ScannedViewerScreen: React.FC<Props> = ({ route, navigation }) => {
  const { styles, theme } = useThemedStyles(baseStyles);
  const { itemId } = route.params;
  const { width, height } = useWindowDimensions();
  /**
   * ── R24: THE PAGE KEEPS ITS ROOM SIDEWAYS (owner 12-01) ────────────────────
   * This screen stacks a page, a hint row, the scan's find bar and a page label
   * down the screen. In landscape that stack is taller than the window: the find
   * bar alone was capped at a fixed 300dp — most of a ~360dp-tall landscape phone
   * — so the page it exists to serve was squeezed to a strip. `screenChrome` caps
   * any secondary panel at a share of the window instead
   * (services/landscapeLayout.ts), and the page takes everything else.
   */
  const chrome = screenChrome({ width, height });
  const [item, setItem] = useState<LibraryItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  // The confirmed words a page's on-device read produced (v39 fix 1b). Non-null =
  // the app's ONE search is open in place, on this score's own words.
  const [findQuery, setFindQuery] = useState<string | null>(null);
  // The full-screen scan (v43 slice 3, item E12). It opens ON the page the user is
  // looking at, so expanding never loses their place.
  const [expandOpen, setExpandOpen] = useState(false);
  // vc74: how far the full-screen page is enlarged (1 = the width-first fit). The
  // screen owns it so an enlarged page can step the pager aside while it pans.
  const [zoom, setZoom] = useState(1);

  const pages = item?.pageUris ?? [];
  const listRef = useRef<FlatList<string>>(null);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: item?.title ?? 'Scanned score',
    });
  }, [navigation, item]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const found = await getLibraryItem(itemId);
      if (cancelled) return;
      setItem(found && found.kind === 'scanned' ? found : null);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [itemId]);

  // THE SEARCH, ON THIS SCAN'S OWN WORDS (v39 fix 1b): the same find-a-piece
  // surface a typed title opens, rendered in place so its back returns here. It
  // replaces this screen's body while it is open — no second search surface, and
  // the reader is exactly where the user left it when they come back.
  if (findQuery !== null) {
    return (
      <FindPieceScreen initialQuery={findQuery} onClose={() => setFindQuery(null)} entrySurface="cover_scan" />
    );
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={theme.accent} />
      </View>
    );
  }

  if (pages.length === 0) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>This scanned score has no pages.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.scoreArea}>
        <FlatList
          ref={listRef}
          data={pages}
          keyExtractor={(uri, index) => `${index}-${uri}`}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => {
            const next = Math.round(
              e.nativeEvent.contentOffset.x / e.nativeEvent.layoutMeasurement.width
            );
            setPage(next + 1);
          }}
          renderItem={({ item: uri }) => (
            <View style={[styles.page, { width }]}>
              {/* Image without resizeMode="cover" — contentMode fit is the
                  default when no resizeMode is passed, which preserves the
                  score's aspect ratio. */}
              <Image
                source={{ uri }}
                style={styles.pageImage}
                resizeMode="contain"
              />
            </View>
          )}
        />

        {/* THE EXPANDER (v43 slice 3, item E12) — the shared affordance, floating
            over the page so it is reachable without leaving the score. */}
        <View style={styles.expandDock}>
          <ExpandScoreButton onPress={() => setExpandOpen(true)} testID="scan-expand" />
        </View>
      </View>

      {/* THE FULL-SCREEN SCAN (v43 slice 3, item E12; vc74 full bleed). The SAME
          page images, in the app's one full-screen window — opened at the page
          the user is already reading. vc74: the window is FULL BLEED (no header
          bar above the music; the 44pt close floats over the page), each page is
          width-first on the window's dark backdrop, and a tap or a pinch
          enlarges it. While enlarged the pager steps aside (`scrollEnabled`) so
          the drag pans the page instead of turning it. */}
      <FullScreenScore
        visible={expandOpen}
        onClose={() => {
          setZoom(1);
          setExpandOpen(false);
        }}
        title={item?.title ?? 'Scanned score'}
        subtitle={`Page ${page} of ${pages.length}`}
        immersive
      >
        <FlatList
          data={pages}
          keyExtractor={(uri, index) => `full-${index}-${uri}`}
          horizontal
          pagingEnabled
          scrollEnabled={zoom <= 1}
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={Math.min(page, pages.length) - 1}
          getItemLayout={(_, index) => ({
            length: width,
            offset: width * index,
            index,
          })}
          extraData={zoom}
          onMomentumScrollEnd={() => setZoom(1)}
          renderItem={({ item: uri, index }) => (
            <View style={[styles.fullPage, { width, height }]}>
              <ScanZoomPage
                uri={uri}
                width={width}
                height={height}
                zoom={zoom}
                onZoom={setZoom}
                testID={`scan-full-page-${index + 1}`}
              />
            </View>
          )}
        />
      </FullScreenScore>

      {/* WHY THERE IS NO PLAY/AUTO-SCROLL HERE (v42 fix C). Said out loud rather
          than left as an absence: the user who looks for it gets the reason, and
          the swipe hint that does work. See this screen's header comment for the
          honest-scope decision (no OMR, no score following, no audio). */}
      <View style={styles.autoScrollNoteRow}>
        <Ionicons name="hand-left-outline" size={14} color={colors.text.secondary} />
        <Text style={styles.autoScrollNote}>{SCANNED_NO_AUTOSCROLL_LINE}</Text>
      </View>

      {/* THE SAVED SCAN'S WAY INTO THE MONEY PATH (v39 fix 1b, owner 10-11). The
          page on screen is read on device for its printed WORDS — not the notes —
          and the confirmed words open the app's ONE search in place, which is where
          the licensed retailers already are. One surface for a typed title and a
          scanned one, and no retailer URL is built here. It scrolls so the score
          above it keeps its room.

          v44 #59 — THIS IS THE PAGE-OF-MUSIC DOOR (`photoKind="page"`). Every page
          in this viewer is a page of a scanned SCORE, so a page of music is exactly
          what the recogniser is looking at: the owner's Bohemian Rhapsody page came
          back as the debris "Auio - Metal" in the "Search for…" box. With the page
          kind set, the shared model offers an uncorroborated read NO query at all
          and shows the honest page-of-music line instead; a read that actually
          answers a piece still offers its suggestions, and the typed title and the
          page swipe remain the ways forward. */}
      <ScrollView
        style={[styles.findBar, { maxHeight: chrome.accessoryMaxHeight }]}
        contentContainerStyle={styles.findBody}
      >
        <ScanFindSection
          pageUri={pages[Math.min(page, pages.length) - 1] ?? pages[0] ?? null}
          photoKind="page"
          onSearch={setFindQuery}
        />
      </ScrollView>

      <View style={styles.footer}>
        <Text style={styles.pageLabel}>
          Page {page} of {pages.length}
        </Text>
      </View>
    </View>
  );
};

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.canvas,
  },
  scoreArea: {
    flex: 1,
    position: 'relative',
  },
  /** The floating expander (v43 slice 3, item E12). */
  expandDock: {
    position: 'absolute',
    top: spacing.s12,
    right: spacing.s12,
  },
  /**
   * One page inside the full-screen window (v43 slice 3, item E12; vc74).
   * NO BACKGROUND: this view used to paint `colors.bg.surface`, which is what
   * put a white band above and below the photo ("a large white header and
   * footer", owner device pass). With nothing painted here the window's own dark
   * backdrop shows wherever the page does not reach.
   */
  fullPage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** vc74: the page's own box inside the full-screen window. */
  zoomViewport: {
    flex: 1,
  },
  /** vc74: the scroll content — grows to the viewport so a fitted page sits centred. */
  zoomContent: {
    flexGrow: 1,
  },
  /** vc74: the tap target — the whole viewport, so a tap anywhere enlarges the page. */
  zoomTapTarget: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.surface,
  },
  pageImage: {
    width: '100%',
    height: '100%',
  },
  autoScrollNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.s16,
    paddingVertical: spacing.s8,
    backgroundColor: colors.bg.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border.subtle,
  },
  autoScrollNote: {
    flex: 1,
    color: colors.text.secondary,
    fontSize: 11,
    lineHeight: 15,
  },
  /** R24: sideways, every non-score row gives back half its vertical padding. */
  rowCompact: { paddingVertical: spacing.s4 },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.canvas,
    padding: spacing.s24,
  },
  emptyText: {
    color: colors.text.secondary,
    fontSize: 16,
    textAlign: 'center',
  },
  footer: {
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: colors.bg.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border.subtle,
  },
  /** The scan's way into the search (v39 fix 1b) — bounded so the score keeps room. */
  findBar: {
    maxHeight: 300,
    backgroundColor: colors.bg.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border.subtle,
  },
  findBody: {
    paddingHorizontal: spacing.s16,
    paddingBottom: spacing.s12,
  },
  pageLabel: {
    color: colors.text.secondary,
    fontSize: 14,
    fontWeight: '600',
  },
});
