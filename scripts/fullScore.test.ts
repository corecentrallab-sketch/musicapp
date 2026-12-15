/**
 * fullScore.test.ts — THE COMPLETE SCORE ON ALL THREE SURFACES (owner brief
 * 2026-12-13, /home/team/shared/FULLSCORE-BRIEF.md).
 *
 * THE DEFECT THIS SUITE EXISTS FOR. *Für Elise* is a verified complete edition —
 * 4 pages, bars 1–101 — and we host it at `/api/sheets/<piece-id>.pdf`. Three
 * surfaces showed the app's own 16-bar bundled MELODY instead, with nothing
 * saying so: the Library piece page, the full-screen reader and the notation
 * editor. The owner read a melody excerpt as a broken full score.
 *
 * THE INVARIANT (not the instance):
 *   1. A piece that carries a hosted score is presented as that hosted score on
 *      all three surfaces — never as the ABC excerpt standing in for it.
 *   2. A piece with no hosted score says what it actually is and how long it is
 *      ("Bundled melody excerpt — 16 bars. Not the whole piece."), from the
 *      score's OWN bar count.
 *   3. "Full score" stays a claim only a verified-complete edition may carry
 *      (services/scoreCompleteness.ts) — this suite never loosens that.
 *
 * IT IS RED ON THE PRE-FIX CODE, for the right reason: no surface consults a
 * hosted score at all, so section 1 fails on every one of the three source
 * scans, and section 2's "a hosted score wins over the ABC" fails because the
 * resolver does not exist. Plain Node, no react-native, no network.
 * Run with: npm run test:tier1
 */

// The tier1 tsconfig compiles with `types: []`, so there are no Node typings —
// same convention as the repo's other source-scan suites.
declare const require: (name: string) => any;
declare const process: { cwd(): string; exit(code: number): void };
declare const console: { log(...args: unknown[]): void; error(...args: unknown[]): void };

const fs = require('fs');
const path = require('path');

let failures = 0;
let passes = 0;
function assert(cond: boolean, msg: string): void {
  if (cond) {
    passes++;
    console.log(`  ✓ ${msg}`);
  } else {
    failures++;
    console.error(`  ✗ FAILED: ${msg}`);
  }
}
function assertEq(actual: unknown, expected: unknown, msg: string): void {
  if (actual === expected) {
    passes++;
    console.log(`  ✓ ${msg}`);
  } else {
    failures++;
    console.error(
      `  ✗ FAILED: ${msg} (got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)})`,
    );
  }
}

/** THE THREE SURFACES the owner named, by the file each one is rendered from. */
const SURFACES = {
  library: 'src/screens/PieceDetailScreen.tsx',
  fullScreen: 'src/screens/TransposedScoreReaderScreen.tsx',
  notationEditor: 'src/screens/NotationEditorScreen.tsx',
};

function read(rel: string): string {
  try {
    return fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
  } catch (err) {
    console.error(`  ✗ FAILED: cannot read ${rel} (${String(err)})`);
    failures++;
    return '';
  }
}

function main(): void {
  // ── 1. EVERY SURFACE ASKS THE ONE RESOLVER ──────────────────
  console.log('\n=== 1. the three surfaces consult the hosted score ===');
  for (const [name, rel] of Object.entries(SURFACES)) {
    const src = read(rel);
    if (!src) continue;
    assert(
      src.indexOf('fullScorePlan(') >= 0,
      `${name}: decides what to show through fullScorePlan (services/fullScore.ts)`,
    );
  }

  // The full-screen reader must be able to SERVE the hosted score, not just
  // describe it: the hosted URL travels in and a hosted score replaces the ABC
  // plate (a description over the wrong score is the defect, not the fix).
  const reader = read(SURFACES.fullScreen);
  assert(
    reader.indexOf('hostedScoreUrl') >= 0,
    'full screen: takes the hosted score URL (route param)',
  );
  assert(
    reader.indexOf("mode === 'hosted'") >= 0,
    'full screen: renders the hosted score when there is one (no ABC stand-in)',
  );

  // The notation editor must LOOK UP the hosted edition for the piece it is
  // editing and hand it to the reader — otherwise the surface has no way to
  // reach the complete score at all.
  const editor = read(SURFACES.notationEditor);
  assert(
    editor.indexOf('findHostedScore(') >= 0,
    'notation editor: looks up the hosted edition for the score it is editing',
  );
  assert(
    editor.indexOf('hostedScoreUrl') >= 0,
    'notation editor: hands the hosted edition to the full-screen reader',
  );

  // ── 2. THE RESOLVER'S RULES ────────────────────────────────
  console.log('\n=== 2. hosted score beats the excerpt, always ===');
  const { fullScorePlan, excerptLine, hostedScoreLine } = require('../src/services/fullScore');

  const HOSTED = 'https://site-notesnap.vercel.app/api/sheets/741700db.pdf';
  const FUR_ELISE = [
    'X:1',
    'T:Für Elise (opening theme)',
    'M:3/8',
    'L:1/8',
    'K:Am',
    'e ^d e | ^d e B | d c A | A,2 z |',
    'C E A | B2 z | e ^d e | ^d e B |',
    'd c A | A,2 z | C E A | B2 z |',
    'e ^d e | ^d e B | d c A | A,2 z |]',
  ].join('\n');

  const hosted = fullScorePlan({
    sheetMusicUrl: HOSTED,
    pageCount: 4,
    isComplete: true,
    abc: FUR_ELISE,
    scope: 'The opening theme — 16 bars, melody line only',
  });
  assertEq(hosted.mode, 'hosted', 'a hosted score resolves to the hosted score');
  assertEq(hosted.url, HOSTED, 'the hosted URL is handed to the surface');
  assertEq(hosted.abc, null, 'the ABC excerpt is NOT offered as the score');
  assertEq(hosted.headline, 'Full score', 'a verified complete edition may say "Full score"');
  assert(hosted.line.indexOf('4 pages') >= 0, `the hosted line names its page count (${hosted.line})`);

  const hostedUnverified = fullScorePlan({ sheetMusicUrl: HOSTED, abc: FUR_ELISE });
  assertEq(
    hostedUnverified.headline,
    'Hosted score',
    'a hosted edition we have not verified complete may not say "Full score"',
  );

  const excerpt = fullScorePlan({ abc: FUR_ELISE });
  assertEq(excerpt.mode, 'excerpt', 'no hosted score → the bundled melody is an excerpt');
  assertEq(excerpt.bars, 16, 'the bar count is the score\'s own');
  assert(
    excerpt.line.indexOf('16 bars') >= 0,
    `the honest line names the bar count (${excerpt.line})`,
  );
  assert(
    excerpt.line.indexOf('Not the whole piece') >= 0,
    'the honest line says it is not the whole piece',
  );
  assert(
    excerpt.headline !== 'Full score',
    'an excerpt never claims to be the full score',
  );

  assertEq(
    excerptLine(0),
    'Bundled melody excerpt. Not the whole piece.',
    'a score with no countable bars claims no count',
  );
  assertEq(
    excerptLine(1),
    'Bundled melody excerpt — 1 bar. Not the whole piece.',
    'one bar is singular',
  );
  assertEq(
    hostedScoreLine(4, true),
    'The complete edition — 4 pages.',
    'the complete edition line is derived from the page count',
  );

  const none = fullScorePlan({});
  assertEq(none.mode, 'none', 'nothing to show is its own state, never a fake score');
  assert(none.line.length > 0, 'the empty state still says something honest');

  // ── 3. THE LOOKUP MATCHES THE EDITION, NEVER A NEIGHBOUR ────
  console.log('\n=== 3. the hosted-edition lookup ===');
  const { pickHostedRow } = require('../src/services/hostedScore');
  const rows = [
    {
      id: '741700db-72cf-4c6d-9b61-cf1e091621ef',
      title: 'Bagatelle in A Minor (Für Elise)',
      composer: 'Ludwig van Beethoven',
      sheet_music_url: HOSTED,
      page_count: 4,
      is_complete: true,
    },
    {
      id: 'other',
      title: 'Ode to Joy',
      composer: 'Ludwig van Beethoven',
      sheet_music_url: 'https://site-notesnap.vercel.app/api/sheets/other.pdf',
      page_count: 2,
      is_complete: false,
    },
  ];
  const furElise = pickHostedRow(rows, { title: 'Für Elise', composer: 'Ludwig van Beethoven' });
  assert(furElise !== null, 'the Für Elise edition is found by its own title inside the row title');
  assertEq(furElise && furElise.url, HOSTED, 'the row\'s own hosted URL is handed over');
  assertEq(furElise && furElise.pageCount, 4, 'the row\'s own page count is handed over');
  assertEq(furElise && furElise.isComplete, true, 'the row\'s own completeness statement is read');

  const wrongComposer = pickHostedRow(rows, { title: 'Für Elise', composer: 'Frederic Chopin' });
  assertEq(wrongComposer, null, 'a title match with a different composer is NOT the same piece');
  const noUrl = pickHostedRow(
    [{ id: 'x', title: 'Für Elise', composer: 'Ludwig van Beethoven', sheet_music_url: null }],
    { title: 'Für Elise', composer: 'Ludwig van Beethoven' },
  );
  assertEq(noUrl, null, 'a row with no hosted score is not a hosted score');

  console.log(`\n${passes} passed, ${failures} failed\n`);
  process.exit(failures === 0 ? 0 : 1);
}

try {
  main();
} catch (err) {
  failures++;
  console.error('  ✗ FAILED: suite threw', err);
  console.log(`\n${passes} passed, ${failures} failed\n`);
  process.exit(1);
}

// This suite is a MODULE, not a global script: tsconfig.tier1.json puts every
// listed file into ONE program, and a script-style suite's `declare const
// require` collides with the other script-style suite already in it. The empty
// export keeps this file in its own scope, exactly as its `import`-carrying
// siblings are.
export {};
