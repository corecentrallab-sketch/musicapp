/**
 * THE ARTEFACT GATE — render every score surface off-device, measure it, and
 * refuse to call the score surfaces honest until the picture agrees.
 *
 * WHY THIS EXISTS (vc69, `VC69-HANDOFF.md` ORDER OF WORK item 1, and WORKFLOW.md
 * § DEFINITION OF DONE). The vc68 device pass returned 9 fails, and EVERY ONE of
 * them had a green gate behind it: the gate read source text, and source text
 * cannot see a title clipped by a drawing wider than its plate, or a three-bar
 * excerpt captioned "The whole piece, every bar". This script is the missing
 * kind of check: it builds the REAL score documents (`services/abcHtml.ts`), puts
 * each one in the plate its own screen gives it, renders the whole surface in a
 * headless Chromium at a real phone size, and measures what came out.
 *
 * WHAT IT RENDERS — the four score surfaces the vc68 screenshots come from:
 *
 *   • `piece-detail`     the "Full score" surface a piece's score opens into
 *                        (`TransposedScoreReaderScreen`; owner shots 2, 4, 7, 8)
 *   • `editor`           the notation editor's staff card (`NotationEditorScreen`)
 *   • `full-screen-score` the editor's reading window (`FullScreenScore`)
 *   • `take`             a take's staff card (`TakeStaffCard`)
 *
 * Each surface is composed from the app's OWN words and its OWN document:
 * `generateAbcReaderHtml` / `generateAbcHtml` / `generateAbcWrappedHtml` with the
 * same arguments the screen passes, `scoreLengthLine`, `sampleBadgeLabel`,
 * `readerKeyChipLabel`, `transposedReaderSubtitle`, and the screen-level copy
 * constants read out of the screen source at run time (they live in files that
 * import react-native, so they are read as text — and the run FAILS if a
 * constant has been renamed, so a rename cannot quietly blind the gate).
 *
 * WHAT IT CHECKS (a failure is a red row and a non-zero exit):
 *
 *   W1  PLATE FIT      rendered content width ≤ plate width. This is S2/S3: the
 *                      drawing must fit the box the screen gives it.
 *   W2  TITLE VISIBLE  the score's own title is inside the visible window — S2's
 *                      clipped title ("y Birthday to You", "horus (Il Trovator").
 *   C1  HONEST COPY    a surface may print a whole-work claim ("whole piece",
 *                      "whole score", "every bar") only for a score its own bar
 *                      count does not call an excerpt. This is S1/S8: the badge
 *                      says "3-bar excerpt" while the caption says the whole
 *                      piece. Negated wording ("not the whole piece") is fine.
 *   H1  KEY CHIP       the chip must not print the mode twice — S4's "G major
 *                      major".
 *
 * THE TWO-EDGE VERTICAL PROOF (S3-VERTICAL-SCROLL-SPEC.md, owner 12-08). W1/W2
 * only ever measured ACROSS. The real screens put the score in a vertical
 * scroller (`TransposedScoreReaderScreen`'s ScrollView) with the action footer as
 * its SIBLING, and the viewer sizes itself to the document it was told to draw
 * (`AbcScoreView` `wholeWork` → services/scoreHeight.ts). So the gate models that
 * exactly: `#plateWrap` is the scroller (`overflow-y: auto`), the plate is as tall
 * as the score document, and the footer sits below it. Then it scrolls the
 * scroller for real and measures where the systems land:
 *
 *   V1  FIRST STAFF    at offset 0 the first system is wholly inside the window —
 *                      no bottom-edge cut of the music the owner opens onto.
 *   V2  LAST SYSTEM    at maximum scroll the LAST system is inside the window.
 *                      A fixed-height box or `overflow: hidden` over a taller
 *                      document leaves it permanently unreachable: this is S3.
 *   V3  MID-SCROLL     at least three intermediate offsets, and no blank band in
 *                      any of them: every hole between systems is no wider than
 *                      the widest gap the document itself draws, and the window's
 *                      own edges never sit in a hole with music beyond them.
 *   V4  NO REPEAT      the systems are ordered, do not overlap, and no system is
 *                      drawn (or sampled) twice.
 *   V5  FOOTER EDGE    at maximum scroll the plate's bottom edge IS the
 *                      scroller's bottom edge, the footer is clear of it, and the
 *                      plate is as tall as the document it carries — the music is
 *                      not cut off just above the controls.
 *
 * EVERY ROW AND EVERY CAPTURE BELOW IS **RENDERED, NOT DEVICE-VERIFIED**: it is
 * headless Chromium at a phone size, and it says nothing about the owner's phone
 * until his own pass. The report prints that sentence in full.
 *
 * RUN:  bun scripts/scoreSurfaceGate.ts [--out <dir>]
 * It is NOT part of `test:tier1` — it needs a browser, and the gate does not.
 * On the tree it was written against (master `502383f`) it MUST exit 1: W1, W2,
 * C1 and H1 are the vc68 defects, reproduced. When B+C and H land it must exit
 * 0, and only then does it belong in the chain.
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { spawn, type ChildProcess } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  generateAbcHtml,
  generateAbcReaderHtml,
  generateAbcWrappedHtml,
  readerLayout,
  READER_SCALE,
} from '../src/services/abcHtml';
import { countAbcBars, isSampleScore, transposedReaderSubtitle } from '../src/services/transposedScore';
import { sampleBadgeLabel } from '../src/services/sampleBadge';
import { scoreLengthLine } from '../src/services/scoreLength';
import { readerKeyChipLabel } from '../src/services/readerKeyControl';
import { SCORE_PDF_CTA, scorePdfHint } from '../src/services/scorePdf';
import { scoreHeadline, wholeWorkNote } from '../src/services/scoreCompleteness';
import { extractAbcKey, transposeKeyLabel } from '../src/services/abcTranspose';
import { scoreExpandSubtitle } from '../src/services/scoreExpand';
import { scoreWindowWrapScale } from '../src/services/scoreWindow';
import { PUBLIC_DOMAIN_ABC_SCORES } from '../src/data/abcScores';
import { staffKeySignature, takeToAbc } from '../src/services/takeStaff';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const CHROME = process.env.SCORE_GATE_CHROME || '/usr/local/bin/chromium';

const outArg = process.argv.indexOf('--out');
const OUT_DIR = outArg > 0 ? resolve(process.argv[outArg + 1]) : join(ROOT, '..', 'evidence', 'vc69-artefact-gate');
const SHOT_DIR = join(OUT_DIR, 'shots');
const WORK_DIR = join('/tmp', `score-surface-gate-${process.pid}`);

/** The phone every surface is rendered at (iPhone 15 / Pixel 8 class, 393 dp). */
const SCREEN_W = 393;
const SCREEN_H = 852;

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

// ─────────────────────────────────────────────────────────────────────────────
// The app's own words, read out of the files that own them.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A string constant exported from a screen/component module. Those files import
 * react-native, so they cannot be imported here; the words are read as text
 * instead. A missing constant THROWS — the gate must never render a surface with
 * a caption it invented, and a rename must not silently drop the check.
 */
function constantFromSource(file: string, name: string): string {
  const source = readFileSync(join(ROOT, file), 'utf8');
  const match = source.match(new RegExp(`export const ${name}\\s*(?::[^=]+)?=\\s*'((?:[^'\\\\]|\\\\.)*)'`));
  if (!match) {
    throw new Error(`${file} no longer exports ${name} — the gate cannot render this surface's real copy`);
  }
  return match[1].replace(/\\'/g, "'").replace(/\\n/g, '\n');
}

const COPY = {
  // The reader's three literal strings (the ones that are still literal).
  readerFreeNote: constantFromSource('src/screens/TransposedScoreReaderScreen.tsx', 'READER_FREE_NOTE'),
  readerSaveCta: constantFromSource('src/screens/TransposedScoreReaderScreen.tsx', 'READER_SAVE_CTA'),
  readerShareCta: constantFromSource('src/screens/TransposedScoreReaderScreen.tsx', 'READER_SHARE_CTA'),
  // ── THE COPY THAT CARRIES A CLAIM IS NO LONGER A CONSTANT (vc69 B/C) ────────
  // The headline, the "whole piece" line and the PDF hint are DERIVED from the
  // score's own bar count (services/scoreCompleteness.ts, services/scorePdf.ts),
  // so the gate renders them through the same functions the screens call. A
  // constant here would let the gate render words the app no longer prints.
  pdfHint: (abc: string) => scorePdfHint(abc),
  headline: (abc: string) => scoreHeadline(abc),
  wholeWorkNote: (abc: string) => wholeWorkNote(abc) ?? '',
};

// ─────────────────────────────────────────────────────────────────────────────
// The scores. Anvil Chorus is the owner's own acceptance case: 3 bars of the
// chorus, captioned as the whole piece, drawn 4 bars per system at scale 1.8.
// ─────────────────────────────────────────────────────────────────────────────

interface ScoreUnderTest {
  id: string;
  title: string;
  composer: string;
  keyLabel: string;
  abc: string;
}

function bundledScore(id: string): ScoreUnderTest {
  const found = PUBLIC_DOMAIN_ABC_SCORES.find((piece) => piece.id === id);
  if (!found) throw new Error(`bundled score ${id} is gone from src/data/abcScores.ts`);
  return {
    id: found.id,
    title: found.title,
    composer: found.composer,
    keyLabel: found.keyLabel,
    abc: found.abc,
  };
}

/** A real 60-second take: 240 eighth notes, eighth = 0.25 s, 4/4 → 30 bars. */
function sixtySecondTake(): ScoreUnderTest {
  const scale = [0, 2, 4, 5, 7, 9, 11, 12];
  const notes = Array.from({ length: 240 }, (_, index) => ({
    midi: 60 + scale[index % scale.length],
    startSec: index * 0.25,
    durationSec: 0.24,
  }));
  return {
    id: 'take-60s',
    title: 'Take',
    composer: '',
    keyLabel: 'C',
    abc: takeToAbc(notes, { signature: staffKeySignature(null), eighthSec: 0.25, title: 'Take' }),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// The surfaces — each one the real screen's own configuration.
// ─────────────────────────────────────────────────────────────────────────────

type ScoreDocument = 'reader' | 'card' | 'wrapped';

interface SurfaceSpec {
  id: 'piece-detail' | 'editor' | 'full-screen-score' | 'take';
  /** The file the surface lives in. */
  screen: string;
  /** The document this surface's `AbcScoreView` draws (AbcScoreView.tsx). */
  document: ScoreDocument;
  /** The plate the screen gives the score: screen width minus its own padding. */
  plateInset: number;
  /** The scores this surface can actually be handed (a take card never shows a piece). */
  scores: string[];
  /** Header lines, top to bottom, as the screen renders them. */
  header: (score: ScoreUnderTest) => Array<{ kind: 'headline' | 'title' | 'subtitle' | 'length' | 'badge' | 'key' | 'claim'; text: string }>;
  /** Footer lines/buttons, as the screen renders them. */
  footer: (score: ScoreUnderTest) => Array<{ kind: 'primary' | 'secondary' | 'hint' | 'note'; text: string }>;
  /** The copy on this surface that makes a claim about how complete the score is. */
  claims: (score: ScoreUnderTest) => string[];
  /** The key words this surface prints, through the same functions the screen uses. */
  chip: (score: ScoreUnderTest) => string;
}

const readerChip = (score: ScoreUnderTest) => readerKeyChipLabel(score.keyLabel);

/**
 * THE KEY LABELS THIS SCORE'S SURFACES REALLY PRINT.
 *
 * The editor builds its two labels with `transposeKeyLabel` (a DISPLAY name such
 * as "G major") and hands the reader `keyLabels.to` as its route param — so the
 * reader's chip is fed a name that already carries its mode. That is the exact
 * path vc68 S4 came down ("G major major"), and the gate walks it rather than
 * inventing a bare "G" the app never passes.
 */
function keyLabelsFor(score: ScoreUnderTest): { from: string; to: string } {
  const abcKey = extractAbcKey(score.abc) ?? score.keyLabel ?? 'C';
  return transposeKeyLabel(abcKey, 1);
}

const SURFACES: SurfaceSpec[] = [
  {
    // TransposedScoreReaderScreen — the owner's "Full score" page (shots 2,4,7,8).
    id: 'piece-detail',
    screen: 'src/screens/TransposedScoreReaderScreen.tsx',
    document: 'reader',
    plateInset: 12,
    scores: ['ode-anvil-chorus', 'fur-elise', 'take-60s'],
    header: (score) => [
      { kind: 'headline', text: COPY.headline(score.abc) },
      { kind: 'title', text: score.title },
      { kind: 'subtitle', text: transposedReaderSubtitle({ keyLabel: score.keyLabel, offset: 0 }) },
      { kind: 'length', text: scoreLengthLine(score.abc) ?? '' },
      { kind: 'badge', text: sampleBadgeLabel({ abc: score.abc, isSample: true }) ?? '' },
      { kind: 'key', text: readerKeyChipLabel(keyLabelsFor(score).to) },
      { kind: 'claim', text: COPY.wholeWorkNote(score.abc) },
    ],
    footer: (score) => [
      { kind: 'primary', text: COPY.readerSaveCta },
      { kind: 'secondary', text: COPY.readerShareCta },
      { kind: 'secondary', text: SCORE_PDF_CTA },
      { kind: 'hint', text: COPY.pdfHint(score.abc) },
      { kind: 'note', text: COPY.readerFreeNote },
    ],
    claims: (score) => [
      COPY.headline(score.abc),
      COPY.wholeWorkNote(score.abc),
      COPY.pdfHint(score.abc),
    ],
    // The reader is opened from the editor, which passes the DISPLAY label.
    chip: (score) => readerKeyChipLabel(keyLabelsFor(score).to),
  },
  {
    // NotationEditorScreen:546 — the staff card in the editor page.
    id: 'editor',
    screen: 'src/screens/NotationEditorScreen.tsx',
    document: 'card',
    plateInset: 12,
    scores: ['ode-anvil-chorus', 'fur-elise', 'take-60s'],
    header: (score) => [
      { kind: 'title', text: score.title },
      { kind: 'badge', text: sampleBadgeLabel({ abc: score.abc }) ?? '' },
      { kind: 'length', text: scoreLengthLine(score.abc) ?? '' },
      { kind: 'key', text: keyLabelsFor(score).to },
    ],
    footer: (score) => [
      { kind: 'primary', text: 'Save transposed copy (transpose first)' },
      { kind: 'hint', text: COPY.pdfHint(score.abc) },
    ],
    claims: (score) => [COPY.pdfHint(score.abc)],
    // The chip above the staff is the editor's own `keyLabels.to`.
    chip: (score) => keyLabelsFor(score).to,
  },
  {
    // FullScreenScore (opened from the editor) — AbcScoreView inside the window
    // draws the WRAPPED document (services/scoreWindow.ts scoreWindowDocument).
    id: 'full-screen-score',
    screen: 'src/components/FullScreenScore.tsx',
    document: 'wrapped',
    plateInset: 16,
    scores: ['ode-anvil-chorus', 'fur-elise', 'take-60s'],
    header: (score) => [
      // The window's own title is the score's title (NotationEditorScreen passes
      // it); the header chip is the transposition it was opened at.
      { kind: 'title', text: score.title },
      { kind: 'length', text: scoreLengthLine(score.abc) ?? '' },
    ],
    footer: () => [],
    claims: () => [],
    chip: (score) => {
      const labels = keyLabelsFor(score);
      return scoreExpandSubtitle({ from: labels.from, to: labels.to }) ?? '';
    },
  },
  {
    // TakeStaffCard — a take's two staves, wrapped, at the reader's scale.
    id: 'take',
    screen: 'src/components/TakeStaffCard.tsx',
    document: 'wrapped',
    plateInset: 16,
    // A take card only ever draws the user's own take.
    scores: ['take-60s'],
    header: (score) => [
      { kind: 'title', text: 'Take' },
      { kind: 'length', text: scoreLengthLine(score.abc) ?? '' },
    ],
    footer: () => [],
    claims: () => [],
    chip: (score) => readerChip(score),
  },
];

/** The real document for a surface, with the arguments its screen passes. */
function documentFor(spec: SurfaceSpec, score: ScoreUnderTest): string {
  if (spec.document === 'reader') return generateAbcReaderHtml(score.abc, undefined, undefined, undefined, READER_SCALE);
  if (spec.document === 'card') return generateAbcHtml(score.abc);
  return generateAbcWrappedHtml(score.abc, undefined, undefined, undefined, scoreWindowWrapScale(READER_SCALE));
}

// ─────────────────────────────────────────────────────────────────────────────
// The surface page: the screen's chrome around the plate, at phone size.
// Colours are the design system's (design-system-v1.md § light register).
// ─────────────────────────────────────────────────────────────────────────────

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function chromeHtml(
  spec: SurfaceSpec,
  score: ScoreUnderTest,
  scoreDocUrl: string,
  plateWidth: number,
  /**
   * HOW TALL THE SCORE DOCUMENT REALLY IS (measured in the first pass, at exactly
   * this plate width). The plate is given that height so the scroller below can
   * carry the whole score — this is `AbcScoreView wholeWork` sizing itself to the
   * height its document reported (services/scoreHeight.ts), not a fixed box.
   */
  docHeight: number,
): string {
  const header = spec.header(score)
    .filter((row) => row.text)
    .map((row) => {
      const text = escapeHtml(row.text);
      switch (row.kind) {
        case 'headline': return `<div class="headline">${text}</div>`;
        case 'title': return `<div class="title">${text}</div>`;
        case 'subtitle': return `<div class="subtitle">${text}</div>`;
        case 'length': return `<div class="length">${text}</div>`;
        case 'badge': return `<div class="badge"><span class="badge-icon">!</span><span>${text}</span></div>`;
        case 'key': return `<div class="keyrow"><div class="chip">♪ ${text}</div><div class="step">−</div><div class="step">+</div></div>`;
        case 'claim': return `<div class="claim">${text}</div>`;
        default: return '';
      }
    })
    .join('\n');

  const footer = spec.footer(score)
    .filter((row) => row.text)
    .map((row) => {
      const text = escapeHtml(row.text);
      switch (row.kind) {
        case 'primary': return `<div class="primary">${text}</div>`;
        case 'secondary': return `<div class="secondary">${text}</div>`;
        case 'hint': return `<div class="hint">${text}</div>`;
        case 'note': return `<div class="note">${text}</div>`;
        default: return '';
      }
    })
    .join('\n');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 100%; height: 100%; background: #F7F5F0; color: #1A1E29;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
  #app { display: flex; flex-direction: column; height: 100vh; overflow: hidden; }
  #header { padding: 12px 16px 10px; display: flex; flex-direction: column; gap: 4px; }
  .headline { font-size: 18px; font-weight: 800; color: #1A1E29; }
  .title { font-size: 18px; font-weight: 800; color: #1A1E29; }
  .subtitle { font-size: 13px; color: #4E576B; }
  .length { font-size: 13px; font-weight: 700; color: #4E576B; }
  .badge { display: flex; gap: 8px; align-items: flex-start; margin-top: 4px;
    background: #E4E9F5; border-radius: 16px; padding: 10px 14px;
    font-size: 13px; font-weight: 700; line-height: 1.35; color: #1A1E29; }
  .badge-icon { color: #E94560; font-weight: 800; }
  .keyrow { display: flex; gap: 8px; align-items: center; margin-top: 8px; }
  .chip { background: #FFFFFF; border: 1px solid #D9D4C7; border-radius: 9999px;
    padding: 6px 12px; font-size: 14px; font-weight: 700; color: #1A1E29; }
  .step { width: 44px; height: 44px; border: 1px solid #6F7A92; border-radius: 50%;
    background: #FFFFFF; display: flex; align-items: center; justify-content: center;
    font-size: 18px; color: #3A4E85; }
  .claim { font-size: 13px; color: #4E576B; margin-top: 4px; }
  /* THE SCROLLER, NOT A FIXED BOX (S3). The real screens put the score inside a
     vertical ScrollView with the footer as its SIBLING, so the plate's bottom
     edge must be the scroller's bottom edge — reachable by scrolling — and never
     a cut through the document. An overflow-hidden fixed box here is the vc68
     defect, and the V-rows below must go red for it. */
  #plateWrap { flex: 1; min-height: 0; padding: 0 ${spec.plateInset}px; overflow-y: auto; overflow-x: hidden; }
  #plate { display: block; width: ${plateWidth}px; height: ${docHeight}px; border: 0; border-radius: 12px; background: #FFFFFF; }
  #footer { padding: 10px 16px 14px; display: flex; flex-direction: column; gap: 8px;
    border-top: 1px solid #D9D4C7; background: #F7F5F0; }
  .primary { background: #3A4E85; color: #FFFFFF; border-radius: 9999px; padding: 14px;
    text-align: center; font-weight: 700; font-size: 15px; }
  .secondary { background: #FFFFFF; border: 1px solid #6F7A92; color: #3A4E85;
    border-radius: 9999px; padding: 12px; text-align: center; font-weight: 700; font-size: 15px; }
  .hint { font-size: 12px; line-height: 1.4; color: #4E576B; text-align: center; }
  .note { font-size: 12px; line-height: 1.4; color: #4E576B; text-align: center; }
</style>
</head>
<body>
  <div id="app">
    <div id="header">${header}</div>
    <div id="plateWrap"><iframe id="plate" src="${scoreDocUrl}"></iframe></div>
    <div id="footer">${footer}</div>
  </div>
  <script>${VERTICAL_PROBE}</script>
</body>
</html>`;
}

/**
 * THE DOCUMENT PROBE (pass 1) — how tall is the score document, and how wide is
 * its drawing, at exactly the width the plate will give it?
 *
 * It runs in a wrapper page whose `#doc` iframe is plate-width and only 100 px
 * tall, so the document's own `min-height: 100%` cannot inflate the answer: what
 * comes back is the height the MUSIC needs, which is what the viewer is sized to
 * in the app (`AbcScoreView wholeWork`, services/scoreHeight.ts). It also does
 * the across-the-page measurements W1/W2 need, at the same width, and it records
 * the y-band of every system so the vertical pass has a second opinion.
 */
const DOC_PROBE = `
(function () {
  function b64(value) { return btoa(unescape(encodeURIComponent(JSON.stringify(value)))); }
  function publish(value) { document.title = 'SGATEDOC64:' + b64(value); }
  function measure() {
    var frame = document.getElementById('doc');
    var doc = frame && frame.contentDocument;
    if (!doc) return null;
    var svg = doc.querySelector('#paper svg');
    if (!svg) return null;
    var root = doc.documentElement;
    var body = doc.body;
    var paper = doc.getElementById('paper');
    var plateWidth = frame.clientWidth;
    var drawing = svg.getBoundingClientRect();
    var contentWidth = Math.max(root.scrollWidth, body.scrollWidth, Math.round(drawing.width));
    var scrollTop = root.scrollTop || 0;
    // The visible window is the drawing's CENTRE: that is what the owner's vc68
    // screenshots show — a drawing wider than its box, its title cut on BOTH
    // sides ("y Birthday to You", "horus (Il Trovator").
    var visibleLeft = Math.max(0, Math.round((contentWidth - plateWidth) / 2));
    var docHeight = Math.max(root.scrollHeight, body.scrollHeight, paper ? paper.scrollHeight : 0);
    var bands = [];
    var groups = doc.querySelectorAll('#paper svg > g');
    for (var i = 0; i < groups.length; i++) {
      if (!groups[i].querySelector('.abcjs-staff')) continue;
      var rect = groups[i].getBoundingClientRect();
      bands.push({ top: Math.round(rect.top + scrollTop), bottom: Math.round(rect.bottom + scrollTop) });
    }
    bands.sort(function (a, b) { return a.top - b.top; });
    var texts = Array.prototype.slice.call(doc.querySelectorAll('#paper svg text'));
    var titleEl = texts.length ? texts[0] : null;
    var title = titleEl ? titleEl.getBoundingClientRect() : null;
    return {
      ok: true,
      plateWidth: plateWidth,
      contentWidth: contentWidth,
      overflowPx: contentWidth - plateWidth,
      drawingWidth: Math.round(drawing.width),
      drawingLeft: Math.round(drawing.left),
      visibleLeft: visibleLeft,
      visibleRight: visibleLeft + plateWidth,
      titleText: titleEl ? String(titleEl.textContent || '') : null,
      titleLeft: title ? Math.round(title.left) : null,
      titleRight: title ? Math.round(title.right) : null,
      titleClippedLeft: title ? title.left < visibleLeft : false,
      titleClippedRight: title ? title.right > visibleLeft + plateWidth : false,
      barsInScore: (doc.querySelectorAll('#paper svg [class*="abcjs-bar"]') || []).length,
      docHeight: Math.round(docHeight),
      bands: bands,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight
    };
  }
  function attempt(tries) {
    var frame = document.getElementById('doc');
    var doc = frame && frame.contentDocument;
    var result = null;
    try { result = doc ? measure() : null; } catch (error) { result = { ok: false, error: String(error) }; }
    if (result && result.ok) { publish(result); return; }
    if (tries <= 0) { publish(result || { ok: false, error: 'the score document never rendered' }); return; }
    setTimeout(function () { attempt(tries - 1); }, 100);
  }
  window.addEventListener('load', function () { setTimeout(function () { attempt(120); }, 150); });
})();
`;

/**
 * THE VERTICAL PROBE (pass 2) — scroll the REAL scroller and measure where the
 * systems land, from both edges.
 *
 * The plate is as tall as the document (pass 1 told the page how tall), so the
 * scroller carries the whole score and `wrap.scrollTop` is the one thing under
 * test: at 0 the first system must be wholly inside the window, at maximum the
 * last system must be, and in between no window may open on a hole in the music.
 * Every number here is a rendered measurement of the page that gets captured.
 */
const VERTICAL_PROBE = `
(function () {
  function b64(value) { return btoa(unescape(encodeURIComponent(JSON.stringify(value)))); }
  function publish(value) { document.title = 'SGATE64:' + b64(value); }
  function measure() {
    var frame = document.getElementById('plate');
    var wrap = document.getElementById('plateWrap');
    var footer = document.getElementById('footer');
    var doc = frame && frame.contentDocument;
    if (!doc) return null;
    var svg = doc.querySelector('#paper svg');
    if (!svg) return null;
    var root = doc.documentElement;
    var body = doc.body;
    var paper = doc.getElementById('paper');
    var docScroll = root.scrollTop || 0;
    var bands = [];
    var groups = doc.querySelectorAll('#paper svg > g');
    for (var i = 0; i < groups.length; i++) {
      if (!groups[i].querySelector('.abcjs-staff')) continue;
      var rect = groups[i].getBoundingClientRect();
      bands.push({ top: Math.round(rect.top + docScroll), bottom: Math.round(rect.bottom + docScroll) });
    }
    bands.sort(function (a, b) { return a.top - b.top; });
    var docHeight = Math.round(Math.max(root.scrollHeight, body.scrollHeight, paper ? paper.scrollHeight : 0));
    var wrapRect = wrap.getBoundingClientRect();
    var innerTop = wrapRect.top + wrap.clientTop;
    var innerHeight = wrap.clientHeight;
    var maxScroll = Math.max(0, wrap.scrollHeight - wrap.clientHeight);
    // The widest hole the document draws BETWEEN two of its own systems: a blank
    // band is a hole wider than anything the engraver itself leaves.
    var naturalGap = 0;
    for (var k = 1; k < bands.length; k++) {
      var gap = bands[k].top - bands[k - 1].bottom;
      if (gap > naturalGap) naturalGap = gap;
    }
    var wanted = [0];
    if (maxScroll > 24) {
      wanted = [
        0,
        Math.round(maxScroll * 0.25),
        Math.round(maxScroll * 0.5),
        Math.round(maxScroll * 0.75),
        maxScroll
      ];
    } else if (maxScroll > 0) {
      wanted = [0, maxScroll];
    }
    var offsets = [];
    for (var w = 0; w < wanted.length; w++) {
      if (w > 0 && wanted[w] === wanted[w - 1]) continue;
      wrap.scrollTop = wanted[w];
      var applied = Math.round(wrap.scrollTop);
      var plateRect = frame.getBoundingClientRect();
      // Document coordinates of the scroller's visible window. The plate starts
      // at the top of the scroller's content, so this is also the scroll offset.
      var windowTop = Math.round(innerTop - plateRect.top);
      var windowBottom = windowTop + innerHeight;
      var visible = [];
      var holes = [];
      for (var b = 0; b < bands.length; b++) {
        var top = Math.max(bands[b].top, windowTop);
        var bottom = Math.min(bands[b].bottom, windowBottom);
        if (bottom > top) visible.push({ index: b, top: top, bottom: bottom });
      }
      for (var v = 1; v < visible.length; v++) {
        var hole = visible[v].top - visible[v - 1].bottom;
        if (hole > 0) holes.push({ after: visible[v - 1].index, px: hole });
      }
      offsets.push({
        requested: wanted[w],
        applied: applied,
        windowTop: windowTop,
        windowBottom: windowBottom,
        visible: visible.map(function (entry) { return entry.index; }),
        firstVisibleTop: visible.length ? visible[0].top : null,
        lastVisibleBottom: visible.length ? visible[visible.length - 1].bottom : null,
        holes: holes
      });
    }
    wrap.scrollTop = maxScroll;
    var maxPlate = frame.getBoundingClientRect();
    var footerRect = footer.getBoundingClientRect();
    return {
      ok: true,
      plateWidth: frame.clientWidth,
      plateHeight: Math.round(maxPlate.height),
      docHeight: docHeight,
      scrollerHeight: innerHeight,
      scrollerTop: Math.round(innerTop),
      scrollerBottom: Math.round(innerTop + innerHeight),
      scrollHeight: Math.round(wrap.scrollHeight),
      // Can the USER scroll this, or only a script? overflow:hidden still lets
      // scrollTop move, so the reachability numbers alone cannot tell the two
      // apart — and the owner's thumb is what the scroller is for.
      overflowY: window.getComputedStyle(wrap).overflowY,
      maxScroll: maxScroll,
      plateTop: Math.round(maxPlate.top),
      plateBottom: Math.round(maxPlate.bottom),
      footerTop: Math.round(footerRect.top),
      footerBottom: Math.round(footerRect.bottom),
      naturalGap: naturalGap,
      bands: bands,
      offsets: offsets,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight
    };
  }
  function attempt(tries) {
    var result = null;
    try { result = measure(); } catch (error) { result = { ok: false, error: String(error) }; }
    if (result && result.ok) { publish(result); return; }
    if (tries <= 0) { publish(result || { ok: false, error: 'the score document never rendered' }); return; }
    setTimeout(function () { attempt(tries - 1); }, 100);
  }
  window.addEventListener('load', function () { setTimeout(function () { attempt(120); }, 150); });
})();
`;

/** The pass-1 wrapper: the real score document, at plate width, measured only. */
function docProbeHtml(scoreDocUrl: string, plateWidth: number): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 100%; background: #FFFFFF; }
  /* 100 px tall on purpose: the document's own min-height: 100% must not be able
     to inflate the height it reports. */
  #doc { display: block; width: ${plateWidth}px; height: 100px; border: 0; }
</style>
</head>
<body>
  <iframe id="doc" src="${scoreDocUrl}"></iframe>
  <script>${DOC_PROBE}</script>
</body>
</html>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// CHROMIUM, DRIVEN OVER CDP (the same plumbing as scripts/d27NoteheadHarness.ts:
// `Emulation.setDeviceMetricsOverride` is the only way to get a 393 CSS px
// viewport — headless `--window-size` cannot go below 500).
// ─────────────────────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────

type Waiter = { resolve: (value: any) => void; reject: (error: unknown) => void };

class Cdp {
  private ws: WebSocket;
  private nextId = 1;
  private waiting = new Map<number, Waiter>();
  private events = new Map<string, Array<(params: any) => void>>();

  constructor(url: string) {
    this.ws = new WebSocket(url);
  }

  async open(): Promise<void> {
    await new Promise<void>((done, fail) => {
      this.ws.onopen = () => done();
      this.ws.onerror = (event) => fail(event);
    });
    this.ws.onmessage = (event: MessageEvent) => {
      const message = JSON.parse(String(event.data));
      if (typeof message.id === 'number') {
        const waiter = this.waiting.get(message.id);
        if (!waiter) return;
        this.waiting.delete(message.id);
        if (message.error) waiter.reject(new Error(message.error.message));
        else waiter.resolve(message.result);
        return;
      }
      for (const listener of this.events.get(message.method) || []) listener(message.params);
    };
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<any> {
    const id = this.nextId++;
    return new Promise((done, fail) => {
      this.waiting.set(id, { resolve: done, reject: fail });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  once(event: string): Promise<any> {
    return new Promise((done) => {
      const listener = (params: any) => {
        const list = this.events.get(event) || [];
        this.events.set(event, list.filter((entry) => entry !== listener));
        done(params);
      };
      this.events.set(event, [...(this.events.get(event) || []), listener]);
    });
  }

  close(): void {
    try { this.ws.close(); } catch { /* already gone */ }
  }
}

let browser: ChildProcess | null = null;
let profileDir = '';

async function startBrowser(): Promise<number> {
  const port = 9200 + (process.pid % 400);
  profileDir = `/tmp/sgate-chrome-${process.pid}`;
  browser = spawn(
    CHROME,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--mute-audio',
      // The surface page is a file:// document whose plate is a file:// iframe;
      // without this Chromium treats the frame as another origin and the probe
      // cannot read the drawing it is supposed to measure.
      '--allow-file-access-from-files',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profileDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  for (let attempt = 0; attempt < 200; attempt++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) return port;
    } catch { /* not up yet */ }
    await sleep(100);
  }
  throw new Error('chromium did not open its debugging port');
}

function stopBrowser(): void {
  if (browser) browser.kill('SIGKILL');
  browser = null;
  if (profileDir) rmSync(profileDir, { recursive: true, force: true });
}

/** One open Chromium tab, at a given CSS viewport, on a given file:// page. */
async function openPage(port: number, url: string, width: number, height: number): Promise<{
  cdp: Cdp;
  close: () => Promise<void>;
}> {
  const created = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const cdp = new Cdp(created.webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: true,
    screenWidth: width,
    screenHeight: height,
    positionX: 0,
    positionY: 0,
  });
  const loaded = cdp.once('Page.loadEventFired');
  await cdp.send('Page.navigate', { url });
  await Promise.race([loaded, sleep(15000)]);
  return {
    cdp,
    close: async () => {
      cdp.close();
      try { await fetch(`http://127.0.0.1:${port}/json/close/${created.id}`); } catch { /* tab dies with the browser */ }
    },
  };
}

/** The measurement a page publishes on its own `document.title`, base64. */
async function readPublished(cdp: Cdp, prefix: string): Promise<Record<string, any> | null> {
  for (let attempt = 0; attempt < 200; attempt++) {
    const title = await cdp.send('Runtime.evaluate', { expression: 'document.title', returnByValue: true });
    const value = String(title?.result?.value ?? '');
    if (value.startsWith(prefix)) {
      return JSON.parse(Buffer.from(value.slice(prefix.length), 'base64').toString('utf8'));
    }
    await sleep(100);
  }
  return null;
}

/**
 * PASS 1 — the real score document, rendered at exactly the width its plate will
 * give it, measured for the across-the-page checks and for the height the viewer
 * must be sized to.
 */
async function renderDocument(
  port: number,
  wrapperFile: string,
  plateWidth: number,
): Promise<Record<string, any>> {
  const page = await openPage(port, `file://${wrapperFile}`, plateWidth, SCREEN_H);
  try {
    const measured = await readPublished(page.cdp, 'SGATEDOC64:');
    if (!measured) return { ok: false, error: 'the score document never rendered' };
    if (measured.viewportWidth !== plateWidth) {
      return {
        ...measured,
        ok: false,
        error: `emulation did not take: asked for ${plateWidth} CSS px, page laid out at ${measured.viewportWidth}`,
      };
    }
    if (!(measured.docHeight > 0)) {
      return { ...measured, ok: false, error: 'the score document reported no height' };
    }
    return measured;
  } finally {
    await page.close();
  }
}

/**
 * PASS 2 — the surface itself, scrolled for real: offset 0, three intermediate
 * offsets and maximum scroll, each one captured. The captures ARE the evidence;
 * the probe's numbers are what the rows are built from, measured on the very page
 * that gets photographed.
 */
async function renderSurface(
  port: number,
  pageFile: string,
  shotPrefix: string,
  visibleLeft: number,
): Promise<Record<string, any>> {
  const page = await openPage(port, `file://${pageFile}`, SCREEN_W, SCREEN_H);
  const shots: Array<{ offset: number; file: string }> = [];
  try {
    const measured = await readPublished(page.cdp, 'SGATE64:');
    if (!measured) return { ok: false, error: 'the page never published a measurement', shots };
    if (measured.viewportWidth !== SCREEN_W) {
      return {
        ...measured,
        ok: false,
        error: `emulation did not take: asked for ${SCREEN_W} CSS px, page laid out at ${measured.viewportWidth}`,
        shots,
      };
    }
    if (!measured.ok) return { ...measured, shots };

    const offsets: Array<{ requested: number }> = Array.isArray(measured.offsets) ? measured.offsets : [];
    for (let index = 0; index < offsets.length; index++) {
      // Pan the drawing to the centre window the across-the-page checks describe,
      // then scroll the surface's own scroller to this offset and capture it.
      await page.cdp.send('Runtime.evaluate', {
        expression: `(function(){var f=document.getElementById('plate');f.contentWindow.scrollTo(${visibleLeft},0);document.getElementById('plateWrap').scrollTop=${offsets[index].requested};return document.getElementById('plateWrap').scrollTop;})()`,
        returnByValue: true,
      });
      await sleep(250);
      const shot = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
      const file = `${shotPrefix}__scroll${index}.png`;
      if (shot?.data) writeFileSync(file, Buffer.from(shot.data, 'base64'));
      shots.push({ offset: offsets[index].requested, file });
    }
    return { ...measured, shots };
  } finally {
    await page.close();
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// THE CHECKS
// ─────────────────────────────────────────────────────────────────────────────

/** Whole-work claims, and the negated wording that is honest and allowed. */
const WHOLE_WORK_CLAIM = /(whole piece|whole score|full score|every bar)/gi;

function wholeWorkClaims(text: string): string[] {
  const found: string[] = [];
  let match: RegExpExecArray | null;
  WHOLE_WORK_CLAIM.lastIndex = 0;
  while ((match = WHOLE_WORK_CLAIM.exec(text)) !== null) {
    const before = text.slice(0, match.index).trimEnd().toLowerCase();
    // "a short excerpt, not the whole piece" is a DENIAL, not a claim.
    if (/(^|\s)not(\s+the)?$/.test(before)) continue;
    found.push(match[0]);
  }
  return found;
}

interface Row {
  surface: string;
  check:
    | 'W1-plate-fit'
    | 'W2-title-visible'
    | 'C1-honest-copy'
    | 'H1-key-chip'
    | 'V1-first-staff'
    | 'V2-last-system'
    | 'V3-mid-scroll'
    | 'V4-no-repeat'
    | 'V5-footer-edge';
  pass: boolean;
  detail: string;
}

function checkChip(label: string): Row['pass'] {
  // "G major major", "A minor major": the MODE WORD must not be printed twice in
  // a row. Two different keys in one chip ("Transposed · G major → Ab major") are
  // honest, so only an immediate repeat fails.
  const words = label.toLowerCase().split(/\s+/).filter(Boolean);
  const modes = new Set(['major', 'minor']);
  for (let i = 1; i < words.length; i++) {
    if (modes.has(words[i]) && words[i] === words[i - 1]) return false;
  }
  return true;
}

const near = (a: number, b: number, tolerance = 1) => Math.abs(a - b) <= tolerance;

/**
 * THE TWO-EDGE VERTICAL ROWS (S3-VERTICAL-SCROLL-SPEC.md). Built only from what
 * the render published: the y-band of every system in document coordinates, and
 * the scroller's window at each offset it really was scrolled to.
 */
function verticalRows(surface: string, measured: Record<string, any>): Row[] {
  const bands: Array<{ top: number; bottom: number }> = Array.isArray(measured.bands) ? measured.bands : [];
  const offsets: any[] = Array.isArray(measured.offsets) ? measured.offsets : [];
  if (bands.length === 0 || offsets.length === 0) {
    return [{
      surface,
      check: 'V1-first-staff',
      pass: false,
      detail: 'no system was drawn and no offset was sampled — the vertical proof has nothing to measure',
    }];
  }
  const first = bands[0];
  const last = bands[bands.length - 1];
  const naturalGap = Number(measured.naturalGap ?? 0);
  const maxScroll = Number(measured.maxScroll ?? 0);
  const at0 = offsets[0];
  const atMax = offsets[offsets.length - 1];
  const rows: Row[] = [];

  // V1 — offset 0: the first system is wholly inside the window.
  const firstCut = first.bottom > at0.windowBottom + 1 || at0.windowTop > first.top + 1;
  rows.push({
    surface,
    check: 'V1-first-staff',
    pass: !firstCut,
    detail: `offset 0: first system y=${first.top}..${first.bottom} inside the scroller window ${at0.windowTop}..${at0.windowBottom}` +
      (first.bottom > at0.windowBottom + 1 ? ` — CUT ${first.bottom - at0.windowBottom}px BELOW THE WINDOW` : ''),
  });

  // V2 — maximum scroll: the LAST system is inside the window, not behind a cut.
  const reachable = last.bottom <= atMax.windowBottom + 1;
  rows.push({
    surface,
    check: 'V2-last-system',
    pass: reachable,
    detail: `maximum scroll (${atMax.applied}px of ${maxScroll}px): last system y=${last.top}..${last.bottom} vs window ${atMax.windowTop}..${atMax.windowBottom}` +
      (reachable ? '' : ` — ${last.bottom - atMax.windowBottom}px OF THE LAST SYSTEM IS UNREACHABLE`) +
      `; document ${measured.docHeight}px in a ${measured.plateHeight}px plate`,
  });

  // V3 — intermediate offsets: at least three, and no blank band in any of them.
  const mids = offsets.filter((entry) => entry.requested > 0 && entry.requested < maxScroll);
  const blank: string[] = [];
  for (const entry of mids) {
    for (const hole of (Array.isArray(entry.holes) ? entry.holes : [])) {
      if (hole.px > naturalGap + 2) blank.push(`${hole.px}px hole after system ${hole.after + 1} at ${entry.applied}px`);
    }
    if (entry.windowTop > first.top + 1 && entry.firstVisibleTop !== null && entry.firstVisibleTop - entry.windowTop > naturalGap + 2) {
      blank.push(`${entry.firstVisibleTop - entry.windowTop}px blank above the first visible system at ${entry.applied}px`);
    }
    if (entry.windowBottom < last.bottom - 1 && entry.lastVisibleBottom !== null && entry.windowBottom - entry.lastVisibleBottom > naturalGap + 2) {
      blank.push(`${entry.windowBottom - entry.lastVisibleBottom}px blank below the last visible system at ${entry.applied}px`);
    }
  }
  const scrollable = maxScroll > 24;
  const enoughOffsets = scrollable ? mids.length >= 3 : true;
  const fitsWindow = first.bottom <= at0.windowBottom + 1 && last.bottom <= at0.windowBottom + 1;
  rows.push({
    surface,
    check: 'V3-mid-scroll',
    pass: enoughOffsets && blank.length === 0 && (scrollable || fitsWindow),
    detail: scrollable
      ? `${mids.length} intermediate offset${mids.length === 1 ? '' : 's'} of a ${maxScroll}px scroll (widest gap the document itself draws between systems: ${naturalGap}px)` +
        (blank.length ? ` — BLANK BAND: ${blank.join('; ')}` : ' — no blank band, no collapsed height') +
        (enoughOffsets ? '' : ' — FEWER THAN THE THREE INTERMEDIATE OFFSETS THE PROOF REQUIRES')
      : `the document fits the scroller (${measured.docHeight}px in ${measured.scrollerHeight}px, max scroll ${maxScroll}px), so no intermediate offset exists to sample` +
        (fitsWindow ? ' — the whole document is inside the window at offset 0' : ' — BUT THE DOCUMENT IS CUT AT THE WINDOW EDGE'),
  });

  // V4 — no band drawn twice, and none sampled twice in one window.
  const ordered = bands.every((band, index) => index === 0 || band.top >= bands[index - 1].bottom - 1);
  const uniqueBands = new Set(bands.map((band) => `${band.top}:${band.bottom}`)).size === bands.length;
  const repeatedInWindow = offsets.some((entry) => {
    const visible: number[] = Array.isArray(entry.visible) ? entry.visible : [];
    return new Set(visible).size !== visible.length;
  });
  rows.push({
    surface,
    check: 'V4-no-repeat',
    pass: ordered && uniqueBands && !repeatedInWindow,
    detail: `${bands.length} systems at y=${bands.map((band) => band.top).join(', ')}` +
      (ordered ? ' — ordered, none overlapping' : ' — SYSTEMS OVERLAP OR ARE OUT OF ORDER') +
      (uniqueBands ? '' : ' — THE SAME SYSTEM IS DRAWN TWICE') +
      (repeatedInWindow ? ' — A SYSTEM IS COUNTED TWICE IN ONE WINDOW' : ''),
  });

  // V5 — the footer boundary: the plate's bottom edge IS the scroller's bottom
  // edge, the footer is clear of it, and nothing is cut just above the controls.
  const scrolled = maxScroll > 0;
  // Where the last system's bottom really lands ON SCREEN at maximum scroll.
  const lastSystemOnScreen = Number(measured.scrollerTop) + (last.bottom - atMax.windowTop);
  const plateIsDocument = near(measured.plateHeight, measured.docHeight);
  const plateIsEdge = scrolled
    ? near(measured.plateBottom, measured.scrollerBottom)
    : measured.plateBottom <= measured.scrollerBottom + 1;
  const footerClear = measured.footerTop >= measured.scrollerBottom - 1;
  const carriesDocument = measured.scrollHeight >= measured.docHeight - 1;
  const noCollision = lastSystemOnScreen <= measured.footerTop + 1;
  // An overflow-hidden box can still be scrolled by a script; the owner's thumb
  // cannot. If the content overflows, the scroller must be a real scroller.
  const overflows = Number(measured.scrollHeight) > Number(measured.scrollerHeight) + 1;
  const userScrollable = !overflows || /^(auto|scroll)$/.test(String(measured.overflowY));
  rows.push({
    surface,
    check: 'V5-footer-edge',
    pass: plateIsDocument && plateIsEdge && footerClear && carriesDocument && noCollision && userScrollable,
    detail: `at maximum scroll: plate bottom ${measured.plateBottom} vs scroller bottom ${measured.scrollerBottom}, plate ${measured.plateHeight}px vs document ${measured.docHeight}px,` +
      ` scroller content ${measured.scrollHeight}px, overflow-y ${measured.overflowY}, footer top ${measured.footerTop}, last system bottom ${lastSystemOnScreen} on screen` +
      (plateIsDocument ? '' : ' — THE PLATE IS A FIXED BOX OVER A TALLER DOCUMENT') +
      (plateIsEdge ? '' : ' — THE PLATE BOTTOM IS NOT THE SCROLLER BOTTOM EDGE') +
      (footerClear ? '' : ' — THE FOOTER OVERLAPS THE SCORE AREA') +
      (carriesDocument ? '' : ' — THE SCROLLER CANNOT CARRY THE WHOLE DOCUMENT') +
      (noCollision ? '' : ' — THE SCORE RUNS INTO THE FOOTER') +
      (userScrollable ? '' : ' — THE CONTENT OVERFLOWS BUT THE USER CANNOT SCROLL IT'),
  });

  return rows;
}

async function main(): Promise<void> {
  // A stale shot from an earlier run must never sit beside this run's report
  // looking like a render of the current tree.
  rmSync(SHOT_DIR, { recursive: true, force: true });
  mkdirSync(SHOT_DIR, { recursive: true });
  mkdirSync(WORK_DIR, { recursive: true });

  const anvil = bundledScore('ode-anvil-chorus');
  const take = sixtySecondTake();
  // Für Elise is the A-MINOR case (S4's "A minor major") and a COMPLETE score
  // (16 bars), so the same run proves both branches of the honesty rule.
  const scores: ScoreUnderTest[] = [anvil, bundledScore('fur-elise'), take];
  const layout = readerLayout(READER_SCALE);

  const rows: Row[] = [];
  const renders: any[] = [];

  const port = await startBrowser();
  try {
    for (const spec of SURFACES) {
      for (const score of scores.filter((candidate) => spec.scores.includes(candidate.id as any))) {
        const label = `${spec.id}__${score.id}`;
        const surface = `${spec.id} (${score.id})`;
        const scoreDocFile = join(WORK_DIR, `${label}.score.html`);
        const docWrapFile = join(WORK_DIR, `${label}.doc.html`);
        const pageFile = join(WORK_DIR, `${label}.page.html`);
        const shotPrefix = join(SHOT_DIR, label);
        const plateWidth = SCREEN_W - spec.plateInset * 2;

        writeFileSync(scoreDocFile, documentFor(spec, score), 'utf8');
        writeFileSync(docWrapFile, docProbeHtml(`file://${scoreDocFile}`, plateWidth), 'utf8');

        // PASS 1 — the real document at the real plate width: how wide it draws,
        // and how tall the viewer must be sized to carry all of it.
        const doc = await renderDocument(port, docWrapFile, plateWidth);
        const docHeight = doc.ok ? Number(doc.docHeight) : 0;

        // PASS 2 — that surface, with the plate as tall as the document and the
        // scroller doing the scrolling, captured at every sampled offset.
        writeFileSync(pageFile, chromeHtml(spec, score, `file://${scoreDocFile}`, plateWidth, docHeight), 'utf8');
        const measured = doc.ok
          ? await renderSurface(port, pageFile, shotPrefix, Number(doc.visibleLeft ?? 0))
          : { ok: false, error: `the score document could not be measured: ${String(doc.error)}`, shots: [] };

        const isExcerpt = isSampleScore(score.abc);
        const claims = spec.claims(score).filter((line) => line && wholeWorkClaims(line).length > 0);
        const badge = sampleBadgeLabel({ abc: score.abc, isSample: spec.id === 'piece-detail' ? true : undefined });
        const chip = spec.chip(score);

        const record = {
          surface: spec.id,
          screen: spec.screen,
          score: score.id,
          scoreTitle: score.title,
          bars: countAbcBars(score.abc),
          isExcerpt,
          document: spec.document,
          plateWidth,
          contentWidth: doc.contentWidth ?? null,
          overflowPx: doc.overflowPx ?? null,
          titleText: doc.titleText ?? null,
          titleClipped: doc.ok ? Boolean(doc.titleClippedLeft || doc.titleClippedRight) : null,
          docHeight: doc.ok ? docHeight : null,
          badge,
          claims,
          chip,
          // Rendered in headless Chromium at a phone size. NOT device-verified.
          verification: 'rendered, not device-verified',
          shots: (measured.shots || []).map((entry: any) => String(entry.file).replace(ROOT + '/', '')),
          offsets: measured.offsets ?? null,
          error: doc.ok && measured.ok ? null : String(!doc.ok ? doc.error : measured.error),
          doc,
          measured,
        };
        renders.push(record);

        if (!doc.ok) {
          rows.push({ surface, check: 'W1-plate-fit', pass: false, detail: `could not render: ${record.error}` });
          continue;
        }

        rows.push({
          surface,
          check: 'W1-plate-fit',
          pass: doc.overflowPx <= 0,
          detail: `content ${doc.contentWidth}px vs plate ${doc.plateWidth}px → overflow ${doc.overflowPx}px`,
        });

        rows.push({
          surface,
          check: 'W2-title-visible',
          pass: !(doc.titleClippedLeft || doc.titleClippedRight),
          detail: doc.titleText === null
            ? 'no title drawn on this score'
            : `"${doc.titleText}" spans x=${doc.titleLeft}..${doc.titleRight} inside a visible window ${doc.visibleLeft}..${doc.visibleRight}` +
              `${doc.titleClippedLeft ? ' — CLIPPED LEFT' : ''}${doc.titleClippedRight ? ' — CLIPPED RIGHT' : ''}`,
        });

        rows.push({
          surface,
          check: 'C1-honest-copy',
          pass: !(isExcerpt && claims.length > 0),
          detail: claims.length === 0
            ? 'no whole-work claim on this surface'
            : `${isExcerpt ? 'FAIL' : 'allowed'} — score is ${countAbcBars(score.abc)} bars${isExcerpt ? ' (an excerpt)' : ''}, surface prints: ${claims.map((line) => `"${line}"`).join(' / ')}` +
              `${badge ? ` beside the badge "${badge}"` : ''}`,
        });

        rows.push({
          surface,
          check: 'H1-key-chip',
          pass: checkChip(chip),
          detail: `chip reads "${chip}"`,
        });

        if (!measured.ok) {
          rows.push({
            surface,
            check: 'V1-first-staff',
            pass: false,
            detail: `could not render the vertical pass: ${String(measured.error)}`,
          });
          continue;
        }

        rows.push(...verticalRows(surface, measured));
      }
    }
  } finally {
    stopBrowser();
    rmSync(WORK_DIR, { recursive: true, force: true });
  }
  const failed = rows.filter((row) => !row.pass);
  const verdict = failed.length === 0 ? 'GREEN' : 'RED';

  const report = {
    gate: 'score-surface-artefact-gate',
    // NOTHING HERE IS DEVICE-VERIFIED. Every row and every capture comes from
    // headless Chromium at a phone size; only the owner's own phone pass can say
    // what his device shows.
    verification: 'rendered, not device-verified',
    generatedAt: new Date().toISOString(),
    commit: (() => { try { return readFileSync(join(ROOT, '.git/HEAD'), 'utf8').trim(); } catch { return 'unknown'; } })(),
    screen: { width: SCREEN_W, height: SCREEN_H },
    readerLayout: layout,
    verdict,
    total: rows.length,
    passed: rows.length - failed.length,
    failed: failed.length,
    rows,
    renders,
  };
  writeFileSync(join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2), 'utf8');

  const lines: string[] = [];
  lines.push(`# Score-surface artefact gate — ${verdict}`);
  lines.push('');
  lines.push(`${rows.length - failed.length}/${rows.length} checks pass, ${failed.length} fail. Rendered at ${SCREEN_W}×${SCREEN_H} dp in headless Chromium.`);
  lines.push('');
  lines.push('**Every row and every capture in this report is RENDERED, NOT DEVICE-VERIFIED** — headless Chromium at a phone size, nothing here is a claim about the owner\'s phone until his own pass.');
  lines.push('');
  for (const row of rows) {
    lines.push(`${row.pass ? 'PASS' : 'FAIL'}  ${row.check}  ${row.surface}  — ${row.detail}`);
  }
  lines.push('');
  lines.push('## Renders — rendered, not device-verified');
  for (const record of renders) {
    const offsets = Array.isArray(record.offsets)
      ? record.offsets.map((entry: any) => `${entry.requested}px→${entry.windowTop}..${entry.windowBottom}`).join(', ')
      : 'none';
    lines.push(`- ${record.surface} / ${record.scoreTitle} — plate ${record.plateWidth}px, content ${record.contentWidth}px, overflow ${record.overflowPx}px, document ${record.docHeight}px — offsets ${offsets}`);
    for (const shot of record.shots) lines.push(`  - \`${shot}\``);
  }
  writeFileSync(join(OUT_DIR, 'REPORT.md'), lines.join('\n') + '\n', 'utf8');

  for (const line of lines) console.log(line);
  console.log(`\nSCORE_SURFACE_GATE=${verdict} PASSED=${rows.length - failed.length} FAILED=${failed.length} OUT=${OUT_DIR}`);
  console.log('RENDERED, NOT DEVICE-VERIFIED: these rows and captures come from headless Chromium, not the owner\'s phone.');
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((error) => {
  stopBrowser();
  console.error(`SCORE_SURFACE_GATE=ERROR ${error instanceof Error ? error.stack : String(error)}`);
  process.exit(2);
});
