/**
 * SCORE READER — BOTH PDF READERS ROTATE, AND THE WHOLE PAGE FITS (A2/A3/A4).
 *
 * The owner's device pass found the score still not rotating in Home and a
 * Library score still cut off. Three earlier fixes had all landed on
 * `FullScreenScore` / `AbcScoreView` — the ABC renderer, which neither Home nor
 * Library uses. The two surfaces the owner actually sees are DIFFERENT renderers:
 *
 *   • Home / Piece Detail / Recognition → `components/ScoreViewer.tsx` (pdf.js in
 *     a WebView, inside a full-screen Modal)
 *   • Library → `screens/PdfViewerScreen.tsx` (native `react-native-pdf`)
 *
 * and neither of them took an orientation lock, while `App.tsx` pins every
 * handset to PORTRAIT_UP once at startup. That is the whole defect: the lock
 * existed (`services/scoreWindow.scoreWindowOrientationPlan`) and only one window
 * used it; and the native reader asked for `fitPolicy={0}` ("fit width"), which
 * clips a portrait page instead of fitting it.
 *
 * WHAT THIS SUITE PINS — one source-scan per reader, no emulator:
 *   1. each reader takes the SAME both-ways lock through the shipped plan, and
 *      hands the previous lock back when it closes;
 *   2. the native reader fits the whole page (`fitPolicy={2}`, never `{0}`);
 *   3. both facts are scan-visible only in real code — a commented-out lock or a
 *      commented-out `fitPolicy` does not count.
 *
 * The scans read the `.tsx` at RUNTIME, so a mutation needs no recompile: put
 * `fitPolicy={0}` back (or delete the effect) and this suite goes red.
 */
import { maskComments } from '../src/services/modalBackContract';
import { SCORE_WINDOW_ORIENTATION_LOCK } from '../src/services/scoreWindow';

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
console.log('A2/A3 — DOES THIS READER TAKE THE SHIPPED WINDOW LOCK, AND HAND IT BACK?');
// ─────────────────────────────────────────────────────────────────────────────

/**
 * THE LOCK CONTRACT, as source text. Every clause is a thing the pre-fix readers
 * did NOT have, and each one is needed for the fix to actually work:
 *   • the orientation service is imported at all;
 *   • the lock comes from `scoreWindowOrientationPlan` — the ONE rule, not a
 *     hand-rolled string (the plan's `open` is ALL_BUT_UPSIDE_DOWN; a bare
 *     `unlockAsync()` on open is the bug this replaces, because it defers to the
 *     device's auto-rotate setting, which is off on a portrait-locked phone);
 *   • the previous lock is remembered and put back, so closing the reader returns
 *     the app upright (A3);
 *   • exactly ONE `unlockAsync()` remains, and it is the "nothing was readable"
 *     restore branch — never the open path.
 */
function readerTakesWindowLock(source: string): boolean {
  const src = maskComments(source);
  const unlocks = src.split('unlockAsync(').length - 1;
  return (
    src.indexOf("from 'expo-screen-orientation'") >= 0 &&
    src.indexOf('scoreWindowOrientationPlan(') >= 0 &&
    src.indexOf('getOrientationLockAsync(') >= 0 &&
    src.indexOf('plan.open') >= 0 &&
    src.indexOf('lockAsync(') >= 0 &&
    src.indexOf('priorLock.current = plan.close') >= 0 &&
    // vc69 E: ZERO unlocks on the reader path. The restore takes an explicit lock
    // (`plan.close` is always a real lock), because an unlock defers to the
    // device's auto-rotate switch and that is OFF on the owner's handset.
    unlocks === 0
  );
}

/** The native reader must fit the WHOLE page — `2` (fit both), never `0` (fit width). */
function readerFitsWholePage(source: string): boolean {
  const src = maskComments(source);
  return src.indexOf('fitPolicy={2}') >= 0 && src.indexOf('fitPolicy={0}') < 0;
}

// ── PRE-FIX FIXTURES, verbatim from master 6f5c1ee ────────────────────────────
// Both are asserted to FAIL, so the scan is proven to be looking at the defect
// and not merely at "some source".
const PRE_FIX_SCORE_VIEWER = `
export const ScoreViewer: React.FC<ScoreViewerProps> = ({ url, title, onClose }) => {
  const { styles, theme } = useThemedStyles(baseStyles);
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <WebView ref={webViewRef} source={{ html: pdfHtml }} style={styles.webview} />
    </Modal>
  );
};
`;

const PRE_FIX_PDF_READER = `
      {uri ? (
        <Pdf
          ref={pdfRef}
          source={{ uri }}
          onLoadComplete={handleLoadComplete}
          page={page}
          enablePaging
          fitPolicy={0}
          style={styles.pdf}
        />
      ) : null}
`;

// A HALF FIX: it reads the previous lock and then UNLOCKS on open — the exact
// mechanism the plan warns about. It must fail, or the guard is blind to the
// mistake that has been made twice already.
const HALF_FIX_UNLOCK_ON_OPEN = `
import * as ScreenOrientation from 'expo-screen-orientation';
useEffect(() => {
  const go = async () => {
    const prior: unknown = await ScreenOrientation.getOrientationLockAsync();
    await ScreenOrientation.unlockAsync();
  };
  void go();
}, []);
`;

// A COMMENTED-OUT fix is not a fix: maskComments must blank both of these.
const COMMENTED_OUT = `
// await ScreenOrientation.lockAsync(plan.open);
/* fitPolicy={2} */
const fitPolicy = 0;
`;

ok(
  'the pre-fix ScoreViewer fails the lock scan (this is the defect)',
  readerTakesWindowLock(PRE_FIX_SCORE_VIEWER) === false,
);
ok(
  'the pre-fix PdfViewer fits width, not the page',
  readerFitsWholePage(PRE_FIX_PDF_READER) === false,
  'fitPolicy={0} passed the fit scan — the scan is blind',
);
ok(
  'a half fix that unlocks on open still fails the lock scan',
  readerTakesWindowLock(HALF_FIX_UNLOCK_ON_OPEN) === false,
  'an unlock on the open path passed — the scan is blind',
);
ok(
  'a commented-out lock and fitPolicy do not count as the fix',
  readerTakesWindowLock(COMMENTED_OUT) === false &&
    readerFitsWholePage(COMMENTED_OUT) === false,
);

// ─────────────────────────────────────────────────────────────────────────────
console.log('THE TWO READERS THE OWNER ACTUALLY SEES');
// ─────────────────────────────────────────────────────────────────────────────

const scoreViewerSrc = read('src/components/ScoreViewer.tsx');
const pdfReaderSrc = read('src/screens/PdfViewerScreen.tsx');

// FLOORS — a broken read must not pass vacuously.
ok(
  'both reader sources were actually read',
  scoreViewerSrc.length > 2000 && pdfReaderSrc.length > 2000,
  `ScoreViewer=${scoreViewerSrc.length} PdfViewerScreen=${pdfReaderSrc.length} bytes`,
);
// vc70: the plan carries the NAME of an enum member; the readers resolve it with
// `ScreenOrientation.OrientationLock[name]`. The membership proof lives in
// scripts/vc70OrientationLock.test.ts.
ok(
  'the one lock the plan asks for is the sensor-driven member ALL (vc70)',
  SCORE_WINDOW_ORIENTATION_LOCK === 'ALL',
  `got ${SCORE_WINDOW_ORIENTATION_LOCK}`,
);

// MUTATION: delete the lock effect from ScoreViewer.tsx — this fails, and Home's
// sheet is back to being pinned upright by App.tsx's startup lock.
ok(
  'Home/Piece Detail/Recognition reader (ScoreViewer) takes the window lock',
  readerTakesWindowLock(scoreViewerSrc),
  'ScoreViewer.tsx has no orientation plan / no restore of the previous lock',
);

// MUTATION: delete the lock effect from PdfViewerScreen.tsx — this fails, and a
// Library score cannot rotate.
ok(
  'Library reader (PdfViewerScreen) takes the window lock',
  readerTakesWindowLock(pdfReaderSrc),
  'PdfViewerScreen.tsx has no orientation plan / no restore of the previous lock',
);

// MUTATION: put `fitPolicy={0}` back — this fails, and a Library page is clipped
// at the footer again ("opening full score shows a cut-off score").
ok(
  'Library reader fits the whole page instead of clipping it',
  readerFitsWholePage(pdfReaderSrc),
  'PdfViewerScreen.tsx is back on fitPolicy={0} (fit width) or lost the prop',
);

// The two readers must use the SAME rule, not two hand-rolled locks — that is the
// split that produced three fixes on a renderer the owner never saw.
ok(
  'both readers take their lock from the same shipped plan',
  maskComments(scoreViewerSrc).indexOf('scoreWindowOrientationPlan(prior)') >= 0 &&
    maskComments(pdfReaderSrc).indexOf('scoreWindowOrientationPlan(prior)') >= 0,
);

if (failures > 0) {
  console.log(`\nscoreReaderOrientation: ${failures} FAILED`);
  process.exit(1);
}
console.log('\nscoreReaderOrientation: all passed');
