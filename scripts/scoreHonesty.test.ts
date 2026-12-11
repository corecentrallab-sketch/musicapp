/**
 * scoreHonesty.test.ts — THE FULL-SCORE CLAIM IS FAIL-CLOSED.
 *
 * The owner's architectural rule (ratified 2026-12-11, slice 1):
 *
 *   "Full score" may be displayed ONLY on an edition verified complete — page
 *   count, closing barline, and human review. It may never be inferred from bar
 *   metadata or a single double-barline signal. The companion copy ("The whole
 *   piece, every bar — scroll to the end.", "The whole score — every bar —") must
 *   not print on a score whose own `scope` says it is a theme, an opening or a
 *   chorus.
 *
 * `scoreCompleteness.ts:27` has referred to this file since vc69; it was never
 * written. It is written now, and it fails if:
 *
 *   • any surface can render "Full score" while `isVerifiedComplete` is false;
 *   • `WHOLE_WORK_NOTE_COMPLETE` prints for a melody whose scope says theme /
 *     opening / chorus (Für Elise, Ode to Joy, Jingle Bells);
 *   • a label is derived from `countAbcBars` or from a bar threshold;
 *   • a surface derives the label from the closing-barline signal alone (slice 5a);
 *   • the route's default header says the words.
 *
 * EVERY GUARD HERE IS SHOWN TO BITE: the last section runs each one against a
 * mutated input (the gate flipped to true, a bar-derived label, a scope-ignoring
 * gate, a hard-coded header) and requires it to go red. A guard that cannot fail
 * is worse than none.
 *
 * RUN: node /tmp/tier1-test/scripts/scoreHonesty.test.js
 */
import { maskComments } from '../src/services/modalBackContract';
import {
  SCORE_HEADLINE_COMPLETE,
  SCORE_HEADLINE_EXCERPT,
  SCORE_HEADLINE_UNVERIFIED,
  WHOLE_WORK_NOTE_COMPLETE,
  WHOLE_WORK_NOTE_EXCERPT,
  isVerifiedComplete,
  scopeDeclaresPartial,
  scoreCompleteness,
  scoreHeadline,
  wholeWorkNote,
} from '../src/services/scoreCompleteness';
import {
  SCORE_PDF_HINT,
  SCORE_PDF_UNVERIFIED_HINT,
  scorePdfHandedOverMessage,
  scorePdfHint,
} from '../src/services/scorePdf';
import { READER_WINDOW_TITLE } from '../src/services/v39ReaderContract';
import { PUBLIC_DOMAIN_ABC_SCORES } from '../src/data/abcScores';
import { SAMPLE_EXCERPT_MAX_BARS, countAbcBars } from '../src/services/transposedScore';

declare const process: { cwd(): string; exit(code: number): never };
declare const require: (name: string) => any;

let passes = 0;
let failures = 0;
function assert(cond: boolean, msg: string): void {
  if (cond) {
    passes += 1;
    console.log(`  ✓ ${msg}`);
  } else {
    failures += 1;
    console.error(`  ✗ FAILED: ${msg}`);
  }
}
function assertEq(actual: unknown, expected: unknown, msg: string): void {
  if (actual === expected) {
    passes += 1;
    console.log(`  ✓ ${msg}`);
  } else {
    failures += 1;
    console.error(`  ✗ FAILED: ${msg} (got ${String(actual)}, want ${String(expected)})`);
  }
}

function repoRoot(): string {
  const fs = require('fs');
  const path = require('path');
  let dir = process.cwd();
  for (let i = 0; i < 4; i++) {
    if (fs.existsSync(path.join(dir, 'app.json')) && fs.existsSync(path.join(dir, 'src'))) return dir;
    dir = path.dirname(dir);
  }
  throw new Error('could not find the repo root from ' + process.cwd());
}
function readAppFile(rel: string): string {
  const fs = require('fs');
  const path = require('path');
  return fs.readFileSync(path.join(repoRoot(), rel), 'utf8') as string;
}

// ─── The claim words, and the denials that are allowed ────────────────────────

/**
 * The words a completeness claim is made of. `every bar` is included because the
 * owner's own sentence is "the whole piece, every bar".
 */
const CLAIM = /(full score|whole piece|whole score|every bar|entire piece)/gi;

/**
 * The claim phrases ASSERTED in a string. A negation ("a short excerpt — not the
 * whole piece") is a denial, not a claim, and is the honest wording — it is
 * skipped, exactly as the score-surface gate skips it.
 */
function positiveClaims(text: unknown): string[] {
  if (typeof text !== 'string') return [];
  const found: string[] = [];
  CLAIM.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CLAIM.exec(text)) !== null) {
    const before = text.slice(Math.max(0, match.index - 18), match.index).toLowerCase();
    if (/(?:\bnot|\bnever|\bno)\b[\sa-z]*$/.test(before)) continue;
    found.push(match[0]);
  }
  return found;
}

/** The claims asserted by a source file, comments masked out. */
function claimsInSource(source: string): string[] {
  return positiveClaims(maskComments(source));
}

// ─── The surfaces under test ─────────────────────────────────────────────────

const READER_SCREEN = 'src/screens/TransposedScoreReaderScreen.tsx';
const EDITOR_SCREEN = 'src/screens/NotationEditorScreen.tsx';
const APP = 'App.tsx';

/** Every screen and component source the app can render words from. */
function surfaceSources(): Array<{ path: string; text: string }> {
  const fs = require('fs');
  const path = require('path');
  const root = repoRoot();
  const files: Array<{ path: string; text: string }> = [{ path: APP, text: readAppFile(APP) }];
  for (const dir of ['src/screens', 'src/components']) {
    const names: string[] = fs.readdirSync(path.join(root, dir)) as string[];
    for (const name of names) {
      if (!/\.(tsx|ts)$/.test(name)) continue;
      const rel = `${dir}/${name}`;
      files.push({ path: rel, text: readAppFile(rel) });
    }
  }
  return files;
}

/**
 * THE GUARD: no surface may carry the claim words. Every one of them must get
 * its wording from the derivation (which asks the gate), never hold a copy.
 */
function surfacesHoldNoClaim(files: ReadonlyArray<{ path: string; text: string }>): boolean {
  if (!Array.isArray(files) || files.length < 10) return false;
  return files.every((file) => typeof file.text === 'string' && file.text.length > 0 && claimsInSource(file.text).length === 0);
}

/** The complete-only constants: rendered ONLY through the derivation. */
const COMPLETE_ONLY = [
  'SCORE_HEADLINE_COMPLETE',
  'WHOLE_WORK_NOTE_COMPLETE',
  'SCORE_PDF_HINT',
  'READER_HEADLINE',
  'READER_WHOLE_WORK_NOTE',
  'READER_PDF_HINT',
  'EDITOR_PDF_HINT',
];

/** The name of a complete-only constant a source renders directly, if any. */
function renderedCompleteOnlyConstant(source: string): string | null {
  const masked = maskComments(source ?? '');
  for (const name of COMPLETE_ONLY) {
    if (new RegExp(`\\{\\s*${name}\\s*(?:\\?|\\}|:)`).test(masked)) return name;
    if (new RegExp(`(?:label|title|text|accessibilityLabel)=\\{\\s*${name}\\s*\\}`).test(masked)) return name;
  }
  return null;
}

/**
 * THE GATE ITSELF MUST READ NO BARS. A bar count, an excerpt limit or a
 * double-barline signal inside the predicate is the inference the rule outlaws.
 */
function gateIsFlagOnly(source: string): boolean {
  const masked = maskComments(source ?? '');
  if (masked.length < 1200) return false;
  for (const forbidden of [
    'countAbcBars',
    'SAMPLE_EXCERPT_MAX_BARS',
    'transposedScore',
    'barCount',
    'barline',
    'bars >',
    'bars >=',
    'bars <',
  ]) {
    if (masked.indexOf(forbidden) >= 0) return false;
  }
  if (masked.indexOf('export function isVerifiedComplete') < 0) return false;
  return masked.indexOf('verifiedComplete !== true') >= 0;
}

/**
 * THE WHOLE APP, HONEST. Nothing is verified complete, so no score may carry the
 * words; a verified edition DOES (the positive control, without which "always
 * false" would pass); and a verified edition whose own scope says "opening theme"
 * never does.
 */
function surfacesAreHonest(deps: {
  complete: (score: unknown) => boolean;
  headline: (score: unknown) => string;
  note: (score: unknown) => string | null;
  hint: (score: unknown) => string;
}): boolean {
  const corpus: unknown[] = [...PUBLIC_DOMAIN_ABC_SCORES, LONG_UNVERIFIED, {}];
  for (const score of corpus) {
    if (deps.complete(score)) return false;
    if (positiveClaims(deps.headline(score)).length > 0) return false;
    if (positiveClaims(deps.note(score) ?? '').length > 0) return false;
    if (positiveClaims(deps.hint(score)).length > 0) return false;
  }
  if (deps.headline(VERIFIED_EDITION) !== SCORE_HEADLINE_COMPLETE) return false;
  if (deps.note(VERIFIED_EDITION) !== WHOLE_WORK_NOTE_COMPLETE) return false;
  if (deps.hint(VERIFIED_EDITION) !== SCORE_PDF_HINT) return false;
  if (deps.complete(THEME_EDITION)) return false;
  if (positiveClaims(deps.headline(THEME_EDITION)).length > 0) return false;
  return positiveClaims(deps.note(THEME_EDITION) ?? '').length === 0;
}

// ─── Fixtures ────────────────────────────────────────────────────────────────

/** 24 bars, no verification statement: a long score is still not proof. */
const LONG_UNVERIFIED =
  'X:1\nT:Long piece\nM:4/4\nL:1/4\nK:Am\n' +
  'A B c d | e f g a | b c d e | f g a b | c d e f | g a b c |\n' +
  'd e f g | a b c d | e f g a | b c d e | f g a b | c d e f |\n' +
  'g a b c | d e f g | a b c d | e f g a | b c d e | f g a b |\n' +
  'c d e f | g a b c | d e f g | a b c d | e f g a | b c d e |]\n';

/** The only thing that may earn the claim: an explicit human verification. */
const VERIFIED_EDITION = { abc: LONG_UNVERIFIED, verifiedComplete: true };
/** …and even that is refused when the score's own scope says it is part of a work. */
const THEME_EDITION = {
  abc: LONG_UNVERIFIED,
  verifiedComplete: true,
  scope: 'The opening theme (A section, stated twice)',
};

function abcOf(score: unknown): string {
  if (typeof score === 'string') return score;
  const abc = (score as { abc?: unknown } | null)?.abc;
  return typeof abc === 'string' ? abc : '';
}

function bundled(id: string): { id: string; scope: string; abc: string; title: string } {
  const found = PUBLIC_DOMAIN_ABC_SCORES.find((piece) => piece.id === id);
  if (!found) throw new Error(`bundled score ${id} is gone from src/data/abcScores.ts`);
  return found;
}

// ═════════════════════════════════════════════════════════════════════════════
console.log('\nscore honesty — THE GATE IS FAIL-CLOSED (owner rule 2026-12-11)');
assert(
  LONG_UNVERIFIED.length > 100 && countAbcBars(LONG_UNVERIFIED) > SAMPLE_EXCERPT_MAX_BARS,
  `the long fixture really is long (${countAbcBars(LONG_UNVERIFIED)} bars) — a short one proves nothing`,
);
assertEq(isVerifiedComplete(null), false, 'null is not a verified edition');
assertEq(isVerifiedComplete(undefined), false, 'undefined is not a verified edition');
assertEq(isVerifiedComplete(''), false, 'an empty score is not a verified edition');
assertEq(isVerifiedComplete(LONG_UNVERIFIED), false, 'a bare ABC string carries no verification, however long it is');
assertEq(isVerifiedComplete({ abc: LONG_UNVERIFIED }), false, 'a score record with no flag is not verified');
assertEq(isVerifiedComplete({ verifiedComplete: false }), false, 'an explicit false is not verified');
assertEq(isVerifiedComplete({ verifiedComplete: 'true' }), false, 'a truthy STRING is not the boolean statement');
assertEq(isVerifiedComplete({ verifiedComplete: 1 }), false, 'a truthy NUMBER is not the boolean statement');
assertEq(isVerifiedComplete([]), false, 'an array is not an edition');
assertEq(isVerifiedComplete(VERIFIED_EDITION), true, 'THE POSITIVE CONTROL: an explicit verified-complete edition IS complete');
assertEq(
  isVerifiedComplete(THEME_EDITION),
  false,
  'a verified edition whose own scope says “opening theme” is still NOT complete',
);
assertEq(scopeDeclaresPartial('The complete 16-bar chorus (the verse is not included)'), true, 'a chorus is part of a song');
assertEq(scopeDeclaresPartial('A 4-bar sample of the tune — not the complete song'), true, 'a sample is part of a tune');
assertEq(scopeDeclaresPartial('The complete 12-bar nursery tune (A B A)'), false, 'a whole tune is not declared partial');
assertEq(scopeDeclaresPartial(undefined), false, 'a score with no scope declares nothing');

// ═════════════════════════════════════════════════════════════════════════════
console.log('\nscore honesty — NOTHING IN THE CATALOGUE MAY CLAIM TO BE COMPLETE');
assert(PUBLIC_DOMAIN_ABC_SCORES.length >= 8, `the catalogue is really there (${PUBLIC_DOMAIN_ABC_SCORES.length} bundled scores)`);
for (const piece of PUBLIC_DOMAIN_ABC_SCORES) {
  assertEq(isVerifiedComplete(piece), false, `${piece.title}: not verified complete, so no claim`);
  assertEq(
    positiveClaims(scoreHeadline(piece)).length,
    0,
    `${piece.title}: the headline asserts no completeness claim ("${scoreHeadline(piece)}")`,
  );
  assertEq(
    positiveClaims(wholeWorkNote(piece) ?? '').length,
    0,
    `${piece.title}: the line under the score asserts no completeness claim`,
  );
  assertEq(
    positiveClaims(scorePdfHint(piece)).length,
    0,
    `${piece.title}: the PDF hint asserts no completeness claim`,
  );
}
for (const id of ['fur-elise', 'ode-to-joy', 'jingle-bells']) {
  const piece = bundled(id);
  assertEq(scopeDeclaresPartial(piece.scope), true, `${piece.title}: its own scope says it is part of the work`);
  assertEq(scoreCompleteness(piece), 'excerpt', `${piece.title}: is an excerpt by its own scope, not by its bar count`);
  assertEq(
    wholeWorkNote(piece),
    WHOLE_WORK_NOTE_EXCERPT,
    `${piece.title}: gets the excerpt line — NEVER "the whole piece, every bar"`,
  );
  assertEq(scoreHeadline(piece), SCORE_HEADLINE_EXCERPT, `${piece.title}: gets the excerpt headline, never "Full score"`);
  assertEq(
    wholeWorkNote({ ...piece, verifiedComplete: true }),
    WHOLE_WORK_NOTE_EXCERPT,
    `${piece.title}: a verification flag does not override the score's own scope`,
  );
}
assertEq(
  wholeWorkNote(LONG_UNVERIFIED),
  null,
  'a 24-bar score with no verification makes NO whole-work claim — bars are not proof',
);
assertEq(
  scoreHeadline(LONG_UNVERIFIED),
  'Score',
  'and its headline is neutral, not "Full score"',
);
assertEq(scorePdfHint(LONG_UNVERIFIED), SCORE_PDF_UNVERIFIED_HINT, 'and its PDF hint claims nothing');
assertEq(wholeWorkNote(VERIFIED_EDITION), WHOLE_WORK_NOTE_COMPLETE, 'the verified edition is the one that gets the words');
assertEq(scoreHeadline(VERIFIED_EDITION), SCORE_HEADLINE_COMPLETE, 'and the headline that goes with them');
assertEq(scorePdfHint(VERIFIED_EDITION), SCORE_PDF_HINT, 'and the PDF hint');
assertEq(
  positiveClaims(scorePdfHandedOverMessage(16)).length,
  0,
  'the PDF confirmation says "this score", not "the whole score", for an unverified score',
);
assertEq(
  positiveClaims(scorePdfHandedOverMessage(16, VERIFIED_EDITION)).indexOf('whole score') >= 0,
  true,
  'and it DOES say "the whole score" for a verified edition',
);
assertEq(
  wholeWorkNote({ abc: 'X:1\nT:Empty\nK:C\n| | |' }),
  null,
  'a score holding bars but no notes still claims nothing',
);

// ═════════════════════════════════════════════════════════════════════════════
console.log('\nscore honesty — THE ROUTE DEFAULT HEADER');
assertEq(positiveClaims(READER_WINDOW_TITLE).length, 0, `the reader's default header claims nothing ("${READER_WINDOW_TITLE}")`);
assertEq(READER_WINDOW_TITLE.indexOf('Full score'), -1, 'and it is not the words the owner photographed');
assertEq(
  maskComments(readAppFile(APP)).indexOf('title: READER_WINDOW_TITLE') >= 0,
  true,
  'the route takes its default header from the constant — App.tsx holds no copy of the words',
);
assertEq(claimsInSource(readAppFile(APP)).length, 0, 'and App.tsx asserts no completeness claim anywhere');

// ═════════════════════════════════════════════════════════════════════════════
console.log('\nscore honesty — EVERY SURFACE ASKS THE GATE AND HOLDS NO COPY OF THE WORDS');
const FILES = surfaceSources();
assert(FILES.length >= 40, `the surface sweep really walked the app (${FILES.length} files)`);
assertEq(surfacesHoldNoClaim(FILES), true, 'no screen or component carries "Full score" / "the whole piece" / "every bar"');
for (const file of FILES) {
  assertEq(
    renderedCompleteOnlyConstant(file.text),
    null,
    `${file.path}: renders no complete-only constant directly`,
  );
}
const READER = readAppFile(READER_SCREEN);
const EDITOR = readAppFile(EDITOR_SCREEN);
for (const call of ['scoreHeadline(abc)', 'wholeWorkNote(abc)', 'scorePdfHint(abc)']) {
  assertEq(READER.indexOf(call) >= 0, true, `the reader derives its words: ${call}`);
}
assertEq(EDITOR.indexOf('scorePdfHint(transposedAbc)') >= 0, true, 'the editor derives its PDF hint from the score on the staff');
assertEq(
  maskComments(READER).indexOf('scorePdfHandedOverMessage(outcome.bars, abc)') >= 0,
  true,
  'the reader hands the score to the PDF confirmation, so it cannot say "the whole score" on its own',
);
assertEq(
  maskComments(EDITOR).indexOf('scorePdfHandedOverMessage(outcome.bars, transposedAbc)') >= 0,
  true,
  'and so does the editor',
);

// ═════════════════════════════════════════════════════════════════════════════
console.log('\nscore honesty — NO LABEL COMES FROM A BAR COUNT');
assertEq(
  gateIsFlagOnly(readAppFile('src/services/scoreCompleteness.ts')),
  true,
  'the gate reads an explicit verification and NO bar count, excerpt limit or double barline',
);
assertEq(
  scoreCompleteness(LONG_UNVERIFIED),
  'unverified',
  'a 24-bar unverified score is UNVERIFIED — its length decides nothing',
);
assertEq(scoreCompleteness({ abc: LONG_UNVERIFIED, scope: 'A 3-bar sample' }), 'excerpt', 'the scope decides excerpt, not the bars');
assertEq(scoreCompleteness(VERIFIED_EDITION), 'complete', 'and only the flag decides complete');

// ═════════════════════════════════════════════════════════════════════════════
console.log('\nscore honesty — SLICE 5a: THE ROW FIELD, AND NO LABEL FROM THE CLOSING SIGNAL');

/** The closing-signal column, in either spelling a row or a record could carry. */
const CLOSING_SIGNAL = /closing[_-]?barline/i;

/**
 * THE GUARD: a source that reads the closing signal AT ALL. The label may come
 * only from the human-verified statement (`is_complete`), which the database
 * refuses without a page count, a verification date and a named reader. The
 * closing signal is one input to that human decision — a surface that read it
 * would be deriving the claim from it, and a double barline mid-page is not the
 * end of the music.
 */
function readsClosingSignal(source: string): boolean {
  return CLOSING_SIGNAL.test(maskComments(source ?? ''));
}

// The row field is a statement, exactly as strict as the record field.
assertEq(isVerifiedComplete({ is_complete: true }), true, 'THE POSITIVE CONTROL: a row verified complete IS complete');
assertEq(isVerifiedComplete({ is_complete: null }), false, 'an unmeasured row (the state of every row today) claims nothing');
assertEq(isVerifiedComplete({ is_complete: false }), false, 'a row measured as NOT complete claims nothing');
assertEq(isVerifiedComplete({ is_complete: 'true' }), false, 'a truthy STRING in the row field is not the boolean statement');
assertEq(isVerifiedComplete({ is_complete: 1 }), false, 'a truthy NUMBER in the row field is not the boolean statement');
assertEq(
  isVerifiedComplete({ is_complete: true, scope: 'The opening theme (A section, stated twice)' }),
  false,
  'the SCOPE GUARD SURVIVES the row field: a verified row whose scope says “opening theme” is still NOT complete',
);
assertEq(wholeWorkNote({ is_complete: true }), WHOLE_WORK_NOTE_COMPLETE, 'and the verified row gets the whole-work line');
assertEq(scoreHeadline({ is_complete: true }), SCORE_HEADLINE_COMPLETE, 'and the headline that goes with it');

// THE CLOSING SIGNAL ALONE EARNS NOTHING.
assertEq(
  isVerifiedComplete({ closing_barline: true }),
  false,
  'THE GUARD: a row with a closing barline and nothing else claims nothing',
);
assertEq(
  isVerifiedComplete({ closing_barline: true, page_count: 4 }),
  false,
  'and a closing barline plus a page count still claims nothing — no human read it',
);
assertEq(
  scoreHeadline({ closing_barline: true, page_count: 4 }),
  SCORE_HEADLINE_UNVERIFIED,
  'so its headline stays neutral',
);

// No surface, and not the gate itself, may read the signal.
assertEq(readsClosingSignal(readAppFile('src/services/scoreCompleteness.ts')), false, 'the gate reads no closing signal at all');
for (const file of FILES) {
  assertEq(readsClosingSignal(file.text), false, `${file.path}: derives nothing from the closing signal`);
}

// M7 — A CLOSING-SIGNAL-DERIVED LABEL. Each mutation MUST go red.
const gateDerivingFromTheSignal = readAppFile('src/services/scoreCompleteness.ts').replace(
  'if (edition.verifiedComplete !== true && edition.is_complete !== true) return false;',
  'if (edition.closing_barline === true) return true;\n  if (edition.verifiedComplete !== true && edition.is_complete !== true) return false;',
);
assert(gateDerivingFromTheSignal !== readAppFile('src/services/scoreCompleteness.ts'), 'M7: the mutation really changed the gate');
assertEq(readsClosingSignal(gateDerivingFromTheSignal), true, 'MUTATION CAUGHT — the gate derives the claim from the closing signal');

const readerDerivingFromTheSignal = READER.replace(
  'const scoreNote = wholeWorkNote(abc);',
  'const scoreNote = (abc as { closing_barline?: boolean }).closing_barline ? wholeWorkNote({ is_complete: true }) : wholeWorkNote(abc);',
);
assert(readerDerivingFromTheSignal !== READER, 'M7: the mutation really changed the reader');
assertEq(readsClosingSignal(readerDerivingFromTheSignal), true, 'MUTATION CAUGHT — the reader derives the label from the closing signal');
assertEq(readsClosingSignal("const isComplete = row.closingBarline;"), true, 'the scanner sees the camelCase spelling too');

// ═════════════════════════════════════════════════════════════════════════════
console.log('\nscore honesty — THE APP IS HONEST TODAY (the composed guard)');
const REAL = {
  complete: isVerifiedComplete,
  headline: scoreHeadline,
  note: wholeWorkNote,
  hint: scorePdfHint,
};
assertEq(surfacesAreHonest(REAL), true, 'THE FIX: no surface claims completeness anywhere, and a verified edition still can');

// ═════════════════════════════════════════════════════════════════════════════
console.log('\nscore honesty — MUTATION PROBES (each one MUST go red)');

// M1 — THE GATE FLIPPED TO TRUE: everything claims, including a three-bar excerpt.
const flippedGate = {
  complete: () => true,
  headline: () => SCORE_HEADLINE_COMPLETE,
  note: () => WHOLE_WORK_NOTE_COMPLETE,
  hint: () => SCORE_PDF_HINT,
};
assertEq(surfacesAreHonest(flippedGate), false, 'MUTATION CAUGHT — the gate flipped to true, so every score claims "Full score"');

// M2 — A LABEL DERIVED FROM A BAR THRESHOLD (the inference the rule outlaws).
const barDerived = {
  complete: (score: unknown) => countAbcBars(abcOf(score)) > SAMPLE_EXCERPT_MAX_BARS,
  headline: (score: unknown) =>
    countAbcBars(abcOf(score)) > SAMPLE_EXCERPT_MAX_BARS ? SCORE_HEADLINE_COMPLETE : 'Score',
  note: () => null,
  hint: () => SCORE_PDF_UNVERIFIED_HINT,
};
assertEq(surfacesAreHonest(barDerived), false, 'MUTATION CAUGHT — completeness inferred from a bar count');

// M3 — A SCOPE-IGNORING GATE: the flag alone lets an "opening theme" claim the work.
const scopeIgnoring = {
  complete: (score: unknown) => (score as { verifiedComplete?: boolean } | null)?.verifiedComplete === true,
  headline: (score: unknown) =>
    (score as { verifiedComplete?: boolean } | null)?.verifiedComplete === true ? SCORE_HEADLINE_COMPLETE : 'Score',
  note: (score: unknown) =>
    (score as { verifiedComplete?: boolean } | null)?.verifiedComplete === true ? WHOLE_WORK_NOTE_COMPLETE : null,
  hint: () => SCORE_PDF_UNVERIFIED_HINT,
};
assertEq(surfacesAreHonest(scopeIgnoring), false, 'MUTATION CAUGHT — the scope is ignored, so "the opening theme" claims the whole piece');

// M4 — A HARD-CODED HEADER in the route.
const appWithTheWords = readAppFile(APP).replace('title: READER_WINDOW_TITLE', "title: 'Full score'");
assert(appWithTheWords !== readAppFile(APP), 'M4: the mutation really changed App.tsx');
assertEq(claimsInSource(appWithTheWords).length > 0, true, 'MUTATION CAUGHT — the route default header says "Full score"');
assertEq(
  appWithTheWords.indexOf('title: READER_WINDOW_TITLE') < 0,
  true,
  'MUTATION CAUGHT — the route stops taking its header from the constant',
);

// M5 — A SURFACE THAT RENDERS THE COMPLETE-ONLY WORDS DIRECTLY.
const readerRenderingTheConstant = READER.replace(
  '{scoreNote ? <Text style={styles.wholeWorkNote}>{scoreNote}</Text> : null}',
  '{WHOLE_WORK_NOTE_COMPLETE}',
);
assert(readerRenderingTheConstant !== READER, 'M5: the mutation really changed the reader');
assertEq(
  renderedCompleteOnlyConstant(readerRenderingTheConstant),
  'WHOLE_WORK_NOTE_COMPLETE',
  'MUTATION CAUGHT — the reader renders the complete-only line itself',
);
const readerWithTheWords = READER.replace(
  'const scoreNote = wholeWorkNote(abc);',
  "const scoreNote = 'The whole piece, every bar — scroll to the end.';",
);
assertEq(
  claimsInSource(readerWithTheWords).length > 0,
  true,
  'MUTATION CAUGHT — a screen types the whole-work words instead of deriving them',
);

// M6 — A BAR-READING GATE.
const gateWithBars = readAppFile('src/services/scoreCompleteness.ts').replace(
  'if (edition.verifiedComplete !== true && edition.is_complete !== true) return false;',
  'if (countAbcBars(edition.abc) <= SAMPLE_EXCERPT_MAX_BARS) return false;',
);
assert(gateWithBars !== readAppFile('src/services/scoreCompleteness.ts'), 'M6: the mutation really changed the gate');
assertEq(gateIsFlagOnly(gateWithBars), false, 'MUTATION CAUGHT — the gate reads a bar count and an excerpt limit');

// The scanners themselves must be able to see the words at all (a sweep that
// cannot fail is worse than no sweep).
assertEq(claimsInSource("const a = 'Full score';").length, 1, 'the claim scanner sees "Full score" when it is there');
assertEq(claimsInSource("const a = 'A short excerpt — not the whole piece.';").length, 0, 'and it does not mistake a denial for a claim');

// ═════════════════════════════════════════════════════════════════════════════
console.log('\nscore honesty — THE GUARD IS IN THE GATE, NOT BESIDE IT');
const tsconfigSource = readAppFile('tsconfig.tier1.json');
const packageSource = readAppFile('package.json');
assertEq(
  tsconfigSource.indexOf('"scripts/scoreHonesty.test.ts"') >= 0,
  true,
  'this suite is in tsconfig.tier1.json — it compiles with the gate',
);
assertEq(
  packageSource.indexOf('/tmp/tier1-test/scripts/scoreHonesty.test.js') >= 0,
  true,
  'and it RUNS in the tier1 chain — a guard nobody runs is not a guard',
);

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
