/**
 * NotationEditorScreen — Notation Editor v1: transpose.
 *
 * Lets the user transpose a public-domain sheet-music score by a semitone /
 * key shift (ABC-based), see the transposed score re-render live in a WebView
 * (ABCjs), and save the transposed copy to their library as a distinct,
 * labeled ABC item.
 *
 * Copyright scope: transpose/save is offered ONLY for public-domain pieces.
 * The bundled score list is entirely public domain, and saved ABC copies
 * originate here (also PD). No copyrighted/modern music flows through this
 * editor. Full note-by-note editing is a later phase — this is transpose-only.
 */
import { useThemedStyles } from '../services/themeStore';
import { colors, radius, spacing } from '../theme/tokens';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { READER_SCALE } from '../services/abcHtml';
import { ExpandScoreButton } from '../components/ExpandScoreButton';
import { FullScreenScore, useFullScreenScoreBox } from '../components/FullScreenScore';
import { canExpandScore, scoreExpandSubtitle } from '../services/scoreExpand';
import { SampleBadge } from '../components/SampleBadge';
import { ScoreLengthLine } from '../components/ScoreLengthLine';
import {
  NOTATION_PICKER_TAG,
  choosePieceLabel,
} from '../services/notationPicker';
import {
  PUBLIC_DOMAIN_ABC_SCORES,
  type AbcScore,
} from '../data/abcScores';
import {
  addAbcToLibrary,
  getLibraryItem,
  readAbcText,
} from '../services/libraryStore';
import {
  REVERT_ORIGINAL_LABEL,
  clampSemitones,
  extractAbcKey,
  originalScorePlan,
  transposeAbc,
  transposeKeyLabel,
} from '../services/abcTranspose';
import { track } from '../services/analytics';
import {
  isSampleScore,
  transposedCopyTitle,
} from '../services/transposedScore';
import {
  SCORE_PDF_BUSY_LINE,
  SCORE_PDF_CTA,
  SCORE_PDF_EMPTY_MESSAGE,
  SCORE_PDF_HINT,
  SCORE_PDF_HOSTED_HANDED_OVER,
  SCORE_PDF_UNAVAILABLE_MESSAGE,
  scoreExportPlan,
  scorePdfHandedOverMessage,
  scorePdfHint,
} from '../services/scorePdf';
import { shareScorePdf } from '../services/scorePdfDevice';
// THE COMPLETE HOSTED SCORE (owner brief 2026-12-13). The editor holds a bundled
// melody and a title; `findHostedScore` asks the catalog which hosted edition the
// same piece carries, so this surface can serve the whole score instead of the
// 16-bar excerpt, and say which is which (services/fullScore.ts).
import { findHostedScore, hostedEditionRef } from '../services/hostedScore';
import type { HostedScoreRow } from '../services/hostedScore';
import { excerptEdition } from '../services/scoreEdition';
import { fullScorePlan } from '../services/fullScore';
import { searchPieces } from '../services/api';

type Props = NativeStackScreenProps<RootStackParamList, 'NotationEditor'>;

const MIN_OFFSET = -11;
const MAX_OFFSET = 11;
/**
 * THE SCORE'S BOX MAY NOT COLLAPSE (v36 fix 3) — a FLOOR, and since v42 the only
 * height rule this screen applies. See `scoreStaffBox` in the render body: the
 * viewer owns its own height now (the whole-work band), so this card no longer
 * grows a `minHeight` from a clamped measurement.
 */
const SCORE_STAFF_MIN_HEIGHT = 240;

/**
 * THE DOOR TO THE FULL-SCORE READER (v39 Part 2). One label, exported, so the
 * guard over the entry point asserts the same words the user sees.
 */
export const READER_OPEN_LABEL = 'View the score';

/**
 * THE PRINT / SHARE-AS-PDF CONTROL, HERE IN THE EDITOR (v45 slice 5; owner
 * 10-24 item 4.1 via the v44 on-device pass: "PDF only in the reader, not the
 * editor"). The WORDS are the builder's own (`services/scorePdf.ts`), the same
 * constants the reader footer renders, so the two surfaces cannot describe one
 * file two different ways and the copy is never re-typed here.
 */
export const EDITOR_PDF_CTA = SCORE_PDF_CTA;
/** What the control does, stated under it — the same honest sentence as the reader. */
export const EDITOR_PDF_HINT = SCORE_PDF_HINT;

/** Simple AbcScore wrapper used for a library-loaded (already-transposed) copy. */
function scoreFromAbc(abc: string, title: string): AbcScore {
  return {
    id: 'from-library',
    title,
    composer: 'Your library',
    keyLabel: extractAbcKey(abc) ?? 'C',
    isPublicDomain: true,
    // A saved copy is whatever the user saved; this bundle never claims more.
    scope: 'A saved copy from your library',
    abc,
  };
}

export const NotationEditorScreen: React.FC<Props> = ({ route, navigation }) => {
  const { styles, theme } = useThemedStyles(baseStyles);
  /**
   * THE FULL-SCREEN READING WINDOW (v43 slice 3, item E1). The card's staff is
   * readable but narrow; this opens the SAME transposed notation at full size.
   * The box it hands the renderer is the modal's own viewport, so a full-length
   * piece scrolls inside the window instead of clipping (services/scoreExpand).
   */
  const [scoreExpanded, setScoreExpanded] = useState(false);
  const expandBoxHeight = useFullScreenScoreBox();
  const [selected, setSelected] = useState<AbcScore | null>(null);
  /**
   * THE HOSTED EDITION FOR THE PIECE BEING EDITED (owner brief 2026-12-13).
   * Looked up once per selected piece; null means "this piece has no hosted
   * score we can find", which every surface below reads as the honest excerpt
   * state. A failed lookup never claims anything.
   */
  const [hosted, setHosted] = useState<HostedScoreRow | null>(null);
  /** Which piece the held edition belongs to, so a re-render keeps it. */
  const hostedPieceRef = useRef('');
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  /** True while the PDF is being built, proved and handed over (v45 slice 5). */
  const [exportingPdf, setExportingPdf] = useState(false);
  /**
   * THE ABC THIS EDITOR LOADED (v37 item 2, backlog a3a6da0c). Held — not
   * recomputed — because transposition is not invertible to look at: the user
   * may have stepped the offset several times, and only the loaded text can be
   * put back exactly. It is set at EVERY load point below: the library read, the
   * requested public-domain piece, and the bundled default.
   */
  const [sourceAbc, setSourceAbc] = useState('');
  const sourcePieceId = route.params?.sourcePieceId;
  const itemId = route.params?.itemId;

  // On mount: prefer a library ABC item if provided, else the requested PD piece.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (itemId) {
        setLoading(true);
        try {
          const item = await getLibraryItem(itemId);
          if (cancelled || !item || item.kind !== 'abc' || !item.fileUri) {
            throw new Error('not-found');
          }
          const abc = await readAbcText(item);
          if (cancelled) return;
          setSourceAbc(abc);
          setSelected(scoreFromAbc(abc, item.title));
          setOffset(0);
        } catch {
          if (!cancelled) {
            Alert.alert(
              'Could not open score',
              'This library item could not be loaded in the editor.',
              [{ text: 'OK', onPress: () => navigation.goBack() }]
            );
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
        return;
      }
      if (sourcePieceId) {
        const found = PUBLIC_DOMAIN_ABC_SCORES.find(
          (p) => p.id === sourcePieceId
        );
        if (!cancelled && found) {
          setSourceAbc(found.abc);
          setSelected(found);
          setOffset(0);
          return;
        }
      }
      // Nothing specific was requested: this is the picker open (the "Choose a
      // piece" row below), so it lands on the first bundled score. This is NOT
      // the old first-frame default — the state above starts EMPTY, so the staff
      // can never paint one piece while another one is on its way (v33 §F5).
      if (!cancelled) {
        const first = PUBLIC_DOMAIN_ABC_SCORES[0];
        if (first) {
          setSourceAbc(first.abc);
          setSelected(first);
          setOffset(0);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [itemId, sourcePieceId, navigation]);

  const transposedAbc = useMemo(
    () => (selected ? transposeAbc(selected.abc, offset) : ''),
    [selected, offset]
  );

  /**
   * ASK THE CATALOG WHICH HOSTED EDITION THIS PIECE CARRIES (owner brief
   * 2026-12-13). One lookup per selected piece; the answer is the catalog row's
   * own URL, page count and `is_complete`. A miss or a failed request leaves
   * `hosted` null and every surface below stays honest about the excerpt.
   */
  useEffect(() => {
    let cancelled = false;
    if (!selected) {
      setHosted(null);
      return () => { cancelled = true; };
    }
    // A DIFFERENT PIECE starts with no known edition; the same piece keeps the
    // verified-complete edition it already answered with (vc74 P0).
    const pieceKey = `${selected.id}|${selected.title}`;
    if (hostedPieceRef.current !== pieceKey) {
      hostedPieceRef.current = pieceKey;
      setHosted(null);
    }
    void findHostedScore({ title: selected.title, composer: selected.composer }, searchPieces).then((result) => {
      if (cancelled) return;
      // A MISS OR A NETWORK ERROR IS NOT AN ANSWER ABOUT THE PIECE: it never
      // downgrades a verified-complete edition we already hold to an excerpt.
      if (result.status === 'found') setHosted(result.row);
    });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  /**
   * WHAT THE CARD MAY PRESENT (owner brief 2026-12-13), from the one resolver:
   * the hosted edition when we have it, and the melody's own honest line always.
   */
  const hostedPlan = fullScorePlan({
    sheetMusicUrl: hosted?.url ?? null,
    pageCount: hosted?.pageCount ?? null,
    isComplete: hosted?.isComplete ?? null,
    // THE HOSTED EDITION'S LICENCE AND SOURCE (vc74 CC-BY credit line): a CC BY
    // edition prints its attribution beside the score; anything else prints none.
    licence: hosted?.licence ?? null,
    editionSource: hosted?.editionSource ?? null,
  });
  const excerptPlan = fullScorePlan({
    abc: transposedAbc,
    scope: selected?.scope ?? null,
  });

  const keyLabels = useMemo(() => {
    const source = selected
      ? extractAbcKey(selected.abc) ?? selected.keyLabel ?? 'C'
      : 'C';
    return transposeKeyLabel(source, offset);
  }, [selected, offset]);

  /**
   * THE HINT UNDER THE PDF CONTROL, DERIVED FROM THE SCORE ON THE STAFF (vc69
   * C1/S7). "The whole score — every bar" is a claim about the work, and this
   * card often holds a bundled excerpt; the words now come from the
   * verified-complete gate (services/scoreCompleteness.ts, owner rule
   * 2026-12-11) — never from a bar count.
   */
  const pdfHint = scorePdfHint(transposedAbc);
  /**
   * WHAT THE PDF CONTROL EXPORTS, AND WHAT IT MAY CALL ITSELF (VC73 P0,
   * contract 2026-12-15). ONE derivation (services/scorePdf.ts
   * `scoreExportPlan`): when the catalog row says this piece's hosted edition is
   * verified complete, the share sheet receives THAT file — never the melody on
   * the staff — and only then may the action say "Share full score PDF".
   * Everything else exports the ABC and says "Share excerpt PDF".
   */
  const exportPlan = scoreExportPlan(
    hosted ? { is_complete: hosted.isComplete === true } : { scope: selected?.scope ?? undefined },
    hosted?.url ?? null
  );
  const pdfCta = exportPlan.label || EDITOR_PDF_CTA;
  /**
   * THE EDITION THIS SURFACE EXPORTS (vc74 P0): `(pieceId, editionKind,
   * scoreRevision)`. The hosted edition when that is what the plan chose, the
   * ABC excerpt otherwise — never the title alone.
   */
  const pdfEdition =
    exportPlan.target === 'hosted' && hosted
      ? hostedEditionRef(hosted)
      : excerptEdition(hosted?.pieceId ?? selected?.id ?? 'nopiece', transposedAbc);

  const step = useCallback(
    (delta: number) => {
      setOffset((o) => clampSemitones(o + delta));
      // v47.2 pro_feature_use (transposition) — the reader's own transpose
      // control, one of the tools that stays FREE through launch (owner 10-08)
      // and whose usage decides whether a recurring plan is honest later.
      track('pro_feature_use', { feature: 'transposition', ok: true });
    },
    []
  );

  const resetOffset = useCallback(() => setOffset(0), []);

  /**
   * WHAT "REVERT TO ORIGINAL" WOULD DO, as data (v37 item 2, backlog a3a6da0c).
   */
  const revertPlan = useMemo(
    () => originalScorePlan(sourceAbc, selected?.abc ?? '', offset),
    [sourceAbc, selected, offset]
  );

  /**
   * PUT THE LOADED SCORE BACK (v37 item 2). One press: the offset returns to 0
   * AND the shown ABC is restored from the text this editor loaded — the two are
   * set together so the staff can never show a transposed body under an original
   * key (or the reverse). The measured height is cleared because it belonged to
   * the transposed render.
   */
  const handleRevertToOriginal = useCallback(() => {
    const plan = originalScorePlan(sourceAbc, selected?.abc ?? '', offset);
    setOffset(plan.offset);
    setSelected((current) => (current ? { ...current, abc: plan.abc } : current));
  }, [sourceAbc, selected, offset]);

  const pick = useCallback((p: AbcScore) => {
    setSourceAbc(p.abc);
    setSelected(p);
    setOffset(0);
  }, []);

  const offsetZero = offset === 0;
  const canSave = !offsetZero && selected?.isPublicDomain === true;
  /**
   * THE COPY'S TITLE COMES FROM THE SHARED BUILDER (v39 Part 2). The reader window
   * saves the SAME copy through the same function, so the two surfaces cannot name
   * one transposed score two different ways.
   */
  const copyTitle = selected
    ? transposedCopyTitle({ title: selected.title, keyLabel: keyLabels.to, offset })
    : '';
  /** The badge below reads the score itself — see components/SampleBadge. */

  /**
   * OPEN THE FULL-SCORE READER (v39 Part 2, owner direction 10-11). The reader is
   * a registered stack route and gets the CURRENT transposed ABC — the score the
   * user is looking at right now, whatever key they have stepped it into.
   */
  const handleOpenReader = useCallback(() => {
    if (!selected || transposedAbc.trim().length === 0) return;
    navigation.navigate('TransposedScoreReader', {
      abc: transposedAbc,
      title: selected.title,
      keyLabel: keyLabels.to,
      offset,
      isSample: isSampleScore(transposedAbc),
      // THE COMPLETE HOSTED SCORE TRAVELS WITH THE PIECE (owner brief 2026-12-13).
      // When the catalog carries a hosted edition for this piece, the full-screen
      // reader serves THAT score — not the melody excerpt standing in for it.
      hostedScoreUrl: hostedPlan.url,
      hostedPages: hosted?.pageCount ?? null,
      hostedComplete: hosted?.isComplete === true,
      hostedEdition: hosted ? hostedEditionRef(hosted) : null,
      // THE CATALOGUE ROW'S OWN TITLE (vc79): the reader exports the hosted
      // edition under the same name the piece page does.
      hostedTitle: hosted?.title ?? null,
      // THE HOSTED EDITION'S LICENCE AND SOURCE (vc74 CC-BY credit line): the
      // reader serves the hosted PDF, so the credit must travel with it.
      hostedLicence: hosted?.licence ?? null,
      hostedEditionSource: hosted?.editionSource ?? null,
      composer: selected.composer,
    });
  }, [hosted, hostedPlan.url, keyLabels, navigation, offset, selected, transposedAbc]);

  /**
   * PRINT / SHARE THE SCORE AS A PDF, FROM THE EDITOR (v45 slice 5; owner 10-24
   * item 4.1 via the v44 on-device pass: "PDF only in the reader, not the
   * editor").
   *
   * WHAT IT HANDS OVER, AND WHY THAT IS THE WHOLE SCORE. `transposedAbc` — the
   * SAME memo the staff above renders and the same text `handleOpenReader`
   * navigates to, so the editor has one source of truth and no "opened score" vs
   * "score on screen" drift. It is deliberately NOT the original/loaded ABC
   * (`sourceAbc`, `selected.abc`): the user has been stepping the key, and this
   * control must print the key they are reading — the PDF builder lays out every
   * measure of the ABC it is given (`services/scorePdf.ts`), so the file carries
   * every bar, not a plain export of the piece as it was opened. `keyLabel:
   * keyLabels.to` and `offset` travel with it so the page header and the file
   * name say the key the score is actually in.
   *
   * The busy state, the outcome branches and the sentences are the READER's
   * (services/scorePdf.ts + the same Alert titles), so the two surfaces behave
   * identically: building → proved → handed to the system share sheet, and an
   * outage says why instead of looking dead. Pure local export: no network, no
   * retailer, no URL of any kind, and nothing is paywalled.
   */
  const handleExportPdf = useCallback(async () => {
    if (exportingPdf) return;
    if (!selected) return;
    setExportingPdf(true);
    try {
      const outcome = await shareScorePdf({
        abc: transposedAbc,
        title: selected.title,
        // THE EDITION'S OWN NAME (vc79): the catalogue row's title, so this
        // surface exports the hosted edition under the piece page's name.
        hostedTitle: hosted?.title ?? null,
        keyLabel: keyLabels.to,
        offset,
        score: hosted ? { is_complete: hosted.isComplete === true } : { scope: selected.scope ?? undefined },
        hostedUrl: hosted?.url ?? null,
        edition: pdfEdition,
        pageCount: hosted?.pageCount ?? null,
      });
      if (outcome.status === 'shared') {
        Alert.alert(
          'PDF',
          outcome.target === 'hosted'
            ? SCORE_PDF_HOSTED_HANDED_OVER
            : scorePdfHandedOverMessage(outcome.bars, transposedAbc)
        );
      } else if (outcome.status === 'empty') {
        Alert.alert('PDF', SCORE_PDF_EMPTY_MESSAGE);
      } else if (outcome.status === 'unavailable') {
        Alert.alert('PDF', SCORE_PDF_UNAVAILABLE_MESSAGE);
      } else if (outcome.message) {
        Alert.alert('PDF', outcome.message);
      }
    } finally {
      setExportingPdf(false);
    }
  }, [exportingPdf, hosted, keyLabels, offset, pdfEdition, selected, transposedAbc]);

  const handleSave = useCallback(async () => {
    if (!selected) return;
    if (offsetZero || selected.isPublicDomain !== true) return;
    setSaving(true);
    try {
      const title = copyTitle;
      await addAbcToLibrary({ title, abc: transposedAbc });
      Alert.alert(
        'Saved to library',
        `"${title}" was added to your library as a transposed copy. Tap it in Library to view or transpose it again.`
      );
    } catch (e) {
      Alert.alert(
        'Could not save',
        e instanceof Error ? e.message : 'The transposed copy could not be saved.'
      );
    } finally {
      setSaving(false);
    }
  }, [offsetZero, selected, copyTitle, transposedAbc]);

  if (loading || !selected) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={theme.accent} />
        <Text style={styles.centeredText}>Loading score…</Text>
      </View>
    );
  }

  return (
    <>
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.screenSubtitle}>
        Transpose a public-domain score into a new key and save the copy to
        your library. Note-by-note editing arrives in a later version.
      </Text>

      {/* Piece picker (only when not opened from a saved library item).
          ALL EIGHT, VISIBLE AT ONCE (v43 slice 2, item D; owner 10-22: "only
          Für Elise and Ode to Joy"). The list always held eight pieces — the
          surface was a HORIZONTAL chip scroller with no scroll indicator and no
          count, so two fit on screen and nothing said the rest existed. It is now
          a wrapping 2-column grid (four short rows) under a label whose count is
          DERIVED from the list (`choosePieceLabel`, services/notationPicker.ts),
          so a ninth piece can never go unseen again. */}
      {!itemId && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>
            {choosePieceLabel(PUBLIC_DOMAIN_ABC_SCORES.length)}
          </Text>
          <View style={styles.pickerGrid} testID={NOTATION_PICKER_TAG}>
            {PUBLIC_DOMAIN_ABC_SCORES.map((p) => {
              const active = selected.id === p.id;
              return (
                <Pressable
                  key={p.id}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => pick(p)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${p.title}, ${p.composer}`}
                >
                  <Text style={[styles.chipTitle, active && styles.chipTextActive]}>
                    {p.title}
                  </Text>
                  <Text style={[styles.chipComposer, active && styles.chipTextActive]}>
                    {p.composer}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {/* Transpose control */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Transpose</Text>
        <View style={styles.transposeCard}>
          <Pressable
            style={[styles.stepBtn, offset <= MIN_OFFSET && styles.stepBtnDisabled]}
            onPress={() => step(-1)}
            disabled={offset <= MIN_OFFSET}
            accessibilityLabel="Transpose down one semitone"
          >
            <Ionicons name="remove" size={26} color={theme.accent} />
          </Pressable>

          <View style={styles.keyReadout}>
            <Text style={styles.keyFrom}>{keyLabels.from}</Text>
            <Ionicons name="arrow-forward" size={18} color={theme.subtext} />
            <Text style={styles.keyTo}>{keyLabels.to}</Text>
          </View>

          <Pressable
            style={[styles.stepBtn, offset >= MAX_OFFSET && styles.stepBtnDisabled]}
            onPress={() => step(1)}
            disabled={offset >= MAX_OFFSET}
            accessibilityLabel="Transpose up one semitone"
          >
            <Ionicons name="add" size={26} color={theme.accent} />
          </Pressable>
        </View>

        <View style={styles.offsetRow}>
          {offset === 0 ? (
            <Text style={styles.offsetText}>Original key — no change</Text>
          ) : (
            <Text style={styles.offsetText}>
              {offset > 0 ? '+' : ''}
              {offset} semitones · {keyLabels.from} → {keyLabels.to}
            </Text>
          )}
          {offset !== 0 && (
            <Pressable onPress={resetOffset}>
              <Text style={styles.resetText}>Reset</Text>
            </Pressable>
          )}
        </View>

        {/* REVERT TO THE LOADED SCORE (v37 item 2, backlog a3a6da0c) — ALWAYS
            VISIBLE, so the way back to the score the user opened is never hidden
            behind a state they may not be in: it resets the offset to 0 AND
            restores the ABC this editor loaded (see originalScorePlan). It is
            inert while nothing has changed, which is exactly when there is
            nothing to put back. */}
        <Pressable
          style={[styles.revertBtn, !revertPlan.canRevert && styles.revertBtnOff]}
          onPress={handleRevertToOriginal}
          disabled={!revertPlan.canRevert}
          accessibilityRole="button"
          accessibilityLabel={REVERT_ORIGINAL_LABEL}
        >
          <Ionicons name="refresh" size={16} color={theme.accent} />
          <Text style={styles.revertText}>{REVERT_ORIGINAL_LABEL}</Text>
        </Pressable>
      </View>

      {/* Live rendered score */}
      <View style={styles.scoreCard}>
        <View style={styles.scoreHeader}>
          <View style={styles.scoreHeaderRow}>
            <View style={styles.scoreHeaderText}>
              <Text style={styles.scoreTitle} numberOfLines={1}>
                {selected.title}
              </Text>
              <Text style={styles.scoreComposer} numberOfLines={1}>
                {selected.composer}
              </Text>
            </View>
            {/* THE FULL-SCREEN EXPANDER (v43 slice 3, item E1) — the QUICK LOOK.
                The "View full score" button below still carries save and share; this
                only makes the card's own staff readable at full size, in the same
                transposition (`transposedAbc`, the exact notation drawn here). */}
            {canExpandScore({ hasAbc: transposedAbc }) ? (
              <ExpandScoreButton
                onPress={() => setScoreExpanded(true)}
                testID="notation-editor-expand"
              />
            ) : null}
          </View>
        </View>
        {!itemId && selected.isPublicDomain && (
          <View style={styles.pdBadge}>
            <Ionicons name="leaf" size={12} color={theme.positive} />
            <Text style={styles.pdBadgeText}>Public domain</Text>
          </View>
        )}
        {/* WHAT THIS SCORE ACTUALLY IS (v39 Part 2; shared badge from UX round 1
            step 1, owner 10-18 item 5). Since v43 slice 2 five headliners carry
            their whole melody and three entries are still short samples, so the
            badge says which is which — from the score's own bar count. Saying so
            is the honest
            fix; the title is deliberately left alone because
            services/pieceAbc.ts fuzzy-matches pieces BY TITLE. The editor cannot
            check the catalog, so the badge makes no claim about the free library. */}
        <SampleBadge abc={selected?.abc} style={styles.sampleBadge} />
        {/* THE HONEST LENGTH LINE (v43 slice 2, item A2 — the diagnosis' own
            wording). "Bars 1–4 of 4" for a bundled sample, "16 bars" for a full
            melody: the number comes from the score itself
            (services/scoreLength.ts), so a short piece can never again look like
            a broken renderer, and a full piece never claims to be an excerpt. */}
        <ScoreLengthLine abc={transposedAbc} style={styles.scoreLengthLine} />
        {/* WHICH SCORE THIS IS (owner brief 2026-12-13). Two honest lines, never
            a claim the surface cannot back:
              • the hosted edition, when the catalog carries one for this piece —
                "Full score — The complete edition — 4 pages." only where the row
                is verified complete, "Hosted score" otherwise;
              • the melody on the staff, always named as the excerpt it is, with
                its own bar count.
            Before this, the editor showed a 16-bar melody with nothing at all
            saying what it was — the owner's "neither the full score nor any
            explanation". */}
        {hostedPlan.mode === 'hosted' ? (
          <Text style={styles.scoreLengthLine}>
            {hostedPlan.sentence} Open it with the button below.
          </Text>
        ) : null}
        {/* THE CC BY CREDIT (vc74 CC-BY attribution) beside the hosted score —
            non-null ONLY for a CC BY edition, nothing for any other licence. */}
        {hostedPlan.mode === 'hosted' && hostedPlan.credit ? (
          <Text style={styles.scoreLengthLine}>{hostedPlan.credit}</Text>
        ) : null}
        {excerptPlan.mode === 'excerpt' ? (
          <Text style={styles.scoreLengthLine}>{excerptPlan.line}</Text>
        ) : null}
        {/* THE STAFF NEEDS A REAL BOX (v36 fix 3 — "the sheet wouldn't open"), AND
            IT IS A FLOOR, NEVER A CEILING (v42 fix A — the owner's "only 4 bars
            again", v41 device pass 10-20).

            WHY A FLOOR. AbcScoreView's own container is `flex: 1` and its WebView
            is `flex: 1`; inside a card with NO height a `flex: 1` child lays out at
            ZERO, so this card used to open with a title, a composer line and no
            score. The box below gives the renderer a definite floor, and the
            viewer's own min-height (ABC_MIN_HEIGHT) makes a silent collapse
            structurally impossible.

            WHY NOT A CEILING. This card used to grow to a measured height that had
            already been run through the app's BOX ceiling
            (`abcScoreContainerHeight` → `clampScoreHeight` →
            ABC_SCORE_MAX_HEIGHT, 4000px). A MEASUREMENT IS NOT A BOX: pre-clamped
            at 4000, a work taller than the ceiling was laid out in a 4000px box
            while the viewer stayed non-interactive (it cannot scroll itself), so
            everything below the ceiling was unreachable — the same clip the reader
            was fixed for in UX round 1, still live on THIS surface because the
            editor kept its own capped rule.

            WHAT IT DOES NOW. The editor hands the viewer `wholeWork`, the SAME band
            contract the full-score reader uses (services/scoreHeight.ts): a score
            that fits is laid out in full and this page scrolls it; a score taller
            than the reader ceiling gets a window-height box the WebView scrolls
            ITSELF, so every bar stays reachable and nothing is clipped. The editor
            applies no height of its own, so it cannot pre-cap the score again.

            WHY NO `viewportHeight` HERE. In the self-scroll band the box must be the
            window the document scrolls inside. This card sits in an AUTO-HEIGHT
            page, so measuring the card would measure the very box the viewer is
            sizing — a feedback loop that lands back on the floor, i.e. back on the
            owner's four bars. The window height the viewer already defaults to is
            the stable number this surface needs. */}
        <View style={styles.scoreStaffBox}>
          <AbcScoreView abc={transposedAbc} wholeWork />
        </View>
        {/* VIEW THE FULL SCORE (v39 Part 2, owner direction 10-11, backlog
            5e3dffd3). The card above is a preview inside a scrolling editor page;
            this opens the SAME transposed ABC in its own full-screen reader window,
            where the whole piece can be read bar by bar, saved and shared. It is
            offered at every offset (0 included) because the reader shows the score
            the user is looking at — transposing is one of the ways to get there,
            not a requirement. */}
        <Pressable
          style={({ pressed }) => [styles.readerBtn, pressed && styles.readerBtnPressed]}
          onPress={handleOpenReader}
          accessibilityRole="button"
          accessibilityLabel={READER_OPEN_LABEL}
        >
          <Ionicons name="expand-outline" size={16} color={theme.accent} />
          <Text style={styles.readerBtnText}>{READER_OPEN_LABEL}</Text>
        </Pressable>

        {/* PRINT / SHARE AS PDF, WITHOUT LEAVING THE EDITOR (v45 slice 5). The
            reader footer has carried this since v44; the owner's on-device pass
            found the editor — where the transposing actually happens — had no
            such control. It sits directly under "View full score" because it is
            the same score, exported instead of opened, and it exports
            `transposedAbc`: the whole piece in the key on the chip above, not an
            excerpt and not the key the piece was opened in. No edition claim, no
            retailer, no link — a local file handed to the system share sheet. */}
        <Pressable
          style={({ pressed }) => [styles.pdfBtn, pressed && styles.pdfBtnPressed]}
          onPress={handleExportPdf}
          disabled={exportingPdf}
          accessibilityRole="button"
          accessibilityLabel={pdfCta}
          accessibilityState={{ disabled: exportingPdf }}
          testID="notation-editor-print-pdf"
        >
          {exportingPdf ? (
            <ActivityIndicator size="small" color={theme.accent} />
          ) : (
            <Ionicons name="print-outline" size={16} color={theme.accent} />
          )}
          <Text style={styles.pdfBtnText}>
            {exportingPdf ? SCORE_PDF_BUSY_LINE : pdfCta}
          </Text>
        </Pressable>
        <Text style={styles.pdfHint}>{pdfHint}</Text>
        {/* A verified edition whose hosted file is missing says so here, rather
            than handing over a melody fragment under a full-score claim. */}
        {exportPlan.notice ? <Text style={styles.pdfHint}>{exportPlan.notice}</Text> : null}
      </View>

      {/* Save transposed copy */}
      <Pressable
        style={[styles.saveBtn, (!canSave || saving) && styles.saveBtnDisabled]}
        onPress={handleSave}
        disabled={!canSave || saving}
      >
        <Ionicons name="bookmark" size={20} color={colors.bg.surface} />
        <Text style={styles.saveBtnText}>
          {offsetZero
            ? 'Save transposed copy (transpose first)'
            : saving
            ? 'Saving…'
            : `Save transposed copy · ${keyLabels.to}`}
        </Text>
      </Pressable>
      {!offsetZero && selected.isPublicDomain !== true && (
        <Text style={styles.copyrightNote}>
          Transpose is available for public-domain pieces only.
        </Text>
      )}
    </ScrollView>
    {/* THE FULL-SCREEN READING WINDOW (v43 slice 3, item E1). Presentation only:
        it draws the SAME `transposedAbc` the card above draws, handed the modal's
        own viewport box so a long work lands in the renderer's `self-scroll` band
        instead of being clipped at the card's width. The header's chip carries the
        transposition, so the user can see the key they are reading in. */}
    <FullScreenScore
      visible={!!selected && scoreExpanded}
      onClose={() => setScoreExpanded(false)}
      title={selected?.title ?? 'Score'}
      subtitle={scoreExpandSubtitle({ from: keyLabels.from, to: keyLabels.to })}
    >
      <ScrollView contentContainerStyle={styles.expandBody}>
        <AbcScoreView
          abc={transposedAbc}
          wholeWork
          viewportHeight={expandBoxHeight}
          // D27: the reader draws bigger and pans sideways; the card above it is
          // untouched (no `readerScale`), so it still fits its box.
          readerScale={READER_SCALE}
        />
      </ScrollView>
    </FullScreenScore>
    </>
  );
};

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.canvas,
  },
  content: {
    padding: spacing.s16,
    paddingBottom: spacing.s40,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.canvas,
    gap: spacing.s12,
  },
  centeredText: {
    color: colors.text.secondary,
    fontSize: 14,
  },
  screenSubtitle: {
    color: colors.text.secondary,
    fontSize: 14,
    lineHeight: 21,
    marginBottom: spacing.s16,
  },
  section: {
    marginBottom: 18,
  },
  sectionLabel: {
    color: colors.text.secondary,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 10,
  },
  pickerRow: {
    gap: 10,
    paddingRight: spacing.s8,
  },
  /**
   * THE WRAPPING GRID (v43 slice 2, item D). Two chips per row, `wrap` so the
   * rest fall onto the next lines instead of scrolling off-screen; each chip
   * takes just under half the width so eight pieces read as a 2 × 4 block.
   */
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  chip: {
    backgroundColor: colors.bg.surface,
    borderWidth: 1,
    borderColor: colors.border.control,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 10,
    width: '48%',
    flexGrow: 1,
  },
  chipActive: {
    borderColor: colors.accent.primary,
    backgroundColor: colors.bg.surfaceTinted,
  },
  chipTitle: {
    color: colors.text.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  chipComposer: {
    color: colors.text.secondary,
    fontSize: 11,
    marginTop: 2,
  },
  chipTextActive: {
    color: colors.text.primary,
  },
  transposeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.bg.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    paddingHorizontal: spacing.s16,
    paddingVertical: 14,
  },
  stepBtn: {
    width: 52,
    height: 52,
    borderRadius: radius.circle,
    backgroundColor: colors.bg.canvas,
    borderWidth: 1,
    borderColor: colors.accent.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnDisabled: {
    opacity: 0.35,
    borderColor: colors.border.subtle,
  },
  keyReadout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  keyFrom: {
    color: colors.text.secondary,
    fontSize: 15,
    fontWeight: '600',
  },
  keyTo: {
    color: colors.brand.anchor,
    fontSize: 17,
    fontWeight: '800',
  },
  offsetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.s12,
    marginTop: 10,
  },
  offsetText: {
    color: colors.text.secondary,
    fontSize: 13,
  },
  resetText: {
    color: colors.brand.anchor,
    fontSize: 13,
    fontWeight: '700',
  },
  /**
   * THE WAY BACK TO THE LOADED SCORE (v37 item 2, backlog a3a6da0c). Always
   * visible under the transpose card; dimmed (and inert) while nothing has
   * changed, so it never promises a change it cannot make.
   */
  revertBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'center',
    marginTop: spacing.s12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
  },
  revertBtnOff: {
    opacity: 0.45,
  },
  revertText: {
    color: colors.text.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  scoreCard: {
    backgroundColor: colors.bg.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    overflow: 'hidden',
    marginBottom: 18,
  },
  /**
   * THE SCORE'S OWN BOX (v36 fix 3). A WebView needs a definite height to draw in;
   * without one the renderer (whose container is `flex: 1`) laid out at zero height
   * and the score card opened EMPTY — the owner's "unable to open the sheet music
   * at all" on the saved transposed copy. Tall enough for a wrapped single-line
   * melody at phone width, and a min-height (not a fixed height) so a longer,
   * multi-system score can still grow.
   */
  scoreStaffBox: {
    // THE FLOOR, and the ONLY height this screen applies (v42 fix A): the viewer
    // owns its own height through the whole-work band, so this card can never
    // pre-cap a score again.
    minHeight: SCORE_STAFF_MIN_HEIGHT,
    marginTop: spacing.s8,
    marginHorizontal: spacing.s12,
    marginBottom: 14,
    borderRadius: radius.card,
    overflow: 'hidden',
  },
  scoreHeader: {
    paddingHorizontal: spacing.s16,
    paddingTop: 14,
    paddingBottom: spacing.s4,
  },
  scoreHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scoreHeaderText: { flex: 1, paddingRight: 10 },
  expandBody: { flexGrow: 1, padding: 8 },
  scoreTitle: {
    color: colors.text.primary,
    fontSize: 17,
    fontWeight: '700',
  },
  scoreComposer: {
    color: colors.text.secondary,
    fontSize: 13,
    marginTop: 2,
  },
  pdBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s4,
    alignSelf: 'flex-start',
    marginHorizontal: spacing.s16,
    marginTop: spacing.s8,
    backgroundColor: colors.bg.canvas,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.s8,
    paddingVertical: 3,
  },
  pdBadgeText: {
    color: colors.brand.anchor,
    fontSize: 11,
    fontWeight: '700',
  },
  sampleBadge: {
    marginTop: spacing.s8,
  },
  /** The honest length line sits right under the badge it complements. */
  scoreLengthLine: {
    marginTop: 6,
  },
  readerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.s8,
    marginTop: spacing.s12,
    borderColor: colors.border.subtle,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: spacing.s12,
  },
  readerBtnPressed: {
    opacity: 0.8,
  },
  readerBtnText: {
    color: colors.brand.anchor,
    fontSize: 14,
    fontWeight: '700',
  },
  /** The print / share-as-PDF control (v45 slice 5) — the reader's secondary shape. */
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.s8,
    marginTop: spacing.s8,
    backgroundColor: colors.bg.surface,
    borderColor: colors.border.subtle,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: spacing.s12,
  },
  pdfBtnPressed: {
    opacity: 0.8,
  },
  pdfBtnText: {
    color: colors.brand.anchor,
    fontSize: 14,
    fontWeight: '700',
  },
  /** What that control does — under the control, never in a tooltip. */
  pdfHint: {
    color: colors.text.secondary,
    fontSize: 12,
    textAlign: 'center',
    marginTop: spacing.s8,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.s8,
    backgroundColor: colors.brand.anchor,
    borderRadius: radius.pill,
    paddingVertical: 15,
  },
  saveBtnDisabled: {
    opacity: 0.45,
  },
  saveBtnText: {
    color: colors.bg.surface,
    fontSize: 16,
    fontWeight: '700',
  },
  copyrightNote: {
    color: colors.text.secondary,
    fontSize: 12,
    textAlign: 'center',
    marginTop: spacing.s8,
  },
});
