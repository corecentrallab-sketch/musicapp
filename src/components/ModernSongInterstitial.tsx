/**
 * ModernSongInterstitial — the in-app result screen for a modern-song match
 * (Tier-1 recognize→buy funnel).
 *
 * Owner's hard UX rule (08-24): on a modern-song match we NEVER auto-redirect
 * to the retailer. We show an in-app interstitial with the song identity +
 * metadata, a "Get the official sheet music" button that opens the retailer
 * URL inside OUR OWN app shell (an in-app WebView with a back button), and
 * retention levers (save-to-history, hum-it, browse the free public-domain
 * library). We never host or provide any copyrighted file — only the retailer
 * link the backend supplied.
 */
import { useThemedStyles } from '../services/themeStore';
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  Image,
  ScrollView,
} from 'react-native';
// The ONE in-app retailer shell (src/components/PurchaseWebView.tsx). The modern
// song's retailer page is NOT its own WebView any more: a second, unhandled
// WebView here was the surface that stayed a blank page when a tap happened
// offline (F6/vc66 C7, owner 12-01). The shared shell carries the full failure
// story — the DisconnectedNotice on onError / onHttpError / an empty URL, and the
// ~12 s onLoadStart/onLoadEnd timer for the load that never reports anything — so
// every retailer surface in the app fails the same way, by construction.
import { PurchaseWebView } from './PurchaseWebView';
import type { ModernMatch } from '../types';
import {
  closeRetailer,
  interstitialSurface,
  type InterstitialViewState,
} from '../services/modernInterstitialSurface';
// The deduped SECONDARY retailer link (bundle C, owner 10-02): the backend's
// backup URL, and only when it is a different page from the primary one. A second
// button that opens the page the primary already opens is a second purchase action
// for one page — the rule this re-flow exists to enforce — so the dedupe lives in
// the money-path module, where the primary/secondary order is already owned.
import { modernSecondaryRetailerUrl } from '../services/purchaseCta';
import { AFFILIATE_DISCLOSURE } from '../services/v471bMoneyCta';
// The category a recognized modern song may claim. It is never a catalog number
// and never the word the app used to print for a song it had not identified as
// a library piece — the label comes from the module that owns these strings.
// The REAL genre for a modern match: the provider's own genre when the backend
// sent one (owner request 09-25 — "Hard Rock", "Modern Jazz", "Ambient"), else the
// honest generic "Modern song". Never a hardcoded label.
import { modernGenreLabel, modernGenreLine } from '../services/resultGenre';
// The honest no-link LINE and the find-a-song SEARCH CTA (§E.2 row 2, bundle E)
// come from the surface-copy module, so the words the user reads and the words
// the zero-promise gate scans are ONE source (src/services/promiseAudit.ts scans
// this file).
import { MODERN_NO_LINK_LINE, SEARCH_FOR_IT_CTA } from '../services/resultSurface';

export interface ModernInterstitialState {
  /** true while the /api/recognize-modern request is in flight. */
  loading: boolean;
  /** user-facing error, or null. */
  error: string | null;
  /** The recognized song, or null when no confident match came back. */
  match: ModernMatch | null;
  /** true only when the server returned a real identified song. */
  recognized: boolean;
}

interface ModernSongInterstitialProps extends ModernInterstitialState {
  visible: boolean;
  onClose: () => void;
  onRetry: () => void;
  /** Opens the hum/whistle/sing flow so the user can find a FREE public-domain
   *  piece they can play right now instead of buying sheet music. */
  onHumIt: () => void;
  /** Navigates to the free public-domain Library. */
  onBrowseLibrary: () => void;
  /**
   * Opens the app's find-a-song SEARCH (§E.2 row 2, bundle E) — the same
   * `FindPieceScreen` the front door's chip and the no-match card open: the
   * learner types the title/artist and the search resolves to the retailers'
   * own pages inside our app shell (affiliate-carrying, never a page we host).
   * It is the real next step for a modern match the backend could NOT link to a
   * licensed retailer — the retired box promised a link we did not hold.
   */
  onSearchForIt: () => void;
}

export const ModernSongInterstitial: React.FC<ModernSongInterstitialProps> = ({
  visible,
  loading,
  error,
  match,
  recognized,
  onClose,
  onRetry,
  onHumIt,
  onBrowseLibrary,
  onSearchForIt,
}) => {
  const { styles, theme } = useThemedStyles(baseStyles);
  // In-app retailer WebView (our own app shell) — preserves the user's position
  // so they land back in NoteSnap. Opened only on explicit button tap.
  const [retailerUrl, setRetailerUrl] = useState<string | null>(null);

  // Which surface is on screen is decided in ONE place
  // (src/services/modernInterstitialSurface.ts) so the tier1 gate can assert the
  // branch order — including "a retailer URL only wins when there is a
  // recognized match to come back to" — without an emulator. This component
  // mirrors it, one branch per surface.
  const state: InterstitialViewState = {
    visible,
    loading,
    error,
    match,
    recognized,
    retailerUrl,
  };
  const surface = interstitialSurface(state);

  // A hidden interstitial must never keep a retailer page armed (that would
  // reopen a stale page on the next match), so closing it drops the URL.
  useEffect(() => {
    if (!visible && retailerUrl !== null) setRetailerUrl(null);
  }, [visible, retailerUrl]);

  // Hardware BACK and "← Back to NoteSnap" are the SAME transition: drop the
  // retailer page and land back on the recognized-song interstitial — never out
  // to the caller's card. closeRetailer() owns those semantics so they are
  // tested, not remembered.
  const handleRetailerBack = () =>
    setRetailerUrl(closeRetailer(state).retailerUrl);

  if (surface === 'hidden') return null;

  // ── Loading ──
  if (surface === 'loading') {
    return (
      <Modal visible transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.overlay}>
          <View style={styles.card}>
            <ActivityIndicator size="large" color={theme.accent} />
            <Text style={styles.loadingTitle}>Listening for a song...</Text>
          </View>
        </View>
      </Modal>
    );
  }

  // ── Error ──
  if (surface === 'error') {
    return (
      <Modal visible transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.overlay}>
          <View style={styles.card}>
            <Text style={styles.emoji}>⚠️</Text>
            <Text style={styles.cardTitle}>Something went wrong</Text>
            <Text style={styles.bodyText}>{error}</Text>
            <View style={styles.buttonRow}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={onClose}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} onPress={onRetry}>
                <Text style={styles.primaryBtnText}>Try Again</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    );
  }

  // ── Recognized song → the in-app retailer page, in the SHARED shell ──
  // Owner rule (08-24): the retailer opens inside our own app shell so the user's
  // position is preserved. PurchaseWebView owns that Modal — a full-screen,
  // opaque, BACK-closable one — so this branch hands it the URL and the same
  // `handleRetailerBack` transition the old inline Modal used: hardware BACK and
  // "← Back to NoteSnap" still drop the retailer page and land on the recognized
  // song, never out to the caller's card (owner-reproduced defect, 09-22).
  //
  // Reusing the shell (rather than keeping a private WebView here) is what makes a
  // FAILED load visible on this surface too: the shell shows the shared
  // DisconnectedNotice on onError, on onHttpError and after the ~12 s
  // onLoadStart/onLoadEnd timeout, and on an empty URL. The old bare <WebView>
  // had no callbacks at all, so an offline tap was a header over an empty body
  // (F6/vc66 C7, owner 12-01). The javaScriptEnabled + domStorageEnabled flags the
  // retailer pages need (RC v26 Test 6) live on the shell's WebView, which
  // src/services/inAppBrowserContract.ts requires of every app-shell WebView.
  if (surface === 'retailer' && match && retailerUrl) {
    return (
      <PurchaseWebView
        url={retailerUrl}
        title={`${match.song} — official sheet music`}
        searchQuery={match.song}
        onClose={handleRetailerBack}
      />
    );
  }

  // ── Recognized song → interstitial (no auto-redirect) ──
  if (surface === 'recognized' && match) {
    const canBuy = !!match.retailerUrl;
    // The secondary retailer, deduped against the primary (bundle C): undefined
    // when the backend sent no backup URL, or when the backup IS the primary page.
    const secondaryRetailer = modernSecondaryRetailerUrl(match);
    // The genre line exists ONLY when the provider told us one (owner 09-25,
    // build #3). The retired neutral "Modern song" fallback is gone: the owner
    // rejected an invented category, and the honest answer to "which genre?" is
    // to say nothing rather than guess. (A public-domain work never reaches this
    // card at all — the backend's PD cross-check routes it to the free library
    // score, see src/services/pdRouting.ts.)
    const genreLine = modernGenreLabel(match);
    return (
      <Modal visible transparent animationType="slide" onRequestClose={onClose}>
        <View style={styles.overlay}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
          >
            <View style={styles.card}>
              <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>

              <Text style={styles.kicker}>🎼 Recognized</Text>

              {match.albumArtUrl ? (
                <Image
                  source={{ uri: match.albumArtUrl }}
                  style={styles.albumArt}
                  resizeMode="cover"
                />
              ) : (
                <Text style={styles.albumArtPlaceholder}>🎵</Text>
              )}

              <Text style={styles.songTitle}>{match.song}</Text>
              <Text style={styles.artist}>{match.artist}</Text>

              {/* ── THE RETAIL GROUP, FIRST (vc66 N7, owner 12-01) ──
                  The owner's two readings of this card: "too much unnecessary
                  text under the Get official sheet music button" and "the other
                  retailers are at the bottom of the page almost out of the users
                  sight". So the buy button comes directly under the song's
                  identity, its disclosure is its SIBLING, and the second
                  retailer sits immediately below it. The song's details, the
                  copyright position and the retention levers all move BELOW
                  this group. */}
              {canBuy ? (
                <>
                  {/* THE purchase pressable: its children are the button's own
                      label and nothing else. The disclosure is a SIBLING below
                      it (v47.1 Part B, disclosure placement): a legal line inside
                      the pressable becomes part of the tap target — tapping the
                      small print bought — and part of the accessible name, so a
                      screen reader read the commission line out as the button.
                      Same shape as RecognitionResultView / OfficialEditionsCta. */}
                  <TouchableOpacity
                    style={styles.buyBtn}
                    onPress={() => setRetailerUrl(match.retailerUrl!)}
                    accessibilityRole="button"
                    accessibilityLabel="Get the official sheet music"
                    accessibilityHint="Opens the licensed retailer page inside NoteSnap"
                  >
                    <Text style={styles.buyBtnText}>
                      🛒 Get the Official Sheet Music
                    </Text>
                  </TouchableOpacity>
                  <Text style={styles.affiliateDisclosure}>{AFFILIATE_DISCLOSURE}</Text>
                </>
              ) : (
                /* No licensed link came back for this song. The static
                   "coming back later" box is gone (bundle C, owner 10-02): a box
                   that promises a link we do not hold is a dead end. §E.2 row 2
                   (bundle E, owner 10-02) is what replaces it — the honest line
                   about what we DO have, the shared `MODERN_NO_LINK_LINE`, plus a
                   REAL next step beside it: `Search for it` opens the app's own
                   find-a-song search, which resolves the title/artist to the
                   retailers' pages inside our shell (affiliate-carrying). No fake
                   button, no placeholder, and still no auto-redirect: the search
                   opens because the user tapped, never because a match landed.
                   The hum/library levers below stay as the free next steps. */
                <View style={styles.noLinkBlock}>
                  <Text style={styles.noLinkText}>{MODERN_NO_LINK_LINE}</Text>
                  <TouchableOpacity
                    style={styles.searchBtn}
                    onPress={onSearchForIt}
                    accessibilityRole="button"
                    accessibilityLabel={`Search for the sheet music for ${match.song}`}
                  >
                    <Text style={styles.searchBtnText}>{SEARCH_FOR_IT_CTA}</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* SECONDARY retailer (owner-approved 09-23, deduped 10-02): the
                  backend also returns `modern.musicnotesUrl`, so the user has a
                  second licensed place to buy from — rendered ONLY when it is a
                  different page from the primary button's target
                  (`modernSecondaryRetailerUrl`). It sits DIRECTLY under the
                  primary button (vc66 N7, owner 12-01: it was the bottom of the
                  page, "almost out of the users sight"). It opens in the SAME
                  in-app shell as the primary button — one WebView, one BACK rule
                  — and only on an explicit tap: still no auto-redirect. */}
              {secondaryRetailer ? (
                <TouchableOpacity
                  style={styles.musicnotesBtn}
                  onPress={() => setRetailerUrl(secondaryRetailer)}
                  accessibilityRole="button"
                  accessibilityLabel={`Try Musicnotes for ${match.song}`}
                >
                  <Text style={styles.musicnotesBtnText}>🎼 Try Musicnotes</Text>
                </TouchableOpacity>
              ) : null}

              {genreLine ? <Text style={styles.meta}>{genreLine}</Text> : null}

              {match.composer ? (
                <Text style={styles.meta}>
                  Composer: {match.composer}
                </Text>
              ) : null}
              {match.album ? <Text style={styles.meta}>{match.album}</Text> : null}

              {/* The copyright position, BELOW the retail group (vc66 N7). */}
              <Text style={styles.footerNote}>
                NoteSnap never hosts or distributes copyrighted sheet music —
                we only point you to licensed retailers.
              </Text>

              {/* Retention levers. The CTA names ALL THREE modes the capture
                  accepts (owner 09-28, RC v28 Test 4b: "A hum is a hum — a
                  whistle is a whistle and a sing is a sing"), never a
                  hum-only label. */}
              <TouchableOpacity style={styles.humBtn} onPress={onHumIt}>
                <Text style={styles.humBtnText}>
                  🎤 Can't play it? Hum, whistle or sing the melody to find a free public-domain piece
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.libraryBtn}
                onPress={onBrowseLibrary}
              >
                <Text style={styles.libraryBtnText}>
                  🎼 Or browse the free classical library
                </Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.doneBtn} onPress={onClose}>
                <Text style={styles.doneBtnText}>Done</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>
    );
  }

  // ── No modern match (honest) ──
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.emoji}>🔍</Text>
          <Text style={styles.cardTitle}>No modern song found</Text>
          <Text style={styles.bodyText}>
            We couldn't identify that as a modern song. Try again closer to the
            speaker — or hum, whistle or sing the melody to find a free
            public-domain piece you can play now.
          </Text>
          <View style={styles.buttonRow}>
            <TouchableOpacity style={styles.secondaryBtn} onPress={onHumIt}>
              <Text style={styles.secondaryBtnText}>Hum, whistle or sing</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.primaryBtn} onPress={onRetry}>
              <Text style={styles.primaryBtnText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  affiliateDisclosure: { fontSize: 11, color: '#8a8aa3', lineHeight: 15, marginTop: 8 },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scroll: { maxHeight: '90%', width: '100%' },
  scrollContent: { alignItems: 'center', paddingVertical: 20 },
  card: {
    backgroundColor: '#16213e',
    borderRadius: 20,
    padding: 24,
    width: '90%',
    maxWidth: 380,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#0f3460',
  },
  closeBtn: {
    position: 'absolute',
    top: 12,
    right: 16,
    zIndex: 10,
    padding: 4,
  },
  closeBtnText: { color: '#a0a0b8', fontSize: 20, fontWeight: '700' },
  loadingTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#ffffff',
    marginTop: 16,
  },
  emoji: { fontSize: 44, marginBottom: 12 },
  cardTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#ffffff',
    textAlign: 'center',
    marginBottom: 8,
  },
  bodyText: {
    fontSize: 14,
    color: '#a0a0b8',
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 20,
  },
  buttonRow: { flexDirection: 'row', gap: 12 },
  primaryBtn: {
    backgroundColor: '#e94560',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 24,
    flex: 1,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  secondaryBtn: {
    backgroundColor: '#1a1a2e',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 24,
    flex: 1,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#0f3460',
  },
  secondaryBtnText: { color: '#a0a0b8', fontSize: 15, fontWeight: '600' },

  // Recognized interstitial
  kicker: {
    color: '#4ecdc4',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: 6,
    marginBottom: 12,
  },
  albumArt: {
    width: 120,
    height: 120,
    borderRadius: 12,
    marginBottom: 14,
  },
  albumArtPlaceholder: { fontSize: 72, marginBottom: 12 },
  songTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#ffffff',
    textAlign: 'center',
  },
  artist: { fontSize: 16, color: '#a0a0b8', marginTop: 2, marginBottom: 10 },
  meta: { fontSize: 13, color: '#a0a0b8', textAlign: 'center', marginBottom: 2 },
  footerNote: {
    fontSize: 11,
    color: '#707090',
    textAlign: 'center',
    lineHeight: 16,
    marginVertical: 12,
  },
  buyBtn: {
    backgroundColor: '#0f3460',
    borderRadius: 14,
    padding: 15,
    width: '100%',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e94560',
  },
  buyBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  // No licensed link came back: an honest LINE, not a dashed "coming soon" box
  // (bundle C, owner 10-02 — a box that promises a link we do not hold is a dead
  // end). The card's real next steps sit right below it.
  noLinkText: {
    color: '#a0a0b8',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginVertical: 4,
  },
  // The no-link state's block: the honest line + its real next step, together —
  // the words and the action live in one block so neither can ship alone (§E.2).
  noLinkBlock: { width: '100%', alignItems: 'center' },
  // "Search for it" — the find-a-song search, styled like the other secondary
  // actions (it is a real destination, not a purchase claim).
  searchBtn: {
    backgroundColor: '#1a1a2e',
    borderRadius: 12,
    padding: 12,
    width: '100%',
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#0f3460',
  },
  searchBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  // SECONDARY retailer CTA (Musicnotes) — visually quieter than the primary buy
  // button: the owner-approved money path stays Sheet Music Direct.
  musicnotesBtn: {
    backgroundColor: '#1a1a2e',
    borderRadius: 12,
    padding: 12,
    width: '100%',
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#0f3460',
  },
  musicnotesBtnText: {
    color: '#e94560',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  humBtn: {
    backgroundColor: '#1a1a2e',
    borderRadius: 12,
    padding: 12,
    width: '100%',
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#4ecdc4',
  },
  humBtnText: {
    color: '#4ecdc4',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  libraryBtn: { padding: 10, marginTop: 4 },
  libraryBtnText: {
    color: '#a0a0b8',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  doneBtn: { marginTop: 12, padding: 8 },
  doneBtnText: { color: '#a0a0b8', fontSize: 14, fontWeight: '600' },
});
