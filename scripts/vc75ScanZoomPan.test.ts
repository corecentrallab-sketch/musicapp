/**
 * vc75 Check 10 — THE ENLARGED SCANNED PAGE PANS (owner device pass).
 *
 * THE OWNER'S WORDS, VERBATIM: *"Double-tap scales a scanned score to 2×
 * off-centre, and dragging/panning cannot recentre the page."*
 *
 * THREE THINGS THIS SUITE PINS:
 *
 *   1. THE PAN HAS BOUNDS AND A FOCAL POINT. A double-tap carries the point the
 *      user tapped to the middle of the window at 2× (`tapZoomScanPan`); a pinch
 *      keeps the point under the fingers under the fingers (`pinchZoomScanPan`);
 *      a one-finger drag moves the enlarged page only as far as its own scaled
 *      edges allow (`clampScanPan`). A fitted page is centred, and tap-to-fit
 *      lands back on the fit.
 *   2. THE PAGE IS PANNED IN TWO DIMENSIONS, NOT SCROLLED. The enlarged page is
 *      a positioned box inside the viewport (no ScrollView nested in the pager),
 *      and the same PanResponder that pinches also drags it — claimed on MOVE,
 *      only while zoomed, so a tap is still a tap and tap-to-fit still fires.
 *   3. THE 44pt CLOSE STAYS OUTSIDE THE GESTURE RECEIVER. The floating close is
 *      the window's own sibling of the body — the page's pan responder cannot
 *      swallow it.
 *
 * The scans read the `.tsx` at RUNTIME (comments masked), so a mutation needs no
 * recompile — every mutation below is run against the real predicate.
 */
import { maskComments } from '../src/services/modalBackContract';
import {
  clampScanPan,
  pinchZoomScanPan,
  tapZoomScanPan,
  touchMidpoint,
  touchPoint,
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

const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.01;

// A portrait photo on a tall phone — the owner's case: 400×800 window, 1200×1600 photo.
const VIEW = {
  containerWidth: 400,
  containerHeight: 800,
  imageWidth: 1200,
  imageHeight: 1600,
};
// scanPageFrame at these numbers: zoom 1 → 400×533 (centred at y = 133.5); zoom 2 → 800×1067.

/** THE PAGE IS PANNED IN TWO DIMENSIONS: a positioned box driven by the clamped pan. */
function pageIsPanned(source: string): boolean {
  const src = maskComments(source);
  return (
    src.includes('clampScanPan(') &&
    src.includes('livePan.current.x + moved.x') &&
    src.includes('livePan.current.y + moved.y') &&
    src.includes('style={[baseStyles.zoomPageBox, { left: shownPan.x, top: shownPan.y }]}')
  );
}

/** ONE FINGER PANS AN ENLARGED PAGE — claimed on MOVE, only while zoomed. */
function dragClaimsTheEnlargedPage(source: string): boolean {
  const src = maskComments(source);
  return (
    src.includes('onMoveShouldSetPanResponderCapture: (e, g) =>') &&
    src.includes('liveZoom.current > 1 && (Math.abs(g.dx) > 2 || Math.abs(g.dy) > 2)') &&
    src.includes('if (liveZoom.current <= 1) return;')
  );
}

/** THE TAP CENTRES ON THE TAPPED POINT: the tap's own location drives the pan. */
function tapCentresOnTheFocalPoint(source: string): boolean {
  const src = maskComments(source);
  return (
    src.includes('tapZoomScanPan({') &&
    src.includes('tapX: event.nativeEvent.locationX') &&
    src.includes('tapY: event.nativeEvent.locationY') &&
    src.includes('onPress={handleTap}')
  );
}

/** A PINCH ANCHORS ITS FOCAL POINT: the fingers' midpoint drives the pan. */
function pinchAnchorsTheFingers(source: string): boolean {
  const src = maskComments(source);
  return (
    src.includes('touchMidpoint(touches)') &&
    src.includes('pinchZoomScanPan({') &&
    src.includes('tapX: focal.x')
  );
}

/** TAP-TO-FIT RESETS THE PAN cleanly (no leftover pan from the enlargement). */
function tapToFitResetsThePan(source: string): boolean {
  const src = maskComments(source);
  return /if \(zoom <= 1\) \{\s*livePan\.current = \{ x: 0, y: 0 \};\s*setPan\(\{ x: 0, y: 0 \}\);\s*\}/.test(
    src,
  );
}

/** The ScanZoomPage component's own slice of the file (comments masked). */
function zoomPageSlice(source: string): string {
  const src = maskComments(source);
  const start = src.indexOf('const ScanZoomPage');
  const end = src.indexOf('export const ScannedViewerScreen');
  if (start < 0 || end <= start) return '';
  return src.slice(start, end);
}

/** THE ENLARGED PAGE IS NOT A SCROLLVIEW nested in the horizontal pager. */
function pagePansWithoutAScrollView(source: string): boolean {
  const slice = zoomPageSlice(source);
  return slice.length > 0 && !slice.includes('ScrollView') && slice.includes('zoomPageBox');
}

/** THE 44pt CLOSE IS OUTSIDE THE GESTURE RECEIVER: the window's own sibling of the body. */
function closeSitsOutsideTheGestureReceiver(windowSrc: string, viewerSrc: string): boolean {
  const win = maskComments(windowSrc);
  const providerEnd = win.lastIndexOf('</ScoreWindowContext.Provider>');
  if (providerEnd < 0) return false;
  const tail = win.slice(providerEnd);
  const closeAt = tail.indexOf('testID="full-screen-score-close"');
  if (closeAt < 0) return false;
  const openAt = tail.lastIndexOf('<Pressable', closeAt);
  const closeBlock = openAt >= 0 ? tail.slice(openAt, closeAt) : '';
  return (
    closeBlock.includes('styles.floatingClose') &&
    // the window itself is never a gesture receiver, so the close cannot be swallowed
    !win.includes('panHandlers') &&
    // the scanned page does not draw its own close inside the pan viewport
    !maskComments(viewerSrc).includes('full-screen-score-close')
  );
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('vc75 (1/4) — THE PAN MATH: bounds, focal point, tap-to-fit');
// ─────────────────────────────────────────────────────────────────────────────

// A fitted page (400×533 in a 400×800 window): no pan on the width axis, centred on the height axis.
const fitted = clampScanPan({
  panX: 120,
  panY: -300,
  viewportWidth: 400,
  viewportHeight: 800,
  contentWidth: 400,
  contentHeight: 533,
});
ok('a fitted page is centred, not panned', fitted.x === 0 && near(fitted.y, 133.5), JSON.stringify(fitted));

// An enlarged page (800×1067 in a 400×800 window): pan runs 0 … viewport − content on each axis.
const at2x = { viewportWidth: 400, viewportHeight: 800, contentWidth: 800, contentHeight: 1067 };
const dragFar = clampScanPan({ panX: -99999, panY: -99999, ...at2x });
ok('a drag cannot pull the page past its far edge', dragFar.x === -400 && dragFar.y === -267, JSON.stringify(dragFar));
const dragBack = clampScanPan({ panX: 99999, panY: 99999, ...at2x });
ok('a drag cannot pull the page past its near edge', dragBack.x === 0 && dragBack.y === 0, JSON.stringify(dragBack));
const dragMid = clampScanPan({ panX: -120, panY: -60, ...at2x });
ok('a drag inside the bounds is kept where the finger put it', dragMid.x === -120 && dragMid.y === -60, JSON.stringify(dragMid));
const junkPan = clampScanPan({ panX: NaN, panY: 'junk', ...at2x });
ok('a junk pan reads as 0, never NaN', junkPan.x === 0 && junkPan.y === 0, JSON.stringify(junkPan));

// DOUBLE-TAP ON THE TAPPED POINT: tap at (300, 400) of the 400×800 window at 2×.
const tapOff = tapZoomScanPan({ tapX: 300, tapY: 400, fromZoom: 1, toZoom: 2, panX: 0, panY: 133.5, ...VIEW });
// The tapped page point (300, 266.5) is drawn at 2× → (600, 533); it must land at the window's centre (200, 400).
ok('the tapped point is centred at 2× — x', near(600 + tapOff.x, 200), `panX=${tapOff.x}`);
ok('the tapped point is centred at 2× — y', near(533 + tapOff.y, 400), `panY=${tapOff.y}`);
ok('the centred tap pan stays inside the page bounds', tapOff.x === -400 && tapOff.y === -133, JSON.stringify(tapOff));

const tapCentre = tapZoomScanPan({ tapX: 200, tapY: 400, fromZoom: 1, toZoom: 2, panX: 0, panY: 133.5, ...VIEW });
ok('a tap on the middle of the page opens on the middle of the page', near(400 + tapCentre.x, 200) && near(533 + tapCentre.y, 400), JSON.stringify(tapCentre));

const tapCorner = tapZoomScanPan({ tapX: 5, tapY: 5, fromZoom: 1, toZoom: 2, panX: 0, panY: 133.5, ...VIEW });
ok('a tap at the page corner stops at the page edge, never leaves a gap', tapCorner.x === 0 && tapCorner.y === 0, JSON.stringify(tapCorner));

// TAP-TO-FIT: the second tap lands on the fitted, centred page whatever the pan was.
const fitAgain = tapZoomScanPan({ tapX: 300, tapY: 400, fromZoom: 2, toZoom: 1, panX: -400, panY: -133, ...VIEW });
ok('tap-to-fit lands back on the fitted page', fitAgain.x === 0 && near(fitAgain.y, 133.5), JSON.stringify(fitAgain));

// PINCH: the point under the fingers stays under the fingers.
const pinchOut = pinchZoomScanPan({ tapX: 300, tapY: 400, fromZoom: 1, toZoom: 2, panX: 0, panY: 133.5, ...VIEW });
ok('a pinch keeps the page point under the fingers (x)', near(600 + pinchOut.x, 300), `panX=${pinchOut.x}`);
ok('a pinch keeps the page point under the fingers (y)', near(533 + pinchOut.y, 400), `panY=${pinchOut.y}`);
const pinchIn = pinchZoomScanPan({ tapX: 200, tapY: 400, fromZoom: 2, toZoom: 1, panX: -200, panY: -133, ...VIEW });
ok('pinching back to the fit lands on the fitted page', pinchIn.x === 0 && near(pinchIn.y, 133.5), JSON.stringify(pinchIn));
const pinchClamped = pinchZoomScanPan({ tapX: 390, tapY: 790, fromZoom: 1, toZoom: 2, panX: 0, panY: 133.5, ...VIEW });
ok('a pinch near the edge is clamped, not thrown off screen', pinchClamped.x <= 0 && pinchClamped.x >= -400 && pinchClamped.y <= 0 && pinchClamped.y >= -267, JSON.stringify(pinchClamped));

// JUNK: a tap or pinch with no window is an empty pan, never NaN.
const noWindow = tapZoomScanPan({});
ok('a tap with no window is a zero pan, never NaN', noWindow.x === 0 && noWindow.y === 0, JSON.stringify(noWindow));

// THE FINGERS.
const mid = touchMidpoint([
  { locationX: 100, locationY: 50, pageX: 1100, pageY: 1050 },
  { locationX: 200, locationY: 150, pageX: 1200, pageY: 1150 },
]);
ok('the pinch midpoint is the midpoint of the two fingers, in viewport dp', mid.x === 150 && mid.y === 100, JSON.stringify(mid));
ok('one finger is no midpoint', touchMidpoint([{ locationX: 1, locationY: 2 }]).x === 0 && touchMidpoint(null).x === 0);
const pageOnly = touchMidpoint([{ pageX: 10, pageY: 20 }, { pageX: 30, pageY: 40 }]);
ok('a touch without locationX falls back to pageX', pageOnly.x === 20 && pageOnly.y === 30, JSON.stringify(pageOnly));
const pt = touchPoint({ locationX: 5, locationY: 6 });
ok('one finger reads its viewport position', pt.x === 5 && pt.y === 6, JSON.stringify(pt));
const noPoint = touchPoint(undefined);
ok('a missing finger is (0,0), never NaN', noPoint.x === 0 && noPoint.y === 0);

// ─────────────────────────────────────────────────────────────────────────────
console.log('\nvc75 (2/4) — THE WIRING (read from the .tsx at runtime)');
// ─────────────────────────────────────────────────────────────────────────────

const viewer = read('src/screens/ScannedViewerScreen.tsx');
const windowSrc = read('src/components/FullScreenScore.tsx');

ok('the scanned viewer was read', viewer.length > 4000, `${viewer.length} bytes`);
ok('the full-screen window was read', windowSrc.length > 4000, `${windowSrc.length} bytes`);

ok('the enlarged page is panned in two dimensions by the clamped pan', pageIsPanned(viewer));
ok('one finger drags the enlarged page (claimed on move, only while zoomed)', dragClaimsTheEnlargedPage(viewer));
ok('a tap centres the page on the point tapped', tapCentresOnTheFocalPoint(viewer));
ok('a pinch anchors the page under the fingers', pinchAnchorsTheFingers(viewer));
ok('tap-to-fit resets the pan cleanly', tapToFitResetsThePan(viewer));
ok('the enlarged page is not a ScrollView inside the pager', pagePansWithoutAScrollView(viewer));
ok('the 44pt close sits outside the gesture receiver', closeSitsOutsideTheGestureReceiver(windowSrc, viewer));

// ─────────────────────────────────────────────────────────────────────────────
console.log('\nvc75 (3/4) — THE GUARD BITES (mutations against the real predicates)');
// ─────────────────────────────────────────────────────────────────────────────

const staticBox = viewer
  .split('style={[baseStyles.zoomPageBox, { left: shownPan.x, top: shownPan.y }]}')
  .join('style={baseStyles.zoomPageBox}');
ok('MUTATION: a page that is drawn but not positioned fails the scan', staticBox !== viewer && pageIsPanned(staticBox) === false);

const noDragDelta = viewer.split('livePan.current.x + moved.x').join('0').split('livePan.current.y + moved.y').join('0');
ok('MUTATION: a drag that does not move the page fails the scan', noDragDelta !== viewer && pageIsPanned(noDragDelta) === false);

const neverClaimsDrag = viewer
  .split('liveZoom.current > 1 && (Math.abs(g.dx) > 2 || Math.abs(g.dy) > 2)')
  .join('false');
ok('MUTATION: a one-finger drag the responder never claims fails the scan', neverClaimsDrag !== viewer && dragClaimsTheEnlargedPage(neverClaimsDrag) === false);

const tapWithoutFocal = viewer.split('tapX: event.nativeEvent.locationX').join('tapX: 0');
ok('MUTATION: a double-tap that ignores where the user tapped fails the scan', tapWithoutFocal !== viewer && tapCentresOnTheFocalPoint(tapWithoutFocal) === false);

const pinchWithoutFocal = viewer.split('tapX: focal.x').join('tapX: 0');
ok('MUTATION: a pinch that drops its focal point fails the scan', pinchWithoutFocal !== viewer && pinchAnchorsTheFingers(pinchWithoutFocal) === false);

const noFitReset = viewer.split('if (zoom <= 1) {').join('if (false) {');
ok('MUTATION: a tap-to-fit that leaves the old pan behind fails the scan', noFitReset !== viewer && tapToFitResetsThePan(noFitReset) === false);

const scrollBack = viewer.split('<View pointerEvents="none"').join('<ScrollView pointerEvents="none"');
ok('MUTATION: a ScrollView back inside the zoom page fails the scan', scrollBack !== viewer && pagePansWithoutAScrollView(scrollBack) === false);

const receiverAroundWindow = windowSrc
  .split('      <View\n        style={[\n          styles.root,')
  .join('      <View {...({ panHandlers: [] } as any)}\n        style={[\n          styles.root,');
ok(
  'MUTATION: a gesture receiver wrapping the whole window (close included) fails the scan',
  receiverAroundWindow !== windowSrc && closeSitsOutsideTheGestureReceiver(receiverAroundWindow, viewer) === false,
);

if (failures > 0) {
  console.log(`\nvc75ScanZoomPan: ${failures} FAILED`);
  process.exit(1);
}
console.log('\nvc75ScanZoomPan: all passed');
