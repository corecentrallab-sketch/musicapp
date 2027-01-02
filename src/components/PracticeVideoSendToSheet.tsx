/**
 * PracticeVideoSendToSheet.tsx — THE PRACTICE-VIDEO EXPORT SURFACE (owner GO
 * 10-10, decision 5; backlog a49fbe2d; design brief §4.4; extended in v47 part B
 * with the clip + label step, owner GO 10-28).
 *
 * THE SAME ROUTE AS v37's SEND-TO, WITH THE VIDEO ADDED. Three pieces, one
 * surface:
 *
 *   • PRACTICE VIDEO — the filmed .mp4, already a documents file, handed to the
 *     platform's share sheet (services/videoSendDevice.ts).
 *   • TAKE AS PDF — the EXISTING v37 export (`exportTakePdfFromTake`): one PDF
 *     engine, not a second one, so the page the user prints is the notation the
 *     app already draws.
 *   • TAKE AS MIDI — the editor's own export, handed IN as `onSendMidi` (one MIDI
 *     path, never a second).
 *   • PLAIN SUMMARY — text, the honest fallback when the platform cannot attach a
 *     file.
 *
 * THE CLIP + LABEL STEP (v47 part B, item 2). `TakeClipTagEditor` sits above the
 * destinations: the user picks a window on the video's clock and a few words for
 * the teacher. BOTH members of the pair are then derived from that ONE window by
 * `trimmedSendPair` — the video member carries the window, the take member IS the
 * window (its notes rebased to the window's start) — so a clipped PDF can never
 * travel beside an unlabelled video, and the PDF's clock is the window's clock,
 * which is what the teacher hears when they start the video at the window.
 *
 * EVERY LINE ON THE SURFACE IS THE TRUTH ABOUT STAGE 1 (decision 5): the pair
 * line says the video has no notes drawn on it yet, and `SEND_TO_HONESTY` — reused
 * verbatim — says everything leaves through the user's own device.
 *
 * NO DEAD AREAS: the destinations come from `videoSendActions`, which returns
 * nothing for a record with neither a video nor a take, so this sheet is only ever
 * opened where something can really be sent. A window that holds no notes offers no
 * PDF and no MIDI and says why — the video and the summary still go.
 */
import { useThemedStyles } from '../services/themeStore';
import React, { useCallback, useMemo, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  VIDEO_SEND_BACK_CTA,
  VIDEO_SEND_BUSY_LABEL,
  VIDEO_SEND_EMPTY_LINE,
  VIDEO_SEND_PAIR_LINE,
  VIDEO_SEND_PDF_BUSY_LABEL,
  VIDEO_SEND_TITLE,
  videoSendActions,
  videoShareAction,
  type VideoSendKind,
  type VideoSendRecord,
} from '../services/videoSendTo';
import { SEND_TO_HONESTY } from '../services/takeSendTo';
import { sheetBottomInset } from '../services/shareStaging';
import { MIDI_EXPORT_BUSY_LABEL, type SavedCaptureTake } from '../services/midiExport';
import { exportTakePdfFromTake } from '../services/takeSendDevice';
import { sendPracticeSummary, sendPracticeVideo } from '../services/videoSendDevice';
import { TRIM_NO_NOTES_LINE, trimmedSendPair, type TakeTrimSpan } from '../services/takeClipTag';
import { TakeClipTagEditor } from './TakeClipTagEditor';
import type { TakePdfChord } from '../services/takeNotationPdf';

export interface PracticeVideoSendToSheetProps {
  /** Whether the sheet is open (the playback surface owns this). */
  visible: boolean;
  /** The filmed take and its video ref — the pair this sheet exports. */
  record: VideoSendRecord;
  /** The stored clip window on the video's clock (null = the whole take). */
  trimSpan?: TakeTrimSpan | null;
  /** The video's own length — the clip editor's outer bound. */
  durationSec?: number;
  /** The take's suggested chords, printed above the staff in the PDF. */
  chords?: ReadonlyArray<TakePdfChord> | null;
  /** A title for the file name and the share dialog. */
  title?: string | null;
  /** The editor's EXISTING MIDI export (one path, not two) — handed the window. */
  onSendMidi: (take: SavedCaptureTake | null) => void | Promise<void>;
  /** True while that export is encoding — the surface must not double-fire it. */
  midiBusy: boolean;
  /** The export's own outcome sentence ('' until it has run). */
  midiLine: string | null;
  /** The playback surface persists the clip on the row. */
  onSpanChange?: (span: TakeTrimSpan | null) => void;
  /** …and the label on the take. */
  onNoteChange?: (note: string) => void;
  /** The label write's own outcome sentence. */
  noteLine?: string | null;
  /** True while the label write is in flight. */
  noteBusy?: boolean;
  onClose: () => void;
}

export const PracticeVideoSendToSheet: React.FC<PracticeVideoSendToSheetProps> = ({
  visible,
  record,
  trimSpan = null,
  durationSec = 0,
  chords,
  title,
  onSendMidi,
  midiBusy,
  midiLine,
  onSpanChange,
  onNoteChange,
  noteLine,
  noteBusy,
  onClose,
}) => {
  const { styles } = useThemedStyles(baseStyles);
  // The device's bottom inset, so the last destination is never under the bar.
  const insets = useSafeAreaInsets();
  /**
   * ── vc82 (owner device pass vc80, Step 1) ── THE BOTTOM INSET GOES ON THE
   * REAL SCREEN CONTAINER: the scroll content and the pinned footer. vc80 put it
   * on the modal frame alone and the owner still saw the Chords / Timing / The
   * ending pills clipped behind the 3-button nav bar. `sheetBottomInset` floors
   * Android at 48 dp (3-button nav ~48 dp, gesture nav ~24 dp), so BOTH nav
   * modes clear the bar even when the modal window reports a zero inset.
   */
  const bottomInset = sheetBottomInset(insets.bottom, Platform.OS);
  /**
   * THE ONE DERIVATION (v47 part B): both members of the pair come out of this
   * single call, from the single window the user picked.
   */
  const pair = useMemo(
    () =>
      trimmedSendPair({
        ref: record?.video ?? null,
        take: record?.take ?? null,
        span: trimSpan,
        note: record?.note ?? null,
        title,
      }),
    [record, title, trimSpan],
  );
  const sendRecord = useMemo<VideoSendRecord>(
    () => ({ video: pair.video, take: pair.take, note: pair.note }),
    [pair],
  );
  const actions = useMemo(() => videoSendActions(sendRecord), [sendRecord]);
  /**
   * ── vc79 (owner device pass vc78, step 9) ── THE VIDEO SHARE ACTION IS PINNED,
   * NEVER BURIED. The owner opened this sheet and saw the clip UI with no share
   * button: the video destination sat inside the scrolling body BELOW the tall
   * clip + label editor, off screen. `videoAction` is the SAME `video` destination
   * of `videoSendActions` (never a notation PDF) and is rendered in the pinned
   * footer BELOW the ScrollView, so it is on screen the moment the sheet opens,
   * at any screen height, whether or not the body scrolls.
   */
  const videoAction = useMemo(() => videoShareAction(sendRecord), [sendRecord]);
  /** The other destinations (PDF / MIDI / summary) stay in the scrolling body. */
  const bodyActions = useMemo(
    () => actions.filter((action) => action.kind !== 'video'),
    [actions],
  );
  const [busy, setBusy] = useState<VideoSendKind | null>(null);
  /** The outcome sentence per destination — a swallowed result is a dead button. */
  const [lines, setLines] = useState<Partial<Record<VideoSendKind, string>>>({});

  const run = useCallback(
    async (kind: VideoSendKind) => {
      if (busy) return;
      if (kind === 'midi') {
        // The editor's own export, handed the WINDOW's take; its outcome line
        // comes back through `midiLine`.
        await onSendMidi(pair.take);
        return;
      }
      setBusy(kind);
      try {
        const outcome =
          kind === 'video'
            ? await sendPracticeVideo(sendRecord, { title: pair.title, trimSpan: pair.span })
            : kind === 'pdf'
              ? await exportTakePdfFromTake(pair.take, { title: pair.takeTitle, chords })
              : await sendPracticeSummary(sendRecord, { title: pair.title, trimSpan: pair.span });
        setLines((current) => ({ ...current, [kind]: outcome.message }));
      } finally {
        setBusy(null);
      }
    },
    [busy, chords, onSendMidi, pair, sendRecord],
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      {/* ── vc80 (owner device pass vc79, Step 1) ────────────────────────────
          THE FRAME INSETS THE VIEWPORT, NOT THE PADDING. The sheet is a
          full-screen modal under Android edge-to-edge: its backdrop must fill
          behind the status bar at the top and the navigation/gesture bar at the
          bottom, and its CONTENT must sit inside both. `statusBarTranslucent`
          makes the modal window edge-to-edge, and this one root view paints the
          backdrop across the whole screen while padding the content by the real
          device insets (`insets.top` / `insets.bottom`) — so nothing is drawn
          under a system bar and the pinned video footer is on screen the moment
          the sheet opens, at any height. The old fixed `paddingTop: 56` header
          and the footer's extra bottom padding are gone: one frame, both insets. */}
      <View
        style={[styles.frame, { paddingTop: insets.top }]}
        testID="practice-video-sheet-frame"
      >
        <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={VIDEO_SEND_BACK_CTA}
          >
            <Text style={styles.backText}>{VIDEO_SEND_BACK_CTA}</Text>
          </TouchableOpacity>
          <Text style={styles.title}>{VIDEO_SEND_TITLE}</Text>
        </View>

        {/* THE LAST DESTINATION MUST BE REACHABLE (vc53, item 2). The sheet's
            body ended 32px below its content, which is less than an Android
            three-button navigation bar — so "Take as PDF"/"Plain summary" sat
            under it and could not be tapped. vc80: the device inset is carried
            by the sheet's FRAME (the root view above), so the scroll view ends
            above the navigation bar and `page` yields to the pinned footer
            (`flex: 1` + `minHeight: 0`), never pushing it off screen. */}
        <ScrollView
          style={styles.page}
          contentContainerStyle={[styles.body, { paddingBottom: 24 + bottomInset }]}
        >
          <Text style={styles.pairLine}>{VIDEO_SEND_PAIR_LINE}</Text>
          <Text style={styles.honest}>{SEND_TO_HONESTY}</Text>

          {/* THE CLIP + LABEL STEP (v47 part B, item 2) — mounted here, on the
              path the user actually sends from. */}
          <TakeClipTagEditor
            durationSec={durationSec}
            span={trimSpan}
            note={record?.note ?? null}
            onSpanChange={onSpanChange ?? (() => undefined)}
            onNoteChange={onNoteChange ?? (() => undefined)}
            noteLine={noteLine}
            noteBusy={noteBusy}
          />

          {pair.spanLine ? <Text style={styles.line}>{pair.spanLine}</Text> : null}
          {pair.noteLine ? <Text style={styles.line}>{pair.noteLine}</Text> : null}
          {pair.spanHasNoNotes ? <Text style={styles.honest}>{TRIM_NO_NOTES_LINE}</Text> : null}

          {actions.length === 0 ? (
            <Text style={styles.honest}>{VIDEO_SEND_EMPTY_LINE}</Text>
          ) : (
            bodyActions.map((action) => {
              const isBusy = action.kind === 'midi' ? midiBusy : busy === action.kind;
              const line =
                action.kind === 'midi'
                  ? (midiLine ?? lines.midi ?? null)
                  : (lines[action.kind] ?? null);
              return (
                <View key={action.kind} style={styles.actionBlock}>
                  <TouchableOpacity
                    style={[styles.actionBtn, isBusy && styles.actionBtnOff]}
                    onPress={() => void run(action.kind)}
                    disabled={Boolean(isBusy)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={action.label}
                    accessibilityHint={action.hint}
                  >
                    <Text style={styles.actionBtnText}>
                      {isBusy
                        ? action.kind === 'midi'
                          ? MIDI_EXPORT_BUSY_LABEL
                          : action.kind === 'pdf'
                            ? VIDEO_SEND_PDF_BUSY_LABEL
                            : VIDEO_SEND_BUSY_LABEL
                        : action.label}
                    </Text>
                  </TouchableOpacity>
                  <Text style={styles.hint}>{action.hint}</Text>
                  {line ? <Text style={styles.line}>{line}</Text> : null}
                </View>
              );
            })
          )}
        </ScrollView>

        {/* ── vc79 (owner device pass vc78, step 9) ────────────────────────────
            THE VIDEO SHARE ACTION IS PINNED HERE, OUTSIDE THE SCROLL. The owner
            opened "Send your practice" and saw the clip UI with no share button:
            the video destination was rendered inside the scrolling body, BELOW
            the tall clip + label editor, so it opened off screen. This footer is
            a sibling BELOW the ScrollView, so the button is on screen the moment
            the sheet opens — at any screen height, whether or not the body
            scrolls — and it fires the SAME `video` destination of
            `videoSendActions` (`sendPracticeVideo`), which hands the .mp4 to the
            share sheet and NEVER a notation PDF. */}
        {videoAction ? (
          <View
            style={[styles.footer, { paddingBottom: 12 + bottomInset }]}
            testID="practice-video-share-footer"
          >
            <TouchableOpacity
              style={[styles.videoBtn, busy === 'video' && styles.actionBtnOff]}
              onPress={() => void run('video')}
              disabled={busy === 'video'}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={videoAction.label}
              accessibilityHint={videoAction.hint}
              testID="practice-video-share"
            >
              <Text style={styles.videoBtnText}>
                {busy === 'video' ? VIDEO_SEND_BUSY_LABEL : videoAction.label}
              </Text>
            </TouchableOpacity>
            <Text style={styles.hint}>{videoAction.hint}</Text>
            {lines.video ? <Text style={styles.line}>{lines.video}</Text> : null}
          </View>
        ) : null}
        </View>
      </View>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  /** vc80: the modal's root frame — paints the backdrop edge-to-edge behind the
   *  system bars and carries both device insets as padding. */
  frame: { flex: 1, backgroundColor: '#12122b' },
  container: { flex: 1, backgroundColor: '#12122b' },
  /** vc80: the fixed 56 dp top padding is gone — the frame owns `insets.top`. */
  header: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8 },
  backBtn: { minHeight: 44, justifyContent: 'center' },
  backText: { color: '#e94560', fontSize: 16, fontWeight: '600' },
  title: { color: '#ffffff', fontSize: 22, fontWeight: '800', marginTop: 2 },
  /** vc80: the scroll body yields to the pinned footer instead of pushing it. */
  page: { flex: 1, minHeight: 0 },
  body: { paddingHorizontal: 20, paddingBottom: 24 },
  pairLine: { color: '#cfe4ff', fontSize: 13, lineHeight: 19, marginTop: 10 },
  honest: { color: '#9aa0b5', fontSize: 12, lineHeight: 18, marginTop: 10 },
  actionBlock: { marginTop: 18 },
  actionBtn: {
    backgroundColor: '#1b2a4a',
    borderColor: '#4ecdc4',
    borderWidth: 1,
    borderRadius: 10,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionBtnOff: { opacity: 0.5 },
  actionBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  hint: { color: '#6f7590', fontSize: 12, lineHeight: 17, marginTop: 8 },
  line: { color: '#4ecdc4', fontSize: 12, lineHeight: 17, marginTop: 8 },
  /** vc79: the pinned footer that keeps the video share action on screen.
   *  vc80: its bottom clearance is the FRAME's `insets.bottom`, so the footer
   *  only carries a fixed 12 dp of breathing room — never a second inset. */
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: '#25324f',
    backgroundColor: '#12122b',
  },
  videoBtn: {
    backgroundColor: '#C2233C',
    borderRadius: 12,
    minHeight: 52,
    justifyContent: 'center',
    alignItems: 'center',
  },
  videoBtnText: { color: '#ffffff', fontSize: 16, fontWeight: '800' },
});
