/**
 * readerPlateGeometry.test.ts — QUEUE ITEM 3: the reader shows the whole piece.
 *
 * THE OWNER'S DEVICE PASS, STEP 3. Open a piece → "View full score" → two bars,
 * and nothing below them; scrolling moves 16 dp and stops. (Brief:
 * /home/team/shared/READER-GEOMETRY-SPEC.md.)
 *
 * WHAT WAS WRONG. The wrap was right — the D40 floor allows two bars a system on a
 * 369 dp plate and must not be loosened. The WINDOW was wrong: `AbcScoreView` gave
 * a reader plate `Math.max(ABC_MIN_HEIGHT, viewport)`, ONE VIEWPORT TALL, a number
 * that never consulted the document. The reader's own scroller then had the plate
 * plus its 16 dp bottom padding to travel over — the measured 16 dp — and every
 * system below the first was drawn and unreachable.
 *
 * THE INVARIANT THIS SUITE PINS (not the number):
 *   1. the plate's height is the DOCUMENT's, not a constant independent of it;
 *   2. the reader's scroller reaches the LAST SYSTEM — the plate is at least as
 *      tall as the document, and the scroller that carries it is given no fixed
 *      content height;
 *   3. the drag belongs to that scroller, so the native WebView cannot swallow it.
 *
 * IT IS RED ON THE PRE-FIX CODE: with the component back to `Math.max(ABC_MIN_HEIGHT,
 * viewport)` and `reader ? true`, section 3 fails on `abcReaderPlateHeight`, on the
 * measured height and on the gesture owner; with the plate rule mutated to return
 * the viewport, section 1 fails. The in-suite mutation probes at the end run the
 * same predicates over a mutated copy of the real source, so a predicate that
 * cannot bite is visible HERE instead of on the owner's phone.
 *
 * Plain Node, no react-native, no network. Run with: npm run test:tier1
 */
import {
  ABC_HEIGHT_REPORT_MAX,
  ABC_READER_MAX_HEIGHT,
  ABC_READER_VIEWPORT_FALLBACK,
  ABC_SCORE_MIN_HEIGHT,
  abcReaderPlateHeight,
} from '../src/services/scoreHeight';

// The tier1 tsconfig compiles with `types: []`, so there are no Node typings —
// same convention as the repo's other source-scan suites.
declare const require: (name: string) => any;
declare const process: { cwd(): string; exit(code: number): void };
declare const console: { log(...args: unknown[]): void };

const fs = require('fs');
const path = require('path');

let failures = 0;
let checks = 0;
function ok(name: string, condition: boolean, detail?: string): void {
  checks++;
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

// The gate compiles this file to /tmp/tier1-test/scripts, so `__dirname` is not
// the repo: the source scans resolve against the working directory (the gate runs
// from the repo root), like every other source-scan suite here.
const root = process.cwd();
function read(rel: string): string {
  return String(fs.readFileSync(path.join(root, rel), 'utf8'));
}

const VIEW = read('src/components/AbcScoreView.tsx');
const SCREEN = read('src/screens/TransposedScoreReaderScreen.tsx');

/**
 * The source WITHOUT its comments. Every predicate below is about CODE, and the
 * fix's own comments quote the defect it removed — a scan that read them would
 * "find" the old expression in the note explaining it is gone.
 */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

const VIEW_CODE = stripComments(VIEW);
const SCREEN_CODE = stripComments(SCREEN);

/** The reader branch of `appliedHeight` — the plate's height rule, as source. */
function readerPlateBranch(view: string): string {
  const start = view.indexOf('const appliedHeight = reader');
  if (start < 0) return '';
  const end = view.indexOf('const viewerInteractive', start);
  return end < 0 ? view.slice(start) : view.slice(start, end);
}

/** THE PLATE IS THE DOCUMENT: the reader branch asks the plate rule for it. */
function plateIsTheDocument(view: string): boolean {
  const branch = readerPlateBranch(view);
  return branch.includes('abcReaderPlateHeight') && branch.includes('measured.height');
}

/** TODAY'S DEFECT, as source: a plate that is one viewport tall, always. */
function plateIsAFixedViewport(view: string): boolean {
  return view.includes('Math.max(ABC_MIN_HEIGHT, viewport)');
}

/** THE DRAG BELONGS TO THE PAGE SCROLLER while a reader is open. */
function readerIsPageScrolled(view: string): boolean {
  return /const viewerInteractive = reader \? false :/.test(view);
}

/** The screen's scroller block (the ScrollView that carries the plate). */
function scrollerBlock(screen: string): string {
  const start = screen.indexOf('<ScrollView');
  if (start < 0) return '';
  const end = screen.indexOf('</ScrollView>', start);
  return end < 0 ? screen.slice(start) : screen.slice(start, end);
}

/** The `scrollContent` style block (a fixed height here would cap the travel). */
function scrollContentStyle(screen: string): string {
  const start = screen.indexOf('scrollContent: {');
  if (start < 0) return '';
  const end = screen.indexOf('}', start);
  return end < 0 ? screen.slice(start) : screen.slice(start, end);
}

/** THE SCROLLER REACHES THE LAST SYSTEM: the plate sits in it, unpinned. */
function screenScrollsThePlate(screen: string): boolean {
  const block = scrollerBlock(screen);
  const style = scrollContentStyle(screen);
  return (
    block.length > 0 &&
    block.includes('<AbcScoreView') &&
    block.includes('contentContainerStyle={styles.scrollContent}') &&
    style.length > 0 &&
    !/height\s*:/.test(style) &&
    !/[\s{]height=\{/.test(block)
  );
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('READER PLATE (1/3) — the plate is the document, not the viewport');
// ─────────────────────────────────────────────────────────────────────────────

const VIEWPORT = 620; // a phone's score area under the reader's header and footer

// A document at every size the app can meet, with the plate it must be given.
// The numbers are EXAMPLES; the invariant is the shape of the answer.
const documents: Array<{ doc: number | null; plate: number; why: string }> = [
  { doc: 1200, plate: 1200, why: 'a short piece: the plate is its full height' },
  { doc: 2400, plate: 2400, why: 'a melody: the plate is its full height' },
  { doc: ABC_READER_MAX_HEIGHT, plate: ABC_READER_MAX_HEIGHT, why: 'at the reader box ceiling' },
  {
    doc: ABC_READER_MAX_HEIGHT + 1,
    plate: ABC_READER_MAX_HEIGHT + 1,
    why: 'one pixel past the box ceiling is NOT clipped — the ceiling is a box rule, not a plate rule',
  },
  { doc: 9000, plate: 9000, why: 'a real work taller than 4000 stays whole and scrollable' },
  { doc: 10, plate: ABC_SCORE_MIN_HEIGHT, why: 'a tiny document keeps the visible floor' },
  { doc: null, plate: VIEWPORT, why: 'unmeasured: the visible area, so a staff shows at once' },
  { doc: 0, plate: VIEWPORT, why: 'a junk report is not a measurement' },
  {
    doc: ABC_HEIGHT_REPORT_MAX + 500000,
    plate: ABC_HEIGHT_REPORT_MAX,
    why: 'a runaway report cannot grow the page without end',
  },
];

ok('the document table is not empty (a sweep that covers nothing cannot pass)', documents.length > 0);
for (const row of documents) {
  ok(
    `doc ${String(row.doc)} → plate ${row.plate} (${row.why})`,
    abcReaderPlateHeight({ measuredHeight: row.doc, viewportHeight: VIEWPORT }) === row.plate,
    `saw ${abcReaderPlateHeight({ measuredHeight: row.doc, viewportHeight: VIEWPORT })}`,
  );
}

// THE INVARIANT, STATED WITHOUT A NUMBER: the plate is not a constant independent
// of the document. MUTATION: `return viewport;` and these two go red while every
// single-document row above still passes at one size.
ok(
  'the plate GROWS with the document (two sizes, two plates)',
  abcReaderPlateHeight({ measuredHeight: 2400, viewportHeight: VIEWPORT }) !==
    abcReaderPlateHeight({ measuredHeight: 9000, viewportHeight: VIEWPORT }),
);
ok(
  'the plate is never just the viewport once the document has measured itself',
  abcReaderPlateHeight({ measuredHeight: 2400, viewportHeight: VIEWPORT }) !== VIEWPORT,
);

// THE SECOND HALF OF THE INVARIANT: nothing is hidden below the plate, so the
// scroller that carries it reaches the last system. (A report past the sanity
// ceiling is bounded on purpose — that row is the runaway guard, not a size.)
const measured = documents.filter(
  (row) => row.doc !== null && row.doc > 0 && row.doc <= ABC_HEIGHT_REPORT_MAX,
);
ok(
  `the plate is at least the document for all ${measured.length} measured sizes`,
  measured.every(
    (row) =>
      abcReaderPlateHeight({ measuredHeight: row.doc, viewportHeight: VIEWPORT }) >=
      Number(row.doc),
  ),
);

// A junk viewport still cannot collapse the plate to nothing.
ok(
  'an unusable viewport and no measurement fall back to a visible box',
  abcReaderPlateHeight({ measuredHeight: null, viewportHeight: 0 }) ===
    ABC_READER_VIEWPORT_FALLBACK,
  `saw ${abcReaderPlateHeight({ measuredHeight: null, viewportHeight: 0 })}`,
);

// ─────────────────────────────────────────────────────────────────────────────
console.log('READER PLATE (2/3) — the reader screen scrolls the plate to its end');
// ─────────────────────────────────────────────────────────────────────────────

ok('the reader hosts the plate inside its own scroller', screenScrollsThePlate(SCREEN_CODE));
ok(
  'the scroller is a ScrollView, not a fixed-height box',
  scrollerBlock(SCREEN_CODE).length > 0 && !/[\s{]height=\{/.test(scrollerBlock(SCREEN_CODE)),
);
ok(
  'the reader screen passes no plate height of its own',
  !/[\s{]height=\{/.test(SCREEN.slice(SCREEN.indexOf('<AbcScoreView'), SCREEN.indexOf('<AbcScoreView') + 400)),
);
ok(
  'the reader measures its score area for the first frame',
  SCREEN_CODE.includes('setScoreAreaHeight(Math.round(layout.nativeEvent.layout.height))'),
);

// ─────────────────────────────────────────────────────────────────────────────
console.log('READER PLATE (3/3) — the wiring, read from the real files');
// ─────────────────────────────────────────────────────────────────────────────

ok('AbcScoreView imports the plate rule', VIEW_CODE.includes('abcReaderPlateHeight,'));
ok(
  'the reader plate is the DOCUMENT’s height (not one viewport)',
  plateIsTheDocument(VIEW_CODE),
  'the reader branch of appliedHeight does not ask abcReaderPlateHeight for the measured height',
);
ok(
  'the fixed one-viewport plate is gone',
  !plateIsAFixedViewport(VIEW_CODE),
  'Math.max(ABC_MIN_HEIGHT, viewport) is still the reader plate',
);
ok('a reader hands the drag to the page scroller', readerIsPageScrolled(VIEW_CODE));
ok('the WebView’s scroll still follows the gesture owner', VIEW_CODE.includes('scrollEnabled={viewerInteractive}'));
ok('the reader still passes wholeWork', SCREEN_CODE.includes('wholeWork'));

// ─────────────────────────────────────────────────────────────────────────────
console.log('READER PLATE — mutation probes (each predicate MUST fail on the defect)');
// ─────────────────────────────────────────────────────────────────────────────

// The pre-fix component, rebuilt from the real source: today's plate rule and
// today's gesture owner. Every predicate above must go red on it.
const preFix = VIEW.replace(
  readerPlateBranch(VIEW),
  'const appliedHeight = reader\n    ? Math.max(ABC_MIN_HEIGHT, viewport)\n    : null;\n  ',
).replace('const viewerInteractive = reader ? false :', 'const viewerInteractive = reader ? true :');

ok(
  'MUTATION: today’s fixed one-viewport plate fails `plateIsTheDocument`',
  !plateIsTheDocument(stripComments(preFix)) && preFix !== VIEW,
);
ok(
  'MUTATION: today’s plate is detected as a fixed viewport',
  plateIsAFixedViewport(stripComments(preFix)),
);
ok(
  'MUTATION: today’s `reader ? true` fails the gesture-owner predicate',
  !readerIsPageScrolled(stripComments(preFix)),
);

// The plate rule returning the viewport (i.e. the old rule, moved into the pure
// module) is caught by the invariant rows, not by the single-size rows.
function fixedViewportPlate(_input: { measuredHeight: unknown; viewportHeight: unknown }): number {
  return VIEWPORT;
}
ok(
  'MUTATION: a plate that ignores the document fails the growth invariant',
  fixedViewportPlate({ measuredHeight: 2400, viewportHeight: VIEWPORT }) ===
    fixedViewportPlate({ measuredHeight: 9000, viewportHeight: VIEWPORT }),
);

// A scroller whose content is pinned to the visible area caps the travel again.
const pinnedScroller = SCREEN.replace(
  scrollContentStyle(SCREEN),
  scrollContentStyle(SCREEN).replace('{', `{\n    height: 620,`),
);
ok(
  'MUTATION: a fixed-height scroller content fails the reach-the-last-system predicate',
  !screenScrollsThePlate(stripComments(pinnedScroller)) && pinnedScroller !== SCREEN,
);

// ─────────────────────────────────────────────────────────────────────────────
console.log('');
if (failures > 0) {
  console.log(`READER PLATE GEOMETRY: FAILED — ${failures} of ${checks} assertions`);
  process.exit(1);
}
console.log(`READER PLATE GEOMETRY: PASSED — ${checks} assertions, 0 failures`);
