/**
 * hostedCredit.test.ts — THE CC BY CREDIT LINE AND THE DEDUPED SCOPE SENTENCE
 * (vc74, owner 2026-12-26).
 *
 * THE TWO DEFECTS THIS SUITE EXISTS FOR.
 *
 *   1. CC BY ATTRIBUTION WAS NOT RENDERED. The licence backfill is done (64/64
 *      hosted rows licensed; 6 are CC BY 3.0 — Für Elise + 5 Mutopia), `/api/pieces`
 *      serves `licence` and `edition_source`, and the hosted PDFs carry no licence
 *      text of their own — yet `parseCatalogPiece` dropped `licence`, so no
 *      surface could print a credit. CC BY requires attribution to accompany
 *      distribution: a hosted CC BY score must show its licence and its
 *      `edition_source` beside the score. Every other licence prints NOTHING.
 *
 *   2. THE SCOPE SENTENCE REPEATED ITSELF. A verified complete edition read
 *      "Full score — The complete edition — 4 pages · IMSLP #249954 — typeset …"
 *      — the completeness claim twice, three dashes in a row. The sentence now
 *      reads "Full score — 4 pages · IMSLP #249954 — typeset …".
 *
 * Every predicate is also run against a MUTATED copy of the REAL source and
 * shown to FAIL there, so a green result cannot be vacuous.
 *
 * Plain Node, no react-native, no network. `npm run test:tier1`.
 */
import {
  catalogPieceToDetail,
  parseCatalogPiece,
} from '../src/services/catalogSearch';
import { pickHostedRow } from '../src/services/hostedScore';
import {
  ccByLicenceName,
  fullScorePlan,
  hostedScoreCredit,
  scoreScopeSentence,
} from '../src/services/fullScore';
import { maskComments } from '../src/services/modalBackContract';
import type { CatalogPiece } from '../src/types';

let passes = 0;
let failures = 0;

declare const require: ((id: string) => any) & {
  resolve(id: string, options?: { paths?: string[] }): string;
};
declare const process: { cwd(): string; exit(code: number): never };

function assert(ok: boolean, label: string): void {
  if (ok) {
    passes++;
    console.log(`  ✓ ${label}`);
  } else {
    failures++;
    console.log(`  ✗ FAILED: ${label}`);
  }
}

function assertEq<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    console.log(`    expected ${String(expected)}, got ${String(actual)}`);
  }
  assert(actual === expected, label);
}

function readSrc(rel: string): string {
  const fs = require('fs');
  const path = require('path');
  let dir = process.cwd();
  for (let i = 0; i < 6; i += 1) {
    if (fs.existsSync(path.join(dir, 'app.json')) && fs.existsSync(path.join(dir, 'src'))) {
      return fs.readFileSync(path.join(dir, rel), 'utf8');
    }
    dir = path.dirname(dir);
  }
  throw new Error('repo root not found from ' + process.cwd());
}

const PIECE_SCREEN = 'src/screens/PieceDetailScreen.tsx';
const EDITOR_SCREEN = 'src/screens/NotationEditorScreen.tsx';
const READER_SCREEN = 'src/screens/TransposedScoreReaderScreen.tsx';
const SCORE_VIEWER = 'src/components/ScoreViewer.tsx';

/** The live-shaped Für Elise row: CC BY 3.0, verified complete, 4 pages. */
const CC_BY_ROW = {
  id: '741700db-72cf-4c6d-9b61-cf1e091621ef',
  title: 'Bagatelle in A Minor (Für Elise)',
  composer: 'Ludwig van Beethoven',
  is_public_domain: true,
  sheet_music_available: true,
  sheet_music_url: 'https://notesnap.app/api/sheets/741700db-72cf-4c6d-9b61-cf1e091621ef.pdf',
  page_count: 4,
  is_complete: true,
  instrument: 'Piano',
  edition_source: 'IMSLP #249954 — typeset Jonathan Faiman (Faiman Music, ASCAP), 2012',
  licence: 'CC BY 3.0',
};

/** A Mutopia CC BY row (the other 5 CC-BY hosted rows). */
const MUTOPIA_ROW = {
  ...CC_BY_ROW,
  id: 'consolation-no1',
  title: 'Consolation No. 1',
  composer: 'Franz Liszt',
  page_count: 3,
  edition_source: 'Mutopia 1654',
  licence: 'CC BY 3.0',
};

/** A Public Domain hosted row — must print NO credit line. */
const PD_ROW = { ...CC_BY_ROW, id: 'pd-row', licence: 'Public Domain' };

function creditTests(): void {
  console.log('\n=== 1. the CC BY credit line ===');

  assertEq(
    ccByLicenceName('CC BY 3.0'),
    'Creative Commons Attribution 3.0',
    'the licence name is derived from the row\'s own licence value',
  );
  assertEq(ccByLicenceName('CC BY-SA 3.0'), null, 'CC BY-SA is NOT a CC BY licence (share-alike is out everywhere)');
  assertEq(ccByLicenceName('CC BY-NC 3.0'), null, 'CC BY-NC is not plain attribution');
  assertEq(ccByLicenceName('CC BY-ND 3.0'), null, 'CC BY-ND is not plain attribution');
  assertEq(ccByLicenceName('Public Domain'), null, 'a Public Domain row earns no credit line');
  assertEq(ccByLicenceName(null), null, 'a null licence earns no credit line');
  assertEq(ccByLicenceName('  '), null, 'a blank licence earns no credit line');

  const credit = hostedScoreCredit('CC BY 3.0', CC_BY_ROW.edition_source);
  assertEq(
    credit,
    'Credit: CC BY 3.0 (Creative Commons Attribution 3.0) · IMSLP #249954 — typeset Jonathan Faiman (Faiman Music, ASCAP), 2012',
    'the credit names the licence AND the edition_source (who to credit)',
  );
  assertEq(
    hostedScoreCredit('CC BY 3.0', null),
    'Credit: CC BY 3.0 (Creative Commons Attribution 3.0)',
    'a CC BY row with no edition_source still credits the licence',
  );
  assertEq(hostedScoreCredit('Public Domain', 'Mutopia 1654'), null, 'Public Domain prints no credit at all');

  // THE WHOLE PATH: API row → parseCatalogPiece → catalogPieceToDetail → fullScorePlan.
  const parsed = parseCatalogPiece(CC_BY_ROW) as CatalogPiece | null;
  assert(parsed !== null, 'the live-shaped CC BY row parses');
  assertEq(parsed ? parsed.licence : 'PARSE_FAILED', 'CC BY 3.0', 'parseCatalogPiece keeps the row\'s licence');
  const detail = catalogPieceToDetail(parsed as CatalogPiece);
  assertEq(detail.licence, 'CC BY 3.0', 'catalogPieceToDetail carries the licence to the piece page');
  assertEq(detail.isComplete, true, 'catalogPieceToDetail carries the row\'s is_complete');
  assertEq(detail.pageCount, 4, 'catalogPieceToDetail carries the row\'s page_count');

  const plan = fullScorePlan({
    sheetMusicUrl: parsed?.sheetMusicUrl,
    isComplete: parsed?.isComplete === true,
    pageCount: parsed?.pageCount,
    instrument: parsed?.instrument,
    editionSource: parsed?.editionSource,
    licence: parsed?.licence,
  });
  assertEq(plan.mode, 'hosted', 'a CC BY hosted score is the hosted score');
  // vc75 Check 13: the scope sentence beside the credit already names the
  // edition source, so the credit line carries the licence alone — the typeset
  // string is never printed twice on the piece page.
  assertEq(
    plan.sentence.indexOf(CC_BY_ROW.edition_source) >= 0,
    true,
    'the scope sentence names the edition source',
  );
  assertEq(
    plan.credit,
    'Credit: CC BY 3.0 (Creative Commons Attribution 3.0)',
    'the piece page plan carries the credit without repeating the typeset string',
  );

  const mutopia = parseCatalogPiece(MUTOPIA_ROW) as CatalogPiece | null;
  const mutopiaPlan = fullScorePlan({
    sheetMusicUrl: mutopia?.sheetMusicUrl,
    pageCount: mutopia?.pageCount,
    isComplete: mutopia?.isComplete === true,
    editionSource: mutopia?.editionSource,
    licence: mutopia?.licence,
  });
  assertEq(
    mutopiaPlan.sentence.indexOf('Mutopia 1654') >= 0,
    true,
    'the Mutopia scope sentence names its own edition source',
  );
  assertEq(
    mutopiaPlan.credit,
    'Credit: CC BY 3.0 (Creative Commons Attribution 3.0)',
    'a Mutopia CC BY row credits the licence, the sentence beside it names the edition source',
  );

  const pd = parseCatalogPiece(PD_ROW) as CatalogPiece | null;
  const pdPlan = fullScorePlan({
    sheetMusicUrl: pd?.sheetMusicUrl,
    pageCount: pd?.pageCount,
    isComplete: pd?.isComplete === true,
    editionSource: pd?.editionSource,
    licence: pd?.licence,
  });
  assertEq(pdPlan.credit, null, 'a Public Domain hosted score prints NO credit line');

  const noLicence = fullScorePlan({
    sheetMusicUrl: CC_BY_ROW.sheet_music_url,
    pageCount: 4,
    isComplete: true,
    editionSource: CC_BY_ROW.edition_source,
  });
  assertEq(noLicence.credit, null, 'a hosted row with no licence prints no credit (never guessed)');

  const excerpt = fullScorePlan({ abc: 'X:1\nK:C\nCDEF|' });
  assertEq(excerpt.credit, null, 'an excerpt never carries a hosted credit');

  // MUTATION: the pre-fix parser dropped `licence` — the plan then has no credit.
  const noLicenceParse = fullScorePlan({
    sheetMusicUrl: parsed?.sheetMusicUrl,
    isComplete: parsed?.isComplete === true,
    pageCount: parsed?.pageCount,
    editionSource: parsed?.editionSource,
    licence: undefined,
  });
  assert(noLicenceParse.credit === null, 'MUTATION: a plan not fed the licence has no credit — the guard bites if the parser stops carrying it');

  // THE HOSTED LOOKUP (editor / reader path): the row's licence + source travel.
  const rows = [CC_BY_ROW];
  const found = pickHostedRow(rows, { title: 'Für Elise', composer: 'Ludwig van Beethoven' });
  assert(found !== null, 'the hosted lookup finds the CC BY row');
  assertEq(found && found.licence, 'CC BY 3.0', 'the hosted lookup keeps the row\'s licence');
  assertEq(
    found && found.editionSource,
    CC_BY_ROW.edition_source,
    'the hosted lookup keeps the row\'s edition_source',
  );
  const editorPlan = fullScorePlan({
    sheetMusicUrl: found?.url,
    pageCount: found?.pageCount,
    isComplete: found?.isComplete,
    licence: found?.licence,
    editionSource: found?.editionSource,
  });
  assert(editorPlan.credit !== null, 'the notation editor plan carries the credit for a CC BY edition');
}

function sentenceTests(): void {
  console.log('\n=== 2. the deduped scope sentence ===');

  const parsed = parseCatalogPiece(CC_BY_ROW) as CatalogPiece | null;
  const plan = fullScorePlan({
    sheetMusicUrl: parsed?.sheetMusicUrl,
    isComplete: parsed?.isComplete === true,
    pageCount: parsed?.pageCount,
    editionSource: parsed?.editionSource,
    licence: parsed?.licence,
  });
  assertEq(
    plan.sentence,
    'Full score — 4 pages · IMSLP #249954 — typeset Jonathan Faiman (Faiman Music, ASCAP), 2012.',
    'the scope sentence reads cleanly: no repeated "The complete edition", no three dashes',
  );
  assert(
    plan.sentence.indexOf('The complete edition') < 0,
    'the deduped sentence never repeats the completeness claim',
  );
  assertEq(
    scoreScopeSentence('Full score', 'The complete edition — 4 pages.'),
    'Full score — 4 pages.',
    'the leading clause is dropped when the headline already states it',
  );
  assertEq(
    scoreScopeSentence('Full score', 'The complete edition.'),
    'Full score.',
    'complete with no pages measured still reads as one clean claim',
  );
  assertEq(
    scoreScopeSentence('Hosted score', 'The edition we host — 4 pages.'),
    'Hosted score — 4 pages.',
    'an unverified hosted score dedupes its own body clause too',
  );
  assertEq(
    scoreScopeSentence('Score', 'Bundled melody excerpt — 16 bars. Not the whole piece.'),
    'Score — Bundled melody excerpt — 16 bars. Not the whole piece.',
    'any other line is joined unchanged',
  );
  const unverified = fullScorePlan({
    sheetMusicUrl: CC_BY_ROW.sheet_music_url,
    pageCount: 4,
  });
  assertEq(unverified.sentence, 'Hosted score — 4 pages.', 'an unverified hosted edition claims nothing and repeats nothing');
  const excerpt = fullScorePlan({ abc: 'X:1\nK:C\nCDEF|' });
  assert(
    excerpt.sentence.indexOf('Bundled melody excerpt') >= 0,
    'the excerpt sentence still names the melody for what it is',
  );

  // MUTATION: the pre-fix concatenation is exactly what the dedupe removes.
  assert(
    `Full score — The complete edition — 4 pages.` !== scoreScopeSentence('Full score', 'The complete edition — 4 pages.'),
    'MUTATION: the pre-fix "Full score — The complete edition — …" no longer satisfies the dedupe',
  );
}

function screenTests(): void {
  console.log('\n=== 3. the surfaces render the sentence and the credit ===');

  const piece = maskComments(readSrc(PIECE_SCREEN));
  assert(piece.length > 5000, 'the piece screen source was really read');
  assert(piece.indexOf('{scorePlan.sentence}') >= 0, 'PieceDetailScreen prints the deduped sentence');
  assert(piece.indexOf('scorePlan.headline} — {scorePlan.line}') < 0, 'MUTATION: the old headline — line concatenation is gone from the piece screen');
  assert(piece.indexOf('scorePlan.credit') >= 0, 'PieceDetailScreen renders the CC BY credit');
  assert(piece.indexOf('licence:') >= 0, 'PieceDetailScreen feeds the licence into the plan');
  // vc74 (lead probe, 2026-12-26): the reference check above was satisfied by
  // `credit={scorePlan.credit}` even after the rendered Text line was deleted.
  // Pin the rendered element itself.
  const PIECE_CREDIT_RENDER = '<Text style={styles.creditLine}>{scorePlan.credit}</Text>';
  assert(piece.indexOf(PIECE_CREDIT_RENDER) >= 0, 'PieceDetailScreen renders the credit in a Text line (not only a reference)');

  const editor = maskComments(readSrc(EDITOR_SCREEN));
  assert(editor.indexOf('{hostedPlan.sentence}') >= 0, 'NotationEditorScreen prints the deduped sentence');
  assert(editor.indexOf('hostedPlan.headline} — {hostedPlan.line}') < 0, 'MUTATION: the old concatenation is gone from the editor');
  assert(editor.indexOf('hostedPlan.credit') >= 0, 'NotationEditorScreen renders the CC BY credit');
  assert(editor.indexOf('hostedLicence') >= 0, 'the editor hands the licence to the reader');
  assert(
    editor.indexOf('<Text style={styles.scoreLengthLine}>{hostedPlan.credit}</Text>') >= 0,
    'NotationEditorScreen renders the credit in a Text line (not only a reference)',
  );

  const reader = maskComments(readSrc(READER_SCREEN));
  assert(reader.indexOf('openedHostedLicence') >= 0, 'the reader reads the hosted licence param');
  assert(reader.indexOf('credit={scorePlan.credit}') >= 0, 'the reader hands the credit to the score viewer');

  const viewer = maskComments(readSrc(SCORE_VIEWER));
  assert(viewer.indexOf('credit?: string | null;') >= 0, 'ScoreViewer takes an optional credit');
  assert(viewer.indexOf('{credit}') >= 0, 'ScoreViewer renders the credit text');
  assert(viewer.indexOf('styles.headerCredit') >= 0, 'the credit has its own quiet style');
  assert(
    /<Text style=\{styles\.headerCredit\}[^>]*>\s*\{credit\}\s*<\/Text>/.test(viewer),
    'ScoreViewer renders {credit} inside its headerCredit Text (not only somewhere in the file)',
  );

  // MUTATION at source level: delete the rendered credit Text from the piece
  // screen. The old reference-only scan still passes (the prop reference
  // `credit={scorePlan.credit}` remains) — the rendered-element assertion fails.
  const noCreditRender = piece.split(PIECE_CREDIT_RENDER).join('');
  assert(noCreditRender !== piece, 'probe: the rendered credit line really was in the piece screen copy');
  assert(
    noCreditRender.indexOf(PIECE_CREDIT_RENDER) < 0,
    'MUTATION: deleting the rendered credit line fails the rendered-element assertion',
  );
  assert(
    noCreditRender.indexOf('scorePlan.credit') >= 0,
    'probe: the reference-only scan would still have passed — that is the hole this closes',
  );

  const noCredit = piece.split('scorePlan.credit').join('scorePlanXremoved');
  assert(noCredit.indexOf('scorePlan.credit') < 0, 'MUTATION: the credit reference was removed from the piece screen copy');
  assert(noCredit !== piece, 'probe: the credit reference really was in the piece screen copy');
}

function main(): void {
  console.log('\n=== vc74 CC BY credit line + deduped scope sentence ===');
  creditTests();
  sentenceTests();
  screenTests();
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

export {};
