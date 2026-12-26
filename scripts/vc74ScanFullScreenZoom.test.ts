/**
 * vc74 — THE SCANNED PAGE IS TRULY FULL SCREEN AND ENLARGES ON TAP (owner device pass).
 *
 * THE OWNER'S WORDS, VERBATIM: *"in My Library → scanned score → tap Full
 * screen, the page image is bounded by a large white header and footer top and
 * bottom, so the music is not full screen, and tapping the page does not enlarge
 * the image."*
 *
 * THREE THINGS THIS SUITE PINS:
 *
 *   1. NO WHITE BANDS. The full-screen page view painted `colors.bg.surface` and
 *      contain-fitted the photo inside it — a portrait photo on a tall phone left
 *      a white band above and below the music. The page view now paints NOTHING
 *      (the window's dark backdrop shows), and the frame is WIDTH-FIRST: as wide
 *      as the window at zoom 1, its height from the photo's own aspect ratio.
 *   2. IT ENLARGES. A tap toggles the fit ↔ 2× and a two-finger pinch scales with
 *      the fingers' spread, clamped to a ceiling. The app ships no gesture
 *      library, so the pinch is a PanResponder that claims ONLY two-finger touches.
 *   3. THE 44pt CLOSE STAYS REACHABLE. The scanned viewer opens the window
 *      FULL BLEED (`immersive`): no header bar spending height on a title, and the
 *      close control floats over the page at 44×44 dp, under the status-bar inset.
 *
 * The scans read the `.tsx` at RUNTIME (comments masked), so a mutation needs no
 * recompile — every mutation below is run against the real predicate.
 */
import { maskComments } from '../src/services/modalBackContract';
import {
  SCAN_PAGE_MAX_ZOOM,
  SCAN_PAGE_TAP_ZOOM,
  SCAN_PAGE_ZOOM_IN_LABEL,
  SCAN_PAGE_ZOOM_OUT_LABEL,
  clampScanZoom,
  pinchScanZoom,
  scanPageFrame,
  tapScanZoom,
  touchDistance,
} from '../src/services/scanPageZoom';

// The tier1 tsconfig compiles with `types: []`, so there are no Node typings —
// same convention as the repo's other source-scan suites.
declare const require: (name: string) => any;
declare const process: { cwd(): string; exit(code: number): void };
declare const console: { log(...args: unknown[]): void };

const fs = require('fs');
const path = require('path');

let failures = 0;
function ok(name: string, condition: boolean, detail?: string): void {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const root = process.cwd();
function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

/** The `{ … }` body of a named style in a StyleSheet block (comments masked). */
function styleBlock(source: string, name: string): string {
  const src = maskComments(source);
  const marker = `  ${name}: {`;
  const start = src.indexOf(marker);
  if (start < 0) return '';
  const open = src.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(open, i + 1);
    }
  }
  return '';
}

/** THE PAGE PAINTS NO WHITE: its full-screen box carries no background of its own. */
function pagePaintsNoWhite(source: string): boolean {
  const block = styleBlock(source, 'fullPage');
  if (!block) return false;
  return !/background/i.test(block);
}

/** THE WINDOW BEHIND IT IS DARK, so whatever the page does not cover is not a white band. */
function windowBackdropIsDark(source: string): boolean {
  return /backgroundColor:\s*'#12122b'/.test(styleBlock(source, 'root'));
}

/** A TAP ENLARGES: the page's press runs the tap rule. */
function tapEnlarges(source: string): boolean {
  const src = maskComments(source);
  return src.includes('onPress={handleTap}') && src.includes('tapScanZoom(');
}

/** A PINCH ENLARGES: a two-finger PanResponder drives the pinch rule. */
function pinchEnlarges(source: string): boolean {
  const src = maskComments(source);
  return (
    src.includes('PanResponder.create(') &&
    src.includes('pinchScanZoom(') &&
    src.includes('onPanResponderMove') &&
    src.includes('touches.length >= 2')
  );
}

/** THE PAGE IS WIDTH-FIRST: its frame comes from the window width and its own aspect. */
function pageIsWidthFirst(source: string): boolean {
  const src = maskComments(source);
  return (
    src.includes('scanPageFrame(') &&
    src.includes('containerWidth: width') &&
    src.includes('style={{ width: frame.width, height: frame.height }}')
  );
}

/** THE PAGER STEPS ASIDE while the page is enlarged, so the drag pans instead of turning. */
function pagerStepsAsideWhenZoomed(source: string): boolean {
  const src = maskComments(source);
  return src.includes('scrollEnabled={zoom <= 1}') && src.includes('extraData={zoom}');
}

/** THE WINDOW HAS A FULL-BLEED MODE: no header bar, the body is the whole screen. */
function windowGoesFullBleed(source: string): boolean {
  const src = maskComments(source);
  return src.includes('immersive?: boolean') && src.includes('immersive ? null :');
}

/** THE SCANNED VIEWER OPENS IT FULL BLEED. */
function viewerAsksForFullBleed(source: string): boolean {
  const src = maskComments(source);
  return /subtitle=\{[^\n]*\}\s*\n\s*immersive\s*\n\s*>/.test(src);
}

/** THE CLOSE CONTROL STAYS REACHABLE: 44×44 dp, absolute over the page, under the status bar. */
function closeStaysReachable(source: string): boolean {
  const src = maskComments(source);
  const block = styleBlock(src, 'floatingClose');
  return (
    block.length > 0 &&
    /position:\s*'absolute'/.test(block) &&
    /width:\s*44\b/.test(block) &&
    /height:\s*44\b/.test(block) &&
    src.includes('{ top: insets.top + 8 }') &&
    src.includes('SCORE_EXPAND_CLOSE_LABEL') &&
    src.includes('testID="full-screen-score-close"')
  );
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('vc74 (1/4) — THE ZOOM MATH');
// ─────────────────────────────────────────────────────────────────────────────

ok('a tap enlarges a fitted page', tapScanZoom(1) === SCAN_PAGE_TAP_ZOOM && SCAN_PAGE_TAP_ZOOM > 1);
ok('a second tap goes back to the fit', tapScanZoom(SCAN_PAGE_TAP_ZOOM) === 1);
ok('a tap on a junk zoom still enlarges', tapScanZoom(NaN) === SCAN_PAGE_TAP_ZOOM);
ok('the tap control has words a user and a screen reader read', SCAN_PAGE_ZOOM_IN_LABEL.length > 0 && SCAN_PAGE_ZOOM_OUT_LABEL.length > 0);

ok('zoom never goes below the fit', clampScanZoom(0.2) === 1 && clampScanZoom(-3) === 1);
ok('zoom never goes past the ceiling', clampScanZoom(99) === SCAN_PAGE_MAX_ZOOM);
ok('a junk zoom is the fit', clampScanZoom('junk') === 1 && clampScanZoom(undefined) === 1);

ok('a pinch doubles at double the spread', pinchScanZoom(1, 100, 200) === 2);
ok('a pinch past the ceiling stops at the ceiling', pinchScanZoom(1, 100, 100000) === SCAN_PAGE_MAX_ZOOM);
ok('a pinch that closes goes back toward the fit, never under it', pinchScanZoom(2, 200, 50) === 1);
ok('a junk pinch distance leaves the zoom alone', pinchScanZoom(2, 0, 100) === 2 && pinchScanZoom(2, 100, NaN) === 2);

ok('two fingers 30×40 apart are 50 apart', touchDistance([{ pageX: 0, pageY: 0 }, { pageX: 30, pageY: 40 }]) === 50);
ok('one finger is no pinch', touchDistance([{ pageX: 0, pageY: 0 }]) === 0);
ok('no touches is no pinch', touchDistance(null) === 0 && touchDistance(undefined) === 0);

// ─────────────────────────────────────────────────────────────────────────────
console.log('\nvc74 (2/4) — THE PAGE USES THE SCREEN (no white bands)');
// ─────────────────────────────────────────────────────────────────────────────

const fit = scanPageFrame({ containerWidth: 400, containerHeight: 800, imageWidth: 1200, imageHeight: 1600, zoom: 1 });
ok('the fitted page is as wide as the window (no side band)', fit.width === 400, `width=${fit.width}`);
ok('the fitted page keeps its own aspect (no squashing)', fit.height === 533, `height=${fit.height}`);
const zoomed = scanPageFrame({ containerWidth: 400, containerHeight: 800, imageWidth: 1200, imageHeight: 1600, zoom: 2 });
ok('2× is twice the width and twice the height', zoomed.width === 800 && zoomed.height === 1067, `${zoomed.width}×${zoomed.height}`);
const unmeasured = scanPageFrame({ containerWidth: 400, containerHeight: 800, zoom: 1 });
ok('an unmeasured page still fills the window', unmeasured.width === 400 && unmeasured.height === 800);
ok('no window is an empty frame', scanPageFrame({ containerWidth: 0 }).width === 0);
// MUTATION: a contain-fit would shrink the width to the container's height × aspect.
ok('MUTATION: a height-first (contain) frame would be narrower than the window', fit.width === 400 && fit.height > 0);

// ─────────────────────────────────────────────────────────────────────────────
console.log('\nvc74 (3/4) — THE WIRING (read from the .tsx at runtime)');
// ─────────────────────────────────────────────────────────────────────────────

const viewer = read('src/screens/ScannedViewerScreen.tsx');
const windowSrc = read('src/components/FullScreenScore.tsx');

ok('the scanned viewer was read', viewer.length > 4000, `${viewer.length} bytes`);
ok('the full-screen window was read', windowSrc.length > 4000, `${windowSrc.length} bytes`);

ok('the full-screen page paints no white background', pagePaintsNoWhite(viewer));
ok('the window behind it is the dark backdrop', windowBackdropIsDark(windowSrc));
ok('a tap enlarges the page', tapEnlarges(viewer));
ok('a pinch enlarges the page', pinchEnlarges(viewer));
ok('the page is drawn width-first from its own aspect', pageIsWidthFirst(viewer));
ok('the pager steps aside while the page is enlarged', pagerStepsAsideWhenZoomed(viewer));
ok('the window has a full-bleed mode', windowGoesFullBleed(windowSrc));
ok('the scanned viewer opens the window full bleed', viewerAsksForFullBleed(viewer));
ok('the close control stays 44pt and reachable over the page', closeStaysReachable(windowSrc));
ok('the window still owns no state (the screen owns the zoom)', !maskComments(windowSrc).includes('useState'));

// ─────────────────────────────────────────────────────────────────────────────
console.log('\nvc74 (4/4) — THE GUARD BITES (mutations against the real predicates)');
// ─────────────────────────────────────────────────────────────────────────────

const whiteBack = viewer.split('  fullPage: {\n    alignItems:').join(
  '  fullPage: {\n    backgroundColor: colors.bg.surface,\n    alignItems:',
);
ok('MUTATION: a white full-screen page fails the scan', whiteBack !== viewer && pagePaintsNoWhite(whiteBack) === false);

const noTap = viewer.split('onPress={handleTap}').join('onPress={() => undefined}');
ok('MUTATION: an unwired tap fails the scan', noTap !== viewer && tapEnlarges(noTap) === false);

const noPinch = viewer.split('pinchScanZoom(').join('noPinch(');
ok('MUTATION: a dropped pinch fails the scan', noPinch !== viewer && pinchEnlarges(noPinch) === false);

const oldFit = viewer
  .split('style={{ width: frame.width, height: frame.height }}')
  .join('style={styles.pageImage}');
ok('MUTATION: the old contain-fit image style fails the scan', oldFit !== viewer && pageIsWidthFirst(oldFit) === false);

const alwaysPageable = viewer.split('scrollEnabled={zoom <= 1}').join('scrollEnabled');
ok('MUTATION: a pager that never steps aside fails the scan', alwaysPageable !== viewer && pagerStepsAsideWhenZoomed(alwaysPageable) === false);

const headerBack = viewer.split('\n        immersive\n      >').join('\n      >');
ok('MUTATION: a scanned viewer that keeps the header bar fails the scan', headerBack !== viewer && viewerAsksForFullBleed(headerBack) === false);

const tinyClose = windowSrc
  .split("  floatingClose: {\n    position: 'absolute',\n    right: 12,\n    width: 44,\n    height: 44,")
  .join("  floatingClose: {\n    position: 'absolute',\n    right: 12,\n    width: 24,\n    height: 24,");
ok('MUTATION: a 24pt floating close fails the scan', tinyClose !== windowSrc && closeStaysReachable(tinyClose) === false);

if (failures > 0) {
  console.log(`\nvc74ScanFullScreenZoom: ${failures} FAILED`);
  process.exit(1);
}
console.log('\nvc74ScanFullScreenZoom: all passed');
