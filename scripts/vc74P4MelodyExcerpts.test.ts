/**
 * vc74P4MelodyExcerpts.test.ts — VC74 P1 #4: the bundled ABC melody excerpts
 * are findable and clearly labelled as excerpts — never as a full score — in
 * My Library and Find a Piece.
 *
 * THE DEFECT THIS PINS. The app ships eight public-domain ABC melodies
 * (`src/data/abcScores.ts`) — melody lines only. Find a Piece never showed
 * them: the live catalogue holds no row for "Twinkle", "Greensleeves", "Jingle
 * Bells", "Happy Birthday" or "Anvil Chorus" (measured 2026-12-26), so typing
 * those names answered "No pieces match" while the excerpt sat in the app
 * unfound. My Library only listed a bundled melody once the user had saved a
 * transposed copy, so the eight themselves could not be discovered there.
 *
 * WHAT IT ASSERTS, starting from the REAL bundled scores:
 *   1. UNIT — every one of the eight becomes a row whose label is the honest
 *      excerpt sentence with the bar count read from the score itself
 *      ("Bundled melody excerpt — 16 bars. Not the whole piece."); no label
 *      says "full score" or "sheet music". `matchingMelodyExcerpts` answers
 *      the user's own words (accents folded: "fur elise" = "für elise"),
 *      composer included, and an empty query matches nothing.
 *   2. LIVE SCAN — the real sources: the shared MelodyExcerptRow draws
 *      `{excerpt.label}` and the "Melody excerpt" badge and cannot call
 *      anything a full score; My Library lists the eight from
 *      PUBLIC_DOMAIN_ABC_SCORES in BOTH list branches and opens the notation
 *      editor with the excerpt's own id; Find a Piece matches the query, lists
 *      the eight on browse, renders the shared row, opens the editor by id, and
 *      a query that matched an excerpt never also says "No pieces match".
 *   3. MUTATION PROBES — put each defect back into the real source text and
 *      show the guard FAILS: label removed, badge swapped for "Full score",
 *      the catalogue's Sheet music badge imported, a copy prop added, the
 *      Library list dropped / footer dropped / empty branch dropped, the tap
 *      sent without the piece id, Find a Piece's matcher removed, the empty
 *      gate reverted, the row component dropped.
 *
 * Plain Node, no react-native, no network. `npm run test:tier1`.
 */
import { PUBLIC_DOMAIN_ABC_SCORES } from '../src/data/abcScores';
import {
  MELODY_EXCERPT_BADGE,
  MELODY_EXCERPT_FIND_FILE,
  MELODY_EXCERPT_LIBRARY_FILE,
  MELODY_EXCERPT_ROW_FILE,
  MELODY_EXCERPT_SECTION_TITLE,
  findPieceListsMelodyExcerpts,
  libraryListsMelodyExcerpts,
  matchingMelodyExcerpts,
  melodyExcerptResultsHeader,
  melodyExcerptRowIsLabelledAsExcerpt,
  melodyExcerptRows,
  melodyExcerptSectionTitle,
} from '../src/services/melodyExcerpts';

declare const process: { exit(code: number): never; cwd(): string };
declare const require: (moduleName: string) => any;

let passes = 0;
let failures = 0;

function assert(ok: boolean, label: string): void {
  if (ok) {
    passes += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failures += 1;
    console.error(`  ✗ ${label}`);
  }
}

function assertEq(actual: unknown, expected: unknown, label: string): void {
  if (actual === expected) {
    passes += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failures += 1;
    console.error(`  ✗ ${label} (got ${String(actual)}, want ${String(expected)})`);
  }
}

function readAppFile(rel: string): string {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fs = require('fs');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const path = require('path');
  return fs.readFileSync(path.join(process.cwd(), rel), 'utf8') as string;
}

const ROW = readAppFile(MELODY_EXCERPT_ROW_FILE);
const LIBRARY = readAppFile(MELODY_EXCERPT_LIBRARY_FILE);
const FIND = readAppFile(MELODY_EXCERPT_FIND_FILE);

// ─────────────────────────────────────────────────────────────────────────────
// 1. UNIT — the eight bundled melodies become honestly labelled excerpt rows
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n1. the bundled melodies become rows labelled as excerpts');

const rows = melodyExcerptRows(PUBLIC_DOMAIN_ABC_SCORES);
assertEq(rows.length, 8, 'all eight bundled ABC scores become rows');
assertEq(
  rows.map((r) => r.id).join(','),
  'fur-elise,ode-to-joy,twinkle,greensleeves,jingle-bells,canon-in-d,happy-birthday,ode-anvil-chorus',
  'the rows keep the bundled scores’ own ids (the editor’s sourcePieceId)',
);
const byId: Record<string, { bars: number; label: string }> = {};
for (const row of rows) byId[row.id] = { bars: row.bars, label: row.label };
assertEq(byId['fur-elise'].bars, 16, 'Für Elise reads 16 bars from its own score');
assertEq(byId['ode-to-joy'].bars, 16, 'Ode to Joy reads 16 bars');
assertEq(byId['twinkle'].bars, 12, 'Twinkle reads 12 bars');
assertEq(byId['greensleeves'].bars, 16, 'Greensleeves reads 16 bars');
assertEq(byId['jingle-bells'].bars, 16, 'Jingle Bells reads 16 bars');
assertEq(byId['canon-in-d'].bars, 4, 'Canon in D reads 4 bars');
assertEq(byId['happy-birthday'].bars, 4, 'Happy Birthday reads 4 bars');
assertEq(byId['ode-anvil-chorus'].bars, 3, 'Anvil Chorus reads 3 bars');

for (const row of rows) {
  assert(
    /^Bundled melody excerpt — \d+ bars?\. Not the whole piece\.$/.test(row.label),
    `${row.title}: label names it a bundled melody excerpt with its own bar count`,
  );
  assert(
    !/full score/i.test(row.label) && !/sheet music/i.test(row.label),
    `${row.title}: the label never claims a full score or sheet music`,
  );
}
assertEq(
  byId['fur-elise'].label,
  'Bundled melody excerpt — 16 bars. Not the whole piece.',
  'Für Elise’s row label is the app’s existing honest excerpt sentence',
);
assertEq(MELODY_EXCERPT_BADGE, 'Melody excerpt', 'the row badge says “Melody excerpt”');
assert(
  !/full score/i.test(MELODY_EXCERPT_BADGE) && !/sheet music/i.test(MELODY_EXCERPT_BADGE),
  'the row badge never claims a full score',
);
assertEq(melodyExcerptRows(null).length, 0, 'no score list → no rows (never a fabricated row)');
assertEq(melodyExcerptRows([]).length, 0, 'an empty list → no rows');
assertEq(
  melodyExcerptRows([{ id: '', title: 'No id' }, { id: 'x', title: '' }] as any).length,
  0,
  'a row with no id or no title is dropped, not rendered blank',
);

console.log('\n2. Find a Piece answers the user’s own words from the bundled excerpts');

function ids(list: { id: string }[]): string {
  return list.map((r) => r.id).join(',');
}
assertEq(ids(matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, 'twinkle')), 'twinkle', '“twinkle” finds Twinkle, Twinkle, Little Star');
assertEq(ids(matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, 'für elise')), 'fur-elise', '“für elise” finds Für Elise');
assertEq(ids(matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, 'FUR ELISE')), 'fur-elise', 'accents and case are folded: “FUR ELISE” finds it too');
assertEq(ids(matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, 'beethoven')), 'fur-elise,ode-to-joy', 'a composer finds both of Beethoven’s excerpts');
assertEq(ids(matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, 'happy birthday')), 'happy-birthday', '“happy birthday” finds Happy Birthday');
assertEq(ids(matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, 'jingle bells')), 'jingle-bells', '“jingle bells” finds Jingle Bells');
assertEq(ids(matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, 'greensleeves')), 'greensleeves', '“greensleeves” finds Greensleeves');
assertEq(ids(matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, 'mozart')), 'twinkle', 'the composer line “(K. 265 by Mozart)” finds Twinkle');
assertEq(ids(matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, 'pachelbel')), 'canon-in-d', '“pachelbel” finds Canon in D');
assertEq(ids(matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, 'anvil')), 'ode-anvil-chorus', '“anvil” finds Anvil Chorus');
assertEq(ids(matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, 'zzzznope')), '', 'a query nothing matches finds no excerpt');
assertEq(ids(matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, '')), '', 'an empty query matches no excerpt (browse lists them all instead)');
assertEq(ids(matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, '   ')), '', 'whitespace is not a query');
assertEq(ids(matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, 'fur zzz')), '', 'every token must match — a half-match is no match');

console.log('\n3. the headings say excerpt, never full score');
assertEq(
  melodyExcerptSectionTitle(8),
  MELODY_EXCERPT_SECTION_TITLE + ' (8)',
  'the My Library heading carries the count derived from the list',
);
assertEq(
  melodyExcerptResultsHeader(8, ''),
  melodyExcerptSectionTitle(8),
  'the browse heading is the same section heading',
);
assertEq(
  melodyExcerptResultsHeader(1, 'Twinkle'),
  '1 melody excerpt matching “Twinkle”',
  'a search heading names the user’s words and says excerpt',
);
assertEq(
  melodyExcerptResultsHeader(2, 'beethoven'),
  '2 melody excerpts matching “beethoven”',
  'the count is pluralised from the list',
);
assert(
  !/full score/i.test(melodyExcerptResultsHeader(2, 'beethoven')) &&
    !/sheet music/i.test(melodyExcerptResultsHeader(2, 'beethoven')),
  'no heading claims a full score or sheet music',
);

// ─────────────────────────────────────────────────────────────────────────────
// 2. LIVE SCAN — the real sources
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n4. the shared row labels an excerpt as an excerpt (real component source)');

assert(melodyExcerptRowIsLabelledAsExcerpt(ROW), 'MelodyExcerptRow draws the score-derived excerpt label and the “Melody excerpt” badge');
assert(ROW.indexOf('styles.excerptLabel') >= 0, 'the visible label has its own text style');
assert(ROW.indexOf('sheetBadgeLabel') < 0, 'the catalogue’s sheet-music badge is not imported into the row');
assert(
  !/full score/i.test(ROW.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')),
  'no code string in the row says “full score”',
);

console.log('\n5. My Library lists the bundled excerpts (real screen source)');

assert(libraryListsMelodyExcerpts(LIBRARY), 'LibraryScreen builds the rows from PUBLIC_DOMAIN_ABC_SCORES and renders the shared row in both list branches');
assert(LIBRARY.indexOf('MelodyExcerptRow') >= 0, 'LibraryScreen mounts the shared MelodyExcerptRow');
assert(LIBRARY.indexOf('sourcePieceId: excerpt.id') >= 0, 'a tapped excerpt opens the notation editor with its own bundled id');
assert(LIBRARY.indexOf('SampleBadge') >= 0, 'the saved-ABC-row SampleBadge is untouched');

console.log('\n6. Find a Piece finds the bundled excerpts (real screen source)');

assert(findPieceListsMelodyExcerpts(FIND), 'FindPieceScreen matches the query against the bundled scores, lists them on browse, and renders the shared row');
assert(FIND.indexOf('MelodyExcerptRow') >= 0, 'FindPieceScreen mounts the shared MelodyExcerptRow');
assert(FIND.indexOf('sourcePieceId: excerpt.id') >= 0, 'a tapped excerpt opens the notation editor with its own bundled id');
assert(FIND.indexOf('prefillPending') >= 0, 'the OCR proposal gate is still in place (an unsearched photo read shows no excerpt results)');

// ─────────────────────────────────────────────────────────────────────────────
// 3. MUTATION PROBES — put each defect back and watch the guard fail
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n7. mutation probes — each defect makes the guard FAIL');

function mutate(source: string, from: string, to: string): string {
  if (source.indexOf(from) < 0) throw new Error('probe target missing: ' + from);
  return source.replace(from, to);
}

assert(
  !melodyExcerptRowIsLabelledAsExcerpt(
    ROW.replace(/(style=\{styles\.excerptLabel\}[^>]*>\s*)\{excerpt\.label\}/, '$1{excerpt.title}'),
  ),
  'the visible excerpt label deleted → guard fails',
);
assert(
  !melodyExcerptRowIsLabelledAsExcerpt(mutate(ROW, '{MELODY_EXCERPT_BADGE}', "{'Full score'}")),
  'the badge swapped for “Full score” → guard fails',
);
assert(
  !melodyExcerptRowIsLabelledAsExcerpt(
    mutate(ROW, 'import { useThemedStyles }', "import { sheetBadgeLabel } from '../services/catalogSearch';\nimport { useThemedStyles }"),
  ),
  'the catalogue’s Sheet music badge imported → guard fails',
);
assert(
  !melodyExcerptRowIsLabelledAsExcerpt(
    mutate(ROW, 'onPress: (excerpt: MelodyExcerpt) => void;', 'onPress: (excerpt: MelodyExcerpt) => void;\n  label?: string;'),
  ),
  'a copy prop added to the row → guard fails',
);
assert(!melodyExcerptRowIsLabelledAsExcerpt(''), 'an empty read passes nothing');

assert(
  !libraryListsMelodyExcerpts(mutate(LIBRARY, 'melodyExcerptRows(PUBLIC_DOMAIN_ABC_SCORES)', '[]')),
  'the Library excerpt list emptied → guard fails',
);
assert(
  !libraryListsMelodyExcerpts(mutate(LIBRARY, 'ListFooterComponent={renderMelodyExcerpts()}', '')),
  'the Library list footer dropped → guard fails',
);
assert(
  !libraryListsMelodyExcerpts(LIBRARY.replace(/\{renderMelodyExcerpts\(\)\}\s*<\/ScrollView>/, '</ScrollView>')),
  'the empty-library branch dropped → guard fails',
);
assert(
  !libraryListsMelodyExcerpts(
    mutate(LIBRARY, "navigate('NotationEditor', { sourcePieceId: excerpt.id })", "navigate('NotationEditor')"),
  ),
  'the excerpt tap sent without its bundled id → guard fails',
);
assert(
  !libraryListsMelodyExcerpts(mutate(LIBRARY, '<MelodyExcerptRow', '<View')),
  'the shared excerpt row replaced by a plain view → guard fails',
);

assert(
  !findPieceListsMelodyExcerpts(mutate(FIND, 'matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, trimmedQuery)', '[]')),
  'the Find a Piece matcher removed → guard fails',
);
assert(
  !findPieceListsMelodyExcerpts(mutate(FIND, 'melodyExcerptRows(PUBLIC_DOMAIN_ABC_SCORES)', '[]')),
  'the browse list of all eight removed → guard fails',
);
assert(
  !findPieceListsMelodyExcerpts(mutate(FIND, "status === 'empty' && melodyExcerpts.length === 0", "status === 'empty'")),
  'the no-match gate reverted (a matched excerpt would also say “No pieces match”) → guard fails',
);
assert(
  !findPieceListsMelodyExcerpts(
    mutate(FIND, "navigate('NotationEditor', { sourcePieceId: excerpt.id })", "navigate('NotationEditor')"),
  ),
  'the excerpt tap sent without its bundled id → guard fails',
);
assert(
  !findPieceListsMelodyExcerpts(mutate(FIND, '<MelodyExcerptRow', '<View')),
  'the shared excerpt row replaced by a plain view → guard fails',
);
assert(
  !findPieceListsMelodyExcerpts(mutate(FIND, 'testID="melody-excerpt-results"', 'testID="something-else"')),
  'the excerpt results section unmounted → guard fails',
);

// ─────────────────────────────────────────────────────────────────────────────
console.log(`\n${passes} passed, ${failures} failed`);
if (failures > 0) process.exit(1);
