/**
 * reviewPlayRowLayout.test.ts — THE TAKE'S PLAY/PAUSE LABEL STAYS INSIDE ITS BUTTON
 * (owner-reported on device, 2026-12-13: "the Play/Pause label sits outside the
 * button's bounds … the buttons on that row need slightly more horizontal
 * separation").
 *
 * WHAT WAS WRONG. R28 put a play control on the review row, but the row reused the
 * watch page's `syncBtn` pair: the two buttons had NO separation at all, neither
 * had horizontal padding, and the label was 18 pt with no line limit. A label wider
 * than its pill paints to the pill's edge — the owner's "outside the bounds".
 *
 * WHAT THIS SUITE PROVES. It reads the REAL screen source and demands the properties
 * that make that overflow impossible:
 *
 *   1. THE TAKE'S OWN BOXES — the review row's controls carry `reviewPlayBtn` /
 *      `reviewFullScreenBtn`, not the unpadded shared `syncBtn`.
 *   2. IT BREATHES, ON ONE LINE — at least 12 pt of separation between the two
 *      controls, and the row may not wrap.
 *   3. THE CONTROLS ARE BOUNDED — horizontal padding inside both (type never
 *      touches the border), a `minHeight` at or above the 44 pt floor, and the play
 *      control takes its width from the ROW (`flexGrow: 1`) while the full-screen
 *      control keeps its own (`flexShrink: 0`) — so flipping "▶ Play the video" ↔
 *      "⏸ Pause" cannot resize the row.
 *   4. THE LABEL IS SINGLE-LINE AND CONTAINED — `numberOfLines={1}`, a tail
 *      ellipsis, `flexShrink` on the text, and a `maxFontSizeMultiplier` cap.
 *   5. THE LONGEST LABEL FITS WHOLE — an arithmetic budget at the narrowest width
 *      the app is laid out for, using a deliberately pessimistic advance per
 *      character (see CHAR_EM).
 *   6. R28 IS UNTOUCHED — the control still calls `toggleReviewVideo`, its label
 *      still reads the review player's own state, and the full-screen control is
 *      still beside it.
 *
 * WHAT IT DOES NOT PROVE. A source scan cannot render text. It does not measure the
 * device's own font, it does not run Yoga, and it cannot see a clipped glyph. It
 * proves the layout SKELETON that makes containment possible and that the budget
 * holds under a conservative estimate. Only the device pass shows the pixels.
 *
 * Every clause is proven to BITE: a mutation of the real bytes in memory must turn
 * the guard false, or the probe itself fails.
 *
 * Plain Node. Run with: npm run test:tier1
 */

declare const process: { cwd(): string; exit(code: number): never };
declare const require: (name: string) => any;
declare const console: { log(...args: unknown[]): void; error(...args: unknown[]): void };

// This file is its own module: the gate compiles every suite into ONE program, so
// a suite without an import or export shares the global scope with every other
// importless suite and its declarations collide.
export {};

let passes = 0;
let failures = 0;

function assert(cond: boolean, msg: string): void {
  if (cond) {
    passes += 1;
    console.log(`  ✓ ${msg}`);
  } else {
    failures += 1;
    console.error(`  ✗ FAILED: ${msg}`);
  }
}

function assertEq(actual: unknown, expected: unknown, msg: string): void {
  const same = JSON.stringify(actual) === JSON.stringify(expected);
  assert(same, `${msg} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`);
}

// ─── REPO FILE ACCESS (the guards read the REAL files, as text) ──────────────

function repoRoot(): string {
  const fs = require('fs');
  const path = require('path');
  let dir = process.cwd();
  for (let i = 0; i < 6; i += 1) {
    if (fs.existsSync(path.join(dir, 'app.json'))) return dir;
    dir = path.dirname(dir);
  }
  return process.cwd();
}

function readRepoFile(rel: string): string {
  const fs = require('fs');
  const path = require('path');
  return fs.readFileSync(path.join(repoRoot(), rel), 'utf8');
}

/** Comments explain the rules in prose; a scan of the CODE must not read them. */
function maskComments(source: string): string {
  const noBlock = source.replace(/\/\*[\s\S]*?\*\//g, ' ');
  return noBlock
    .split('\n')
    .map((line) => {
      const at = line.indexOf('//');
      return at < 0 ? line : line.slice(0, at);
    })
    .join('\n');
}

const SCREEN_PATH = 'src/screens/PracticeVideoScreen.tsx';
const FULL_SCREEN_PATH = 'src/components/FullScreenVideo.tsx';
const SUITE_PATH = '/tmp/tier1-test/scripts/reviewPlayRowLayout.test.js';

// ─────────────────────────────────────────────────────────────────────────────
// SOURCE SLICING
// ─────────────────────────────────────────────────────────────────────────────

/** The body of `name: { … }` in the StyleSheet, brace-matched, or '' if absent. */
function styleBody(src: string, name: string): string {
  const at = src.indexOf(`\n  ${name}: {`);
  if (at < 0) return '';
  const open = src.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(open + 1, i);
    }
  }
  return '';
}

/** The numeric value of `key: 12,` in a style body, or null. */
function styleNumber(body: string, key: string): number | null {
  const m = new RegExp(`(?:^|[\\s,{])${key}:\\s*(-?[0-9.]+)\\b`).exec(body);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/**
 * A LENGTH in a style body: either a literal (`12`) or the design system's own
 * token (`spacing.s12`), resolved to points. Null when neither is there.
 */
function styleLength(body: string, key: string): number | null {
  const m = new RegExp(`(?:^|[\\s,{])${key}:\\s*(?:spacing\\.s([0-9]+)|(-?[0-9.]+))\\b`).exec(body);
  if (!m) return null;
  const n = Number(m[1] === undefined ? m[2] : m[1]);
  return Number.isFinite(n) ? n : null;
}

/** The string value of `key: 'x',` in a style body, or null. */
function styleString(body: string, key: string): string | null {
  const m = new RegExp(`(?:^|[\\s,{])${key}:\\s*'([^']*)'`).exec(body);
  return m ? m[1] : null;
}

/** The numeric value of a top-level `export const NAME = 1.25;`, or null. */
function exportedNumber(src: string, name: string): number | null {
  const m = new RegExp(`export const ${name}\\s*=\\s*([0-9.]+)`).exec(src);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/** The string value of a top-level `export const NAME = '…';`, or null. */
function exportedString(src: string, name: string): string | null {
  const m = new RegExp(`export const ${name}\\s*=\\s*'([^']*)'`).exec(src);
  return m ? m[1] : null;
}

/**
 * The review transport row: the row that follows the review player and ends at the
 * scrub bar under it. The watch page's own row sits far earlier in the file.
 */
function reviewRowBlock(src: string): string {
  const playerAt = src.indexOf('ref={reviewVideoRef}');
  if (playerAt < 0) return '';
  const rowAt = src.indexOf('<View style={styles.syncRow}>', playerAt);
  if (rowAt < 0) return '';
  const end = src.indexOf('<ScrubBar', rowAt);
  if (end < 0) return '';
  return src.slice(rowAt, end);
}

/** The JSX opening tag that starts at `from` (`<Text …>`), up to its `>`. */
function openingTag(src: string, from: number): string {
  const end = src.indexOf('>', from);
  return end < 0 ? '' : src.slice(from, end + 1);
}

// ─────────────────────────────────────────────────────────────────────────────
// THE WIDTH BUDGET
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The narrowest width the app's layout is built for. Every screen pads its body by
 * 20 pt a side, and 360 dp is the narrowest full-screen phone width in Play's
 * current device catalogue. Narrower than this — split screen — the label ellipsizes
 * INSIDE its button (clause 4) rather than overflowing; it is not claimed to fit
 * whole there.
 */
const SMALLEST_FULL_SCREEN_WIDTH = 360;
/** `styles.body` on this screen. */
const BODY_GUTTER = 20;
/**
 * Pessimistic advance per character, in em, for a bold sans label. DejaVu Sans Bold
 * — the widest font on the build box — measures 0.57 em/char for these exact
 * strings; Roboto Bold, which Android draws, is narrower still. 0.60 is the margin.
 */
const CHAR_EM = 0.6;

function estimatedTextWidth(label: string, fontSize: number): number {
  return label.length * CHAR_EM * fontSize;
}

// ─────────────────────────────────────────────────────────────────────────────
// THE GUARD
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GUARD — THE TAKE'S PLAY/PAUSE ROW CONTAINS ITS OWN LABEL.
 * Reads the review row and the styles it is built from. Every clause names the
 * defect it stops.
 */
function reviewPlayRowIsContained(screenSource: string): boolean {
  const src = maskComments(screenSource);
  if (src.length < 40000) return false;

  const row = reviewRowBlock(src);
  if (row.length < 200) return false;

  // ── 1. THE TAKE'S OWN BOXES, not the unpadded shared pair ──
  if (row.indexOf('styles.reviewPlayBtn') < 0) return false;
  if (row.indexOf('styles.reviewFullScreenBtn') < 0) return false;
  if (row.indexOf('styles.syncBtn') >= 0) return false;

  // ── 2. IT BREATHES, AND STAYS ONE LINE ──
  const rowStyle = styleBody(src, 'syncRow');
  if (styleString(rowStyle, 'flexDirection') !== 'row') return false;
  const wrap = styleString(rowStyle, 'flexWrap');
  if (wrap !== null && wrap !== 'nowrap') return false;
  const gap = styleLength(rowStyle, 'columnGap');
  const fullStyle = styleBody(src, 'reviewFullScreenBtn');
  const leadingMargin = styleLength(fullStyle, 'marginLeft');
  const separation = Math.max(gap === null ? 0 : gap, leadingMargin === null ? 0 : leadingMargin);
  if (separation < 12) return false;

  // ── 3. BOTH CONTROLS ARE BOUNDED AND KEEP THE 44 PT FLOOR ──
  const playStyle = styleBody(src, 'reviewPlayBtn');
  const playPad = styleLength(playStyle, 'paddingHorizontal');
  const fullPad = styleLength(fullStyle, 'paddingHorizontal');
  const playHeight = styleLength(playStyle, 'minHeight');
  const fullHeight = styleLength(fullStyle, 'minHeight');
  if (playPad === null || playPad < 10) return false;
  if (fullPad === null || fullPad < 10) return false;
  if (playHeight === null || playHeight < 44) return false;
  if (fullHeight === null || fullHeight < 44) return false;
  // The play control takes the ROW's leftover width; the full-screen control keeps
  // its own. Flipping Play ↔ Pause therefore cannot resize the row.
  if (styleNumber(playStyle, 'flexGrow') !== 1) return false;
  if (styleNumber(playStyle, 'flexShrink') !== 1) return false;
  if (styleNumber(fullStyle, 'flexShrink') !== 0) return false;
  if (styleNumber(fullStyle, 'flexGrow') !== 0) return false;

  // ── 4. THE LABEL IS SINGLE-LINE, SHRINKABLE AND SCALE-CAPPED ──
  const textStyle = styleBody(src, 'reviewSyncBtnText');
  const fontSize = styleNumber(textStyle, 'fontSize');
  if (fontSize === null || fontSize <= 0) return false;
  if (styleNumber(textStyle, 'flexShrink') !== 1) return false;
  if (styleString(textStyle, 'textAlign') !== 'center') return false;
  const scaleCap = exportedNumber(src, 'REVIEW_ROW_MAX_FONT_SCALE');
  if (scaleCap === null || scaleCap < 1 || scaleCap > 1.5) return false;

  const playAt = row.indexOf('styles.reviewPlayBtn');
  if (playAt < 0) return false;
  const playTextAt = row.indexOf('<Text', playAt);
  if (playTextAt < 0) return false;
  const playLabelTag = openingTag(row, playTextAt);
  if (playLabelTag.indexOf('styles.reviewSyncBtnText') < 0) return false;
  if (playLabelTag.indexOf('numberOfLines={1}') < 0) return false;
  if (playLabelTag.indexOf('ellipsizeMode="tail"') < 0) return false;
  if (playLabelTag.indexOf('maxFontSizeMultiplier={REVIEW_ROW_MAX_FONT_SCALE}') < 0) return false;

  const fullAt = row.indexOf('styles.reviewFullScreenBtn');
  if (fullAt < 0) return false;
  const fullTextAt = row.indexOf('<Text', fullAt);
  if (fullTextAt < 0) return false;
  if (openingTag(row, fullTextAt).indexOf('styles.reviewSyncBtnText') < 0) return false;

  // ── 5. THE LONGEST LABEL FITS WHOLE AT THE NARROWEST LAYOUT WIDTH ──
  const playCta = exportedString(src, 'VIDEO_PLAY_CTA');
  const pauseCta = exportedString(src, 'VIDEO_PAUSE_CTA');
  const preparing = exportedString(src, 'VIDEO_PREPARING_LABEL');
  const fullCta = exportedString(readRepoFile(FULL_SCREEN_PATH), 'FULL_SCREEN_VIDEO_CTA');
  if (!playCta || !pauseCta || !preparing || !fullCta) return false;
  const longest = [playCta, pauseCta, preparing].reduce((a, b) => (b.length > a.length ? b : a));
  const content = SMALLEST_FULL_SCREEN_WIDTH - BODY_GUTTER * 2;
  const fullWidth = estimatedTextWidth(fullCta, fontSize) + fullPad * 2 + 2;
  const playAvailable = content - separation - fullWidth;
  const playNeeded = estimatedTextWidth(longest, fontSize) + playPad * 2 + 2;
  if (playNeeded > playAvailable) return false;

  // ── 6. R28's BEHAVIOUR IS UNTOUCHED ──
  if (row.indexOf('onPress={() => void toggleReviewVideo()}') < 0) return false;
  if (row.indexOf('reviewVideoPlaying ?') < 0) return false;
  if (row.indexOf('{FULL_SCREEN_VIDEO_CTA}') < 0) return false;

  return true;
}

/** The suite is worthless if the gate never runs it. */
function theRowSuiteIsGated(tsconfigSource: string, pkgSource: string): boolean {
  if (pkgSource.indexOf(SUITE_PATH) < 0) return false;
  if (tsconfigSource.indexOf('"scripts/reviewPlayRowLayout.test.ts"') < 0) return false;
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. THE LIVE GUARD — the shipped source must satisfy every clause
// ─────────────────────────────────────────────────────────────────────────────

function testTheLiveGuard(): void {
  console.log('\n— THE LIVE GUARD —');
  const screen = readRepoFile(SCREEN_PATH);
  const tsconfig = readRepoFile('tsconfig.tier1.json');
  const pkg = readRepoFile('package.json');

  assert(reviewPlayRowIsContained(screen), 'the take\'s play/pause row contains its label and breathes');
  assert(theRowSuiteIsGated(tsconfig, pkg), 'this suite runs in the tier1 gate');

  // NOT VACUOUS: an empty or truncated source passes nothing.
  assertEq(reviewPlayRowIsContained(''), false, 'an empty screen passes nothing');
  assertEq(reviewPlayRowIsContained(screen.slice(0, 20000)), false, 'a truncated screen passes nothing');
  assertEq(theRowSuiteIsGated('', ''), false, 'empty gate files do not gate this suite');
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. MUTATION PROBES — every clause must bite on the defect it names
// ─────────────────────────────────────────────────────────────────────────────

function probe(name: string, mutated: string, original: string): void {
  assert(mutated !== original, `${name}: the mutation really changed the source`);
  assertEq(reviewPlayRowIsContained(mutated), false, `MUTATION FAILS THE GUARD — ${name}`);
}

function testMutations(): void {
  console.log('\n— MUTATION PROBES: each clause must fail on its own defect —');
  const screen = readRepoFile(SCREEN_PATH);

  // CLAUSE 1 — the row is the take's own, not the shared unpadded pair.
  probe('clause 1: the row falls back to the shared syncBtn pair',
    screen.replace('style={styles.reviewPlayBtn}', 'style={styles.syncBtn}'), screen);

  // CLAUSE 2 — the separation the owner asked for, and one line.
  probe('clause 2: the separation between the controls is removed',
    screen.replace('    marginLeft: spacing.s12,\n', ''), screen);
  probe('clause 2: the separation shrinks back to 6',
    screen.replace('    marginLeft: spacing.s12,\n', '    marginLeft: 6,\n'), screen);
  probe('clause 2: the row may wrap onto a second line',
    screen.replace("  syncRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },",
      "  syncRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 12 },"), screen);

  // CLAUSE 3 — bounded controls, 44 pt floor, no resize on state flip.
  probe('clause 3: the play control loses its horizontal padding',
    screen.replace('  reviewPlayBtn: {\n    flexGrow: 1,\n    flexShrink: 1,\n    minHeight: 48,\n    paddingHorizontal: spacing.s12,',
      '  reviewPlayBtn: {\n    flexGrow: 1,\n    flexShrink: 1,\n    minHeight: 48,'), screen);
  probe('clause 3: the play control drops below the 44 pt floor',
    screen.replace('  reviewPlayBtn: {\n    flexGrow: 1,\n    flexShrink: 1,\n    minHeight: 48,',
      '  reviewPlayBtn: {\n    flexGrow: 1,\n    flexShrink: 1,\n    minHeight: 32,'), screen);
  probe('clause 3: the play control sizes to its own label again (row jumps on flip)',
    screen.replace('  reviewPlayBtn: {\n    flexGrow: 1,', '  reviewPlayBtn: {\n    flexGrow: 0,'), screen);
  probe('clause 3: the full-screen control is allowed to squeeze',
    screen.replace('  reviewFullScreenBtn: {\n    flexGrow: 0,\n    flexShrink: 0,',
      '  reviewFullScreenBtn: {\n    flexGrow: 0,\n    flexShrink: 1,'), screen);

  // CLAUSE 4 — the label cannot leave the button.
  probe('clause 4: the label loses its single-line limit',
    screen.replace('                      numberOfLines={1}\n                      ellipsizeMode="tail"',
      '                      ellipsizeMode="tail"'), screen);
  probe('clause 4: the label loses its tail ellipsis',
    screen.replace('                      ellipsizeMode="tail"\n', ''), screen);
  probe('clause 4: the label loses its text-scale cap',
    screen.replace('                      maxFontSizeMultiplier={REVIEW_ROW_MAX_FONT_SCALE}\n', ''), screen);
  probe('clause 4: the label stops shrinking inside the button',
    screen.replace("    textAlign: 'center',\n    flexShrink: 1,", "    textAlign: 'center',"), screen);

  // CLAUSE 5 — the budget bites: the old 18 pt type cannot fit the row.
  probe('clause 5: the row label goes back to 18 pt',
    screen.replace('  reviewSyncBtnText: {\n    color: colors.text.primary,\n    fontSize: 14,',
      '  reviewSyncBtnText: {\n    color: colors.text.primary,\n    fontSize: 18,'), screen);

  // CLAUSE 6 — the layout change must not rewire R28.
  probe('clause 6: the play control is wired to the wrong action',
    screen.replace('onPress={() => void toggleReviewVideo()}', 'onPress={openFullScreen}'), screen);

  // GUARD 2 — the gate itself.
  const pkg = readRepoFile('package.json');
  const tsconfig = readRepoFile('tsconfig.tier1.json');
  const ungated = pkg.split(SUITE_PATH).join('');
  assert(ungated !== pkg, 'guard 2: the mutation really changed package.json');
  assertEq(theRowSuiteIsGated(tsconfig, ungated), false, 'MUTATION FAILS THE GUARD — guard 2: suite dropped from test:tier1');
  const suiteUngated = tsconfig.split('"scripts/reviewPlayRowLayout.test.ts"').join('"scripts/other.test.ts"');
  assert(suiteUngated !== tsconfig, 'guard 2: the mutation really changed tsconfig.tier1.json');
  assertEq(theRowSuiteIsGated(suiteUngated, pkg), false, 'MUTATION FAILS THE GUARD — guard 2: suite dropped from tsconfig.tier1.json');
}

// ─────────────────────────────────────────────────────────────────────────────
// RUN
// ─────────────────────────────────────────────────────────────────────────────

console.log('R28 layout — the take\'s play/pause label stays inside its button');
testTheLiveGuard();
testMutations();

console.log(`\n${passes} passed, ${failures} failed`);
if (failures > 0) process.exit(1);
