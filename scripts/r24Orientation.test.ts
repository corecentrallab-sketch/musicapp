/**
 * R24 — BOTH PORTRAIT AND LANDSCAPE, ON EVERY DEVICE (owner 12-01).
 *
 * THE OWNER'S WORDS: *"users need to be able to use landscape — especially on
 * tablets"* and *"it should do both portrait and landscape easily"*. Scope was
 * widened the same day: not a tablet-only exception, phones too, and it should
 * just work.
 *
 * THE DEFECT THIS PINS. `App.tsx` measured the window once at mount, called a
 * device with a short side of ≥600dp a tablet, gave that device
 * `unlockAsync()` and pinned every phone to `PORTRAIT_UP`. `unlockAsync()` is not
 * "allow rotation": it hands the decision back to the DEVICE's auto-rotate
 * switch, so a tablet with that switch off never rotated — the owner's ask
 * answered by nothing. The fix is ONE lock for every device,
 * `ALL_BUT_UPSIDE_DOWN`, never an unlock.
 *
 * AND THE LAYOUT, which is the real work: in landscape the box is SHORT, so a
 * surface that stacks a header, a score and a transport runs out of room at the
 * bottom first. `services/landscapeLayout.ts` answers with one rule — the score
 * gets everything the header and the transport band do not take, and the
 * transport is anchored to the bottom thumb band, never below 44dp. This suite
 * asserts that rule directly, and then source-scans every surface that must
 * read it.
 *
 * The scans read the `.tsx` at RUNTIME (comments masked), so a mutation needs no
 * recompile: put the tablet/phone branch back, or drop `screenChrome` from a
 * surface, and this suite goes red.
 */
import { maskComments } from '../src/services/modalBackContract';
import {
  APP_ORIENTATION_LOCK,
  MIN_TOUCH_TARGET_DP,
  isLandscapeWindow,
  mediaHeightFor,
  screenChrome,
} from '../src/services/landscapeLayout';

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

// ─────────────────────────────────────────────────────────────────────────────
console.log('R24 — THE ONE LAYOUT RULE: A SHORT BOX IS STILL A WORKING BOX');
// ─────────────────────────────────────────────────────────────────────────────
const PHONE_PORTRAIT = screenChrome({ width: 360, height: 800 });
const PHONE_LANDSCAPE = screenChrome({ width: 800, height: 360 });
const TABLET_LANDSCAPE = screenChrome({ width: 1280, height: 800, topInset: 24, bottomInset: 16 });

ok('a wide window is landscape', isLandscapeWindow({ width: 800, height: 360 }));
ok('a tall window is portrait', isLandscapeWindow({ width: 360, height: 800 }) === false);
ok(
  'an unmeasurable window is answered portrait, never a landscape box that does not exist',
  isLandscapeWindow({ width: 0, height: 0 }) === false &&
    isLandscapeWindow({ width: NaN, height: 360 }) === false &&
    isLandscapeWindow(null) === false,
);
ok('a rotated phone is recognised as landscape', PHONE_LANDSCAPE.landscape && PHONE_PORTRAIT.landscape === false);

// THE SCORE IS MAXIMISED: window − insets − header − transport, in both
// orientations, and never a negative box.
ok(
  'the score gets everything the header and the transport do not take (portrait)',
  PHONE_PORTRAIT.scoreHeight === 800 - PHONE_PORTRAIT.headerHeight - PHONE_PORTRAIT.transportHeight,
  `score=${PHONE_PORTRAIT.scoreHeight} header=${PHONE_PORTRAIT.headerHeight} transport=${PHONE_PORTRAIT.transportHeight}`,
);
ok(
  'the score gets everything the header and the transport do not take (landscape)',
  PHONE_LANDSCAPE.scoreHeight === 360 - PHONE_LANDSCAPE.headerHeight - PHONE_LANDSCAPE.transportHeight,
  `score=${PHONE_LANDSCAPE.scoreHeight}`,
);
ok(
  'the safe-area insets are taken off the score box, not off the controls',
  TABLET_LANDSCAPE.scoreHeight === 800 - 24 - 16 - TABLET_LANDSCAPE.headerHeight - TABLET_LANDSCAPE.transportHeight,
  `score=${TABLET_LANDSCAPE.scoreHeight}`,
);
ok('the score still has real room on a rotated phone', PHONE_LANDSCAPE.scoreHeight >= 200, `score=${PHONE_LANDSCAPE.scoreHeight}`);
ok('a tiny window never produces a negative score box', screenChrome({ width: 320, height: 100 }).scoreHeight >= 0);

// THE TRANSPORT LIVES IN THE THUMB ZONE: bottom edge, never smaller than 44dp.
ok(
  'the transport band is never below the 44dp touch target, whatever it is asked for',
  screenChrome({ width: 800, height: 360, transportHeight: 10 }).transportHeight >= MIN_TOUCH_TARGET_DP,
);
ok(
  'the transport is anchored to the bottom edge in both orientations',
  PHONE_PORTRAIT.thumbZone.y + PHONE_PORTRAIT.thumbZone.height === 800 &&
    PHONE_LANDSCAPE.thumbZone.y + PHONE_LANDSCAPE.thumbZone.height === 360,
  `portrait=${PHONE_PORTRAIT.thumbZone.y}+${PHONE_PORTRAIT.thumbZone.height} landscape=${PHONE_LANDSCAPE.thumbZone.y}+${PHONE_LANDSCAPE.thumbZone.height}`,
);
ok(
  'the thumb zone is in the bottom half of the screen, and inside it',
  PHONE_LANDSCAPE.thumbZone.y >= 360 / 2 &&
    PHONE_LANDSCAPE.thumbZone.x + PHONE_LANDSCAPE.thumbZone.width <= 800 &&
    PHONE_LANDSCAPE.thumbZone.height >= MIN_TOUCH_TARGET_DP,
);
ok(
  'sideways the thumb zone is the right half — the hand is on the edge',
  PHONE_LANDSCAPE.thumbZone.x === 400 && PHONE_LANDSCAPE.thumbZone.width === 400,
  `x=${PHONE_LANDSCAPE.thumbZone.x} w=${PHONE_LANDSCAPE.thumbZone.width}`,
);
ok(
  'a secondary panel may never take more than half the window',
  PHONE_LANDSCAPE.accessoryMaxHeight <= 360 / 2 && TABLET_LANDSCAPE.accessoryMaxHeight <= 800 / 2,
);

// THE VIDEO FRAME: its own height upright, capped sideways so the transport
// under it stays on the same screen.
ok('upright, a video keeps its own frame height', mediaHeightFor(PHONE_PORTRAIT, 220) === 220);
const landscapeVideo = mediaHeightFor(PHONE_LANDSCAPE, 220);
ok(
  'sideways, the video frame is capped and leaves room for the transport row',
  landscapeVideo < 220 && PHONE_LANDSCAPE.scoreHeight - landscapeVideo >= MIN_TOUCH_TARGET_DP * 2,
  `frame=${landscapeVideo} score=${PHONE_LANDSCAPE.scoreHeight}`,
);
ok('a junk preferred height never produces a negative frame', mediaHeightFor(PHONE_LANDSCAPE, NaN) === 0);

// ─────────────────────────────────────────────────────────────────────────────
console.log('R24 — ONE LOCK FOR EVERY DEVICE (App.tsx)');
// ─────────────────────────────────────────────────────────────────────────────
/**
 * THE LOCK CONTRACT, as source text. Each clause is a thing the pre-fix file did
 * NOT have:
 *   • a real lock that permits BOTH orientations (`ALL_BUT_UPSIDE_DOWN`);
 *   • exactly ONE `lockAsync` and ZERO `unlockAsync` — the unlock was the bug,
 *     because it defers to the device's auto-rotate switch;
 *   • no `PORTRAIT_UP` and no tablet/phone branch (`isTablet`, `Dimensions.get`)
 *     — the split that answered the owner's landscape ask with nothing.
 */
function everyDeviceRotates(source: string): boolean {
  const src = maskComments(source);
  const locks = src.split('lockAsync(').length - 1;
  return (
    src.indexOf('APP_ORIENTATION_LOCK') >= 0 &&
    locks === 1 &&
    src.split('unlockAsync(').length - 1 === 0 &&
    src.indexOf('PORTRAIT_UP') < 0 &&
    src.indexOf('isTablet') < 0 &&
    src.indexOf('Dimensions.get') < 0
  );
}

// vc70: the constant is the NAME of an enum member, and every call site resolves it
// with `ScreenOrientation.OrientationLock[name]`. scripts/vc70OrientationLock.test.ts
// owns the proof that the name resolves to a real member of the INSTALLED enum and
// that the old `'ALL_BUT_UPSIDE_DOWN'` does not exist there.
ok(
  'the shipped lock is the sensor-driven member ALL, never the old string (vc70)',
  APP_ORIENTATION_LOCK === 'ALL',
  `got ${APP_ORIENTATION_LOCK}`,
);

// ── PRE-FIX FIXTURE, verbatim from master before this change ──────────────────
const PRE_FIX_APP = `
  useEffect(() => {
    const { width, height } = Dimensions.get('window');
    const isTablet = Math.min(width, height) >= 600;
    (async () => {
      try {
        if (isTablet) {
          await ScreenOrientation.unlockAsync();
        } else {
          await ScreenOrientation.lockAsync(
            ScreenOrientation.OrientationLock.PORTRAIT_UP
          );
        }
      } catch {}
    })();
  }, []);
`;
// A COMMENTED-OUT lock is not a lock: maskComments must blank it.
const COMMENTED_OUT = `
// await ScreenOrientation.lockAsync(OrientationLock.ALL_BUT_UPSIDE_DOWN);
/* await ScreenOrientation.unlockAsync(); */
`;

ok(
  'the pre-fix tablet/phone branch fails the lock scan (this is the defect)',
  everyDeviceRotates(PRE_FIX_APP) === false,
  'the old branch passed — the scan is blind',
);
ok(
  'a commented-out lock and a commented-out unlock do not count',
  everyDeviceRotates(COMMENTED_OUT) === false,
);

const appSource = read('App.tsx');
ok('App.tsx was actually read', appSource.length > 2000, `${appSource.length} bytes`);
ok(
  'App.tsx takes ONE both-ways lock for every device — never an unlock',
  everyDeviceRotates(appSource),
  'App.tsx still has the tablet/phone branch, a PORTRAIT_UP lock, or an unlockAsync',
);

// ─────────────────────────────────────────────────────────────────────────────
console.log('R24 — EVERY SURFACE THAT MUST SURVIVE A SHORT BOX READS THE ONE RULE');
// ─────────────────────────────────────────────────────────────────────────────
/**
 * The surfaces whose layout breaks in landscape, and what each one needs:
 *   • FullScreenScore — the window's header gives way, the body keeps the rest;
 *   • AbcScoreView — the score's viewport inside the window is the real box;
 *   • ScannedViewerScreen — the find bar is capped instead of a fixed 300dp;
 *   • PdfViewerScreen — the chrome under the page goes compact;
 *   • PracticeVideoScreen — the video frame is capped so the transport stays in
 *     the thumb zone instead of below the fold.
 */
function readsTheRule(source: string): boolean {
  const src = maskComments(source);
  return (
    src.indexOf("from '../services/landscapeLayout'") >= 0 && src.indexOf('screenChrome(') >= 0
  );
}

function layoutSurvives(source: string): boolean {
  return readsTheRule(source) && maskComments(source).indexOf('chrome.landscape') >= 0;
}

const SURFACES: Array<{ file: string; label: string; scan: (source: string) => boolean }> = [
  { file: 'src/components/FullScreenScore.tsx', label: 'the full-screen score window', scan: layoutSurvives },
  { file: 'src/components/AbcScoreView.tsx', label: 'the ABC score renderer', scan: readsTheRule },
  { file: 'src/screens/ScannedViewerScreen.tsx', label: 'the scanned-page viewer', scan: readsTheRule },
  { file: 'src/screens/PdfViewerScreen.tsx', label: 'the Library PDF reader', scan: layoutSurvives },
  { file: 'src/screens/PracticeVideoScreen.tsx', label: 'the practice-video transport', scan: readsTheRule },
];

for (const surface of SURFACES) {
  const source = read(surface.file);
  ok(`${surface.file} was actually read`, source.length > 1500, `${source.length} bytes`);
  ok(`${surface.label} lays itself out in both orientations`, surface.scan(source), 'it does not read services/landscapeLayout');
}

// The transport one has its own rule: the video frame is capped, not fixed.
const scannedViewerSource = maskComments(read('src/screens/ScannedViewerScreen.tsx'));
ok(
  'the scanned page caps its find bar by the rule instead of a fixed 300dp',
  scannedViewerSource.indexOf('chrome.accessoryMaxHeight') >= 0,
  'the find bar is back to a fixed height, so the page it serves is squeezed to a strip sideways',
);

function videoFrameFollowsTheRule(source: string): boolean {
  const src = maskComments(source);
  return src.indexOf('mediaHeightFor(') >= 0 && src.indexOf('{ height: videoFrameHeight }') >= 0;
}

const practiceVideo = read('src/screens/PracticeVideoScreen.tsx');
ok(
  'the practice video frame is sized by the rule, not by a fixed 220',
  videoFrameFollowsTheRule(practiceVideo),
  'the video frame is back to a fixed height, so the transport falls below the fold sideways',
);
// PRE-FIX FIXTURE for that scan: the old, fixed style.
const PRE_FIX_VIDEO = `
  video: { width: '100%', height: 220, backgroundColor: colors.text.primary, borderRadius: radius.card},
  <Video ref={videoRef} style={styles.video} />
`;
ok('the pre-fix fixed-height video frame fails the same scan', videoFrameFollowsTheRule(PRE_FIX_VIDEO) === false);

if (failures > 0) {
  console.log(`\nr24Orientation: ${failures} FAILED`);
  process.exit(1);
}
console.log('\nr24Orientation: all passed');
