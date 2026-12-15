/**
 * HistoryScreen — saved recognitions + streak summary.
 *
 * Lists every piece saved from a recognition (AsyncStorage-backed via
 * @notesnap/recognitionHistory), newest first, with per-item removal,
 * a streak header card, and pull-to-refresh. Refreshes whenever the tab
 * gains focus so a recognition on the Discover tab shows up immediately.
 *
 * Tapping a row opens the piece page (PieceDetailScreen, rendered in place) —
 * the sheet, the coach and the share card all live there. The row opens from the
 * saved record immediately, then fills in the catalog's curated sheet URL via
 * /api/pieces/:id (see services/historyPiece.ts for the pure mapping).
 *
 * SEARCH SCOPE (owner 10-01): the search box in this list header searches the
 * SAVED RECOGNITIONS ONLY, in memory. It used to open FindPieceScreen — the
 * general catalog search over every piece we hold, including ones this user never
 * recognized — which is not what "find the piece I just played" means in History.
 * Global catalog discovery still lives on Home's own Find-a-piece entry.
 */
import { useThemedStyles } from '../services/themeStore';
import { colors, radius, spacing } from '../theme/tokens';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Alert,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  getRecognitionHistory,
  removeRecognition,
} from '../services/storage';
import {
  getDisplayStreakLocal,
  type DisplayStreak,
} from '../services/reinforcementStore';
import { EMPTY_STREAK_SUMMARY, streakLine } from '../services/practiceReinforcementView';
import { fetchPieceById } from '../services/api';
import {
  filterSavedPieces,
  mergeCatalogIntoDetail,
  savedPieceToDetail,
} from '../services/historyPiece';
import {
  historyStreakDestination,
  streakAccessibilityLabel,
  streakCta,
} from '../services/homeCards';
import { PieceDetailScreen } from './PieceDetailScreen';
import { PracticeWeekScreen } from './PracticeWeekScreen';
// The row's own purchase action (bundle C / D7, owner 10-02): a saved MODERN row
// carries the licensed retailer links it was saved with, so the sheet music is two
// taps away (History → 🛒) instead of three (History → piece page → card). The URL
// resolves through the money-path helper and opens in the app's ONE retailer shell,
// mounted here, so BACK returns to History.
import { PurchaseWebView } from '../components/PurchaseWebView';
import { primaryPurchaseUrl } from '../services/purchaseCta';
import { AFFILIATE_DISCLOSURE } from '../services/v471bMoneyCta';
import { exportCaptureMidiFromTake } from '../services/captureMidiExport';
// OWNER 2026-11-24 (option A): a take can be KEPT, and the split between the
// two stores is said on the surface. History is the record of everything the
// user played; Library is what they deliberately saved.
import { TakeSaveToLibraryButton } from '../components/TakeSaveToLibraryButton';
import { LIBRARY_VS_HISTORY_LINE } from '../services/takeLibraryModel';
import {
  MIDI_EXPORT_BUSY_LABEL,
  MIDI_EXPORT_LABEL,
  captureTakeLabel,
} from '../services/midiExport';
// The detected key of the row's own take, as text — "Key: C minor" — or null
// when the take was too thin to name one (Batch A: the key the export writes
// into the .mid is the key the row shows, and nothing is shown without one).
import { keyCaption } from '../services/keyDetection';
// A PERSONAL MELODY row (owner 10-02): the user's own hummed/whistled/sung take,
// saved by the capture window. `personalMelodyFromRow()` is the pure decision that
// a row is a melody rather than a recognized piece — a melody id resolves to no
// catalog piece, so tapping one must NOT go to the piece page (it would be an
// honest "coming soon" with the user's own tune behind it, i.e. a dead end).
import { personalMelodyFromRow, CORRECT_TAKE_CTA } from '../services/melodyCapture';
// v39 fix 3 — the take's own note ("Name the take"). Labels, normalisation and the
// outcome lines come from the pure model; the write goes through the melody store.
import {
  TAKE_NOTE_CANCEL_CTA,
  TAKE_NOTE_HINT,
  TAKE_NOTE_LABEL,
  TAKE_NOTE_MAX_LENGTH,
  TAKE_NOTE_PLACEHOLDER,
  TAKE_NOTE_SAVE_CTA,
  TAKE_NOTE_SAVING_LINE,
  normaliseTakeNote,
  takeCanHoldNote,
  takeNoteLine,
  takeNoteSaveOutcome,
} from '../services/takeNotes';
import { updatePersonalMelodyNote } from '../services/melodyStore';
// RE-LISTENING TO THE SAVED TAKE (v33 §F1, owner 10-04): the row plays the clip
// the capture window persisted (notesnap-melodies/), never a re-synthesis of the
// note data. The copy and the availability decision are in the service; the
// expo-av player is the hook below (one player for the whole list).
import {
  TAKE_PLAYBACK_CAPTION,
  TAKE_PLAYBACK_MISSING_LINE,
  takePlaybackAccessibilityLabel,
  takePlaybackAvailable,
  takePlaybackLabel,
} from '../services/takePlayback';
import { useTakeClipPlayer } from '../hooks/useTakeClipPlayer';
// The capture window itself, mounted in place to re-open a saved melody.
import { HumSearchScreen } from './HumSearchScreen';
// THE TAKE-CORRECTION EDITOR (v33 §D) — the same component the capture window
// opens, mounted here for a History melody row.
import { TakeCorrectionEditor } from '../components/TakeCorrectionEditor';
// THE PRACTICE-VIDEO SURFACE (owner GO 10-10, backlog a49fbe2d): the same screen
// the Practice Tools card opens, rendered IN PLACE here so BACK returns to the
// user's History list. Its chip/delete copy and the "is there a video" decision
// come from the pure model; the delete itself goes through practiceVideoStore.
import { PracticeVideoScreen } from './PracticeVideoScreen';
import {
  DELETE_PRACTICE_VIDEO_CANCEL_CTA,
  DELETE_PRACTICE_VIDEO_CONFIRM_CTA,
  DELETE_PRACTICE_VIDEO_CONFIRM_TITLE,
  DELETE_PRACTICE_VIDEO_CTA,
  DELETE_PRACTICE_VIDEO_FAILED_LINE,
  DELETE_PRACTICE_VIDEO_KEEPS_TAKE_LINE,
  WATCH_PRACTICE_VIDEO_CTA,
  WATCH_PRACTICE_VIDEO_MISSING_LINE,
  practiceVideoChipLine,
  practiceVideoIsUsable,
} from '../services/practiceVideoRef';
import { deletePracticeVideo } from '../services/practiceVideoStore';
// THE SHARE ACTION ON A TAKE (v40 fix G, owner 10-14): the share surface existed
// and worked, but a History row had no button to reach it. The CTA copy and the
// "is there anything to send" decision are the pure model's
// (services/takeSendTo), so the button and the sheet's own destinations can never
// disagree about whether this take can be sent at all.
import { SHARE_TAKE_CTA, shareTakeOffered } from '../services/takeSendTo';
import { TakeSendToSheet } from '../components/TakeSendToSheet';
import type { DailyChallengePiece, SavedPiece } from '../types';

/** Zeroed streak (engine-derived) used until the first read resolves. */
const EMPTY_STREAK: DisplayStreak = EMPTY_STREAK_SUMMARY;

/** Format an ISO savedAt timestamp as a short local date, e.g. "Aug 17, 2026". */
function formatSavedDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export const HistoryScreen: React.FC = () => {
  const { styles, theme } = useThemedStyles(baseStyles);
  const [items, setItems] = useState<SavedPiece[]>([]);
  const [streak, setStreak] = useState<DisplayStreak>(EMPTY_STREAK);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // Full-screen piece page for a tapped row — the app renders PieceDetailScreen
  // in place (like Home and the hum flow) rather than as a tab route.
  const [showDetail, setShowDetail] = useState<DailyChallengePiece | null>(null);
  /**
   * A PERSONAL MELODY from the melody-capture window (owner 10-02), re-opened in
   * place: the capture window shows that same take again — its notes, its key,
   * its suggested chords — with no recorder and no library pass.
   *
   * It is its own state, not a shape of `showDetail`, because a melody row is NOT
   * a piece: it has no catalog id, so the piece page would land on an honest
   * "coming soon" with nothing behind it. The user's own tune gets its own
   * destination, and the ✕/BACK always comes back to this list.
   */
  const [openMelody, setOpenMelody] = useState<SavedPiece | null>(null);
  /**
   * THE TAKE-CORRECTION EDITOR (v33 §D), opened from a melody row's own action.
   * The row carries the take, the row id and the kept clip, so the SAME editor
   * component the capture window opens is driven entirely by this row: no second
   * editor, no second save path.
   */
  const [editTake, setEditTake] = useState<SavedPiece | null>(null);
  /** The honest line a saved correction leaves on that row. */
  const [editTakeNote, setEditTakeNote] = useState<{ id: string; text: string } | null>(null);
  /**
   * THE PRACTICE VIDEO (owner GO 10-10, backlog a49fbe2d): the row whose video
   * the user asked to watch (rendered IN PLACE, like the editor and the capture
   * window — History owns this surface) and the honest sentence left behind by a
   * delete.
   */
  const [watchVideoId, setWatchVideoId] = useState<string | null>(null);
  const [videoNote, setVideoNote] = useState<{ id: string; text: string } | null>(null);
  /**
   * The History search box's query (owner 10-01). It filters the SAVED
   * recognitions in memory — no network, no catalog — so looking for "the piece I
   * just played" can only ever surface rows the user actually recognized.
   */
  const [query, setQuery] = useState('');
  // The box lives in the list header; the streak/week exits below focus it so
  // "practise this week" lands on the same one search surface History always
  // offers, instead of the old global catalog search.
  const searchInputRef = useRef<TextInput>(null);
  // Practice-week view (v22): the destination for the streak card once a streak
  // is live — the same screen Home's "📋 This Week" card opens, rendered in place
  // like the app's other full-screen flows.
  const [showPracticeWeek, setShowPracticeWeek] = useState(false);
  // Guards the catalog lookup against a stale response (tap A, back, tap B).
  const detailRequestRef = useRef(0);
  // MIDI export (Batch A): which row is mid-export, and the honest sentence the
  // finished attempt left behind — shown on that row only.
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [exportNote, setExportNote] = useState<{ id: string; text: string } | null>(null);
  /**
   * The saved-take player (v33 §F1). ONE player for the whole list — FlatList
   * rows cannot each hold a hook — and it is keyed by row id, so exactly one
   * take is ever audible and the button that says ⏸ Stop is the row playing.
   */
  const takePlayer = useTakeClipPlayer();
  /**
   * THE SHARE SURFACE FOR A SAVED TAKE (v40 fix G, owner 10-14). One row at a
   * time owns it — the PDF, the .mid and the user's own email all leave from
   * inside it, through the system share sheet — so the state is the ROW, not a
   * boolean: the sheet is always handed the take it was opened for.
   */
  const [sendTake, setSendTake] = useState<SavedPiece | null>(null);
  /**
   * The row's purchase action opens the licensed retailer in the app's ONE
   * in-app shell, mounted at THIS screen's root (bundle C, owner 10-02), so the
   * shell's "← Back to NoteSnap" and hardware BACK both land back on History —
   * the row's own surface. Null = closed. (The full-screen Modal also makes the
   * double-open impossible: while it is up, the list behind it cannot be tapped.)
   */
  const [purchaseWebUrl, setPurchaseWebUrl] = useState<string | null>(null);
  /** The header line the shell shows — the row the user tapped. */
  const [purchaseShellTitle, setPurchaseShellTitle] = useState('');
  // 12-13: the words the OTHER retailer is searched for when this store page
  // fails. Kept beside the title it belongs to, so the failure panel always has
  // a second door (this route passed none, and the panel was the dead end).
  const [purchaseShellQuery, setPurchaseShellQuery] = useState('');

  const reload = useCallback(async () => {
    // Streak from the reinforcement engine (practice history) — same number as
    // Home and the coach card show.
    const [history, streakData] = await Promise.all([
      getRecognitionHistory(),
      getDisplayStreakLocal(),
    ]);
    setItems(history);
    setStreak(streakData);
    setLoading(false);
  }, []);

  // Reload every time the tab gains focus (e.g. after a new recognition).
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }, [reload]);

  /**
   * "Export MIDI" on a capture row (Batch A). The row carries the take that was
   * derived from the user's own hum/whistle/sing recording, so this needs no
   * network and no re-decode: encode the stored take, write the .mid, open the
   * share sheet. Every outcome lands in a sentence on that row.
   */
  const handleExportTake = useCallback(
    async (item: SavedPiece) => {
      if (exportingId || !item.capture) return;
      setExportingId(item.id);
      setExportNote(null);
      try {
        const result = await exportCaptureMidiFromTake(item.capture, { title: item.title });
        setExportNote({ id: item.id, text: result.message });
      } catch (err) {
        setExportNote({
          id: item.id,
          text:
            err instanceof Error && err.message
              ? err.message
              : 'Could not write the MIDI file on this device — please try again.',
        });
      } finally {
        setExportingId(null);
      }
    },
    [exportingId],
  );

  /**
   * The History streak card's tap (v22). This is the SAME card Home shows (same
   * copy, same styling) and Home's is wired, so this one must go somewhere real
   * too — it used to be a plain View with no onPress at all. The destination
   * comes from the tested mapping in services/homeCards.ts, so the CTA text on
   * the card and the screen it opens can never disagree:
   *   • 0 days → the History search box (start with what you played)
   *   • a live streak → the practice-week view, rendered in place
   */
  const focusHistorySearch = useCallback(() => {
    // The box is in the list header, so it exists only once the FlatList is the
    // rendered body again — focus after this render, never before it.
    setTimeout(() => searchInputRef.current?.focus(), 0);
  }, []);

  const handleStreakCardTap = useCallback(() => {
    if (historyStreakDestination(streak.currentDays) === 'week') {
      setShowPracticeWeek(true);
      return;
    }
    focusHistorySearch();
  }, [streak.currentDays, focusHistorySearch]);

  const handleRemove = useCallback(
    (piece: SavedPiece) => {
      Alert.alert(
        'Remove from history?',
        `"${piece.title}" will be removed from your saved recognitions.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Remove',
            style: 'destructive',
            onPress: async () => {
              try {
                await removeRecognition(piece.id);
                await reload();
              } catch {
                Alert.alert(
                  'Could not remove',
                  'Something went wrong while removing this piece. Please try again.',
                );
              }
            },
          },
        ],
      );
    },
    [reload],
  );

  /**
   * Open a saved recognition on the piece page (the v18 fix: rows were inert).
   *
   * The saved record carries identity + date only, so the page opens instantly
   * from what we hold and then — best effort — fills in the catalog's record for
   * the piece (curated sheet URL, honest difficulty/public-domain signals). A
   * failed lookup leaves the page's honest "Sheet music coming soon" state; it
   * never blocks the tap and never shows an error.
   */
  const handleOpenPiece = useCallback((piece: SavedPiece) => {
    const token = ++detailRequestRef.current;
    // The row body and the row's purchase action lead to different surfaces, so a
    // pending shell is closed before the piece page takes over (one surface, one
    // purchase action at a time).
    setPurchaseWebUrl(null);
    setShowDetail(savedPieceToDetail(piece));
    void fetchPieceById(piece.id).then((info) => {
      if (!info || token !== detailRequestRef.current) return;
      setShowDetail((current) =>
        current && current.id === piece.id
          ? mergeCatalogIntoDetail(current, info)
          : current,
      );
    });
  }, []);

  /**
   * A row's tap. A PERSONAL MELODY re-opens in the capture window (it is the
   * user's own take, and there is no catalog piece behind it); every other row
   * keeps today's behaviour and opens the piece page.
   */
  const handleRowTap = useCallback(
    (piece: SavedPiece) => {
      if (personalMelodyFromRow(piece)) {
        setOpenMelody(piece);
        return;
      }
      handleOpenPiece(piece);
    },
    [handleOpenPiece],
  );

  const handleCloseDetail = useCallback(() => {
    // Invalidate any in-flight lookup so a late response can't reopen the page.
    detailRequestRef.current++;
    setShowDetail(null);
  }, []);

  const streakText =
    streak.currentDays > 0
      ? `🔥 ${streak.currentDays}-day streak`
      : 'Start your streak today!';
  // Positive framing only — no "don't break it" pressure (owner rule 09-17).
  const streakBest =
    streak.longestDays > 0
      ? `Best: ${streak.longestDays} days`
      : streakLine(streak)?.text ?? 'A coached practice run starts your streak';

  /**
   * What the list shows: the saved recognitions, narrowed by the search box.
   * `filterSavedPieces` is pure and in-memory (services/historyPiece.ts) — an
   * empty query returns the full list, and it can never reach the network or the
   * catalog, so a History search can only ever surface rows the user saved.
   */
  const filteredItems = useMemo(
    () => filterSavedPieces(items, query),
    [items, query],
  );

  /**
   * DELETE THE VIDEO, KEEP THE TAKE (owner GO 10-10, decision 5; design brief
   * §2.5). One confirm, and the take, its notation, its editor and its PDF/MIDI
   * exports all stay exactly as they are — the video is the only thing removed.
   */
  const confirmVideoDelete = useCallback(
    (item: SavedPiece) => {
      Alert.alert(DELETE_PRACTICE_VIDEO_CONFIRM_TITLE, DELETE_PRACTICE_VIDEO_KEEPS_TAKE_LINE, [
        { text: DELETE_PRACTICE_VIDEO_CANCEL_CTA, style: 'cancel' },
        {
          text: DELETE_PRACTICE_VIDEO_CONFIRM_CTA,
          style: 'destructive',
          onPress: () => {
            void (async () => {
              const ok = await deletePracticeVideo(item.id, item.practiceVideo ?? null);
              setVideoNote({
                id: item.id,
                text: ok
                  ? DELETE_PRACTICE_VIDEO_KEEPS_TAKE_LINE
                  : DELETE_PRACTICE_VIDEO_FAILED_LINE,
              });
              if (ok) void reload();
            })();
          },
        },
      ]);
    },
    [reload],
  );

  /**
   * THE USER'S OWN WORDS ON A TAKE (v39 fix 3, owner 10-11). A take's row — a
   * capture-window melody AND a filmed practice take — gets a "Name the take" box,
   * so a stack of the user's own recordings can be told apart later. The note is
   * the user's own text only, it is normalised by services/takeNotes.ts, it is
   * written onto the SAME History row that carries the take
   * (melodyStore.updatePersonalMelodyNote → storage.updateRecognitionNote) so it
   * survives a restart, and it travels with the take's summary when the take is
   * shared (services/takeSendTo.ts). Editing happens inline on the card: tapping
   * the label opens a small field, Save writes it, Cancel closes without a write.
   */
  const [noteDraft, setNoteDraft] = useState<{ id: string; text: string } | null>(null);
  const [noteSavingId, setNoteSavingId] = useState<string | null>(null);
  const [noteNote, setNoteNote] = useState<{ id: string; text: string } | null>(null);

  const handleSaveNote = useCallback(
    async (item: SavedPiece) => {
      const draft = noteDraft?.id === item.id ? noteDraft.text : '';
      const note = normaliseTakeNote(draft);
      const cleared = note === null;
      setNoteSavingId(item.id);
      let saved = false;
      try {
        saved = await updatePersonalMelodyNote(item.id, note);
      } catch {
        saved = false;
      }
      setNoteSavingId(null);
      setNoteDraft(null);
      setNoteNote({ id: item.id, text: takeNoteSaveOutcome({ saved, cleared }) });
      if (saved) reload();
    },
    [noteDraft, reload],
  );

  /** The card's notes box, or nothing when the row is not one of the user's takes. */
  const renderTakeNote = (item: SavedPiece) => {
    if (!takeCanHoldNote(item)) return null;
    const editing = noteDraft?.id === item.id;
    if (editing) {
      return (
        <View>
          <TextInput
            style={styles.itemTakeKey}
            value={noteDraft.text}
            onChangeText={(text) => setNoteDraft({ id: item.id, text })}
            placeholder={TAKE_NOTE_PLACEHOLDER}
            placeholderTextColor={colors.text.secondary}
            maxLength={TAKE_NOTE_MAX_LENGTH}
            autoFocus
            accessibilityLabel={`${TAKE_NOTE_LABEL} for ${item.title}`}
          />
          <TouchableOpacity
            style={styles.editTakeBtn}
            onPress={() => handleSaveNote(item)}
            disabled={noteSavingId === item.id}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${TAKE_NOTE_SAVE_CTA} for ${item.title}`}
          >
            <Text style={styles.editTakeBtnText}>
              {noteSavingId === item.id ? TAKE_NOTE_SAVING_LINE : TAKE_NOTE_SAVE_CTA}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.editTakeBtn}
            onPress={() => setNoteDraft(null)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${TAKE_NOTE_CANCEL_CTA} for ${item.title}`}
          >
            <Text style={styles.editTakeBtnText}>{TAKE_NOTE_CANCEL_CTA}</Text>
          </TouchableOpacity>
        </View>
      );
    }
    const line = takeNoteLine(item);
    return (
      <View>
        <TouchableOpacity
          style={styles.editTakeBtn}
          onPress={() =>
            requestAnimationFrame(() => setNoteDraft({ id: item.id, text: item.takeNote ?? '' }))
          }
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={line ? `Edit the note on ${item.title}` : `${TAKE_NOTE_LABEL} for ${item.title}`}
          accessibilityHint={TAKE_NOTE_HINT}
        >
          <Text style={styles.editTakeBtnText}>{line ?? TAKE_NOTE_LABEL}</Text>
        </TouchableOpacity>
        {noteNote?.id === item.id ? (
          <Text style={styles.midiNote}>{noteNote.text}</Text>
        ) : null}
      </View>
    );
  };

  const renderItem = ({ item }: { item: SavedPiece }) => {
    /**
     * The row's ONE purchase action (bundle C / D7, owner 10-02): the licensed
     * retailer link the modern recognition was SAVED with, resolved through the
     * money path's `primaryPurchaseUrl()` (primary retailer first). Undefined for
     * a public-domain / hum / find-a-piece save — those never carry a purchase map
     * (`publicDomainSaveOmitsPurchaseUrls()` keeps it that way) — and an undefined
     * resolution renders NO action at all: never a disabled button, never a
     * placeholder card.
     */
    const rowPurchaseUrl = primaryPurchaseUrl(item.purchaseUrls);
    return (
      /* The whole card opens the piece page (fix: the row used to be inert).
         The ✕ keeps its own press — a nested Touchable wins the responder, so
         removing a piece never opens it. */
      <TouchableOpacity
        style={styles.itemCard}
        onPress={() => handleRowTap(item)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.title} by ${item.composer}`}
      >
        <View style={styles.itemInfo}>
          <Text style={styles.itemTitle} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={styles.itemComposer} numberOfLines={1}>
            {item.composer}
          </Text>
          <View style={styles.itemMeta}>
            {item.genre ? (
              <Text style={styles.itemGenre} numberOfLines={1}>
                {item.genre}
              </Text>
            ) : null}
            <Text style={styles.itemDate}>
              {formatSavedDate(item.savedAt)}
            </Text>
          </View>
          {/* The row's purchase action. Its own press (a nested Touchable wins
              the responder) opens the retailer INSIDE the app, over History. */}
          {rowPurchaseUrl ? (
            <>
              <TouchableOpacity
                style={styles.sheetBtn}
                onPress={() => {
                  setPurchaseShellTitle(`${item.title} — official sheet music`);
                  setPurchaseShellQuery(item.title);
                  setPurchaseWebUrl(rowPurchaseUrl);
                }}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`Get sheet music for ${item.title}`}
                accessibilityHint="Opens the licensed retailer page inside NoteSnap"
              >
                <Text style={styles.sheetBtnText}>🛒 Get sheet music</Text>
              </TouchableOpacity>
              {/* v47.1 Part B item 3: this row's action IS the affiliate path —
                  so the line sits directly UNDER the button, outside it. Inside
                  the pressable it was part of the buy tap target (tapping the
                  small print opened the retailer) and of the button's own block. */}
              <Text style={styles.sheetDisclosure}>{AFFILIATE_DISCLOSURE}</Text>
            </>
          ) : null}
          {/* A row saved from a hum/whistle/sing capture carries the user's OWN
              take — so it can write it out as MIDI (Batch A). Rows without a
              capture get no button (nothing to export). The take's DETECTED KEY
              is rendered from that same take, exactly as detected: with no key
              there is no key line at all (never a placeholder, never a guess). */}
          {item.capture?.notes?.length ? (
            <>
              <Text style={styles.itemTakeLabel} numberOfLines={1}>
                {captureTakeLabel(item.capture)}
              </Text>
              {keyCaption(item.capture?.key) && (
                <Text style={styles.itemTakeKey} numberOfLines={1}>
                  {keyCaption(item.capture?.key)}
                </Text>
              )}
              {/* RE-LISTEN TO THE SAVED TAKE (v33 §F1, owner 10-04). The row
                  plays the clip the capture window persisted — the user's own
                  recording, not a re-synthesis — and the pick is by ROW ID, so
                  pressing another row stops this one. A row whose clip is gone
                  says so and keeps every other action working. */}
              {takePlaybackAvailable(item) ? (
                <TouchableOpacity
                  style={styles.playTakeBtn}
                  onPress={() =>
                    takePlayer.toggle({
                      id: item.id,
                      personalMelody: item.personalMelody ?? null,
                    })
                  }
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={takePlaybackAccessibilityLabel(
                    item.title,
                    takePlayer.playingId === item.id,
                  )}
                >
                  <Text style={styles.playTakeBtnText}>
                    {takePlaybackLabel({
                      playing: takePlayer.playingId === item.id,
                      busy: takePlayer.busyId === item.id,
                    })}
                  </Text>
                </TouchableOpacity>
              ) : (
                <Text style={styles.playTakeMissing} numberOfLines={2}>
                  {TAKE_PLAYBACK_MISSING_LINE}
                </Text>
              )}
              {takePlayer.playingId === item.id && (
                <Text style={styles.playTakeCaption} numberOfLines={2}>
                  {TAKE_PLAYBACK_CAPTION}
                </Text>
              )}
              {takePlayer.note?.id === item.id && (
                <Text style={styles.midiNote}>{takePlayer.note.text}</Text>
              )}
              <TouchableOpacity
                style={styles.midiBtn}
                onPress={() => handleExportTake(item)}
                disabled={exportingId === item.id}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`${MIDI_EXPORT_LABEL} for ${item.title}`}
              >
                <Text style={styles.midiBtnText}>
                  {exportingId === item.id ? MIDI_EXPORT_BUSY_LABEL : MIDI_EXPORT_LABEL}
                </Text>
              </TouchableOpacity>
              {/* SHARE THIS TAKE (v40 fix G, owner 10-14). The send-to surface,
                  the PDF builder and the MIDI export were all live, but the row
                  offered no way in — so the feature may as well not have existed.
                  This button opens the SAME sheet the editor's "Send to…" opens,
                  gated by the model's one rule (`shareTakeOffered`): a take with
                  no notes is offered nothing, because every destination in the
                  sheet could only fail. It is opened OUT of the press event
                  (requestAnimationFrame) for the same reason the editor is: the
                  sheet mounts a full-screen Modal inside the row's own touchable. */}
              {shareTakeOffered(item.capture) ? (
                <TouchableOpacity
                  style={styles.sendTakeBtn}
                  onPress={() => requestAnimationFrame(() => setSendTake(item))}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={`${SHARE_TAKE_CTA} for ${item.title}`}
                >
                  <Text style={styles.sendTakeBtnText}>{SHARE_TAKE_CTA}</Text>
                </TouchableOpacity>
              ) : null}
              {exportNote?.id === item.id && (
                <Text style={styles.midiNote}>{exportNote.text}</Text>
              )}
              {/* THE TAKE-CORRECTION EDITOR'S SECOND DOOR (v33 §D). The brief's §2
                  says the editor is reached from the capture window AND from a
                  History melody row — the SAME component, no third copy — and the
                  correction re-saves onto this row, so the row's take, its MIDI
                  export and the playback all read what the user corrected.
                  v37 item 1 (owner FAIL #8): the editor is opened OUT of the press
                  event (`requestAnimationFrame`). This button is a nested touchable
                  inside the row's own touchable, and mounting a full-screen Modal
                  with a brand-new native scroller in the middle of that gesture is
                  the one difference between this door and the capture window's —
                  the door that the owner reported as "will not scroll". Deferring
                  lets the press finish and the native scroll responder settle
                  before the editor's page scroller is created. */}
              <TouchableOpacity
                style={styles.editTakeBtn}
                onPress={() => requestAnimationFrame(() => setEditTake(item))}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`${CORRECT_TAKE_CTA} for ${item.title}`}
              >
                <Text style={styles.editTakeBtnText}>{CORRECT_TAKE_CTA}</Text>
              </TouchableOpacity>
              {editTakeNote?.id === item.id && (
                <Text style={styles.midiNote}>{editTakeNote.text}</Text>
              )}
              {/* ── OWNER 2026-11-24, OPTION A: KEEP THIS TAKE ───────────────
                  This row is the RECORD of a take; Library is what the user
                  deliberately kept. The action writes the take's own ABC (the
                  same notes the card and the MIDI export read) through the
                  existing library store, idempotent on the row id — so a take
                  saved on the result card reads as saved here, and a second tap
                  never writes a duplicate. A row with no notes offers nothing. */}
              <TakeSaveToLibraryButton
                takeId={item.id}
                title={item.title}
                take={item.capture}
                compact
              />
            </>
          ) : null}
          {/* A PRACTICE VIDEO ON THIS ROW (owner GO 10-10, backlog a49fbe2d).
              OUTSIDE the capture gate on purpose: a take that could not be read
              still leaves the user's FILMING on this row and still worth
              watching/sending (no dead end). The chip line comes from the pure
              model; a row whose video file is gone says so and keeps every other
              action working. */}
          {practiceVideoChipLine(item.practiceVideo) ? (
            <Text style={styles.itemTakeLabel} numberOfLines={2}>
              {practiceVideoChipLine(item.practiceVideo)}
            </Text>
          ) : null}
          {practiceVideoIsUsable(item.practiceVideo) ? (
            <TouchableOpacity
              style={styles.playTakeBtn}
              // v37 item 1's lesson, applied here (v39 fix 3): the watch surface
              // mounts a video player, so it is opened OUT of the press event —
              // the gesture finishes and the list's scroll responder settles first.
              onPress={() => requestAnimationFrame(() => setWatchVideoId(item.id))}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`${WATCH_PRACTICE_VIDEO_CTA} for ${item.title}`}
            >
              <Text style={styles.playTakeBtnText}>{WATCH_PRACTICE_VIDEO_CTA}</Text>
            </TouchableOpacity>
          ) : item.practiceVideo ? (
            <Text style={styles.playTakeMissing} numberOfLines={2}>
              {WATCH_PRACTICE_VIDEO_MISSING_LINE}
            </Text>
          ) : null}
          {item.practiceVideo && practiceVideoIsUsable(item.practiceVideo) ? (
            <TouchableOpacity
              style={styles.playTakeBtn}
              onPress={() => confirmVideoDelete(item)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`${DELETE_PRACTICE_VIDEO_CTA} for ${item.title}`}
            >
              <Text style={styles.playTakeBtnText}>{DELETE_PRACTICE_VIDEO_CTA}</Text>
            </TouchableOpacity>
          ) : null}
          {/* THE USER'S OWN WORDS ON THE TAKE (v39 fix 3, owner 10-11). One box,
              rendered once per row, for BOTH kinds of take: a capture-window melody
              and a filmed practice take (the pure model decides which rows are the
              user's own takes). */}
          {renderTakeNote(item)}
          {videoNote?.id === item.id ? (
            <Text style={styles.midiNote}>{videoNote.text}</Text>
          ) : null}
        </View>
        <TouchableOpacity
          style={styles.removeBtn}
          onPress={() => handleRemove(item)}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${item.title} from history`}
          hitSlop={8}
        >
          <Text style={styles.removeBtnText}>✕</Text>
        </TouchableOpacity>
      </TouchableOpacity>
    );
  };

  // Practice-week view for the streak card (v22). History has no featured piece
  // to practise, so BOTH of the week view's practice exits land on the SAME
  // surface History always offers — its own search over the saved recognitions
  // (owner 10-01: one History surface, one rule). They used to open the global
  // catalog search, which is a different question from "what did I just play".
  if (showPracticeWeek) {
    return (
      <PracticeWeekScreen
        onClose={() => setShowPracticeWeek(false)}
        featuredTitle={null}
        onPracticeToday={() => {
          setShowPracticeWeek(false);
          focusHistorySearch();
        }}
        onFindPiece={() => {
          setShowPracticeWeek(false);
          focusHistorySearch();
        }}
      />
    );
  }

  // Full-screen piece page for a tapped row — PieceDetailScreen is not a tab
  // route, so it is rendered in place exactly like Home / the hum flow do.
  if (showDetail) {
    return <PieceDetailScreen piece={showDetail} onBack={handleCloseDetail} />;
  }

  // A tapped PERSONAL MELODY re-opens the capture window on that take, in place,
  // exactly like the piece page above. `reopen` is what makes it a replay instead
  // of a recording: no mic, no library pass, and its own back path (onClose) out
  // of here. The window is not a route and not a modal, so this return IS the
  // History tab's body while it is open — BACK lands back in this list.
  if (openMelody) {
    return (
      <HumSearchScreen
        reopen={openMelody}
        onClose={() => setOpenMelody(null)}
        // A re-opened melody runs no library pass, so the miss card that carries
        // this bridge never renders here. The window's prop is required (a host
        // that opens the RECORDING flow must decide where a miss goes), so this
        // hands it the only real move History has: close the window.
        onSwitchToModern={() => setOpenMelody(null)}
      />
    );
  }

  // THE PRACTICE VIDEO, AS THIS TAB'S OWN BODY (v39 fix 3, owner 10-11:
  // "tapping a History row with a practice video opens the screen but playback
  // never shows"). It used to be rendered AFTER the list, as a sibling inside the
  // same flex column: the FlatList takes the full height, so the watch surface was
  // laid out BELOW the visible area — mounted, reading its row, and invisible. Every
  // other full-screen flow on this screen (the week view, the re-opened capture
  // window, the piece page) returns its body instead of appending to the list, and
  // this now does the same. The playback phase itself is the screen's own (see
  // PracticeVideoScreen): a named row starts there and never enters the record path.
  if (watchVideoId) {
    return (
      <PracticeVideoScreen rowId={watchVideoId} onClose={() => setWatchVideoId(null)} />
    );
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={theme.accent} />
        <Text style={styles.centerSubtext}>Loading history...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Streak header card — TAPPABLE (v22). It carried Home's exact copy and
          styling but was a plain View: the dead card the owner reported. It now
          reuses Home's tested mapping and affordance — same destination rule,
          same CTA line, same accessibility label. */}
      <TouchableOpacity
        style={styles.streakCard}
        onPress={handleStreakCardTap}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={streakAccessibilityLabel(streak.currentDays, null)}
      >
        <View style={styles.streakRow}>
          <Text style={styles.streakEmoji}>🔥</Text>
          <View style={styles.streakInfo}>
            <Text style={styles.streakCount}>{streakText}</Text>
            <Text style={styles.streakBest}>{streakBest}</Text>
          </View>
        </View>
        {/* Where the tap goes — the same cardCta treatment Home's card uses. */}
        <Text style={styles.streakCta}>{streakCta(streak.currentDays, null)}</Text>
      </TouchableOpacity>

      <FlatList
        data={filteredItems}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View>
            {/* Search the SAVED RECOGNITIONS (owner 10-01): in-memory over `items`
                — no network, no catalog, nothing the user never recognized. */}
            <View style={styles.searchRow}>
              <Text style={styles.searchEmoji}>🔎</Text>
              <TextInput
                ref={searchInputRef}
                style={styles.searchInput}
                value={query}
                onChangeText={setQuery}
                placeholder="Search saved by title or composer"
                placeholderTextColor={theme.subtext}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
                accessibilityLabel="Search your saved recognitions by title or composer"
              />
              {query.length > 0 ? (
                <TouchableOpacity
                  style={styles.searchClear}
                  onPress={() => setQuery('')}
                  accessibilityRole="button"
                  accessibilityLabel="Clear the saved-recognition search"
                  hitSlop={8}
                >
                  <Text style={styles.searchClearText}>✕</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {items.length > 0 ? (
              <Text style={styles.listHeader}>
                Saved recognitions ({items.length}) · tap a piece to open it
              </Text>
            ) : null}
            {/* ── OWNER 2026-11-24, OPTION A: THE TWO STORES, SAID PLAINLY ─────
                The difference between History and Library used to be invisible:
                everything landed here and nothing said what Library was for.
                One line, above the list, outside every tap target. */}
            <Text style={[styles.librarySplitLine, { color: theme.subtext }]}>
              {LIBRARY_VS_HISTORY_LINE}
            </Text>
          </View>
        }
        ListEmptyComponent={
          items.length > 0 ? (
            /* A query that matches nothing: the honest empty state for THIS
               search — never a suggestion to go search the wider catalog. */
            <View style={styles.empty}>
              <Text style={styles.emptyEmoji}>🔍</Text>
              <Text style={styles.emptyTitle}>
                No saved recognitions match
              </Text>
              <Text style={styles.emptyText}>
                Nothing in your saved recognitions matches “{query.trim()}”. Try
                another title or composer — this box searches only what you have
                recognized.
              </Text>
            </View>
          ) : (
            <View style={styles.empty}>
              <Text style={styles.emptyEmoji}>🔍</Text>
              <Text style={styles.emptyTitle}>No recognitions yet</Text>
              <Text style={styles.emptyText}>
                Tap the mic on the Discover tab to identify a song — every match
                is saved here.
              </Text>
            </View>
          )
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.accent}
          />
        }
      />

      {/* History's ONE in-app retailer shell (bundle C, owner 10-02). Mounted at
          the screen's root and opened by a saved MODERN row's action: the shell's
          "← Back to NoteSnap" header and hardware BACK both return the user to
          History — the surface they tapped from — and nothing here ever leaves
          the app (purchaseCta.noPurchaseActionLeavesTheApp). */}
      {purchaseWebUrl && (
        <PurchaseWebView
          url={purchaseWebUrl}
          title={purchaseShellTitle}
          searchQuery={purchaseShellQuery}
          onClose={() => setPurchaseWebUrl(null)}
        />
      )}

      {/* THE TAKE-CORRECTION EDITOR, mounted at the screen's root like the shell
          above. It writes the corrected take onto THIS row through the one seam
          (services/correctedTakeStore), so the row's take line, its key, its MIDI
          export and the launch+1 playback all read the correction. */}
      {editTake ? (
        <TakeCorrectionEditor
          visible
          take={editTake.capture ?? null}
          rowId={editTake.id}
          audioUri={editTake.personalMelody?.audioUri ?? null}
          frames={null}
          onSaved={(_corrected, _mode, savedRowId) => {
            setEditTakeNote({
              id: editTake.id,
              text:
                _mode === 'update'
                  ? 'Your corrections are saved — this row, the MIDI export and the preview all use them now.'
                  : 'Saved as a corrected copy in your History — this row keeps the take you started from.',
            });
            if (savedRowId) void reload();
          }}
          onClose={() => setEditTake(null)}
        />
      ) : null}

      {/* THE SHARE SURFACE FOR A SAVED TAKE (v40 fix G), mounted at the screen's
          root beside the editor. It is handed THIS page's own MIDI export
          (`handleExportTake`) rather than a second copy of it, so the row's
          export button and the sheet's MIDI entry are one path; its own outcome
          sentence is what the sheet renders under that entry. */}
      <TakeSendToSheet
        visible={!!sendTake}
        take={sendTake?.capture ?? null}
        title={sendTake?.title ?? null}
        onSendMidi={() => (sendTake ? handleExportTake(sendTake) : undefined)}
        midiBusy={!!sendTake && exportingId === sendTake.id}
        midiLine={sendTake && exportNote?.id === sendTake.id ? exportNote.text : null}
        onClose={() => setSendTake(null)}
      />

      {/* THE PRACTICE VIDEO is NOT rendered here any more (v39 fix 3): the watch
          surface is this tab's body while a row is open (see the early return
          above), so it can never be laid out below the list. */}
    </View>
  );
};

const baseStyles = StyleSheet.create({
  sheetDisclosure: { fontSize: 10, color: colors.text.secondary, lineHeight: 14, marginTop: 6 },
  container: {
    flex: 1,
    backgroundColor: colors.bg.canvas,
  },
  center: {
    flex: 1,
    backgroundColor: colors.bg.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerSubtext: {
    color: colors.text.secondary,
    marginTop: spacing.s12,
    fontSize: 14,
  },

  // Streak header — a column card: the 🔥 row, then the CTA line saying where
  // the tap goes (same shape as Home's streak card).
  streakCard: {
    backgroundColor: colors.bg.surface,
    borderRadius: radius.card,
    padding: 18,
    marginHorizontal: 20,
    marginTop: spacing.s16,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  streakRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  streakEmoji: {
    fontSize: 32,
    marginRight: 14,
  },
  streakInfo: {
    flex: 1,
  },
  streakCount: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary,
  },
  streakBest: {
    fontSize: 13,
    color: colors.text.secondary,
    marginTop: 2,
  },
  streakCta: {
    marginTop: spacing.s12,
    fontSize: 14,
    fontWeight: '700',
    color: colors.brand.anchor,
  },

  // List
  listContent: {
    paddingHorizontal: 20,
    paddingTop: spacing.s16,
    paddingBottom: spacing.s40,
  },
  librarySplitLine: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 6,
  },
  listHeader: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.brand.anchor,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },

  // The History search box (saved recognitions only, owner 10-01).
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg.surfaceTinted,
    borderRadius: radius.card,
    paddingVertical: spacing.s4,
    paddingHorizontal: spacing.s12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.border.control,
  },
  searchEmoji: {
    fontSize: 16,
    marginRight: spacing.s8,
  },
  searchInput: {
    flex: 1,
    color: colors.text.primary,
    fontSize: 13,
    paddingVertical: 10,
  },
  searchClear: {
    paddingHorizontal: spacing.s4,
    paddingVertical: 6,
  },
  searchClearText: {
    color: colors.text.secondary,
    fontSize: 14,
    fontWeight: '700',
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
    marginRight: spacing.s12,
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
  itemMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    gap: spacing.s8,
  },
  itemGenre: {
    fontSize: 12,
    color: colors.text.secondary,
    fontWeight: '600',
    backgroundColor: colors.bg.canvas,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.s8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  itemDate: {
    fontSize: 12,
    color: colors.text.secondary,
  },
  /** The captured take line on a row that came from a hum/whistle/sing capture. */
  itemTakeLabel: {
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 6,
  },
  /** The take's detected key ("Key: G major") — rendered only when the take
   *  really had one, so the row never claims a key it cannot support. */
  itemTakeKey: {
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 2,
  },
  /** The row's purchase action (bundle C, owner 10-02) — the same "buy" weight the
   *  piece page's card carries, quieter than the row title. Rendered only when the
   *  row's saved purchase map resolves to a licensed retailer URL. */
  sheetBtn: {
    alignSelf: 'flex-start',
    backgroundColor: colors.bg.surfaceTinted,
    borderColor: colors.accent.primary,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 7,
    paddingHorizontal: spacing.s12,
    marginTop: spacing.s8,
  },
  sheetBtnText: {
    color: colors.text.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  /**
   * Re-listening to the row's SAVED take (v33 §F1, owner 10-04): a real 44dp
   * control, teal like the app's other "extra capability" actions, playing the
   * persisted clip — never audio re-built from the notes.
   */
  playTakeBtn: {
    alignSelf: 'flex-start',
    backgroundColor: colors.bg.surface,
    borderColor: colors.accent.secondary,
    borderWidth: 1,
    borderRadius: radius.pill,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
    marginTop: spacing.s8,
  },
  playTakeBtnText: {
    color: colors.text.secondary,
    fontSize: 13,
    fontWeight: '700',
  },
  /** Which audio this is — said out loud while it plays (never a re-synthesis). */
  playTakeCaption: {
    fontSize: 12,
    color: colors.text.secondary,
    lineHeight: 17,
    marginTop: 6,
  },
  /** The honest line for a melody row saved before its clip was kept. */
  playTakeMissing: {
    fontSize: 12,
    color: colors.text.secondary,
    lineHeight: 17,
    marginTop: spacing.s8,
  },
  /**
   * The row's MIDI export action (v29 Batch A) — teal outline, like the app's
   * other "extra capability" actions. It presses independently of the card.
   */
  midiBtn: {
    alignSelf: 'flex-start',
    backgroundColor: colors.bg.surfaceTinted,
    borderColor: colors.accent.secondary,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 7,
    paddingHorizontal: spacing.s12,
    marginTop: spacing.s8,
  },
  /**
   * The row's MIDI export action (v29 Batch A) — teal outline, like the app's
   * other "extra capability" actions. It presses independently of the card.
   */
  midiBtnText: {
    color: colors.text.secondary,
    fontSize: 13,
    fontWeight: '700',
  },
  midiNote: {
    fontSize: 12,
    color: colors.text.secondary,
    lineHeight: 17,
    marginTop: 6,
  },
  /**
   * v40 fix G: the row's SHARE action — the same shape as the MIDI export beside
   * it (it is the same kind of "take off the device" action), with the accent
   * colour reserved for the label so the row still reads in one glance.
   */
  sendTakeBtn: {
    alignSelf: 'flex-start',
    backgroundColor: colors.bg.surfaceTinted,
    borderColor: colors.accent.secondary,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 7,
    paddingHorizontal: spacing.s12,
    marginTop: spacing.s8,
  },
  sendTakeBtnText: {
    color: colors.text.secondary,
    fontSize: 13,
    fontWeight: '700',
  },
  /**
   * The melody row's "correct the take" action (v33 §D) — the editor's second
   * door. 44dp tall like every other real control on the row.
   */
  editTakeBtn: {
    alignSelf: 'flex-start',
    backgroundColor: colors.bg.surface,
    borderColor: colors.accent.secondary,
    borderWidth: 1,
    borderRadius: radius.pill,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.s12,
    marginTop: spacing.s8,
  },
  editTakeBtnText: {
    color: colors.text.secondary,
    fontSize: 13,
    fontWeight: '700',
  },
  removeBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.circle,
    backgroundColor: colors.bg.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border.control,
  },
  removeBtnText: {
    color: colors.brand.anchor,
    fontSize: 14,
    fontWeight: '700',
  },

  // Empty state
  empty: {
    alignItems: 'center',
    paddingTop: spacing.s48,
    paddingHorizontal: spacing.s24,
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
  },
  emptyText: {
    fontSize: 14,
    color: colors.text.secondary,
    textAlign: 'center',
    lineHeight: 21,
  },
});
