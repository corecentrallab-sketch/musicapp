/**
 * PieceDetailScreen — shows piece info with share card functionality.
 * Navigated to from daily challenge, history, or recommendations.
 *
 * After practicing a piece for >2 minutes, prompts the user to share
 * their progress via the ShareCard component.
 */
import { useThemedStyles } from '../services/themeStore';
import { colors, radius, spacing } from '../theme/tokens';
import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Share,
  Platform,
  Alert,
  ScrollView,
} from 'react-native';
import type { DailyChallengePiece, RootStackParamList } from '../types';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ScoreViewer } from '../components/ScoreViewer';
// WHICH SCORE THIS PAGE IS OFFERING (owner brief 2026-12-13). One resolver decides
// between the hosted complete score and the bundled melody excerpt, and supplies
// the honest sentence for whichever it is (services/fullScore.ts).
import { fullScorePlan } from '../services/fullScore';
// THE 4-PAGE HOSTED PDF, HANDED TO THE SHARE SHEET (vc75 Check 2). The page's
// Share control exports the hosted edition through the SAME device path the
// reader and the editor use — download, prove the file (exists, non-empty, the
// page count the row claims), then expo-sharing's FileProvider hand-over — and
// says why out loud when it cannot.
import { shareScorePdf } from '../services/scorePdfDevice';
import {
  SCORE_PDF_HOSTED_FAILED_MESSAGE,
  SCORE_PDF_HOSTED_HANDED_OVER,
  scoreExportPlan,
} from '../services/scorePdf';
import { hostedEditionRefFor } from '../services/scoreEdition';
import { SampleBadge } from '../components/SampleBadge';
import {
  piecePageLibraryState,
  SAMPLE_LIBRARY_STATE_UNVERIFIED,
} from '../services/sampleBadge';
import { resolvePieceAbc } from '../services/pieceAbc';
import { excerptTapPlan } from '../services/excerptTap';
import { ShareCard } from '../components/ShareCard';
import { CoachPracticeCard } from '../components/CoachPracticeCard';
import { StreakNudgeCard } from '../components/StreakNudgeCard';
import { PurchaseWebView } from '../components/PurchaseWebView';
import { useHardwareBack } from '../hooks/useHardwareBack';
import {
  addPracticeMinutes,
  recordPractice,
  getTodayPracticeMinutes,
} from '../services/storage';
import { getDisplayStreakLocal } from '../services/reinforcementStore';
import { recordPieceOpened } from '../services/medalStore';
import { track } from '../services/analytics';
import { refreshStreakNudge } from '../services/notifications';
import {
  resolveShareCardPreviewData,
  sharePreviewAccessibilityLabel,
  SHARE_BASE_HOST,
  SHARE_BASE_URL,
} from '../services/shareCardShare';
import { scoreAudioDecision } from '../services/scoreAudioSource';
// THE zero-promise fallback copy (§E, bundle E): the honest no-score line and the
// next-step labels come from resultSurface.ts, so the card and promiseAudit's
// guard read the SAME words.
import {
  FIND_A_PIECE_LEVER_HINT,
  FIND_A_PIECE_LEVER_LABEL,
  HUM_IT_LEVER_HINT,
  HUM_IT_LEVER_LABEL,
} from '../services/resultSurface';
// VC73 P2 — WHAT A PAGE WITH NO HOSTED SCORE SAYS (owner 12-15): the partner-store
// sentence, its CTA and the format cues, in one module so no surface paraphrases
// them, plus the ONE primary pill's own label derivation (VC73 P1).
import {
  PARTNER_STORE_FORMATS,
  PARTNER_STORE_LINE,
  PARTNER_STORE_TITLE,
} from '../services/partnerStore';
import { piecePrimaryAction } from '../services/piecePrimaryAction';
// The licensed-retailer SEARCH for a work's printed edition (owner Q2, ratified
// 10-02): the URL builder is searchExternal.ts — the one module allowed to build a
// retailer search link — and the block below opens it in THIS page's in-app shell.
// v47.1 Part B (items 1-3): the unscored page's money action is the
// OfficialEditionsCta block — ONE full-width primary CTA (pre-filled with this
// row's own composer + title), its disclosure line, and nothing beside it. It
// replaces the generic title-only SearchExternalSection here, because one page
// carries exactly one purchase action (owner 10-01, "duplicate CTA box").
import { OfficialEditionsCta } from '../components/OfficialEditionsCta';
import { AFFILIATE_DISCLOSURE } from '../services/v471bMoneyCta';
// 12-13: the words the SECOND retailer is searched for come from the same
// pre-fill builder the money CTA uses (this row's own composer + title).
import { editionsQuery } from '../services/v471bMoneyCta';
// SAVE TO LIBRARY (v37 item 4, backlog d9d458bb, owner ask 9): the piece page's
// own hosted score — `piece.sheetMusicUrl`, the SAME field "View Sheet Music"
// opens — goes into the app's existing on-device library, so the piece the user
// is looking at opens offline later. The component writes through the EXISTING
// store (`importDocumentAsset`) and renders NOTHING for a piece we hold no score
// for, so this line cannot become a button that can only fail.
import { SaveToLibraryButton } from '../components/SaveToLibraryButton';
// The sheet-music card for a piece with no score we may host but a licensed
// retailer link (a modern song opened from History — owner 10-01: "pressing the
// sheet-music card must take the user AUTOMATICALLY TO PURCHASE").
import { modernSheetCard } from '../services/historyPiece';
// THE money path: the primary (Sheet Music Direct) link, resolved from the map —
// never by naming a retailer key here.
import { primaryPurchaseUrl, secondaryPurchaseUrl } from '../services/purchaseCta';

interface PieceDetailScreenProps {
  piece: DailyChallengePiece;
  onBack: () => void;
  /**
   * The honest no-score state's next steps (bundle E, §E.2). Both are OPTIONAL:
   * a host that cannot reach the flow simply does not pass it, and the lever is
   * then not rendered at all — never a dead button (§E.1.1).
   */
  onHumIt?: () => void;
  onFindPiece?: () => void;
}

export const PieceDetailScreen: React.FC<PieceDetailScreenProps> = ({
  piece,
  onBack,
  onHumIt,
  onFindPiece,
}) => {
  const { styles, theme } = useThemedStyles(baseStyles);
  // v47.2 result_open: WHICH row the user actually opened, and whether that row
  // had a hosted score or was affiliate-only — the number that says whether the
  // catalog or the money path is doing the work. "hosted" is this page's own
  // truth (piece.sheetMusicUrl), the same field "View Sheet Music" opens.
  useEffect(() => {
    track('result_open', {
      piece_id: piece.id,
      hosted: Boolean(piece.sheetMusicUrl),
    });
  }, [piece.id, piece.sheetMusicUrl]);
  const [sharing, setSharing] = useState(false);
  const [showScoreViewer, setShowScoreViewer] = useState(false);
  const startedAt = useRef<number | null>(null);

  // Share-card state
  const [showShareCard, setShowShareCard] = useState(false);
  const [shareCardData, setShareCardData] = useState<{
    streak: number;
    practiceMinutes: number;
  }>({ streak: 0, practiceMinutes: 0 });

  // Track whether share prompt was already shown this session
  const sharePromptShown = useRef(false);

  // True while the coach is recording/scoring — keeps the outside-play nudge
  // card off the screen during a run (the engine's Nudge is playSafeOnly).
  const [coachActive, setCoachActive] = useState(false);

  /**
   * The ONE in-app retailer shell on this page (History dead-end sprint, owner
   * 10-01; single-CTA rule v31): only the sheet-music card opens it, so a piece
   * page has exactly one purchase action, exactly one WebView and one BACK rule.
   * Null = closed.
   */
  const [purchaseWebUrl, setPurchaseWebUrl] = useState<string | null>(null);

  const openInAppPurchase = useCallback((url: string | null | undefined) => {
    const trimmed = typeof url === 'string' ? url.trim() : '';
    // An empty URL is NEVER a silent no-op (F6, vc66 C7): the tap still opens the
    // shell, which shows the disconnected notice and says there was no page to
    // load. Returning here was the second half of the owner's dead tap — a button
    // that did nothing at all, with no way to tell it from a broken one.
    setPurchaseWebUrl(trimmed);
  }, []);

  const closeInAppPurchase = useCallback(() => setPurchaseWebUrl(null), []);

  /**
   * The piece's licensed purchase links, resolved in THIS order:
   *   • `primaryPurchaseUrl` — the PRIMARY retailer (Sheet Music Direct, the
   *     money path) unless only the backup exists; this is the sheet-music card's
   *     automatic destination and, for the coach card, the signal that this is a
   *     modern song (v31: the coach card opens nothing — one CTA per page);
   *   • `secondaryPurchaseUrl` — the other retailer, shown as the small
   *     "Try Musicnotes" line ONLY when it is a different page.
   * Both are the saved list's own URLs: nothing is built or guessed here.
   */
  const purchaseUrl = primaryPurchaseUrl(piece.purchaseUrls) ?? null;
  const secondaryPurchaseLink = secondaryPurchaseUrl(piece.purchaseUrls) ?? null;

  /**
   * The sheet-music card for a piece with NO curated score we may host but a
   * licensed link — a modern song opened from History. Null keeps today's honest
   * "coming soon" state (no card, no dead button).
   */
  const sheetCard = modernSheetCard(piece);
  const sheetCardUrl = sheetCard?.url ?? null;

  /**
   * The honest no-score state's own condition — the SAME one the sheet block's
   * final arm renders from, derived once so the words and the actions below can
   * never describe different states.
   */
  const showsHonestNoScoreState = !piece.sheetMusicUrl && !sheetCard;
  /**
   * THE NOTATION SCORE THIS PAGE ACTUALLY HOLDS (UX round 1 step 1, owner 10-18
   * item 5). The catalog's own abc when it carries one, else the bundled
   * public-domain practice phrase the coach scores against — resolved through the
   * SAME resolver the coach card uses (services/pieceAbc.ts), so the page cannot
   * describe a score the app does not have. '' when there is none (a modern song),
   * which renders no badge at all.
   */
  const pieceExcerpt = useMemo(
    () =>
      resolvePieceAbc({
        abc: piece.abc,
        title: piece.title,
        composer: piece.composer,
        pieceId: piece.id,
      }),
    [piece]
  );
  const pieceExcerptAbc = pieceExcerpt.abc;
  /**
   * WHAT A TAP ON THE EXCERPT BADGE DOES (vc76 item 1). The badge was plain
   * text with no press handler (owner device pass vc75, 2026-12-26). A tap now
   * opens the excerpt playback in the Notation Editor — the same door
   * FindPieceScreen uses for a melody excerpt — but ONLY when
   * `excerptTapPlan` proves the editor can open this excerpt by its own seed
   * id; with no openable excerpt the badge stays plain text and offers no tap
   * (services/excerptTap.ts).
   */
  const excerptTap = useMemo(
    () =>
      excerptTapPlan({
        abc: pieceExcerpt.abc,
        seedPieceId: pieceExcerpt.seed?.pieceId ?? null,
      }),
    [pieceExcerpt]
  );
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const openExcerpt = useCallback(() => {
    const id = excerptTap.sourcePieceId;
    if (!id) return;
    navigation.navigate('NotationEditor', { sourcePieceId: id });
  }, [excerptTap, navigation]);
  /**
   * WHAT THIS PAGE IS OFFERING, IN WORDS (owner brief 2026-12-13). The page's
   * "View Sheet Music" button already opens the hosted PDF — the complete 4-page
   * edition for a piece like Für Elise. This line says WHICH score that is, and
   * for a piece with no hosted score it names the melody we do have and its own
   * bar count, so a bundled excerpt can never read as a broken full score.
   */
  /**
   * THE ROW'S OWN EDITION FACTS, read once (VC73 P1 / vc75 Check 2). The
   * catalog fields arrive through `mergeCatalogIntoDetail`; a bare row has none
   * of them, which fails closed — no statement, no claim, no hosted export.
   */
  const pieceIsComplete: boolean | null =
    (piece as unknown as { isComplete?: boolean | null }).isComplete ??
    (piece as unknown as { is_complete?: boolean | null }).is_complete ??
    null;
  const piecePageCount: number | null =
    (piece as unknown as { pageCount?: number | null }).pageCount ??
    (piece as unknown as { page_count?: number | null }).page_count ??
    null;
  const pieceVerifiedAt: string | null =
    (piece as unknown as { verifiedAt?: string | null }).verifiedAt ??
    (piece as unknown as { verified_at?: string | null }).verified_at ??
    null;
  const scorePlan = fullScorePlan({
    sheetMusicUrl: piece.sheetMusicUrl,
    abc: pieceExcerptAbc,
    // The row's own verification statement, so "Full score" can be earned here
    // (VC73 P1: the pill says "Open full score" ONLY for a complete edition).
    isComplete: pieceIsComplete,
    pageCount: piecePageCount,
    // THE EDITION'S OWN SCOPE (VC74 P1 #2): the row's instrumentation and its
    // edition source, whichever spelling the payload arrived in. Null stays null,
    // and the scope line then prints the page count alone — nothing invented.
    instrument:
      (piece as unknown as { instrument?: string | null }).instrument ?? null,
    editionSource:
      (piece as unknown as { editionSource?: string | null }).editionSource ??
      (piece as unknown as { edition_source?: string | null }).edition_source ??
      null,
    // THE EDITION'S LICENCE (vc74 CC-BY credit line): the row's own `licence`
    // ("CC BY 3.0" / "Public Domain"). A CC BY edition prints its credit line
    // beside the hosted score; every other licence prints nothing.
    licence:
      (piece as unknown as { licence?: string | null }).licence ?? null,
  });
  /**
   * THE PAGE'S ONE PRIMARY PILL, IN WORDS (VC73 P1). Derived from the same plan
   * the page renders, so the button can never claim more than the score behind
   * it: "Open full score" for a verified-complete edition, "Open hosted score"
   * for one nobody has verified, and no pill at all when we hold nothing to open
   * (that page's action is the partner-store CTA below).
   */
  const primaryAction = piecePrimaryAction(scorePlan);
  /**
   * WHAT THE SHARE CONTROL HANDS OVER (vc75 Check 2, owner device pass
   * 2026-12-26). For a piece whose hosted edition is verified complete, Share
   * exports THAT 4-page PDF — the same file the reader and the editor export,
   * through the same device path (`shareScorePdf`). Every other piece keeps the
   * announcement sentence: nothing here invents a score to attach.
   */
  const sharePlan = scoreExportPlan(
    { is_complete: pieceIsComplete === true },
    scorePlan.url,
  );
  /**
   * THE EDITION THIS FILE IS (vc74 P0): `(pieceId, editionKind, scoreRevision)`,
   * built from the row's own facts — never from the title. The share URI and the
   * file name are keyed by it, so the exported file names its own edition.
   */
  const hostedEdition = hostedEditionRefFor({
    pieceId: piece.id,
    url: scorePlan.url,
    pageCount: piecePageCount,
    isComplete: pieceIsComplete === true,
    verifiedAt: pieceVerifiedAt,
  });
  /**
   * The unscored page's money action is resolved INSIDE `OfficialEditionsCta`
   * from this row's own composer + title (services/v471bMoneyCta.ts), so the
   * screen passes the row through and never builds a query of its own — one
   * builder, one affiliate check, no second literal to drift.
   */

  useEffect(() => {
    if (!showScoreViewer) return;
    startedAt.current = Date.now();
    void recordPractice();
    return () => {
      const now = Date.now();
      const elapsedMinutes =
        (now - (startedAt.current ?? now)) / 60000;
      if (elapsedMinutes > 0) {
        void addPracticeMinutes(elapsedMinutes).then(() =>
          refreshStreakNudge(),
        );
      }
    };
  }, [showScoreViewer]);

  // ── The medals layer's opened-pieces ledger (owner-approved 08-25) ──
  // The 10-piece repertoire medal counts DISTINCT pieces the user actually
  // opened. Every route into a piece (Home, History, Find-a-Piece, the hum flow)
  // renders THIS screen, so the ledger is written once, here — never from a
  // screen that merely lists pieces.
  useEffect(() => {
    void recordPieceOpened(piece.id);
  }, [piece.id]);
  /**
   * When ScoreViewer closes, check if the user practiced long enough
   * to warrant a share prompt. Only shows once per session.
   */
  const handleCloseScoreViewer = useCallback(async () => {
    setShowScoreViewer(false);

    const elapsedMinutes =
      (Date.now() - (startedAt.current ?? Date.now())) / 60000;

    // Only prompt if they practiced > 2 minutes and haven't been asked yet
    if (elapsedMinutes >= 2 && !sharePromptShown.current) {
      sharePromptShown.current = true;

      // Small delay to let the modal dismiss animation finish
      setTimeout(async () => {
        // Streak comes from the practice-reinforcement engine (practice history),
        // never from the legacy counter — one source for every streak number.
        const [streakData, todayMinutes] = await Promise.all([
          getDisplayStreakLocal(),
          getTodayPracticeMinutes(),
        ]);

        Alert.alert(
          '🎵 Nice practice session!',
          'Share your progress?',
          [
            {
              text: 'Not now',
              style: 'cancel',
            },
            {
              text: 'Share',
              onPress: () => {
                setShareCardData({
                  streak: streakData.currentDays,
                  practiceMinutes: todayMinutes,
                });
                setShowShareCard(true);
              },
            },
          ],
          { cancelable: true },
        );
      }, 400);
    }
  }, []);

  const handleCloseShareCard = useCallback(() => {
    setShowShareCard(false);
  }, []);

  /**
   * The Share Preview card is tappable (owner rule: a card that looks tappable
   * must act). It opens the SAME full-screen ShareCard modal the post-practice
   * alert and the coach celebration use, populated from the same two sources —
   * it previews exactly the card that gets shared. Tapping never records
   * practice, never moves the streak, and never fires a share sheet by itself.
   */
  const handleOpenSharePreview = useCallback(async () => {
    // Honest fallbacks: a failed/no-history read still opens a truthful card
    // (0 days, 0 min today) rather than a dead tap or a NaN on the artwork.
    let streakDays: number | undefined;
    let todayMinutes: number | undefined;
    try {
      const [streakData, minutes] = await Promise.all([
        getDisplayStreakLocal(),
        getTodayPracticeMinutes(),
      ]);
      streakDays = streakData.currentDays;
      todayMinutes = minutes;
    } catch (e) {
      console.warn('[share] preview data unavailable', e);
    }

    setShareCardData(
      resolveShareCardPreviewData({ streakDays, todayMinutes }),
    );
    setShowShareCard(true);
  }, []);

  // Android hardware BACK (owner-reproduced on device, 09-23: "streak day →
  // featured piece → sheet music page → BACK → the app exits"). This page is an
  // IN-PLACE flow — Home / History / Find-a-Piece / the hum flow replace their
  // tab body with it, so the route never changes and nothing else consumes the
  // key. Without this handler the press reaches React Navigation, whose last
  // route is "Tabs" with nothing to pop, and the activity finishes.
  //
  // It unwinds ONE level: out of the score first (when the ScoreViewer modal is
  // up it consumes the press itself via onRequestClose, so this branch is the
  // belt-and-braces path), then back to whoever opened the piece. Returning true
  // is the "I consumed this press" signal — returning false would fall straight
  // through to the exiting behaviour this exists to prevent.
  // src/services/backExitContract.ts guards the whole class in the tier1 gate.
  useHardwareBack(() => {
    if (purchaseWebUrl) {
      // Belt-and-braces: the shell's Modal consumes BACK itself via
      // onRequestClose (inAppBrowserContract), so this branch is the same
      // transition if the press ever reaches here first.
      closeInAppPurchase();
      return true;
    }
    if (showScoreViewer) {
      void handleCloseScoreViewer();
      return true;
    }
    onBack();
    return true;
  });

  // Practice audio for the sheet viewer (RC-v28 fix acfb6a57): ONLY the piece's
  // OWN curated score audio ever plays. There is NO universal fallback — the old
  // code fell back to a bundled Für Elise preview for ANY public-domain piece, so
  // Air on the G String's Preview button played a different piece's music. With no
  // curated audio the viewer shows its honest "practice audio coming soon" hint
  // instead of a player (never another piece's recording). The decision and its
  // regression guard live in src/services/scoreAudioSource.ts.
  //
  // Computed here (unconditionally, like every hook above) because the viewer is
  // now an overlay inside the page body below — not a body-replacing early return.
  const scoreAudio = scoreAudioDecision(piece);

  const handleShare = useCallback(async () => {
    if (sharing) return;
    setSharing(true);
    try {
      // THE 4-PAGE HOSTED PDF ATTACHES (vc75 Check 2). On vc74 this control
      // opened the share sheet with a sentence and NO file, so Gmail arrived
      // empty. A verified-complete hosted edition now leaves through the same
      // device path the reader and editor use: download the hosted PDF, prove
      // it exists on disk, is non-empty and is the page count the row claims,
      // then hand it to the share sheet (expo-sharing → FileProvider, read
      // grant). A failure says why instead of looking like a share.
      if (Platform.OS !== 'web' && sharePlan.target === 'hosted' && sharePlan.url) {
        const outcome = await shareScorePdf({
          abc: pieceExcerptAbc,
          score: { is_complete: pieceIsComplete === true },
          hostedUrl: sharePlan.url,
          title: piece.title,
          // THE EDITION'S OWN NAME (vc79): the catalogue row's own title — the
          // reference every other surface's hosted export now matches.
          hostedTitle: piece.title,
          keyLabel: '',
          offset: 0,
          edition: hostedEdition,
          pageCount: piecePageCount,
        });
        if (outcome.status === 'shared') {
          Alert.alert('PDF', SCORE_PDF_HOSTED_HANDED_OVER);
        } else {
          // Never a silent dead tap: the export says what went wrong.
          Alert.alert('PDF', outcome.message ?? SCORE_PDF_HOSTED_FAILED_MESSAGE);
        }
        return;
      }

      // v47.1 Part B / D3: the share sentence carries the URL the app can
      // actually serve — the ONE constant in services/shareCardShare.ts. The old
      // literal pointed at a parked host whose TLS handshake fails, so every
      // shared sentence was a dead link (and a poisoned "share sends" metric).
      const shareMessage = `I just played "${piece.title}" by ${piece.composer} on NoteSnap! 🎹\n\nDiscover sheet music for any song: ${SHARE_BASE_URL}`;

      if (Platform.OS === 'web') {
        // Web fallback — copy to clipboard concept
        Alert.alert('Share', shareMessage);
      } else {
        await Share.share({
          message: shareMessage,
          title: `🎵 ${piece.title} — NoteSnap`,
        });
      }
    } catch {
      // User cancelled — no action needed
    } finally {
      setSharing(false);
    }
  }, [piece, sharing, sharePlan, hostedEdition, pieceExcerptAbc, pieceIsComplete, piecePageCount]);

  const handleViewSheetMusic = () => {
    if (piece.sheetMusicUrl) {
      sharePromptShown.current = false; // Reset for this session
      setShowScoreViewer(true);
    }
  };

  const difficultyEmoji =
    piece.difficulty === 'Beginner'
      ? '🌱'
      : piece.difficulty === 'Intermediate'
      ? '🌿'
      : '🌳';

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      {/* Header */}
      <TouchableOpacity style={styles.backBtn} onPress={onBack}>
        <Text style={styles.backText}>← Back</Text>
      </TouchableOpacity>

      {/* Hero card */}
      <View style={styles.heroCard}>
        <Text style={styles.heroEmoji}>🎼</Text>
        <Text style={styles.heroTitle}>{piece.title}</Text>
        <Text style={styles.heroComposer}>{piece.composer}</Text>

        <View style={styles.tags}>
          <View style={styles.tag}>
            <Text style={styles.tagText}>{piece.genre}</Text>
          </View>
          <View style={styles.tag}>
            <Text style={styles.tagText}>
              {difficultyEmoji} {piece.difficulty}
            </Text>
          </View>
        </View>

        {piece.description && (
          <Text style={styles.description}>{piece.description}</Text>
        )}
      </View>

      {/* Action buttons — the page's TWO stacked-on-a-row CTAs (open the score,
          share). ⚠️ THIS ROW HOLDS EXACTLY THOSE TWO `flex: 1` CONTROLS AND
          NOTHING ELSE. A third block whose width is intrinsic (a card, or a line
          of hint text that does not wrap) does not shrink — it takes its
          max-content width, which squeezes both `flex: 1` buttons down to their
          padding minimum and pushes the Share button off the right edge of the
          screen. That is the owner's v46 red bar: the accent-filled "🎵 View
          Sheet Music" button collapsed to its 16dp×2 padding (a 32dp-wide red
          pill down the left of an opened piece, label clipped to nothing) while
          its height stretched to the row's tallest child. Full-width blocks
          STACK BELOW this row. Guarded by services/v46RedLineRail.ts. */}
      <View style={styles.actions}>
        {piece.sheetMusicUrl && primaryAction ? (
          <TouchableOpacity
            style={styles.viewSheetBtn}
            onPress={handleViewSheetMusic}
            accessibilityRole="button"
            accessibilityLabel={primaryAction.label}
          >
            {/* THE ONE PRIMARY PILL (VC73 P1). Its label is DERIVED — "Open full
                score" only for an edition verified complete, "Open hosted score"
                otherwise — so the button can never claim more than the score it
                opens (services/piecePrimaryAction.ts). */}
            <Text style={styles.viewSheetText}>{primaryAction.label}</Text>
          </TouchableOpacity>
        ) : sheetCard ? (
          /* THE sheet-music card (owner 10-01, messages a/b/c). This piece has
             no score we may host — a modern song — but it was saved WITH the
             licensed retailer link, so the card carries the song's OWN header
             (title — official sheet music, then composer/artist · genre) and the
             WHOLE CARD is one press: no interstitial, no confirmation, straight
             to the retailer's page for that song inside our app shell. */
          /* v47.1 Part B (disclosure placement): the card is the purchase
             pressable, so the disclosure is its SIBLING below it — not a child.
             Inside the card it was part of the buy tap target (tapping the small
             print opened the retailer). The wrapper is ONE column child of the
             action row, so the row still holds exactly two `flex: 1` blocks and
             the v46 red-bar arithmetic is untouched.

             VC73 P1 — FLAT, NOT NESTED: the secondary retailer used to be a
             TouchableOpacity INSIDE this card's TouchableOpacity, i.e. a button
             inside a button (two competing responders, and a tap that could land
             on either). It is now a FLAT SIBLING of the card, in the same column,
             with the disclosure below both. */
          <View style={styles.sheetCardCol}>
            <TouchableOpacity
              style={styles.sheetCardBtn}
              onPress={() => openInAppPurchase(sheetCardUrl)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`Open the official sheet music for ${piece.title}`}
              accessibilityHint="Opens the licensed retailer page for this song"
            >
              <Text style={styles.sheetCardTitle}>{sheetCard.title}</Text>
              {sheetCard.subtitle ? (
                <Text style={styles.sheetCardSubtitle}>{sheetCard.subtitle}</Text>
              ) : null}
              <Text style={styles.sheetCardCta}>
                Tap to open the official sheet music →
              </Text>
            </TouchableOpacity>
            {/* The secondary retailer exists ONLY when it is a different page
                (owner-approved "Try Musicnotes" secondary CTA). It is a SIBLING
                of the card above, never a control inside it. */}
            {secondaryPurchaseLink ? (
              <TouchableOpacity
                style={styles.sheetCardSecondary}
                onPress={() => openInAppPurchase(secondaryPurchaseLink)}
                accessibilityRole="button"
                accessibilityLabel={`Try Musicnotes for ${piece.title}`}
              >
                <Text style={styles.sheetCardSecondaryText}>
                  🎼 Try Musicnotes
                </Text>
              </TouchableOpacity>
            ) : null}
            {/* v47.1 Part B item 3: this card IS an affiliate action, so the
                disclosure travels with it — directly under it, outside every
                pressable, in the same visual block. */}
            <Text style={styles.sheetCardDisclosure}>{AFFILIATE_DISCLOSURE}</Text>
          </View>
        ) : (
          /* VC73 P2 — A NON-HOSTED PIECE SELLS, IT DOES NOT DEAD-END.
             This card used to read "🎼 No hosted score for this one" / "we don't
             hold a score for this one yet": a NO-MATCH frame that named our gap
             and stopped. It now says, in the owner's words, where the sheet music
             IS (our retail partners), with the format cues, and the primary
             "Get sheet music" CTA follows in its own block below
             (components/OfficialEditionsCta.tsx). A public-domain work never
             gets an invented purchase link either — `purchase_url: null` stays a
             hard rule. */
          <View style={styles.noScoreCard}>
            <Text style={styles.noScoreTitle}>{PARTNER_STORE_TITLE}</Text>
            <Text style={styles.noScoreText}>{PARTNER_STORE_LINE}</Text>
            <Text style={styles.noScoreFormats}>{PARTNER_STORE_FORMATS}</Text>
            {/* No hosted score for this piece, and this page HAS the catalog
                payload that proves it — so the badge may say the excerpt is the
                whole of it. vc76 item 1: it is a control when the excerpt can
                be opened (excerptTap.state === 'open'), plain text otherwise. */}
            <SampleBadge
              abc={pieceExcerptAbc}
              libraryState={piecePageLibraryState(piece)}
              onPress={excerptTap.state === 'open' ? openExcerpt : undefined}
              style={styles.sheetBadge}
            />
          </View>
        )}

        <TouchableOpacity
          style={[styles.shareBtn, sharing && styles.shareBtnDisabled]}
          onPress={handleShare}
          disabled={sharing}
        >
          <Text style={styles.shareText}>
            {sharing ? '⏳ Sharing...' : '📤 Share'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* THE EXCERPT BADGE — OUTSIDE THE PRIMARY PILL (vc75 Check 13, owner
          device pass vc74 2026-12-26). It used to sit INSIDE the crimson "Open
          full score" TouchableOpacity, which made it a control nested in a
          control and squeezed its label to "Sample · 4-bar excerpt · tap f…".
          It is now its own block under the two-CTA row, which still holds exactly
          its two `flex: 1` pills (services/v46RedLineRail.ts).
          Its state is the claim-free one on purpose: "· tap for the full piece"
          may only appear where tapping the element that carries the badge opens
          the full score (services/sampleBadge.ts). vc76 item 1: the badge is now
          a 44 pt control that opens the EXCERPT playback in the Notation Editor
          (excerptTap.state === 'open'); it never claims the full piece. */}
      {piece.sheetMusicUrl && primaryAction ? (
        <SampleBadge
          abc={pieceExcerptAbc}
          libraryState={SAMPLE_LIBRARY_STATE_UNVERIFIED}
          onPress={excerptTap.state === 'open' ? openExcerpt : undefined}
          style={styles.sheetBadge}
        />
      ) : null}

      {/* WHICH SCORE THIS PAGE HAS JUST OFFERED (owner brief 2026-12-13). For a
          piece with a hosted edition it says so ("Full score — 4 pages · IMSLP
          #249954 — typeset …."); for a piece with none it names the melody and
          its bar count instead of leaving the excerpt unlabelled. Outside the
          action row on purpose (the v46 red-bar arithmetic owns that row).
          `sentence` is the headline and the scope line as ONE line, with the
          completeness clause the headline already states never repeated. */}
      {scorePlan.mode !== 'none' ? (
        <Text style={styles.description}>{scorePlan.sentence}</Text>
      ) : null}

      {/* THE CC BY CREDIT (vc74 CC-BY attribution): CC BY requires attribution to
          accompany distribution and the hosted PDFs carry none, so the row's own
          licence + edition_source print beside the score. Non-null ONLY for a
          hosted score whose licence is CC BY — every other piece prints nothing
          here. */}
      {scorePlan.credit ? (
        <Text style={styles.creditLine}>{scorePlan.credit}</Text>
      ) : null}

      {/* -- SAVE TO LIBRARY (v37 item 4) --
          The free hosted score this page is offering, kept on the device. The
          URL handed over is `piece.sheetMusicUrl` - never a re-derived or
          guessed edition - and the component's own gate means a piece with no
          score renders no control at all (the dead-button rule).

          OUTSIDE the action row above, on purpose (v46 red-bar fix). This block
          is `alignSelf: 'stretch'` around ONE line of plain hint text, so as a
          ROW child it claimed that line's ~380dp max-content width: the two
          `flex: 1` CTAs beside it were squeezed to their 16dp x 2 padding - the
          accent-filled "View Sheet Music" button became the owner's 32dp red
          pill down the left of the open piece, its label clipped to nothing - and
          the Share button was pushed off the right edge of the screen entirely.
          As its own block the hint WRAPS inside the page's 20dp padding and both
          CTAs keep their half of the row. Guarded by services/v46RedLineRail.ts. */}
      <SaveToLibraryButton
        pieceId={piece.id}
        title={piece.title}
        composer={piece.composer ?? null}
        scoreUrl={piece.sheetMusicUrl ?? null}
      />

      {/* ── THE NEXT REAL PATHS (rendered only in the honest state above) ──
          The same condition the card's final arm uses, so the words and the
          actions can never point at different states.

          • the licensed-retailer SEARCH for this work's printed edition, opened
            in this page's own in-app shell (owner Q2, ratified 10-02: a secondary
            retailer SEARCH is allowed, in-shell, and is never a primary purchase
            claim — where we host a free score, that stays the offer);
          • the hum route and the find-a-piece search, each rendered ONLY when its
            host wired the handler — a lever with no destination is not a lever.

          This block adds no purchase claim to a page that has one: it renders
          only when the page holds no purchase card at all. */}
      {showsHonestNoScoreState ? (
        <View>
          {/* ONE full-width primary money CTA, its own block, nothing on the row
              with it. Label + destination come from the row: the licensed page
              when the catalog carries one, otherwise "Search Official Published
              Editions" pre-filled with this row's composer + title.

              THE SECOND RETAILER DOOR (audit F2): Sheet Music Direct does not
              stock ~37% of the catalogue's rows, so the tap above can land on a
              retailer page with nothing for this work. The row's own backend
              field `affiliate_fallback_url` (Virtual Sheet Music search, tagged
              af=notesnap) is handed over here as a quieter line under that CTA —
              the app never builds it — and it opens through the SAME
              `openInAppPurchase` shell, so it inherits the offline/error notices.
              Absent field ⇒ no line at all (no dead second door). */}
          <OfficialEditionsCta
            title={piece.title}
            composer={piece.composer}
            purchaseUrl={purchaseUrl}
            fallbackUrl={piece.affiliateFallbackUrl ?? null}
            onOpen={openInAppPurchase}
          />
          {onHumIt || onFindPiece ? (
            <View style={styles.leversBlock}>
              {onHumIt ? (
                <TouchableOpacity
                  style={styles.leverBtn}
                  onPress={onHumIt}
                  accessibilityRole="button"
                >
                  <Text style={styles.leverBtnText}>{HUM_IT_LEVER_LABEL}</Text>
                  <Text style={styles.leverBtnHint}>{HUM_IT_LEVER_HINT}</Text>
                </TouchableOpacity>
              ) : null}
              {onFindPiece ? (
                <TouchableOpacity
                  style={styles.leverBtn}
                  onPress={onFindPiece}
                  accessibilityRole="button"
                >
                  <Text style={styles.leverBtnText}>
                    {FIND_A_PIECE_LEVER_LABEL}
                  </Text>
                  <Text style={styles.leverBtnHint}>
                    {FIND_A_PIECE_LEVER_HINT}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Coached practice — the practice-coach MVP surface (slice 3).
          Lives on the piece screen (not Home): the sheet music, the loop/
          time-stretch player and this coach all belong to the piece in hand.
          The reference melody resolves from the catalog's abc when present,
          otherwise from the bundled public-domain seeds. A piece with NO melody
          we may use either says so in ONE honest line (a modern song — its
          licensed page is the sheet-music card above) or renders nothing at all
          (v31, owner 10-01). We never host a copyrighted melody, never fabricate
          one, and never promise one that is not coming.

          ONE PURCHASE ACTION PER PAGE (owner 10-01, "duplicate CTA box"): the
          coach card gets the licensed link as a SIGNAL ONLY, so it can tell a
          modern song apart — it is handed no opener and renders no buy button.
          The sheet-music card above is the page's single retailer CTA. */}
      <CoachPracticeCard
        pieceId={piece.id}
        title={piece.title}
        composer={piece.composer}
        abc={piece.abc}
        purchaseUrl={purchaseUrl}
        onSessionActiveChange={setCoachActive}
      />

      {/* Outside-play streak nudge (slice 2): low-weight, dismissible, hidden
          while a run is being recorded or scored. Copy comes from the engine's
          nudge payload — positive framing only. */}
      <StreakNudgeCard surface="piece-detail" hidden={coachActive} />

      {/* Share card preview — tappable. Opens the real ShareCard modal (the
          same one the post-practice alert and the coach celebration use), so
          the preview shows exactly the card that gets shared. It never fires a
          share sheet on its own. */}
      <TouchableOpacity
        style={styles.shareCard}
        onPress={handleOpenSharePreview}
        accessibilityRole="button"
        accessibilityLabel={sharePreviewAccessibilityLabel(piece.title)}
        accessibilityHint="Opens the share card so you can share it"
      >
        <Text style={styles.shareCardLabel}>Share Preview</Text>
        <View style={styles.shareCardInner}>
          <Text style={styles.shareCardPiece}>{piece.title}</Text>
          <Text style={styles.shareCardComposer}>{piece.composer}</Text>
          <View style={styles.shareCardDivider} />
          <Text style={styles.shareCardTagline}>
            I just played this on NoteSnap 🎹
          </Text>
          <Text style={styles.shareCardApp}>{SHARE_BASE_HOST}</Text>
        </View>
        <Text style={styles.shareCardCta}>Tap to open the share card →</Text>
      </TouchableOpacity>

      {/* Share progress card modal */}
      <ShareCard
        visible={showShareCard}
        title={piece.title}
        composer={piece.composer}
        genre={piece.genre}
        streak={shareCardData.streak}
        practiceMinutes={shareCardData.practiceMinutes}
        onClose={handleCloseShareCard}
      />
      </ScrollView>

      {/* Full-screen sheet-music viewer — an OVERLAY inside this always-mounted
          page body, never a body replacement (owner-reported blank page, v22 →
          v24: a viewer flag left true by a natively dismissed dialog left the
          host rendering an empty screen). Guarded by
          src/services/backExitContract.ts (the blank-return contract). */}
      {showScoreViewer && piece.sheetMusicUrl && (
        <ScoreViewer
          url={piece.sheetMusicUrl}
          title={piece.title}
          composer={piece.composer}
          onClose={handleCloseScoreViewer}
          audioSource={scoreAudio.source}
          audioLabel={scoreAudio.label}
          itemId={piece.id}
          // CC BY attribution travels INTO the reader, so it is on screen with
          // the score it credits (null for every non-CC-BY edition).
          credit={scorePlan.credit}
        />
      )}

      {/* The page's ONE in-app retailer shell (owner 10-01): the sheet-music
          card is its only caller, so the browser, its BACK behaviour and the
          "← Back to NoteSnap" header are one implementation behind one purchase
          action, opened as a full-screen Modal over this page
          (src/components/PurchaseWebView.tsx — BACK returns to the piece page,
          never out of the app). */}
      {/* `!== null` rather than truthiness: an empty URL still opens the shell,
          on its disconnected notice (F6). */}
      {/* 12-13: `searchQuery` is the words the OTHER retailer is searched for
          when this store page fails. Without it the failure panel had no second
          door, which is the dead end the owner hit on an unhosted piece. */}
      {purchaseWebUrl !== null && (
        <PurchaseWebView
          url={purchaseWebUrl}
          title={`${piece.title} — official sheet music`}
          searchQuery={editionsQuery(piece.composer, piece.title)}
          onClose={closeInAppPurchase}
        />
      )}
    </View>
  );
};

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.canvas,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: spacing.s48,
  },
  backBtn: {
    marginBottom: spacing.s16,
  },
  backText: {
    color: colors.brand.anchor,
    fontSize: 16,
    fontWeight: '600',
  },
  heroCard: {
    backgroundColor: colors.bg.surface,
    borderRadius: radius.card,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  heroEmoji: {
    fontSize: 64,
    marginBottom: spacing.s12,
  },
  heroTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: spacing.s4,
  },
  heroComposer: {
    fontSize: 16,
    color: colors.text.secondary,
    marginBottom: 14,
  },
  tags: {
    flexDirection: 'row',
    gap: spacing.s8,
    marginBottom: spacing.s16,
  },
  tag: {
    backgroundColor: colors.bg.canvas,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.s12,
    paddingVertical: 6,
  },
  tagText: {
    color: colors.text.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  description: {
    fontSize: 14,
    color: colors.text.secondary,
    textAlign: 'center',
    lineHeight: 21,
  },
  // The CC BY credit beside a hosted score (vc74 CC-BY attribution): quieter
  // than the scope sentence above it — attribution, not a claim.
  creditLine: {
    fontSize: 12,
    color: colors.text.secondary,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: spacing.s4,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.s12,
    marginTop: 20,
  },
  viewSheetBtn: {
    flex: 1,
    backgroundColor: colors.brand.anchor,
    borderRadius: radius.pill,
    padding: spacing.s16,
    alignItems: 'center',
    // vc75 Check 13: the two pills are the same height in the row, so each label
    // sits in the middle of its own pill instead of at the top of a stretched one.
    justifyContent: 'center',
  },
  viewSheetText: {
    color: colors.bg.surface,
    fontSize: 16,
    fontWeight: '700',
  },
  sheetBadge: {
    marginTop: spacing.s8,
    alignSelf: 'center',
  },
  noScoreCard: {
    borderRadius: radius.card,
    padding: spacing.s16,
    backgroundColor: colors.bg.surface,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  noScoreTitle: {
    color: colors.text.primary,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 6,
  },
  noScoreText: { color: colors.text.secondary, fontSize: 13, lineHeight: 19 },
  /* The format/edition cue that rides with the partner-store sentence (VC73 P2).
     It sits OUTSIDE the CTA's tap target — the CTA is its own block below. */
  noScoreFormats: {
    color: colors.text.secondary,
    fontSize: 12,
    lineHeight: 17,
    marginTop: spacing.s4,
  },
  leversBlock: { marginHorizontal: spacing.s4, marginTop: spacing.s4 },
  leverBtn: {
    backgroundColor: colors.bg.surface,
    borderRadius: radius.pill,
    padding: 14,
    marginTop: 10,
    borderWidth: 1,
    borderColor: colors.accent.secondary,
  },
  leverBtnText: { color: colors.text.secondary, fontSize: 14, fontWeight: '700' },
  leverBtnHint: { color: colors.text.secondary, fontSize: 12, marginTop: 3, lineHeight: 17 },
  /* v47.1 Part B: the card + its disclosure are ONE column block in the action
     row, so the row still halves between two `flex: 1` children. The card itself
     stretches inside that column instead of carrying `flex: 1` — a `flex: 1`
     child of an auto-height column resolves to a 0 basis and would clip the card
     (the same arithmetic that produced the v46 red bar, in the other axis). */
  sheetCardCol: {
    flex: 1,
  },
  sheetCardBtn: {
    alignSelf: 'stretch',
    backgroundColor: colors.bg.surfaceTinted,
    borderRadius: radius.pill,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.accent.primary,
  },
  sheetCardTitle: {
    color: colors.text.primary,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: spacing.s4,
  },
  sheetCardSubtitle: {
    color: colors.text.primary,
    fontSize: 12,
    marginBottom: 6,
  },
  sheetCardCta: {
    color: colors.text.secondary,
    fontSize: 12,
    fontWeight: '700',
  },
  // The affiliate disclosure that rides INSIDE the sheet-music card (v47.1 B/3).
  sheetCardDisclosure: {
    color: colors.text.secondary,
    fontSize: 10,
    lineHeight: 14,
    marginTop: 6,
  },
  sheetCardSecondary: {
    marginTop: 10,
    paddingVertical: spacing.s8,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border.control,
    alignItems: 'center',
  },
  sheetCardSecondaryText: {
    color: colors.brand.anchor,
    fontSize: 12,
    fontWeight: '700',
  },
  shareBtn: {
    flex: 1,
    backgroundColor: colors.bg.surface,
    borderRadius: radius.pill,
    padding: spacing.s16,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: colors.border.control,
    // vc75 Check 13: the Share pill used to carry its label at the top with a
    // large empty interior below it (it stretched to the tallest child in the
    // row, which was the primary pill while the excerpt badge sat inside it).
    // The badge is out of the row now, and the label is centred in its pill.
    justifyContent: 'center',
  },
  shareBtnDisabled: {
    opacity: 0.6,
  },
  shareText: {
    color: colors.text.primary,
    fontSize: 16,
    fontWeight: '700',
  },
  shareCard: {
    marginTop: 28,
  },
  shareCardLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text.secondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 10,
  },
  shareCardInner: {
    backgroundColor: colors.bg.surfaceTinted,
    borderRadius: radius.card,
    padding: spacing.s24,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: colors.accent.primary,
  },
  shareCardPiece: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: spacing.s4,
  },
  shareCardComposer: {
    fontSize: 14,
    color: colors.text.primary,
    marginBottom: spacing.s12,
  },
  shareCardDivider: {
    height: 1,
    width: '60%',
    backgroundColor: colors.accent.primary,
    marginBottom: spacing.s12,
  },
  shareCardTagline: {
    fontSize: 15,
    color: colors.text.primary,
    fontWeight: '600',
    marginBottom: spacing.s4,
  },
  shareCardApp: {
    fontSize: 13,
    color: colors.brand.anchor,
    fontWeight: '700',
  },
  shareCardCta: {
    marginTop: 10,
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.secondary,
    textAlign: 'center',
  },
});
