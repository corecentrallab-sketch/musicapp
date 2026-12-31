/**
 * vc73ScoreExport.test.ts — WHAT "PRINT / SHARE AS PDF" ACTUALLY EXPORTS
 * (VC73 P0, contract /home/team/shared/VC73-SCORECOMPLETENESS-CONTRACT.md,
 * lead-locked 2026-12-15).
 *
 * THE DEFECT THIS SUITE EXISTS FOR. `buildScorePdf()` renders ABC and its only
 * caller was `scorePdfDevice.ts` — so Print / Share PDF handed over a melody
 * fragment even for *Für Elise*, the one edition we host in full (4 pages, bars
 * 1–101). The page above the button said "Full score" while the file was 16
 * bars: the vc72 two-bar reader defect, one surface further along.
 *
 * THE INVARIANT (the state, not the instance):
 *   1. `complete` + a hosted URL → the hosted PDF is exported, byte-for-byte.
 *      The ABC engraver is never consulted for that score.
 *   2. `excerpt` and `unverified` → the ABC is exported and the action is
 *      labelled "Share excerpt PDF". "Full score" is never printed for either.
 *   3. `complete` with NO hosted URL → the ABC, labelled as an excerpt, plus a
 *      sentence saying the full edition is missing. Never a silent fragment
 *      under a full-score claim.
 *   4. Both export surfaces (the reader and the notation editor) reach that
 *      decision through the ONE derivation, `scoreExportPlan`.
 *
 * IT IS RED ON THE PRE-FIX CODE: `scoreExportPlan` does not exist, the device
 * half calls the ABC builder unconditionally, and neither surface passes a
 * hosted URL — so every section below fails for the reason it exists.
 * Plain Node, no react-native, no network. Run with: npm run test:tier1
 */

// The tier1 tsconfig compiles with `types: []`, so there are no Node typings —
// the same convention as the repo's other source-scan suites.
declare const require: (name: string) => any;
declare const process: { cwd(): string; exit(code: number): void };
declare const console: { log(...args: unknown[]): void; error(...args: unknown[]): void };

const fs = require('fs');
const path = require('path');

import {
  SCORE_PDF_EXCERPT_CTA,
  SCORE_PDF_FULL_CTA,
  SCORE_PDF_HOSTED_FAILED_MESSAGE,
  SCORE_PDF_MISSING_HOSTED_NOTICE,
  scoreExportPlan,
} from '../src/services/scorePdf';
import {
  SCORE_HEADLINE_COMPLETE,
  SCORE_HEADLINE_EXCERPT,
  SCORE_HEADLINE_UNVERIFIED,
  scoreHeadline,
} from '../src/services/scoreCompleteness';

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

// ─── The sources under test ─────────────────────────────────────

const READER_SCREEN = 'src/screens/TransposedScoreReaderScreen.tsx';
const EDITOR_SCREEN = 'src/screens/NotationEditorScreen.tsx';
const PDF_DEVICE = 'src/services/scorePdfDevice.ts';

function read(rel: string): string {
  try {
    return fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
  } catch (err) {
    console.error(`  ✗ FAILED: cannot read ${rel} (${String(err)})`);
    failures++;
    return '';
  }
}

/** Strip comments, so a guard is never satisfied by prose. */
function mask(source: string): string {
  return (typeof source === 'string' ? source : '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
}

/** The words a completeness claim is made of (a negation is a denial). */
const CLAIM = /(full score|whole piece|whole score|every bar|entire piece)/gi;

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

/**
 * THE DEVICE HALF EXPORTS THE HOSTED FILE. The decision must come from
 * `scoreExportPlan`, the hosted branch must come first, and the helper that
 * serves it must download the asset and hand THAT file to the share sheet —
 * never the ABC engraver.
 */
function deviceExportsTheHostedFile(source: string): boolean {
  const s = mask(source);
  const plan = s.indexOf('const plan = scoreExportPlan(');
  if (plan < 0) return false;
  const branch = s.slice(plan, plan + 400);
  if (branch.indexOf("plan.target === 'hosted'") < 0) return false;
  if (branch.indexOf('shareHostedScorePdf(') < 0) return false;
  const helper = s.indexOf('async function shareHostedScorePdf(');
  if (helper < 0) return false;
  const end = s.indexOf('export async function shareScorePdf(', helper);
  if (end < 0) return false;
  const body = s.slice(helper, end);
  if (body.indexOf('downloadAsync(') < 0) return false;
  if (body.indexOf('shareFile(uri, SCORE_PDF_MIME_TYPE,') < 0) return false;
  // A hosted export never engraves: the ABC builder is not in this helper.
  if (body.indexOf('buildScorePdf(') >= 0) return false;
  return true;
}

/**
 * A SURFACE REACHES THE DECISION THROUGH THE ONE DERIVATION, and it may not
 * type the claim words itself.
 */
function surfaceExportsThroughThePlan(source: string): boolean {
  const s = mask(source);
  if (s.indexOf('scoreExportPlan(') < 0) return false;
  if (s.indexOf('const pdfCta = exportPlan.label') < 0) return false;
  const call = s.indexOf('shareScorePdf({');
  if (call < 0) return false;
  const body = s.slice(call, call + 400);
  if (!/score\s*:/.test(body)) return false;
  if (!/hostedUrl\s*:/.test(body)) return false;
  // Trap 2: no surface asserts a completeness claim in its own source.
  return positiveClaims(s).length === 0;
}

// ─── 1. THE DECISION (pure) ────────────────────────────────────

const HOSTED_URL = 'https://notesnap.app/api/sheets/fur-elise.pdf';
const VERIFIED = { is_complete: true };
const EXCERPT_SCOPE = { scope: 'The opening theme — first 16 bars' };

function section1(): void {
  console.log('\n=== 1. the export target is derived from the score, never typed ===');

  const complete = scoreExportPlan(VERIFIED, HOSTED_URL);
  assertEq(complete.target, 'hosted', 'a verified-complete edition with a hosted URL exports the HOSTED file');
  assertEq(complete.url, HOSTED_URL, '…the row’s own URL, byte-for-byte');
  assertEq(complete.label, SCORE_PDF_FULL_CTA, '…and only this state may say "Share full score PDF"');
  assertEq(complete.notice, null, '…with nothing to apologise for');

  const completeNoUrl = scoreExportPlan(VERIFIED, null);
  // vc74 P0 (owner direction 2026-12-22): a verified-complete piece must NEVER
  // export the ABC excerpt. With no hosted file the export is BLOCKED.
  assertEq(completeNoUrl.target, 'blocked', 'a verified edition whose hosted file is missing shares NOTHING — never a fragment');
  assertEq(completeNoUrl.label, SCORE_PDF_FULL_CTA, '…the control still names what it was asked to share');
  assertEq(
    completeNoUrl.notice,
    SCORE_PDF_MISSING_HOSTED_NOTICE,
    '…and the surface is told to say the full edition is missing',
  );
  assert(
    completeNoUrl.notice !== null && completeNoUrl.notice.indexOf('excerpt') < 0,
    '…and the notice no longer promises an excerpt instead',
  );

  const badUrl = scoreExportPlan(VERIFIED, 'javascript:alert(1)');
  assertEq(badUrl.target, 'blocked', 'a non-http hosted value is not a score — the export is blocked, not downgraded');
  assertEq(badUrl.notice, SCORE_PDF_MISSING_HOSTED_NOTICE, '…and still says why');

  const excerpt = scoreExportPlan(EXCERPT_SCOPE, HOSTED_URL);
  assertEq(excerpt.target, 'abc', 'a score whose own scope says "opening theme" exports the ABC even if a URL is present');
  assertEq(excerpt.label, SCORE_PDF_EXCERPT_CTA, '…labelled "Share excerpt PDF"');
  assertEq(excerpt.notice, null, '…and no missing-edition sentence, because nothing was claimed');

  const unverified = scoreExportPlan({}, HOSTED_URL);
  assertEq(unverified.target, 'abc', 'an unexamined score exports the ABC');
  assertEq(unverified.label, SCORE_PDF_EXCERPT_CTA, '…labelled "Share excerpt PDF"');
  assertEq(unverified.state, 'unverified', '…and its state is unverified, not a false claim either way');

  const bare = scoreExportPlan('X:1\nT:Bare\nK:C\nCDEF', HOSTED_URL);
  assertEq(bare.target, 'abc', 'a bare ABC string is not an edition — it exports as an excerpt');
}

// ─── 2. THE BADGE TEXT (trap 2) ────────────────────────────────

function section2(): void {
  console.log('\n=== 2. no surface prints "Full score" for excerpt or unverified ===');
  assertEq(scoreHeadline(VERIFIED), SCORE_HEADLINE_COMPLETE, 'a verified edition is "Full score"');
  assertEq(SCORE_HEADLINE_COMPLETE, 'Full score', '…which is the words the owner ratified');

  for (const [name, score] of [
    ['excerpt', EXCERPT_SCOPE],
    ['unverified', {}],
    ['bare ABC', 'X:1\nT:Bare\nK:C\nCDEF'],
  ] as Array<[string, unknown]>) {
    const headline = scoreHeadline(score);
    assertEq(headline.indexOf('Full score'), -1, `${name}: the headline never says "Full score"`);
    assertEq(positiveClaims(headline).length, 0, `${name}: the headline asserts no completeness claim`);
    const plan = scoreExportPlan(score, HOSTED_URL);
    assertEq(positiveClaims(plan.label).length, 0, `${name}: the export label asserts no completeness claim`);
    assertEq(plan.label, SCORE_PDF_EXCERPT_CTA, `${name}: the export label is the excerpt one`);
  }
  assertEq(SCORE_HEADLINE_EXCERPT, 'Melody excerpt', 'an excerpt is called a melody excerpt (contract §4)');
  assertEq(SCORE_HEADLINE_UNVERIFIED, 'Score', 'an unexamined score claims nothing at all');
}

// ─── 3. THE WIRING (all three surfaces, one path) ──────────────

function section3(): void {
  console.log('\n=== 3. the device half and both export surfaces are wired ===');
  const device = read(PDF_DEVICE);
  const reader = read(READER_SCREEN);
  const editor = read(EDITOR_SCREEN);
  if (!device || !reader || !editor) return;

  assert(deviceExportsTheHostedFile(device), 'scorePdfDevice: exports the hosted PDF when the score is verified complete');
  assert(
    device.indexOf(SCORE_PDF_HOSTED_FAILED_MESSAGE.slice(0, 20)) >= 0 ||
      device.indexOf('SCORE_PDF_HOSTED_FAILED_MESSAGE') >= 0,
    'scorePdfDevice: a failed hosted fetch says so instead of silently sharing a fragment',
  );
  assert(surfaceExportsThroughThePlan(reader), 'reader: the PDF control derives its target and label from scoreExportPlan');
  assert(surfaceExportsThroughThePlan(editor), 'notation editor: the PDF control derives its target and label from scoreExportPlan');
  assert(
    reader.indexOf('exportPlan.notice') >= 0,
    'reader: the missing-hosted-edition sentence is actually rendered',
  );
  assert(
    editor.indexOf('exportPlan.notice') >= 0,
    'notation editor: the missing-hosted-edition sentence is actually rendered',
  );
}

// ─── 4. THE GUARDS BITE (in-suite mutations) ───────────────────

function section4(): void {
  console.log('\n=== 4. each guard FAILS on a mutated copy of the real source ===');
  const device = read(PDF_DEVICE);
  const reader = read(READER_SCREEN);

  // Trap 1: the hosted branch is removed, so a complete edition engraves ABC again.
  // vc79: the hosted branch now names the file through hostedExportTitle, so the
  // probe matches the branch by its shape (opening gate → shareHostedScorePdf
  // call → closing brace) rather than one exact text.
  const noHosted = device.replace(
    /if \(plan\.target === 'hosted' && plan\.url\) \{[\s\S]*?return shareHostedScorePdf\([\s\S]*?\);\n  \}/,
    '  // hosted branch removed',
  );
  assert(noHosted !== device, 'mutation probe A applied (the hosted branch is gone)');
  assertEq(deviceExportsTheHostedFile(noHosted), false, '…and the export guard FAILS on it (the fragment class is caught)');

  // …and the same branch rewired to engrave the ABC instead of downloading.
  const engraved = device.replace('downloadAsync(', 'noopDownload(');
  assert(engraved !== device, 'mutation probe B applied (the hosted helper never downloads the asset)');
  assertEq(deviceExportsTheHostedFile(engraved), false, '…and the export guard FAILS on it');

  // Trap 2: a surface types the claim instead of deriving it.
  const typed = reader.replace(
    'const pdfCta = exportPlan.label || SCORE_PDF_CTA;',
    "const pdfCta = 'Share full score PDF';",
  );
  assert(typed !== reader, 'mutation probe C applied (the reader types the full-score label)');
  assertEq(surfaceExportsThroughThePlan(typed), false, '…and the surface guard FAILS on it');

  // …and a surface that stops sending the hosted URL.
  const noUrl = reader.replace('hostedUrl: hostedScoreUrl,', '');
  assert(noUrl !== reader, 'mutation probe D applied (the reader stops sending the hosted URL)');
  assertEq(surfaceExportsThroughThePlan(noUrl), false, '…and the surface guard FAILS on it');

  // The pure decision itself: make "complete" win without a URL and watch it go red.
  const liar = scoreExportPlan(VERIFIED, null);
  assert(liar.target !== 'hosted', 'the decision cannot produce a hosted export without a hosted file');
}

function main(): void {
  console.log('vc73ScoreExport — what Print / Share PDF actually exports (VC73 P0)');
  section1();
  section2();
  section3();
  section4();
  console.log(`\n${passes} passed, ${failures} failed`);
  if (failures > 0) process.exit(1);
}

main();
