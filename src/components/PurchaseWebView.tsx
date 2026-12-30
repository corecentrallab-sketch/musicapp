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
 * ── vc69 FIX A: THE SHELL MAY NOT CLAIM THE INTERNET IS DOWN ───────────────
 * The owner (vc68 steps 7 / 9 / 15-NB) saw "NoteSnap is disconnected from the
 * internet" on an ONLINE phone from seven money-path taps, and all seven arrive
 * HERE: the result page's CTA, the scan no-match card's two retailer links, and
 * the five Home family cards. This file was the path — both failure branches
 * rendered `<DisconnectedNotice detail={…} />` with no title and no body, so the
 * headline the user reads was the component's DEFAULT, which is the locked
 * offline sentence. A load failure, a ~12 s timeout and an empty address are not
 * the internet being down, and the shell cannot pretend to know that they are.
 *
 * So the copy is now DECIDED, not defaulted: `errorSurfaces.retailerNotice()`
 * prints the locked offline sentence only when the DEVICE has no network
 * (`services/deviceConnectivity` — a strict `isConnected === false` from the
 * platform's own connectivity API; a signal that cannot be read fails OPEN).
 * Everything else prints this surface's own line, and the panel keeps a real
 * route to a buyer: a real retry, and the OTHER retailer's search for the same
 * piece (`searchQuery`), built by the two builders the app already probes and
 * opened in this same shell.
 *
 * vc69 FOLLOW-UP (owner 2026-12-08): the signal is the DEVICE's, not our
 * server's. The first cut asked `startupConnectivity` — a request to our own API
 * — so an API outage while the phone was online still printed the locked
 * sentence. Device connectivity and API reachability are different questions,
 * and only the first one may answer "you are offline".
 *
 * There is deliberately NO "open in the browser" escape: the whole point of this
 * shell is that a purchase route never leaves NoteSnap, and that promise is
 * guarded by src/services/purchaseCta.ts (`noPurchaseActionLeavesTheApp`).
 *
 * ── 12-13: A PAGE THAT RENDERED IS NEVER REPLACED (owner, repeat build failure) ─
 * The owner kept tapping a store link and landing on "NoteSnap could not open that
 * store page", or on a dead end with no way to buy — unhosted pieces, family and
 * search routes, Sheet Music Direct AND Musicnotes, and some pieces with nothing
 * to purchase at all.
 *
 * THE CAUSE, reproduced before anything was changed: `onHttpError` treated ANY
 * error status as "the page did not open" — it raised the full-page notice and
 * hid the WebView over a page that had rendered. Both retailers answer with an
 * error status on a page that really rendered: Sheet Music Direct returns **404**
 * with its own "No Results" page for a query it stocks nothing for (after a 301
 * from `/en-US/…` to `/Search.aspx`), and Musicnotes returns **403** with a
 * Cloudflare challenge page (`cf-mitigated: challenge`). Three of the six routes
 * also passed no `searchQuery`, so the notice had no second retailer; the second
 * door could offer the store that had just failed; and in the no-address branch
 * `hasPage` was read from the PROP, so tapping the second door never opened it.
 *
 * What this file does now:
 *   • the HTTP status no longer decides anything — `onError` (transport) and the
 *     ~12 s timeout are the only failures; a status ≥ 400 that rendered gets a
 *     non-blocking strip above the page, with the other store one tap away;
 *   • `tried` remembers every store this shell has opened and failed on, so the
 *     second door is never one of them (no loop), and retry reloads the page the
 *     user is actually looking at;
 *   • `hasPage` comes from the URL that will really load, so the no-address
 *     panel's second door opens instead of re-printing the same notice.
 * Guarded by `scripts/retailerHandoff.test.ts`, which fails on the old wiring.
 */
import { useThemedStyles } from '../services/themeStore';
import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView } from 'react-native-webview';
import NetInfo from '@react-native-community/netinfo';
import { DisconnectedNotice } from './DisconnectedNotice';
import {
  alternateRetailerUrl,
  retailerNotice,
  retailerStatusNote,
} from '../services/errorSurfaces';
import { probeDeviceOffline } from '../services/deviceConnectivity';
import { AFFILIATE_DISCLOSURE } from '../services/v471bMoneyCta';
import {
  STORE_ATTRIBUTION_READOUT_TESTID,
  STORE_URL_BAR_TESTID,
  storeAttributionReadout,
  storeLaunchLogLine,
  storeUrlBarText,
} from '../services/storeHandoff';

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
  /**
   * The words to search the OTHER retailer for when this store page fails. The
   * second door inside the failure panel; omitted = no second door (the panel
   * still offers a real retry and the header's way back).
   */
  searchQuery?: string;
  /**
   * THE CONNECTIVITY SIGNAL, injected so the gate can drive it: resolves true
   * only when the DEVICE is genuinely offline. Defaults to the platform's own
   * device connectivity (NetInfo), never to our API's reachability.
   */
  probeOffline?: () => Promise<boolean>;
  onClose: () => void;
}

export const PurchaseWebView: React.FC<PurchaseWebViewProps> = ({
  url,
  title,
  searchQuery,
  probeOffline,
  onClose,
}) => {
  const { styles } = useThemedStyles(baseStyles);
  // The retry counter is the WebView's `key`: bumping it re-mounts the page, which
  // is the only way to make a WebView that failed to load try again.
  const [attempt, setAttempt] = React.useState(0);
  // The technical line behind the notice's reveal; null = the page is fine.
  const [failure, setFailure] = React.useState<string | null>(null);
  // vc69: TRUE only when the DEVICE itself reports no network.
  const [offline, setOffline] = React.useState(false);
  // The second door, once the user taps it — opened in this same shell.
  const [alternate, setAlternate] = React.useState<string | null>(null);
  // EVERY store page this shell has opened and failed on (12-13). The second door
  // is never one of them: offering the page that just failed is the loop itself.
  const [tried, setTried] = React.useState<string[]>([]);
  // The HTTP status of a page that RENDERED with a problem (SMD's 404 "No
  // Results", Musicnotes' 403 challenge). The page stays on screen; this only
  // earns the strip above it. Never a replacement.
  const [pageStatus, setPageStatus] = React.useState<number | null>(null);
  const loadTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // The status the store answered with, held until the load settles.
  const pendingHttp = React.useRef<number | null>(null);
  // Did the current page finish loading? (onHttpError can arrive either side of
  // onLoadEnd, so the handler asks rather than assumes.)
  const rendered = React.useRef(false);
  /**
   * THE MODAL-READY GATE (vc78 P0 — the owner's first-tap failure). A WebView
   * mounted in the same commit as its Modal can fire its first load before the
   * dialog is attached to the window; the load errors out and the shell used to
   * show "NoteSnap could not open that store page" on the first tap, with the
   * second tap ("Try again") loading fine. The WebView is mounted only once the
   * Modal's own `onShow` has fired (with a short fallback so a platform that
   * never calls `onShow` still loads).
   */
  const [modalReady, setModalReady] = React.useState(false);
  /**
   * ONE SILENT RETRY BEFORE THE NOTICE (vc78 P0): the first load that fails is
   * re-mounted once without showing the notice; only a second failure speaks.
   */
  const silentRetryUsed = React.useRef(false);

  const clearLoadTimer = React.useCallback(() => {
    if (loadTimer.current !== null) {
      clearTimeout(loadTimer.current);
      loadTimer.current = null;
    }
  }, []);

  // A timer left armed after the shell closes would set state on a dead tree.
  React.useEffect(() => clearLoadTimer, [clearLoadTimer]);

  // The URL the route handed us, and the one that will really load once the user
  // has taken the second door. `hasPage` follows the LATTER (12-13): read from the
  // prop, the no-address panel's second door re-rendered the same notice instead
  // of opening the other store.
  const givenUrl = typeof url === 'string' ? url.trim() : '';
  const activeUrl = alternate ?? givenUrl;
  const hasPage = activeUrl.length > 0;

  /**
   * THE PRODUCTION URL BAR'S LIVE VALUE (vc78, owner-approved): the URL the
   * WebView is actually showing — host + path + query. It starts at the URL
   * being loaded and follows every navigation / redirect the WebView reports.
   * Rendered in EVERY build: NOT `__DEV__`-gated.
   */
  const [pageUrl, setPageUrl] = React.useState(activeUrl);
  React.useEffect(() => {
    setPageUrl(activeUrl);
  }, [activeUrl, attempt]);

  /**
   * ASK THE DEVICE, DO NOT ASSUME. The locked offline sentence is printed only
   * when the device itself reports no network (`deviceConnectivity.deviceIsOffline`
   * — a strict `isConnected === false`). Our own API being unreachable is NOT a
   * disconnection: that is what made a connected phone read "NoteSnap is
   * disconnected from the internet" (owner, vc68 steps 7 / 9 / 15-NB), and the
   * device signal is the only one that can answer the question honestly. A reader
   * that is missing or throws fails OPEN, so no signal can manufacture the claim.
   */
  const askOffline = React.useCallback(async (): Promise<boolean> => {
    try {
      if (typeof probeOffline === 'function') {
        return (await probeOffline()) === true;
      }
      return await probeDeviceOffline(() => NetInfo.fetch());
    } catch {
      return false;
    }
  }, [probeOffline]);

  // The shell opened with nothing to open: ask once whether that is because the
  // device is offline, rather than deciding it from an empty string.
  React.useEffect(() => {
    if (givenUrl !== '') return undefined;
    let live = true;
    void askOffline().then((answer) => {
      if (live && answer === true) setOffline(true);
    });
    return () => {
      live = false;
    };
  }, [givenUrl, askOffline]);

  // THE MODAL-READY FALLBACK: if the platform never calls the Modal's `onShow`,
  // open the gate shortly after mount rather than leaving a header over nothing.
  React.useEffect(() => {
    if (!hasPage || modalReady) return undefined;
    const timer = setTimeout(() => setModalReady(true), 500);
    return () => clearTimeout(timer);
  }, [hasPage, modalReady]);

  /**
   * THE OUTBOUND STORE LAUNCH LOG (vc78 P0): one structured logcat line per
   * store page launch — provider, host, parameter KEYS and the attribution
   * verdict. `storeLaunchLogLine` carries NO parameter value, so no token or
   * affiliate value can ever reach the production log.
   */
  React.useEffect(() => {
    if (!hasPage) return;
    console.log(storeLaunchLogLine(activeUrl));
  }, [activeUrl, attempt, hasPage]);

  /**
   * RELOAD THE PAGE THE USER IS LOOKING AT — not the route's original URL. It
   * keeps the second door's choice (and the `tried` list, so the door cannot loop
   * back to a store that already failed).
   */
  const retry = React.useCallback(() => {
    clearLoadTimer();
    setFailure(null);
    setOffline(false);
    setPageStatus(null);
    setAttempt((n) => n + 1);
  }, [clearLoadTimer]);

  /** Record a failure, then ask whether the phone is genuinely offline. */
  const fail = React.useCallback(
    (detail: string) => {
      clearLoadTimer();
      // ONE SILENT RETRY (vc78 P0): a first load that failed (transport error,
      // timeout) is re-mounted once before the notice is shown — "Try again"
      // must not be necessary for a normal catalog entry.
      if (hasPage && !silentRetryUsed.current) {
        silentRetryUsed.current = true;
        setPageStatus(null);
        setAttempt((n) => n + 1);
        return;
      }
      setFailure(detail);
      setOffline(false);
      void askOffline().then((answer) => {
        if (answer === true) setOffline(true);
      });
    },
    [askOffline, clearLoadTimer, hasPage],
  );

  /** Take the second door: remember the store we are leaving, then load the other. */
  const openAlternate = React.useCallback(
    (next: string) => {
      clearLoadTimer();
      const left = activeUrl;
      if (left.length > 0) {
        setTried((list) => (list.indexOf(left) >= 0 ? list : [...list, left]));
      }
      setAlternate(next);
      setFailure(null);
      setOffline(false);
      setPageStatus(null);
      silentRetryUsed.current = false;
      setAttempt((n) => n + 1);
    },
    [activeUrl, clearLoadTimer],
  );

  if (url === null) return null;

  /**
   * THE QA ATTRIBUTION READOUT (vc78 P0): parameter VALUES for an on-device
   * tester to confirm attribution on any piece. Gated on `__DEV__` at the render
   * site — a release bundle never mounts it. The production log line above is
   * the value-free counterpart.
   */
  const devReadout = __DEV__ ? (
    <Text style={styles.devReadout} testID={STORE_ATTRIBUTION_READOUT_TESTID}>
      {storeAttributionReadout(activeUrl)}
    </Text>
  ) : null;

  /**
   * THE PRODUCTION URL BAR (vc78, owner-approved): the page's host + path +
   * query, on screen in EVERY build (never `__DEV__`-gated), above the page it
   * describes and in both arms of the shell.
   */
  const urlBarText = storeUrlBarText(pageUrl);
  const urlBar =
    urlBarText.length > 0 ? (
      <View style={styles.urlBar}>
        <Text
          style={styles.urlBarText}
          testID={STORE_URL_BAR_TESTID}
          numberOfLines={1}
          ellipsizeMode="middle"
        >
          {urlBarText}
        </Text>
      </View>
    ) : null;

  // Mounted in both arms, so the user is never stranded on either.
  const header = (
    <>
      <View style={styles.header}>
        <TouchableOpacity style={styles.back} onPress={onClose}>
          <Text style={styles.backText}>← Back to NoteSnap</Text>
        </TouchableOpacity>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {devReadout}
      </View>
      {urlBar}
    </>
  );

  // THE ONE DECISION for both branches. `offline` is only ever true when the
  // DEVICE reported no network, so the locked sentence can no longer appear for
  // a load failure, a timeout, an address we could not build, or our own API
  // being unreachable on a connected phone.
  const notice = retailerNotice(givenUrl === '' ? 'no-address' : 'load-failed', {
    offline,
    detail: givenUrl === '' ? NO_RETAILER_PAGE_DETAIL : failure,
  });
  // The other store, one tap away — never a store this shell has already failed on.
  const secondDoor = alternateRetailerUrl(activeUrl, searchQuery, { tried });

  const panel = (
    <View style={styles.noticeSlot}>
      <DisconnectedNotice
        title={notice.title ?? undefined}
        body={notice.body ?? undefined}
        detail={notice.detail ?? undefined}
        onRetry={hasPage ? retry : undefined}
        secondaryLabel={secondDoor ? secondDoor.label : undefined}
        onSecondary={secondDoor ? () => openAlternate(secondDoor.url) : undefined}
      />
      {secondDoor ? <Text style={styles.disclosure}>{AFFILIATE_DISCLOSURE}</Text> : null}
    </View>
  );

  // A PAGE THAT RENDERED BUT HAS NOTHING (12-13). The store's own page stays on
  // screen — SMD's "No Results", Musicnotes' challenge — and this strip says what
  // happened and offers the other store. Rendered only when there IS another
  // store to offer: a strip with no way forward would be the dead end again.
  const statusCopy =
    pageStatus !== null ? retailerStatusNote(activeUrl, pageStatus) : null;
  const strip =
    statusCopy && secondDoor && failure === null ? (
      <View style={styles.strip} testID="retailer-page-strip">
        <Text style={styles.stripTitle}>{statusCopy.title}</Text>
        <Text style={styles.stripBody}>{statusCopy.body}</Text>
        <TouchableOpacity
          style={styles.stripBtn}
          onPress={() => openAlternate(secondDoor.url)}
          accessibilityRole="button"
          accessibilityLabel={secondDoor.label}
          accessibilityHint="Opens the other licensed retailer inside NoteSnap"
        >
          <Text style={styles.stripBtnText}>{secondDoor.label}</Text>
        </TouchableOpacity>
        <Text style={styles.disclosure}>{AFFILIATE_DISCLOSURE}</Text>
      </View>
    ) : null;

  // Opened with nothing to open: say so, on the same notice, instead of showing
  // a blank body. No retry — there is no page to try again — but the second door
  // IS offered, and it opens (the notice's own way to a buyer).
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
          {panel}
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
      onShow={() => setModalReady(true)}
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {header}
        {strip}
        {failure !== null && panel}
        {/* THE MODAL-READY GATE (vc78 P0): the WebView mounts only after the
            Modal is presented, so the first load cannot error out before the
            dialog is on screen. */}
        {modalReady ? (
          <WebView
            key={attempt}
            source={{ uri: activeUrl }}
            style={failure !== null ? styles.webviewHidden : styles.webview}
            javaScriptEnabled
            domStorageEnabled
            onLoadStart={(e) => {
              clearLoadTimer();
              rendered.current = false;
              pendingHttp.current = null;
              setPageStatus(null);
              loadTimer.current = setTimeout(() => {
                loadTimer.current = null;
                fail(
                  `The retailer page did not finish loading within ${
                    PURCHASE_LOAD_TIMEOUT_MS / 1000
                  } seconds.`,
                );
              }, PURCHASE_LOAD_TIMEOUT_MS);
              // The URL bar follows the load that is actually starting.
              const started = e?.nativeEvent?.url;
              if (typeof started === 'string' && started.length > 0) setPageUrl(started);
            }}
            // THE URL BAR FOLLOWS NAVIGATION AND REDIRECTS (vc78): every page the
            // WebView lands on (a store redirect, a search submit, the second
            // door) updates the bar to the URL on screen.
            onNavigationStateChange={(nav) => {
              if (nav && typeof nav.url === 'string' && nav.url.length > 0) {
                setPageUrl(nav.url);
              }
            }}
            onLoadEnd={() => {
              clearLoadTimer();
              rendered.current = true;
              const pending = pendingHttp.current;
              pendingHttp.current = null;
              // The page rendered: it stays. The status only earns a strip.
              if (pending !== null) setPageStatus(pending);
            }}
            onError={(e) => {
              // A transport failure: nothing rendered, so the notice is honest.
              fail(describeFailure(e.nativeEvent));
            }}
            onHttpError={(e) => {
              // NOT a failure. Both retailers answer 403/404 on a page that really
              // renders (SMD's "No Results", Musicnotes' challenge), and this branch
              // used to hide that page behind "NoteSnap could not open that store
              // page". Hold the status until the load settles; the strip uses it.
              const status = e?.nativeEvent?.statusCode;
              const held = typeof status === 'number' && status > 0 ? status : 0;
              if (rendered.current) {
                setPageStatus(held);
              } else {
                pendingHttp.current = held;
              }
            }}
          />
        ) : null}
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
  // The affiliate disclosure for the second door, OUTSIDE its tap target.
  disclosure: {
    color: '#6F7A92',
    fontSize: 11,
    lineHeight: 15,
    marginTop: 12,
    textAlign: 'center',
  },
  webview: { flex: 1 },
  // Kept mounted (the `key` retry lives on it) but out of the way of the notice.
  webviewHidden: { display: 'none' },
  // The __DEV__-only QA attribution readout (never mounted in a release bundle).
  devReadout: {
    color: '#8FA1C7',
    fontSize: 10,
    lineHeight: 14,
    marginTop: 4,
  },
  // THE PRODUCTION URL BAR (vc78): host + path + query of the page on screen.
  urlBar: {
    backgroundColor: '#0F1A33',
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  urlBarText: { color: '#C9D4EA', fontSize: 11, lineHeight: 15 },
  // THE STRIP over a page that rendered with a problem (12-13). Compact and
  // above the store's own page — it never covers it, because the page is the
  // thing the user tapped for.
  strip: {
    backgroundColor: '#F7F5F0',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  stripTitle: { color: '#1A1E29', fontSize: 14, fontWeight: '700' },
  stripBody: { color: '#4E576B', fontSize: 13, lineHeight: 18, marginTop: 2 },
  stripBtn: {
    minHeight: 44,
    justifyContent: 'center',
    marginTop: 6,
  },
  stripBtnText: { color: '#3A4E85', fontSize: 14, fontWeight: '700' },
});

export default PurchaseWebView;
