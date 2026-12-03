/**
 * PurchaseWebView — the ONE in-app browser shell a PIECE PAGE opens a licensed
 * retailer in (History dead-end sprint, owner 10-01).
 *
 * Why it is its own component, not a branch inside PieceDetailScreen: the app's
 * browser contract (src/services/inAppBrowserContract.ts) requires every
 * returned tree that renders a `<WebView>` to have a `<Modal>` with
 * `onRequestClose` as its ROOT — and PieceDetailScreen's root is the page body,
 * which mounts the sheet viewer and this shell as overlays. Rendering the WebView
 * in this file gives the surface its own returned tree, exactly as
 * ModernSongInterstitial's retailer branch does, so the contract holds by
 * construction rather than by exception.
 *
 * Two owner rules it implements:
 *   • the retailer page opens INSIDE our app shell, so BACK and the header land
 *     the user back on the piece page they came from (never out of the app);
 *   • the runtime flags: on Android react-native-webview defaults
 *     `domStorageEnabled` to FALSE, and Sheet Music Direct's page is a
 *     JavaScript app that initialises its session storage on load — without both
 *     flags it rendered its empty "No results" state for every query
 *     (owner-reproduced, RC v26 Test 6). `javaScriptEnabled` +
 *     `domStorageEnabled` are REQUIRED by the contract, not optional polish.
 *
 * It hosts nothing: the URL is one the backend supplied for the user's own
 * recognition and it is opened only on an explicit tap.
 *
 * A failed load is not a blank page (bundle C.4, owner 10-02; F6/vc66 C7
 * 2026-12-01). Retailers do bot-check and networks do drop: the shell keeps its
 * header (so the user is never stranded) and shows the ONE shared
 * DisconnectedNotice — the owner's own wording, plus a real RETRY (the page is
 * re-mounted with a new key, which is what actually reloads it).
 *
 * THREE ways a load fails, all of them now visible — before this, only the first
 * one was:
 *   1. `onError` — the WebView reports the failure itself;
 *   2. `onHttpError` — the retailer answered with an error status, which does NOT
 *      come through `onError`;
 *   3. THE LOAD THAT NEVER REPORTS ANYTHING (the owner's dead tap): offline, the
 *      page can sit blank forever without an error callback. `onLoadStart` arms a
 *      ~12 s timer and `onLoadEnd` clears it, so a load that neither finishes nor
 *      errors still ends in the notice instead of a header over an empty body.
 *
 * An empty URL is no longer a silent no-op either: `null` closes the shell, and
 * an empty string opens it on the notice (with the reason, and no retry button,
 * because there is no page to retry).
 *
 * There is deliberately NO "open in the browser" escape: the whole point of this
 * shell is that a purchase route never leaves NoteSnap, and that promise is
 * guarded by src/services/purchaseCta.ts (`noPurchaseActionLeavesTheApp`).
 */
import { useThemedStyles } from '../services/themeStore';
import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { DisconnectedNotice } from './DisconnectedNotice';

/**
 * ~12 s: long enough for a slow-but-working retailer page, short enough that an
 * offline tap is never a header over an empty body.
 */
export const PURCHASE_LOAD_TIMEOUT_MS = 12000;

/** The technical line shown when the shell is opened with no page to load. */
export const NO_RETAILER_PAGE_DETAIL =
  'No retailer page was supplied for this piece, so there was nothing to open.';

/** The parts of a react-native-webview error event that are worth showing. */
interface WebViewFailure {
  description?: string;
  code?: number;
  statusCode?: number;
  url?: string;
}

/** One honest technical line for the notice's "Error details" reveal. */
function describeFailure(event: WebViewFailure | undefined): string {
  if (!event) return 'The retailer page could not be loaded.';
  const parts: string[] = [];
  if (event.description) parts.push(event.description);
  if (typeof event.statusCode === 'number' && event.statusCode > 0) {
    parts.push(`HTTP ${event.statusCode}`);
  }
  if (typeof event.code === 'number' && event.code !== 0) {
    parts.push(`code ${event.code}`);
  }
  if (event.url) parts.push(event.url);
  return parts.length > 0
    ? parts.join(' · ')
    : 'The retailer page could not be loaded.';
}

interface PurchaseWebViewProps {
  /**
   * The retailer URL to open. `null` closes the shell entirely; an empty string
   * opens it on the disconnected notice (never a silent no-op).
   */
  url: string | null;
  /** Header line — the piece the user is buying sheet music for. */
  title: string;
  onClose: () => void;
}

export const PurchaseWebView: React.FC<PurchaseWebViewProps> = ({
  url,
  title,
  onClose,
}) => {
  const { styles } = useThemedStyles(baseStyles);
  // The retry counter is the WebView's `key`: bumping it re-mounts the page, which
  // is the only way to make a WebView that failed to load try again.
  const [attempt, setAttempt] = React.useState(0);
  // The technical line behind the notice's reveal; null = the page is fine.
  const [failure, setFailure] = React.useState<string | null>(null);
  const loadTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearLoadTimer = React.useCallback(() => {
    if (loadTimer.current !== null) {
      clearTimeout(loadTimer.current);
      loadTimer.current = null;
    }
  }, []);

  // A timer left armed after the shell closes would set state on a dead tree.
  React.useEffect(() => clearLoadTimer, [clearLoadTimer]);

  const retry = React.useCallback(() => {
    clearLoadTimer();
    setFailure(null);
    setAttempt((n) => n + 1);
  }, [clearLoadTimer]);

  if (url === null) return null;
  const hasPage = url.trim().length > 0;

  // Mounted in both arms, so the user is never stranded on either.
  const header = (
    <View style={styles.header}>
      <TouchableOpacity style={styles.back} onPress={onClose}>
        <Text style={styles.backText}>← Back to NoteSnap</Text>
      </TouchableOpacity>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
    </View>
  );

  // Opened with nothing to open: say so, on the same notice, instead of showing
  // a blank body. No retry — there is no page to try again.
  if (!hasPage) {
    return (
      <Modal
        visible
        animationType="slide"
        presentationStyle="fullScreen"
        transparent={false}
        onRequestClose={onClose}
      >
        <View style={styles.container}>
          {header}
          <View style={styles.noticeSlot}>
            <DisconnectedNotice detail={NO_RETAILER_PAGE_DETAIL} />
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="fullScreen"
      transparent={false}
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {header}
        {failure !== null && (
          <View style={styles.noticeSlot}>
            <DisconnectedNotice detail={failure} onRetry={retry} />
          </View>
        )}
        <WebView
          key={attempt}
          source={{ uri: url }}
          style={failure !== null ? styles.webviewHidden : styles.webview}
          javaScriptEnabled
          domStorageEnabled
          onLoadStart={() => {
            clearLoadTimer();
            loadTimer.current = setTimeout(() => {
              loadTimer.current = null;
              setFailure(
                `The retailer page did not finish loading within ${
                  PURCHASE_LOAD_TIMEOUT_MS / 1000
                } seconds.`,
              );
            }, PURCHASE_LOAD_TIMEOUT_MS);
          }}
          onLoadEnd={clearLoadTimer}
          onError={(e) => {
            clearLoadTimer();
            setFailure(describeFailure(e.nativeEvent));
          }}
          onHttpError={(e) => {
            clearLoadTimer();
            setFailure(describeFailure(e.nativeEvent));
          }}
        />
      </View>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#16213e' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 52,
    paddingHorizontal: 16,
    paddingBottom: 10,
    backgroundColor: '#16213e',
  },
  back: { marginRight: 12 },
  backText: { color: '#e94560', fontSize: 15, fontWeight: '700' },
  title: { color: '#ffffff', fontSize: 15, fontWeight: '700', flex: 1 },
  // The shared notice takes the body it is standing in for.
  noticeSlot: { flex: 1, paddingHorizontal: 16, paddingTop: 16 },
  webview: { flex: 1 },
  // Kept mounted (the `key` retry lives on it) but out of the way of the notice.
  webviewHidden: { display: 'none' },
});

export default PurchaseWebView;
