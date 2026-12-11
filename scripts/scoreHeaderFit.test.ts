/**
 * SLICE 4 GUARD — THE SCORE'S HEADER TEXT FITS THE DRAWING (owner 2026-12-11).
 *
 * THE DEFECT, photographed by the owner on the score screen: the composer read
 * "udwig van Beethoven" — the leading `L` was cut — and the title ran out to the
 * plate's right edge.
 *
 * WHERE IT LIVED: `src/services/abcHtml.ts:379` (the shrink rule in
 * `wrapRenderCall`). It compared each `<text>` against `layoutWidth * 0.85` — 85 %
 * of the PAPER's layout width — while the text is drawn in the SVG abcjs lays out,
 * which is narrower and is the box that clips. It also ignored each text's anchor:
 * abcjs centres the title but RIGHT-ALIGNS the composer (`text-anchor="end"`,
 * x = 142), so a composer wider than 142 units starts left of the drawing however
 * wide the drawing is.
 *
 * HOW THIS GUARD BITES — it does not read the source and believe it. It builds the
 * REAL wrapped document, pulls the REAL render script out of it, runs that script
 * against a DOM seeded with the geometry a headless Chromium measured from abcjs
 * itself (below), and reads the resulting text boxes back. Restore the old rule and
 * the composer lands at −1.25 again and this suite fails naming it.
 *
 * MEASURED 2026-12-11, headless Chromium, the real document, plate 304 px (a 320 dp
 * screen less the document's own 8 px body padding) at the reader's 1.8 scale. The
 * numbers below are abcjs's own geometry with the shrink loop neutralised — what
 * abcjs draws, before any fitting:
 *
 *   Für Elise   drawing 164.939 wide
 *     title    "Für Elise (opening theme)"   middle, x=78.5, 282.605 wide → −62.802…219.802
 *     composer "Ludwig van Beethoven"        end,    x=142,  173.517 wide → −31.517…142
 *   …and with the OLD rule applied, that composer came back 143.25 wide at −1.25…
 *   142: still outside the drawing, which is the owner's missing `L`.
 */

import { generateAbcWrappedHtml, READER_SCALE } from '../src/services/abcHtml';
import { HEADER_FIT_INSET_PX } from '../src/services/scoreHeaderFit';
import { PUBLIC_DOMAIN_ABC_SCORES } from '../src/data/abcScores';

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
    console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. THE MEASURED GEOMETRY (abcjs's own, before any fitting)
// ─────────────────────────────────────────────────────────────────────────────

interface RawText {
  text: string;
  anchor: string;
  ax: number;
  x: number;
  w: number;
  fs: number;
}
interface RawMelody {
  id: string;
  drawingWidth: number;
  texts: RawText[];
}

const MEASURED: RawMelody[] = [
  {
    id: 'canon-in-d',
    drawingWidth: 192.825,
    texts: [
      { text: 'Canon in D (melody)', anchor: 'middle', ax: 78.5, x: -36.547, w: 230.095, fs: 27 },
      { text: 'Johann Pachelbel', anchor: 'end', ax: 142, x: 5.438, w: 136.562, fs: 19 },
    ],
  },
  {
    id: 'fur-elise',
    drawingWidth: 164.939,
    texts: [
      { text: 'Für Elise (opening theme)', anchor: 'middle', ax: 78.5, x: -62.802, w: 282.605, fs: 27 },
      { text: 'Ludwig van Beethoven', anchor: 'end', ax: 142, x: -31.517, w: 173.517, fs: 19 },
    ],
  },
  {
    id: 'greensleeves',
    drawingWidth: 174.578,
    texts: [
      { text: 'Greensleeves', anchor: 'middle', ax: 78.5, x: 6.543, w: 143.914, fs: 27 },
      { text: 'Traditional English (16th century)', anchor: 'end', ax: 142, x: -119.162, w: 261.162, fs: 19 },
    ],
  },
  {
    id: 'happy-birthday',
    drawingWidth: 188.514,
    texts: [
      { text: 'Happy Birthday to You', anchor: 'middle', ax: 78.5, x: -46.724, w: 250.587, fs: 27 },
      { text: 'Mildred & Patty Hill (1893, public domain)', anchor: 'end', ax: 142, x: -191.779, w: 333.779, fs: 19 },
    ],
  },
  {
    id: 'jingle-bells',
    drawingWidth: 162.715,
    texts: [
      { text: 'Jingle Bells (chorus)', anchor: 'middle', ax: 78.5, x: -33.212, w: 223.424, fs: 27 },
      { text: 'James Lord Pierpont (1857)', anchor: 'end', ax: 142, x: -73.137, w: 215.137, fs: 19 },
    ],
  },
  {
    id: 'ode-anvil-chorus',
    drawingWidth: 180.873,
    texts: [
      { text: 'Anvil Chorus (Il Trovatore)', anchor: 'middle', ax: 78.5, x: -71.098, w: 299.195, fs: 27 },
      { text: 'Giuseppe Verdi', anchor: 'end', ax: 142, x: 26.137, w: 115.863, fs: 19 },
    ],
  },
  {
    id: 'ode-to-joy',
    drawingWidth: 164.921,
    texts: [
      { text: 'Ode to Joy (Symphony No. 9)', anchor: 'middle', ax: 78.5, x: -84.219, w: 325.439, fs: 27 },
      { text: 'Ludwig van Beethoven', anchor: 'end', ax: 142, x: -31.569, w: 173.569, fs: 19 },
    ],
  },
  {
    id: 'twinkle',
    drawingWidth: 164.546,
    texts: [
      { text: 'Twinkle, Twinkle, Little Star', anchor: 'middle', ax: 78.5, x: -77.177, w: 311.558, fs: 27 },
      { text: 'Traditional', anchor: 'end', ax: 142, x: 56.495, w: 85.504, fs: 19 },
    ],
  },
];

// A sweep that cannot fail is worse than no sweep: it asserts its own row count.
const MEASURED_ROWS = MEASURED.reduce((n, m) => n + m.texts.length, 0);
ok('the measured table carries all 8 bundled melodies and 16 header strings', MEASURED.length === 8 && MEASURED_ROWS === 16, `rows=${MEASURED_ROWS}`);

// Every melody measured must be a melody the app actually ships.
const shippedIds = PUBLIC_DOMAIN_ABC_SCORES.map((s) => s.id);
ok(
  'every measured melody is one of the bundled scores',
  MEASURED.every((m) => shippedIds.indexOf(m.id) !== -1),
  MEASURED.filter((m) => shippedIds.indexOf(m.id) === -1).map((m) => m.id).join(','),
);

// ─────────────────────────────────────────────────────────────────────────────
// 2. RUN THE SHIPPED RENDER SCRIPT AGAINST THAT GEOMETRY
// ─────────────────────────────────────────────────────────────────────────────

interface FakeNode {
  textContent: string;
  getBBox(): { x: number; y: number; width: number; height: number };
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  style: Record<string, unknown>;
  state(): { size: number; ax: number };
}

function makeNode(spec: RawText): FakeNode {
  let size = spec.fs;
  let ax = spec.ax;
  const boxAt = (s: number) => {
    const w = spec.w * (s / spec.fs);
    const x = spec.anchor === 'end' ? ax - w : spec.anchor === 'middle' ? ax - w / 2 : ax;
    return { x, y: 0, width: w, height: 10 };
  };
  return {
    textContent: spec.text,
    getBBox: () => boxAt(size),
    getAttribute(name: string) {
      if (name === 'font-size') return `${size}px`;
      if (name === 'x') return String(ax);
      if (name === 'text-anchor') return spec.anchor;
      return null;
    },
    setAttribute(name: string, value: string) {
      if (name === 'font-size') size = parseFloat(value);
      else if (name === 'x') ax = parseFloat(value);
    },
    style: {},
    state: () => ({ size, ax }),
  };
}

/** Pull the document's own render script — the IIFE that calls ABCJS.renderAbc. */
function renderScriptOf(html: string): string {
  const blocks = html.match(/<script>[\s\S]*?<\/script>/g) || [];
  const hit = blocks.filter((b) => b.indexOf('window.ABCJS.renderAbc') !== -1);
  return hit.length === 1 ? hit[0].replace(/^<script>/, '').replace(/<\/script>$/, '') : '';
}

interface RunResult {
  texts: { text: string; before: { x: number; w: number }; after: { x: number; w: number }; size: number }[];
  ran: boolean;
}

function runDocument(html: string, melody: RawMelody): RunResult {
  const script = renderScriptOf(html);
  if (!script) return { texts: [], ran: false };

  const nodes = melody.texts.map(makeNode);
  const before = melody.texts.map((t) => ({ x: t.x, w: t.w }));
  const svg = {
    style: {} as Record<string, unknown>,
    getAttribute: (name: string) => (name === 'width' ? String(melody.drawingWidth) : null),
    getBoundingClientRect: () => ({ width: 304, height: 400 }),
    querySelectorAll: () => nodes,
  };
  const paper = { clientWidth: 304, style: {} as Record<string, unknown>, querySelector: () => svg };
  const errorBox = { textContent: '', style: {} as Record<string, unknown> };
  const documentStub = { getElementById: (id: string) => (id === 'paper' ? paper : errorBox) };
  const windowStub = {
    ABCJS: { renderAbc: () => undefined },
    addEventListener: () => undefined,
    getComputedStyle: (node: FakeNode) => ({ fontSize: node.getAttribute('font-size') || '0px' }),
  };
  // eslint-disable-next-line no-new-func
  const run = new Function('document', 'window', 'setTimeout', script) as any;
  run(documentStub, windowStub, () => undefined);

  const texts = melody.texts.map((spec, i) => {
    const box = nodes[i].getBBox();
    return {
      text: spec.text,
      before: before[i],
      after: { x: box.x, w: box.width },
      size: nodes[i].state().size,
    };
  });
  return { texts, ran: true };
}

const INSET = HEADER_FIT_INSET_PX;
const htmlFor = (id: string): string => {
  const score = PUBLIC_DOMAIN_ABC_SCORES.filter((s) => s.id === id)[0];
  return generateAbcWrappedHtml(score.abc, undefined, undefined, undefined, READER_SCALE);
};

let ranDocs = 0;
for (const melody of MEASURED) {
  const result = runDocument(htmlFor(melody.id), melody);
  ok(`${melody.id}: the document's render script was found and ran`, result.ran && result.texts.length === melody.texts.length);
  if (!result.ran) continue;
  ranDocs++;
  for (const t of result.texts) {
    const left = t.after.x;
    const right = t.after.x + t.after.w;
    const inside = left >= INSET - 0.01 && right <= melody.drawingWidth - INSET + 0.01;
    ok(
      `${melody.id} "${t.text}": drawn inside the ${melody.drawingWidth.toFixed(2)}-wide drawing` +
        ` (was ${t.before.x.toFixed(2)}…${(t.before.x + t.before.w).toFixed(2)},` +
        ` now ${left.toFixed(2)}…${right.toFixed(2)} at ${t.size.toFixed(2)}px)`,
      inside,
      `left ${left.toFixed(2)} right ${right.toFixed(2)} limit ${(melody.drawingWidth - INSET).toFixed(2)}`,
    );
  }
}
ok('every measured melody was run through the real document', ranDocs === MEASURED.length, `${ranDocs}/${MEASURED.length}`);

// ─────────────────────────────────────────────────────────────────────────────
// 3. THE TWO MEASURED DEFECTS, NAMED — a regression here is the owner's screenshot
// ─────────────────────────────────────────────────────────────────────────────

const furElise = runDocument(htmlFor('fur-elise'), MEASURED.filter((m) => m.id === 'fur-elise')[0]);
const composer = furElise.texts.filter((t) => t.text === 'Ludwig van Beethoven')[0];
ok(
  'the composer\'s leading "L" is inside the drawing (it was at −1.25 with the old rule)',
  !!composer && composer.after.x >= INSET - 0.01,
  composer ? `left ${composer.after.x.toFixed(2)}` : 'composer text missing',
);
const title = furElise.texts.filter((t) => t.text === 'Für Elise (opening theme)')[0];
ok(
  'the title ends inside the drawing\'s right edge',
  !!title && title.after.x + title.after.w <= 164.939 - INSET + 0.01,
  title ? `right ${(title.after.x + title.after.w).toFixed(2)}` : 'title text missing',
);

// ─────────────────────────────────────────────────────────────────────────────
// 4. THE RULE ITSELF — the old one must not come back
// ─────────────────────────────────────────────────────────────────────────────

const abcHtmlSource = fs.readFileSync(path.join(process.cwd(), 'src/services/abcHtml.ts'), 'utf8');
const fitSource = fs.readFileSync(path.join(process.cwd(), 'src/services/scoreHeaderFit.ts'), 'utf8');

/** The rules below are about CODE. The comments quote the old rule on purpose. */
const codeOnly = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '');

const abcHtmlCode = codeOnly(abcHtmlSource);
const fitCode = codeOnly(fitSource);

ok(
  'the paper-width threshold (layoutWidth * 0.85) is gone from the render call',
  abcHtmlCode.indexOf('layoutWidth * 0.85') === -1,
);
ok(
  'the render call fits header text through scoreHeaderFit, not with its own arithmetic',
  abcHtmlCode.indexOf('headerFitCallScript()') !== -1,
);
ok(
  'the fit measures the SVG\'s own width and hands THAT to the fit, not the paper\'s layout width',
  fitCode.indexOf('svg.getAttribute("width")') !== -1 &&
    fitCode.indexOf('box.width, svgWidth, size') !== -1,
);
ok(
  'the fit is told the text\'s anchor, so an end-anchored composer is fitted to the room it has',
  fitCode.indexOf('node.getAttribute("text-anchor")') !== -1 && fitCode.indexOf('fitHeaderText(') !== -1,
);
ok(
  'the fitted box is clamped inside the drawing (nothing clipped, nothing past the edge)',
  fitCode.indexOf('shift = inset - left') !== -1 && fitCode.indexOf('(viewportWidth - inset) - (left + width)') !== -1,
);
ok('the fit inset is a real, positive inset', INSET > 0);

// ─────────────────────────────────────────────────────────────────────────────

if (failures) {
  console.log(`\nscoreHeaderFit: ${failures} FAILED`);
  process.exit(1);
}
console.log('\nscoreHeaderFit: all assertions passed');
