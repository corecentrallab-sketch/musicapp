/**
 * TransposedScoreReaderScreen — THE FULL-SCORE READER (v39 Part 2, owner
 * direction 10-11, backlog 5e3dffd3; UX round 1 step 3, owner 10-18 item 1).
 *
 * THE OWNER'S ASK. "Transposing opens the full transposed score — THE ENTIRE
 * PIECE, start to finish, EVERY BAR — in its own full-screen scrollable reader
 * window, save the transposed copy to Library, share the transposed score." UX
 * round 1 item 1 adds the other half: the window must not be ONE-WAY. The key is
 * chosen here, with a − / + stepper, and a change that is not saved may not be
 * discarded by a BACK press without asking.
 *
 * WHY A REGISTERED STACK ROUTE. This is a full-screen tool opened from the
 * notation editor, exactly like PdfViewer, ScannedViewer and the Tuner: React
 * Navigation pops it itself, so the surface adds nothing to the back-exit contract
 * (services/backExitContract.ts — routes are its first class). The back-out guard
 * is therefore NOT a hardware-BACK handler (that would move this screen into the
 * in-place-flow class): it is React Navigation's own `beforeRemove` event plus a
 * modal-overlay-style confirm INSIDE this route, so the route keeps popping
 * itself and the contract keeps being true.
 *
 * EVERY BAR. The score is rendered by the SAME ABC viewer the editor uses, with
 * `wholeWork`, and the plate is as tall as the DOCUMENT (queue item 3,
 * `abcReaderPlateHeight` in services/scoreHeight.ts): the whole piece is laid out
 * inline — two bars a system on a phone, stacked down the plate — and THIS page's
 * scroller carries the finger to the last system. The plate used to be one
 * viewport tall whatever the score was, so a full score opened showing its first
 * system with 16 dp of scroll under it ("View full score" → two bars, owner device
 * pass step 3); the viewer is non-interactive for the same reason, so every
 * vertical drag lands on this scroller instead of a native WebView that has
 * nothing of its own to scroll.
 *
 * SAVE reuses `libraryStore.addAbcToLibrary` (the same call the editor saves
 * through) and the SHARED title builder, so the reader and the editor can never
 * write two different names for one transposed copy — and it writes the score the
 * user is LOOKING AT, in the key they CHOSE (services/readerKeyControl.ts,
 * `readerSavePlan`), never the params this window was opened with. SHARE hands the
 * `.abc` (or the ABC text) to the OS share sheet — see services/scoreShare.ts.
 * Recognition, transposing, reading, saving and sharing carry NO paywall code of
 * any kind.
 */
import { useThemedStyles } from '../services/themeStore';
import { colors, radius, spacing } from '../theme/tokens';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../types';
import { AbcScoreView } from '../components/AbcScoreView';
// THE COMPLETE HOSTED SCORE (owner brief 2026-12-13). When the piece we are
// showing carries a hosted score, this window serves THAT score in the app's one
// PDF reader — never the bundled melody standing in for it.
import { ScoreViewer } from '../components/ScoreViewer';
import { fullScorePlan } from '../services/fullScore';
import { excerptEdition } from '../services/scoreEdition';
// vc69 D: the reader's root IS the shared frame, so its sticky footer (and the
// "free through launch" line at the bottom of it) is laid out above the system
// navigation bar's band instead of under it.
import { ScreenFrame } from '../components/ScreenFrame';
import { READER_SCALE } from '../services/abcHtml';
import { SampleBadge } from '../components/SampleBadge';
import { ScoreLengthLine } from '../components/ScoreLengthLine';
import { addAbcToLibrary } from '../services/libraryStore';
import {
  transposedCopyTitle,
  transposedReaderSubtitle,
} from '../services/transposedScore';
import { SCORE_SHARE_FAILED_HINT } from '../services/scoreShare';
import { shareTransposedScore } from '../services/scoreShareDevice';
import {
  SCORE_PDF_BUSY_LINE,
  SCORE_PDF_CTA,
  SCORE_PDF_HINT,
  SCORE_PDF_HOSTED_HANDED_OVER,
  SCORE_PDF_UNAVAILABLE_MESSAGE,
  scoreExportPlan,
  scorePdfHandedOverMessage,
  scorePdfHint,
} from '../services/scorePdf';
import {
  SCORE_HEADLINE_COMPLETE,
  SCORE_HEADLINE_EXCERPT,
  WHOLE_WORK_NOTE_COMPLETE,
  WHOLE_WORK_NOTE_EXCERPT,
  scoreHeadline,
  wholeWorkNote,
} from '../services/scoreCompleteness';
import { shareScorePdf } from '../services/scorePdfDevice';
import {
  READER_KEY_CHIP_LABEL,
  READER_KEY_DECREASE_LABEL,
  READER_KEY_INCREASE_LABEL,
  READER_KEY_LIMIT_LINE,
  READER_KEEP_PROMPT_LEAVE,
  READER_KEEP_PROMPT_SAVE,
  READER_KEEP_PROMPT_TITLE,
  READER_UNSAVED_LINE,
  readerIsDirty,
  readerKeyChipLabel,
  readerKeyPlan,
  readerLeaveOutcome,
  readerSavePlan,
} from '../services/readerKeyControl';

type Props = NativeStackScreenProps<RootStackParamList, 'TransposedScoreReader'>;

/**
 * The screen's headline — the same words the stack header carries, FOR AN
 * EDITION VERIFIED COMPLETE. vc69 S8: a "Full score" header over three bars was
 * the app claiming something the file denies, so the header now comes from
 * `scoreHeadline(abc)` (services/scoreCompleteness.ts, owner rule 2026-12-11) and
 * this constant is only the complete-edition wording of it.
 */
export const READER_HEADLINE = SCORE_HEADLINE_COMPLETE;
/** The headline a score its own bar count calls an excerpt gets instead. */
export const READER_EXCERPT_HEADLINE = SCORE_HEADLINE_EXCERPT;
/**
 * What the reader promises, in the words the owner used — FOR A VERIFIED-COMPLETE
 * EDITION. The line the screen actually prints is `wholeWorkNote(abc)`: the same
 * words for a verified edition, an honest excerpt line or nothing otherwise.
 */
export const READER_WHOLE_WORK_NOTE = WHOLE_WORK_NOTE_COMPLETE;
/** The line an excerpt gets — it never calls itself the whole piece. */
export const READER_EXCERPT_NOTE = WHOLE_WORK_NOTE_EXCERPT;
/** The honest state of the money path: this surface is free through launch. */
export const READER_FREE_NOTE =
  'Reading, transposing, saving and sharing are free through launch.';
/** The save control. */
export const READER_SAVE_CTA = 'Save transposed copy to Library';
/** The save control while the write is in flight. */
export const READER_SAVING_LINE = 'Saving…';
/** The save control after the copy is in the Library. */
export const READER_SAVED_CTA = 'Saved to Library';
/** The share control. */
export const READER_SHARE_CTA = 'Share transposed score';
/** The share control while the sheet is opening. */
export const READER_SHARING_LINE = 'Opening the share sheet…';
/**
 * THE PRINT / PDF CONTROL (v44 slice C, owner 10-24 checklist 4.1: "If I want to
 * see the full score as transposed - or to print it out/share it out as pdf etc -
 * it is not there"). The label is the ask in the owner's own terms; the words are
 * shared with the builder (`services/scorePdf.ts`) so the button and the file can
 * never describe two different things.
 */
export const READER_PDF_CTA = SCORE_PDF_CTA;
/** What the control does, stated on the surface itself. */
export const READER_PDF_HINT = SCORE_PDF_HINT;
/** Read out when the reader opens, so the surface is not silent to a screen reader. */
export const READER_ACCESSIBILITY_HINT = 'Transposed score reader';

/** The one field the back-out guard needs from React Navigation's own event. */
type BeforeRemoveEvent = { preventDefault: () => void };

export const TransposedScoreReaderScreen: React.FC<Props> = ({ navigation, route }) => {
  const { styles, theme } = useThemedStyles(baseStyles);
  const { abc: openedAbc, title, keyLabel: openedKeyLabel, offset: openedOffset, isSample } =
    route.params;
  /**
   * THE HOSTED EDITION THIS PIECE CARRIES (owner brief 2026-12-13). Handed over
   * by the notation editor after it looks the piece up in the catalog
   * (services/hostedScore.ts). Absent for a bundled melody with no hosted score —
   * and then this window shows the melody, labelled for what it is.
   */
  const openedHostedUrl = route.params.hostedScoreUrl ?? null;
  const openedHostedPages = route.params.hostedPages ?? null;
  const openedHostedComplete = route.params.hostedComplete === true;
  /**
   * THE HOSTED EDITION'S IDENTITY (vc74 P0): `(pieceId, editionKind,
   * scoreRevision)`, handed over by the notation editor's catalog lookup. The
   * share URI and the file name are keyed by it — never by the title.
   */
  const openedHostedEdition = route.params.hostedEdition ?? null;
  /**
   * THE CATALOGUE ROW'S OWN TITLE FOR THE HOSTED EDITION (vc79). Handed over by
   * the notation editor's lookup; the hosted export travels under THIS name —
   * the piece page's own — never the bundled ABC's title.
   */
  const openedHostedTitle = route.params.hostedTitle ?? null;
  /**
   * THE HOSTED EDITION'S LICENCE AND SOURCE (vc74 CC-BY credit line), handed
   * over by the notation editor's catalog lookup. A CC BY edition prints its
   * credit line over the hosted score; absent/null prints nothing.
   */
  const openedHostedLicence = route.params.hostedLicence ?? null;
  const openedHostedEditionSource = route.params.hostedEditionSource ?? null;
  const openedComposer = route.params.composer ?? '';
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sharing, setSharing] = useState(false);
  /** True while the PDF is being built, proved and handed over (v44 slice C). */
  const [exportingPdf, setExportingPdf] = useState(false);
  /**
   * THE SCORE, THE KEY AND THE OFFSET THE USER IS LOOKING AT (UX round 1 step 3).
   * They start as the editor's params — the reader is still opened on the
   * transposed score the editor handed over — and the in-place key control moves
   * all three together. Nothing here is a copy of the params: every step is an
   * ABSOLUTE re-derivation from `abc` (services/readerKeyControl.ts), so stepping
   * is never cumulative and every step still carries every bar.
   */
  const [abc, setAbc] = useState(openedAbc);
  const [keyLabel, setKeyLabel] = useState(openedKeyLabel);
  const [offset, setOffset] = useState(openedOffset);
  /** The offset of the last copy SAVED from this window (null = nothing saved yet). */
  const [savedOffset, setSavedOffset] = useState<number | null>(null);
  /** The height of the score area this screen can show (measured, not guessed). */
  const [scoreAreaHeight, setScoreAreaHeight] = useState(0);
  /** The back-out confirm is a modal-overlay-style surface INSIDE this route. */
  const [keepPromptOpen, setKeepPromptOpen] = useState(false);
  /**
   * THE HOSTED SCORE'S MOUNT FLAG (back-exit contract, blank-white-page class).
   * The complete hosted score is an OVERLAY over this screen's always-mounted
   * body, never a stand-in for it: a Modal dismissed natively while the host has
   * returned it INSTEAD of a body leaves an empty screen — the blank white page
   * the owner reported in v22. Closing clears this flag first, then leaves.
   */
  const [hostedScoreOpen, setHostedScoreOpen] = useState(true);
  /** Set only when a leave has been decided, so the guard lets the pop through. */
  const allowLeaveRef = useRef(false);
  /** The chip's one pulse per change (a scale, so it stays on the native driver). */
  const chipPulse = useRef(new Animated.Value(1)).current;

  const copyTitle = transposedCopyTitle({ title, keyLabel, offset });
  const subtitle = transposedReaderSubtitle({ keyLabel, offset });
  const chipLabel = readerKeyChipLabel(keyLabel);
  const keyPlan = readerKeyPlan({ abc, keyLabel, offset, delta: 0 });
  /**
   * THE WORDS THAT DESCRIBE THIS SCORE, DERIVED FROM THE SCORE (vc69 S1/S8).
   * The header title and the line under the key control used to be fixed
   * strings, so a three-bar excerpt was captioned "Full score" and "The whole
   * piece, every bar" beside a badge that said the opposite. Both now come from
   * the verified-complete gate (services/scoreCompleteness.ts, owner rule
   * 2026-12-11) — never from a bar count.
   */
  const headline = scoreHeadline(abc);
  const scoreNote = wholeWorkNote(abc);
  /**
   * WHAT THIS WINDOW MAY PRESENT (owner brief 2026-12-13). ONE decision, from
   * services/fullScore.ts: a hosted score wins over the ABC every time, and an
   * ABC with no hosted score is an excerpt that says its own bar count out loud.
   */
  const scorePlan = fullScorePlan({
    sheetMusicUrl: openedHostedUrl,
    pageCount: openedHostedPages,
    isComplete: openedHostedComplete,
    abc,
    scope: isSample ? 'sample' : undefined,
    // THE HOSTED EDITION'S LICENCE AND SOURCE (vc74 CC-BY credit line): a CC BY
    // edition prints its attribution over the hosted score.
    licence: openedHostedLicence,
    editionSource: openedHostedEditionSource,
  });
  /**
   * THE HOSTED SCORE THIS WINDOW SERVES, if the piece carries one. It travels to
   * the overlay below; when it is null this screen shows the ABC melody it was
   * opened on, labelled for what it is.
   */
  const hostedScoreUrl =
    scorePlan.mode === 'hosted' && scorePlan.url ? scorePlan.url : null;
  /** What the PDF control really exports, for the score on screen. */
  const pdfHint = scorePdfHint(abc);
  /**
   * WHAT THE PDF CONTROL EXPORTS, AND WHAT IT MAY CALL ITSELF (VC73 P0,
   * contract 2026-12-15). ONE derivation (services/scorePdf.ts
   * `scoreExportPlan`): a verified-complete edition with a hosted URL exports the
   * hosted edition itself — never the ABC — and only that state may label the
   * action "Share full score PDF". Everything else exports the melody on screen
   * and says "Share excerpt PDF". `notice` is non-null only when a verified
   * edition's hosted file is missing, and it is printed rather than hidden.
   */
  const exportPlan = scoreExportPlan({ is_complete: openedHostedComplete }, hostedScoreUrl);
  const pdfCta = exportPlan.label || SCORE_PDF_CTA;
  /**
   * THE EDITION THIS WINDOW EXPORTS (vc74 P0). The hosted edition when that is
   * what the plan chose; the ABC excerpt — keyed by the ABC on screen, so a
   * re-keyed score is a new revision — otherwise. Never the title alone.
   */
  const pdfEdition =
    exportPlan.target === 'hosted' && openedHostedEdition
      ? openedHostedEdition
      : excerptEdition(openedHostedEdition?.pieceId ?? 'nopiece', abc);
  /** True while the reader holds a key change that is not in the Library. */
  const dirty = readerIsDirty({ offset, initialOffset: openedOffset, savedOffset });

  /**
   * THE STACK HEADER SAYS WHAT IS ON SCREEN. "Full score" is a claim about the
   * work, so it is set from the verified-complete gate and re-set when the
   * reader re-keys; anything unverified gets a neutral header (vc69 S8).
   */
  useEffect(() => {
    navigation.setOptions({ title: headline });
  }, [navigation, headline]);

  const pulseKeyChip = useCallback(() => {
    chipPulse.setValue(1);
    Animated.sequence([
      Animated.timing(chipPulse, { toValue: 1.14, duration: 110, useNativeDriver: true }),
      Animated.timing(chipPulse, { toValue: 1, duration: 150, useNativeDriver: true }),
    ]).start();
  }, [chipPulse]);

  /**
   * RE-KEY THE WHOLE SCORE IN PLACE (the owner's "unified single window"). The
   * step is a no-op at the ±11 bound and a no-op step is not a change at all, so a
   * spent stepper can never mark the window dirty — the chip pulses exactly when
   * the score really changed.
   */
  const applyKeyStep = useCallback(
    (delta: number) => {
      const plan = readerKeyPlan({ abc, keyLabel, offset, delta });
      if (!plan.changed) return;
      pulseKeyChip();
      setSaved(false);
      setAbc(plan.abc);
      setKeyLabel(plan.keyLabel);
      setOffset(plan.offset);
    },
    [abc, keyLabel, offset, pulseKeyChip],
  );

  const handleKeyDown = useCallback(() => applyKeyStep(-1), [applyKeyStep]);
  const handleKeyUp = useCallback(() => applyKeyStep(1), [applyKeyStep]);

  /**
   * SAVE THE TRANSPOSED COPY. The same library write the editor uses
   * (`addAbcToLibrary`), with the SAME title from the same builder — and the
   * outcome is said out loud either way (a save that fails silently is the
   * "dead button" class the team has shipped before). It writes the plan's ABC,
   * i.e. the score on screen in the key on the chip, and it records THAT offset as
   * the saved baseline, which is what lets the back-out guard stay quiet after a
   * save and speak up again after the next change.
   */
  const saveCopy = useCallback(async (): Promise<boolean> => {
    const plan = readerSavePlan({ abc, title, keyLabel, offset });
    setSaving(true);
    try {
      await addAbcToLibrary({ title: plan.title, abc: plan.abc });
      setSaved(true);
      setSavedOffset(plan.offset);
      return true;
    } catch (err) {
      Alert.alert(
        'Could not save this copy',
        err instanceof Error && err.message
          ? err.message
          : 'The transposed copy could not be saved.',
      );
      return false;
    } finally {
      setSaving(false);
    }
  }, [abc, keyLabel, offset, title]);

  const handleSave = useCallback(async () => {
    if (saving) return;
    const written = await saveCopy();
    if (written) {
      Alert.alert(
        'Saved to Library',
        `“${copyTitle}” is in your Library as a transposed copy. Open it there to view or transpose it again.`,
      );
    }
  }, [copyTitle, saveCopy, saving]);

  /**
   * SHARE THE TRANSPOSED SCORE. The `.abc` when the platform can share a file, the
   * ABC text otherwise; a refused share sheet says so instead of looking dead. The
   * sheet carries what is ON SCREEN — the key the user chose, not the one the
   * window was opened with.
   */
  const handleShare = useCallback(async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const outcome = await shareTransposedScore({ abc, title, keyLabel, offset });
      if (outcome.status === 'failed') {
        Alert.alert('Share', outcome.message ?? SCORE_SHARE_FAILED_HINT);
      }
    } finally {
      setSharing(false);
    }
  }, [abc, keyLabel, offset, sharing, title]);

  /**
   * PRINT / SHARE THE WHOLE SCORE AS A PDF (v44 slice C, owner 10-24 item 4.1).
   *
   * WHAT IT HANDS OVER. `abc` — the score THIS WINDOW IS SHOWING, in the key the
   * user stepped to with the stepper — plus the catalogue title, the composer and
   * the key label. It is the same variable the score on screen is rendered from,
   * so there is no second source of truth and no "opened key" vs "chosen key"
   * drift; and because the builder lays out every measure of the ABC it is given
   * (`services/scorePdf.ts`), the PDF carries the WHOLE score — the ~4 bars the
   * owner saw were a VIEWPORT (a WebView as tall as the phone), which a PDF
   * simply does not have.
   *
   * The file is built, parsed back, written, read back off disk and only then
   * handed to the system share sheet (where Android's own Print destination can
   * take it) — an outage says why instead of looking dead.
   */
  const handleExportPdf = useCallback(async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const outcome = await shareScorePdf({
        abc,
        score: { is_complete: openedHostedComplete },
        hostedUrl: hostedScoreUrl,
        title,
        // THE EDITION'S OWN NAME (vc79): the catalogue row's title, so the
        // reader's export matches the piece page's (same name, same edition).
        hostedTitle: openedHostedTitle,
        keyLabel,
        offset,
        edition: pdfEdition,
        pageCount: openedHostedPages,
      });
      if (outcome.status === 'shared') {
        Alert.alert(
          'PDF',
          outcome.target === 'hosted'
            ? SCORE_PDF_HOSTED_HANDED_OVER
            : scorePdfHandedOverMessage(outcome.bars, abc)
        );
      } else if (outcome.status === 'unavailable') {
        Alert.alert('PDF', SCORE_PDF_UNAVAILABLE_MESSAGE);
      } else if (outcome.message) {
        Alert.alert('PDF', outcome.message);
      }
    } finally {
      setExportingPdf(false);
    }
  }, [abc, exportingPdf, hostedScoreUrl, keyLabel, offset, openedHostedComplete, openedHostedPages, openedHostedTitle, pdfEdition, title]);

  /** Leave the reader, with the guard already told that this pop is intended. */
  const leaveReader = useCallback(() => {
    allowLeaveRef.current = true;
    navigation.goBack();
  }, [navigation]);

  /**
   * THE BACK-OUT GUARD (UX round 1 item 1.3: "edits are never lost"). React
   * Navigation raises `beforeRemove` for EVERY way out of this route — the header
   * back arrow, the Android BACK key and the iOS swipe — so one listener covers
   * them all without touching the hardware-BACK contract. The decision itself is
   * pure (`readerLeaveOutcome`): nothing unsaved → the route pops exactly as it
   * always did; unsaved and no prompt → the ONE prompt; unsaved with the prompt
   * already up → a second BACK closes the prompt and stays. Never a second prompt,
   * never a silent loss.
   */
  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event: BeforeRemoveEvent) => {
      if (allowLeaveRef.current) return;
      const outcome = readerLeaveOutcome({ dirty, promptOpen: keepPromptOpen });
      if (outcome === 'leave') return;
      event.preventDefault();
      // 'ask' opens the ONE prompt; 'close-prompt' closes it and stays put.
      setKeepPromptOpen(outcome === 'ask');
    });
    return unsubscribe;
  }, [dirty, keepPromptOpen, navigation]);

  /** The prompt's "Save to Library": write, then leave — with NO second prompt. */
  const handlePromptSave = useCallback(async () => {
    const written = await saveCopy();
    setKeepPromptOpen(false);
    if (written) leaveReader();
  }, [leaveReader, saveCopy]);

  /** The prompt's "Leave without saving": it says what it does to the work. */
  const handlePromptLeave = useCallback(() => {
    setKeepPromptOpen(false);
    leaveReader();
  }, [leaveReader]);

  /**
   * THE COMPLETE HOSTED SCORE, SERVED HERE (owner brief 2026-12-13).
   *
   * THE DEFECT. This window drew the app's 16-bar bundled MELODY for *Für Elise*
   * — a piece whose verified complete edition (4 pages, bars 1–101) we already
   * serve at `/api/sheets/<piece-id>.pdf`. Two bars a system of the wrong score,
   * under a header about the piece.
   *
   * THE FIX. When the piece carries a hosted score, this route serves THAT score
   * in the app's one PDF reader (the same `ScoreViewer` the piece page and the
   * Library use), so the owner's four pages open here too.
   *
   * AS AN OVERLAY, NEVER AS THE BODY (back-exit contract). `ScoreViewer` is a
   * full-screen `<Modal>`, and a modal a user can dismiss natively while the host
   * has RETURNED it instead of a body of its own leaves an empty screen — the
   * blank white page of v22. So the reader's own frame below stays mounted for
   * the whole life of this route and the viewer is drawn over it; closing clears
   * the flag that mounts it first, then leaves.
   */
  const handleCloseHostedScore = useCallback(() => {
    setHostedScoreOpen(false);
    leaveReader();
  }, [leaveReader]);

  return (
    <ScreenFrame style={styles.container}>
      {/* THE HOSTED SCORE, OVER THE BODY (see above). */}
      {hostedScoreUrl && hostedScoreOpen ? (
        <ScoreViewer
          url={hostedScoreUrl}
          title={title}
          composer={openedComposer}
          onClose={handleCloseHostedScore}
          // THE CC BY CREDIT (vc74 CC-BY attribution) travels onto the hosted
          // score itself; null for every non-CC-BY edition.
          credit={scorePlan.credit}
        />
      ) : null}
      {/* THE STICKY HEADER — it is a sibling of the scroller, so the key control
          and the honest lines can never scroll away from the score. */}
      <View style={styles.headerCard}>
        <Text style={styles.title} numberOfLines={2} accessibilityLabel={READER_ACCESSIBILITY_HINT}>
          {title}
        </Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
        {/* THE HONEST LENGTH LINE (v43 slice 2, item A2). The reader header now
            states the score's own length in the owner's words — "Bars 1–4 of 4"
            for a bundled sample, "16 bars" for a full melody — so a short piece
            can never again read as a renderer fault. Derived from the ABC
            (services/scoreLength.ts), never typed. */}
        <ScoreLengthLine abc={abc} style={styles.scoreLengthLine} />
        {/* WHAT THIS SCORE ACTUALLY IS (UX round 1 step 1, owner 10-18 item 5).
            Since v43 slice 2 the five headliners are full-length melodies and the
            three remaining samples still show a few bars, so the length line above
            (and this badge, from the score's own bar count) is what makes the
            difference legible. The reader may not reach the network
            (v39's no-network contract), so it passes no `libraryState` and the
            badge makes no claim about what the free library holds beyond this. */}
        <SampleBadge abc={abc} isSample={isSample} style={styles.sampleBadge} />
        {/* THE KEY CONTROL (UX round 1 item 1.2): the chip says which key the user
            is reading in, and the steppers re-key the WHOLE score in place. The
            chip pulses once per real change; a spent stepper is disabled and the
            reason is stated below, so neither control is ever a dead area. */}
        <View style={styles.keyRow}>
          <Animated.View
            style={[styles.keyChip, { transform: [{ scale: chipPulse }] }]}
            accessibilityRole="text"
            accessibilityLabel={`${READER_KEY_CHIP_LABEL}: ${chipLabel}`}
          >
            <Ionicons name="musical-notes-outline" size={14} color={theme.accent} />
            <Text style={styles.keyChipText}>{chipLabel}</Text>
          </Animated.View>
          <Pressable
            style={({ pressed }) => [
              styles.keyStep,
              keyPlan.atFloor && styles.keyStepSpent,
              pressed && styles.pressed,
            ]}
            onPress={handleKeyDown}
            disabled={keyPlan.atFloor}
            accessibilityRole="button"
            accessibilityLabel={READER_KEY_DECREASE_LABEL}
            accessibilityState={{ disabled: keyPlan.atFloor }}
            testID="reader-key-down"
          >
            <Ionicons
              name="remove"
              size={20}
              color={keyPlan.atFloor ? colors.text.secondary : theme.accent}
            />
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.keyStep,
              keyPlan.atCeiling && styles.keyStepSpent,
              pressed && styles.pressed,
            ]}
            onPress={handleKeyUp}
            disabled={keyPlan.atCeiling}
            accessibilityRole="button"
            accessibilityLabel={READER_KEY_INCREASE_LABEL}
            accessibilityState={{ disabled: keyPlan.atCeiling }}
            testID="reader-key-up"
          >
            <Ionicons
              name="add"
              size={20}
              color={keyPlan.atCeiling ? colors.text.secondary : theme.accent}
            />
          </Pressable>
        </View>
        {(keyPlan.atFloor || keyPlan.atCeiling) && (
          <Text style={styles.keyLimitNote}>{READER_KEY_LIMIT_LINE}</Text>
        )}
        {/* THE HONEST LINE ABOUT WHAT IS ON SCREEN (vc69 S1). Derived from the
            verified-complete gate: "The whole piece, every bar" only for a
            verified edition, "A short excerpt — not the whole piece" where the
            score's own scope says so, and nothing at all otherwise. */}
        {scoreNote ? <Text style={styles.wholeWorkNote}>{scoreNote}</Text> : null}
        {/* WHAT THIS SCORE IS, AND HOW LONG IT IS (owner brief 2026-12-13). A
            melody with no hosted score says so out loud — "Bundled melody
            excerpt — 16 bars. Not the whole piece." — with the bar count read
            from the score itself, so a fragment can never be mistaken for a
            broken full score again. */}
        {scorePlan.mode === 'excerpt' ? (
          <Text style={styles.wholeWorkNote}>{scorePlan.line}</Text>
        ) : null}
      </View>

      {/* THE SCORE ITSELF — the entire piece. `wholeWork` and the plate's own
          document height (queue item 3) are what make every bar reachable at any
          length (see services/scoreHeight.ts, `abcReaderPlateHeight`): the plate
          grows to the document and THIS scroller reaches its last system.
          `viewportHeight` is only the first frame's box, measured below. */}
      <ScrollView
        style={styles.scroller}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        onLayout={(layout) => setScoreAreaHeight(Math.round(layout.nativeEvent.layout.height))}
      >
        <AbcScoreView
          abc={abc}
          wholeWork
          viewportHeight={scoreAreaHeight}
          // D27: THE FULL-SCREEN READER DRAWS BIGGER AND PANS SIDEWAYS. This is
          // the one screen the owner could not read; the card it replaces passes
          // no `readerScale` and is unchanged.
          readerScale={READER_SCALE}
        />
      </ScrollView>

      {/* THE STICKY FOOTER — always visible while the score scrolls, because the
          action that can lose work must never hide (UX round 1 item 1). */}
      <View style={styles.footer}>
        {dirty && !saving && <Text style={styles.unsavedNote}>{READER_UNSAVED_LINE}</Text>}
        <Pressable
          style={({ pressed }) => [
            styles.primaryBtn,
            (saving || saved) && styles.primaryBtnBusy,
            pressed && styles.pressed,
          ]}
          onPress={handleSave}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel={READER_SAVE_CTA}
          accessibilityState={{ disabled: saving }}
        >
          {saving ? (
            <ActivityIndicator color={colors.bg.surface} size="small" />
          ) : (
            <Ionicons name={saved ? 'checkmark' : 'bookmark'} size={18} color={colors.bg.surface} />
          )}
          <Text style={styles.primaryBtnText}>
            {saving ? READER_SAVING_LINE : saved ? READER_SAVED_CTA : READER_SAVE_CTA}
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
          onPress={handleShare}
          disabled={sharing}
          accessibilityRole="button"
          accessibilityLabel={READER_SHARE_CTA}
          accessibilityState={{ disabled: sharing }}
        >
          <Ionicons name="share-outline" size={18} color={theme.accent} />
          <Text style={styles.secondaryBtnText}>
            {sharing ? READER_SHARING_LINE : READER_SHARE_CTA}
          </Text>
        </Pressable>

        {/* THE PRINT / SHARE-AS-PDF CONTROL (v44 slice C, owner 10-24 item 4.1).
            It sits with the other two actions, above the honest free note, and it
            exports the score ON SCREEN — every bar, in the key on the chip. */}
        <Pressable
          style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
          onPress={handleExportPdf}
          disabled={exportingPdf}
          accessibilityRole="button"
          accessibilityLabel={pdfCta}
          accessibilityState={{ disabled: exportingPdf }}
          testID="reader-print-pdf"
        >
          {exportingPdf ? (
            <ActivityIndicator color={theme.accent} size="small" />
          ) : (
            <Ionicons name="print-outline" size={18} color={theme.accent} />
          )}
          <Text style={styles.secondaryBtnText}>
            {exportingPdf ? SCORE_PDF_BUSY_LINE : pdfCta}
          </Text>
        </Pressable>
        {/* THE HINT IS DERIVED FROM THE SCORE (vc69 C1): the PDF holds every bar
            of the score on screen, which is "the whole score" only for an
            edition verified complete (owner rule 2026-12-11). */}
        <Text style={styles.pdfHint}>{pdfHint}</Text>
        {/* …and when a verified edition's hosted file is missing, the surface
            says so instead of quietly handing over a fragment (VC73 P0). */}
        {exportPlan.notice ? <Text style={styles.pdfHint}>{exportPlan.notice}</Text> : null}

        <Text style={styles.freeNote}>{READER_FREE_NOTE}</Text>
      </View>
      {/* THE BACK-OUT CONFIRM — a modal-overlay-STYLE surface, deliberately not an
          RN Modal element: this screen is a ROUTE and owns no modal element of its
          own (v39ReaderContract.readerIsARouteNotAModal), and the route's own
          `beforeRemove` event is what raises it. */}
      {keepPromptOpen && (
        <View style={styles.promptOverlay} accessibilityViewIsModal>
          <View style={styles.promptCard}>
            <Text style={styles.promptTitle}>{READER_KEEP_PROMPT_TITLE}</Text>
            <Text style={styles.promptBody}>
              {`“${copyTitle}” is not in your Library yet.`}
            </Text>
            <Pressable
              style={({ pressed }) => [styles.promptPrimary, pressed && styles.pressed]}
              onPress={handlePromptSave}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel={READER_KEEP_PROMPT_SAVE}
            >
              <Text style={styles.promptPrimaryText}>{READER_KEEP_PROMPT_SAVE}</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.promptSecondary, pressed && styles.pressed]}
              onPress={handlePromptLeave}
              accessibilityRole="button"
              accessibilityLabel={READER_KEEP_PROMPT_LEAVE}
            >
              <Text style={styles.promptSecondaryText}>{READER_KEEP_PROMPT_LEAVE}</Text>
            </Pressable>
          </View>
        </View>
      )}
    </ScreenFrame>
  );
};

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.canvas,
  },
  headerCard: {
    paddingHorizontal: spacing.s16,
    paddingTop: spacing.s12,
    paddingBottom: 10,
    gap: spacing.s4,
  },
  title: {
    color: colors.text.primary,
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    color: colors.text.secondary,
    fontSize: 13,
  },
  sampleBadge: {
    marginTop: spacing.s4,
  },
  /** The honest length line: directly under the subtitle it completes. */
  scoreLengthLine: {
    marginTop: spacing.s4,
  },
  keyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s8,
    marginTop: spacing.s8,
  },
  keyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.bg.surface,
    borderColor: colors.border.subtle,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.s12,
    paddingVertical: 6,
  },
  keyChipText: {
    color: colors.text.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  /** The key stepper is a control, so it is 44 pt and outlined in border.control. */
  keyStep: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    height: 44,
    borderRadius: radius.circle,
    backgroundColor: colors.bg.surface,
    borderColor: colors.border.control,
    borderWidth: 1,
  },
  keyStepSpent: {
    backgroundColor: colors.bg.surfaceTinted,
    borderColor: colors.border.subtle,
  },
  keyLimitNote: {
    color: colors.text.secondary,
    fontSize: 12,
    marginTop: 2,
  },
  wholeWorkNote: {
    color: colors.text.secondary,
    fontSize: 12,
    marginTop: spacing.s4,
  },
  scroller: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.s12,
    paddingBottom: spacing.s16,
  },
  footer: {
    paddingHorizontal: spacing.s16,
    paddingTop: 10,
    paddingBottom: 18,
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border.subtle,
    backgroundColor: colors.bg.canvas,
  },
  unsavedNote: {
    color: colors.text.primary,
    fontSize: 12,
    textAlign: 'center',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.s8,
    backgroundColor: colors.brand.anchor,
    borderRadius: radius.pill,
    paddingVertical: 14,
    minHeight: 44,
  },
  /** Busy: the pill dims as a WHOLE and keeps its brand fill and white label — a
   *  grey fill would leave a white label on a pale card. */
  primaryBtnBusy: {
    opacity: 0.6,
  },
  primaryBtnText: {
    color: colors.bg.surface,
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.s8,
    backgroundColor: colors.bg.surface,
    borderColor: colors.border.control,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 13,
    minHeight: 44,
  },
  secondaryBtnText: {
    color: colors.brand.anchor,
    fontSize: 15,
    fontWeight: '700',
  },
  freeNote: {
    color: colors.text.secondary,
    fontSize: 12,
    textAlign: 'center',
  },
  /** What the print / PDF control does — under the control, never in a tooltip. */
  pdfHint: {
    color: colors.text.secondary,
    fontSize: 12,
    textAlign: 'center',
  },
  promptOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.s24,
    backgroundColor: 'rgba(6, 8, 20, 0.72)',
  },
  promptCard: {
    alignSelf: 'stretch',
    gap: 10,
    backgroundColor: colors.bg.surface,
    borderColor: colors.border.subtle,
    borderWidth: 1,
    borderRadius: radius.modal,
    padding: 18,
  },
  promptTitle: {
    color: colors.text.primary,
    fontSize: 17,
    fontWeight: '800',
  },
  promptBody: {
    color: colors.text.secondary,
    fontSize: 13,
  },
  promptPrimary: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brand.anchor,
    borderRadius: radius.pill,
    paddingVertical: 13,
    minHeight: 44,
  },
  promptPrimaryText: {
    color: colors.bg.surface,
    fontSize: 15,
    fontWeight: '700',
  },
  promptSecondary: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.surfaceTinted,
    borderColor: colors.border.control,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: spacing.s12,
    minHeight: 44,
  },
  promptSecondaryText: {
    color: colors.brand.anchor,
    fontSize: 15,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.8,
  },
});
