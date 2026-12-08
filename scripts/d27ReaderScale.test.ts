/**
 * D27 GUARDS — the full-screen reader draws notation the owner can read, and the
 * CARD is untouched.
 *
 * Every guard here is proved to bite by mutation (see the run recorded in the
 * PR): break the property it names and it fails.
 *
 * Source-scan style, like the rest of this repo's UI contracts: the assertions
 * are about the SHAPE of the two documents and about which call sites ask for
 * the reader, because that is where D27 actually lives.
 */
import { generateAbcHtml, generateAbcReaderHtml, readerLayout, READER_MIN_SCALE, READER_SCALE, WRAP_MIN_BAR_WIDTH_PX, wrapLayout } from '../src/services/abcHtml';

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

// The gate compiles this file to /tmp/tier1-test/scripts, so `__dirname` is not
// the repo: the source-scan reads resolve against the working directory, like
// every other UI contract suite in this repo (the gate runs from the repo root).
const root = process.cwd();
function read(rel: string): string {
  return String(fs.readFileSync(path.join(root, rel), 'utf8'));
}

const abc = 'X:1\nT:t\nM:4/4\nL:1/8\nK:C\nCDEF GABc|\n';
const card = generateAbcHtml(abc);
const reader = generateAbcReaderHtml(abc);

/**
 * THE RENDER CALL'S OWN OPTIONS. The documents also carry the whole abcjs
 * bundle inline, so a naive `includes('scale')` would match the RENDERER and
 * pass (or fail) for a reason that has nothing to do with us. Every assertion
 * below looks only at what we hand `renderAbc`.
 */
function renderOptions(document: string): string {
  const start = document.indexOf("renderAbc('paper', abc, {");
  if (start < 0) return '';
  const end = document.indexOf('});', start);
  return end < 0 ? '' : document.slice(start, end);
}

const cardOptions = renderOptions(card);
const readerOptions = renderOptions(reader);

console.log('D27 — reader scale and card invariance');

// ── 1. THE READER DOCUMENT IS DRAWN BIGGER, AND NOT RESPONSIVE. ─────────────
// vc69 C: abcjs applies `scale` as a CSS transform on the <svg> — measured, not
// assumed: at `scale: 1.8` a 32-bar take drew 679 px wide inside a 377 px paper
// and the document reported a height 1.8× too small. So the wrapped reader
// document renders at `scale: 1` and does the D27 enlargement the honest way: it
// lays the music out at `paperWidth / SCALE` and then stretches the finished
// drawing to the paper. THE FLOOR LIVES ON `SCALE` — the factor the marks are
// really engraved at — not on the abcjs option, which is deliberately 1. Both
// halves are guarded, so neither can be dropped without this going red.
const readerEngraving = Number((reader.match(/var SCALE = ([\d.]+)/) || [])[1]);
ok('reader document passes a scale', /scale:\s*[\d.]+/.test(readerOptions));
ok(
  'reader scale is at least the floor that failed vc61',
  readerEngraving >= READER_MIN_SCALE,
  `saw ${readerEngraving}`,
);
ok(
  'and it is the scale the document really engraves at (not an option abcjs discards)',
  Number((readerOptions.match(/scale:\s*([\d.]+)/) || [])[1]) === 1 &&
    /svg\.style\.transform = "scale\("/.test(reader),
  'the fit-to-width stretch is what makes SCALE reach the reader',
);
ok('reader document has NO responsive resize (it would discard scale)', !readerOptions.includes("responsive: 'resize'"));
ok('reader document lifts the width cap', reader.includes('max-width: none'));
// vc69 C: the reader lays the tune out at a staffwidth MEASURED from its own
// plate (paper width / scale), so the drawing fits instead of overflowing the
// phone. MUTATION: pass a fixed staffwidth again and the plate overflows.
ok(
  'reader document lays out at a measured staffwidth (bars per system)',
  /staffwidth:\s*staffwidth/.test(readerOptions) && /paper\.clientWidth/.test(reader),
);
ok('reader document caps measures per line at four', /preferredMeasuresPerLine:\s*bars/.test(readerOptions));
ok('reader document still renders from the bundled renderer (no CDN)', !/src=["']https?:/.test(reader) && reader.length > 10000);
// vc69 C/S2: the drawing is fitted to the paper, and any text wider than the
// paper (the score's own title) is shrunk to fit before it is stretched.
ok('reader document fits the drawing to its paper width', /svg\.style\.transform = "scale\("/.test(reader));
ok('reader document keeps the title inside the plate', /getBBox\(\)/.test(reader) && /font-size/.test(reader));

// ── 2. THE CARD IS UNCHANGED. ───────────────────────────────────────────────
ok('card document still reflows to fit', cardOptions.includes("responsive: 'resize'"));
ok('card document still caps the drawing at the card width', card.includes('max-width: 100%'));
ok('card document passes NO scale', !/scale:\s*[\d.]/.test(cardOptions));
ok('card document passes NO staffwidth', !/staffwidth:/.test(cardOptions));

// ── 3. THE SCALE → WIDTH MATH. ──────────────────────────────────────────────
const layout = readerLayout(READER_SCALE);
ok('four bars per system', layout.barsPerSystem === 4);
// vc69 C: the reader's system is FITTED to the plate, not wider than it. On the
// owner's 393 dp phone the plate is 369 px, and at the reader scale that is two
// bars per system — never a system that runs off the edge. MUTATION: lay the
// score out wider than the plate again and this fails.
const phonePlatePx = 369;
const phoneLayout = wrapLayout(phonePlatePx, READER_SCALE);
ok(
  'a reader system fits the plate it is drawn in (no sideways pan)',
  phoneLayout.systemWidthPx <= phonePlatePx,
  `saw ${phoneLayout.systemWidthPx}px for a ${phonePlatePx}px plate`,
);
ok(
  'a bar still keeps its legible room at the reader scale',
  phoneLayout.layoutWidthPx / phoneLayout.barsPerSystem >= WRAP_MIN_BAR_WIDTH_PX,
);
ok('a scale below the floor is refused', readerLayout(0.5).scale >= READER_MIN_SCALE);
ok('the staffwidth is the layout width abcjs needs', layout.staffwidth === Math.round((4 * 80) / 1.33));

// ── 4. THE READER IS WIRED ONLY AT THE READER CALL SITES. ───────────────────
const view = read('src/components/AbcScoreView.tsx');
ok('AbcScoreView owns the scale (never FullScreenScore)', view.includes('readerScale?: number'));
const fullScreen = read('src/components/FullScreenScore.tsx');
ok('FullScreenScore stays presentation only (no scale, no state)', !fullScreen.includes('readerScale') && !fullScreen.includes('useState'));
for (const path of [
  'src/screens/TransposedScoreReaderScreen.tsx',
  'src/components/TakeCorrectionEditor.tsx',
  'src/screens/NotationEditorScreen.tsx',
  'src/screens/PracticeVideoScreen.tsx',
]) {
  ok(`${path} asks for the reader scale`, read(path).includes('READER_SCALE'));
}

// ── 5. THE CARD'S OWN CALL SITES DO NOT. ────────────────────────────────────
const staffCard = read('src/components/TakeStaffCard.tsx');
ok(
  'TakeStaffCard only forwards a readerScale it is given',
  staffCard.includes('readerScale={readerScale}') && !staffCard.includes('READER_SCALE'),
);
ok(
  'the in-card staff (HumSearch result card) passes no reader scale',
  !read('src/screens/HumSearchScreen.tsx').includes('READER_SCALE'),
);

if (failures > 0) {
  console.log(`\nD27: ${failures} guard(s) failed`);
  process.exit(1);
}
console.log('\nD27: all guards passed');
