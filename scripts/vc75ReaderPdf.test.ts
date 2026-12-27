/**
 * vc75ReaderPdf.test.ts — vc75 Check 3: the full-screen score reader carries a
 * 44 dp share/export control that hands the hosted 4-page edition to the same
 * device path the piece page and the notation editor use (owner device pass
 * vc74, 2026-12-26: opening the full score from Home had no export action).
 *
 * WHAT THIS SUITE PROVES:
 *   1. the pure decision: a verified-complete hosted edition whose sheet is the
 *      one on screen shares (with the edition tuple + the row's page count); a
 *      stale state (loading, error, a different sheet) and a fragment (not
 *      verified complete, no row) are refused with their own sentence;
 *   2. the reader chrome carries the 44 dp control (header + immersive), wired
 *      to the handler and labelled with the shared CTA — each predicate shown
 *      to BITE on a mutated copy of the real source;
 *   3. the handler runs through `readerExportDecision` → `shareScorePdf`, speaks
 *      its refusal and its failure, and resolves the catalogue row by identity;
 *   4. the pure decision keeps the ONE export rule and both guards.
 *
 * Plain Node, no react-native, no network. Run with: npm run test:tier1
 */
declare const require: (name: string) => any;
declare const process: { cwd(): string; exit(code: number): void };
declare const console: { log(...args: unknown[]): void; error(...args: unknown[]): void };

const fs = require('fs');
const path = require('path');

import {
  SCORE_PDF_READER_NOT_READY_MESSAGE,
  SCORE_PDF_READER_NOT_VERIFIED_MESSAGE,
  SCORE_PDF_READER_STALE_MESSAGE,
  SCORE_PDF_READER_UNCONFIRMED_MESSAGE,
  hostedSheetPath,
  readerExportDecision,
} from '../src/services/scoreReaderPdf';
import { SCORE_PDF_HOSTED_FAILED_MESSAGE } from '../src/services/scorePdf';
import {
  READER_DECISION_PATH,
  SCORE_VIEWER_PATH,
  readerChromeCarriesExportControl,
  readerDecisionKeepsGuards,
  readerExportUsesHostedDevicePath,
  readerResolvesHostedEdition,
} from '../src/services/vc75ReaderPdfContract';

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

function read(rel: string): string {
  try {
    return fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
  } catch (err) {
    console.error(`  ✗ FAILED: cannot read ${rel} (${String(err)})`);
    failures++;
    return '';
  }
}

// ─── THE REAL EDITION FACTS (measured live 2026-12-27) ──────────
//
// Für Elise's catalogue row: id 741700db-72cf-4c6d-9b61-cf1e091621ef, the hosted
// sheet at /api/sheets/<id>.pdf, page_count 4, is_complete true.
const ELISE_ID = '741700db-72cf-4c6d-9b61-cf1e091621ef';
const ELISE_URL = `https://site-notesnap.vercel.app/api/sheets/${ELISE_ID}.pdf`;
const ELISE_EDITION = {
  pieceId: ELISE_ID,
  editionKind: 'hosted' as const,
  scoreRevision: 'r3f9a2b1c',
};

const READY_COMPLETE = {
  url: ELISE_URL,
  loading: false,
  error: false,
  hosted: {
    url: ELISE_URL,
    pageCount: 4,
    isComplete: true,
    edition: ELISE_EDITION,
  },
};

// ─── 1. THE PURE DECISION ───────────────────────────────────────

console.log('\n=== 1. readerExportDecision — share or refuse, and why ===');

assertEq(
  hostedSheetPath('https://site-notesnap.vercel.app/api/sheets/x.pdf?t=1'),
  '/api/sheets/x.pdf',
  'hostedSheetPath reads the sheet path and drops the query',
);
assertEq(
  hostedSheetPath('https://notesnap.app/api/sheets/x.pdf'),
  hostedSheetPath('https://site-notesnap.vercel.app/api/sheets/x.pdf'),
  'the same sheet on two hosts has one sheet path',
);
assertEq(hostedSheetPath('not a url'), '', 'a non-URL has no sheet path');

const ok = readerExportDecision(READY_COMPLETE);
assertEq(ok.action, 'share', 'a verified-complete hosted edition on screen SHARES');
if (ok.action === 'share') {
  assertEq(ok.url, ELISE_URL, 'the share carries the hosted URL');
  assertEq(ok.edition, ELISE_EDITION, 'the share carries the edition tuple');
  assertEq(ok.pageCount, 4, "the share carries the row's own page count (4)");
}

// The same sheet named by the OTHER live host is not stale.
const otherHost = readerExportDecision({
  ...READY_COMPLETE,
  url: `https://notesnap.app/api/sheets/${ELISE_ID}.pdf`,
});
assertEq(otherHost.action, 'share', 'the same sheet under another live host still shares');

// STALE — the reader is still loading / failed to load.
const loading = readerExportDecision({ ...READY_COMPLETE, loading: true });
assertEq(loading.action, 'refuse', 'a reader still loading refuses');
if (loading.action === 'refuse') {
  assertEq(loading.message, SCORE_PDF_READER_NOT_READY_MESSAGE, 'with the not-ready sentence');
}
const errored = readerExportDecision({ ...READY_COMPLETE, error: true });
assertEq(errored.action, 'refuse', 'a reader whose page failed to load refuses');
if (errored.action === 'refuse') {
  assertEq(errored.message, SCORE_PDF_READER_NOT_READY_MESSAGE, 'with the not-ready sentence');
}

// STALE — the reader shows a different sheet than the catalogue's edition.
const stale = readerExportDecision({
  ...READY_COMPLETE,
  url: 'https://site-notesnap.vercel.app/api/sheets/some-other-piece.pdf',
});
assertEq(stale.action, 'refuse', 'a reader showing a different sheet than the row refuses');
if (stale.action === 'refuse') {
  assertEq(stale.message, SCORE_PDF_READER_STALE_MESSAGE, 'with the stale-edition sentence');
}

// FRAGMENT — the row is not a verified-complete edition.
const fragment = readerExportDecision({
  ...READY_COMPLETE,
  hosted: { ...READY_COMPLETE.hosted, isComplete: false },
});
assertEq(fragment.action, 'refuse', 'an unverified edition (a fragment) refuses');
if (fragment.action === 'refuse') {
  assertEq(fragment.message, SCORE_PDF_READER_NOT_VERIFIED_MESSAGE, 'with the not-verified sentence');
}

// No catalogue row at all → refused, never a blind share.
const noRow = readerExportDecision({ ...READY_COMPLETE, hosted: null });
assertEq(noRow.action, 'refuse', 'no catalogue row refuses');
if (noRow.action === 'refuse') {
  assertEq(noRow.message, SCORE_PDF_READER_UNCONFIRMED_MESSAGE, 'with the unconfirmed sentence');
}

const noUrl = readerExportDecision({ ...READY_COMPLETE, url: null });
assertEq(noUrl.action, 'refuse', 'a reader with no URL refuses');

const refusalMessages: string[] = [
  SCORE_PDF_READER_STALE_MESSAGE,
  SCORE_PDF_READER_NOT_VERIFIED_MESSAGE,
  SCORE_PDF_READER_NOT_READY_MESSAGE,
  SCORE_PDF_READER_UNCONFIRMED_MESSAGE,
];
assert(
  new Set(refusalMessages).size === refusalMessages.length,
  'each refusal has its own sentence — no generic catch-all',
);
assert(
  SCORE_PDF_READER_NOT_VERIFIED_MESSAGE.indexOf('full score') < 0,
  'the refusal never prints the words "full score" (score honesty)',
);

// ─── 2. THE READER CHROME CARRIES THE 44 DP CONTROL ─────────────

console.log('\n=== 2. the reader chrome carries the 44 dp export control ===');

const viewer = read(SCORE_VIEWER_PATH);
const decisionSrc = read(READER_DECISION_PATH);

assert(viewer.length > 6000, 'the reader source was read');
assert(readerChromeCarriesExportControl(viewer), 'guard passes on the REAL reader source');
assert(readerExportUsesHostedDevicePath(viewer), 'the handler uses the hosted device path');
assert(readerResolvesHostedEdition(viewer), 'the reader resolves its catalogue row by identity');
assert(readerDecisionKeepsGuards(decisionSrc), 'the pure decision keeps the one export rule + guards');

// MUTATIONS — each must turn the guard red (a guard that cannot go red is blind).
function mutate(source: string, from: string | RegExp, to: string): string {
  return typeof from === 'string' ? source.split(from).join(to) : source.replace(from, to);
}

const noHeaderTestId = mutate(viewer, 'testID="score-viewer-share-pdf"', 'testID="x"');
assert(
  !readerChromeCarriesExportControl(noHeaderTestId),
  'mutation: dropping the header control fails the guard',
);

const unwired = mutate(viewer, 'onPress={handleSharePdf}', 'onPress={() => {}}');
assert(
  !readerChromeCarriesExportControl(unwired),
  'mutation: unwiring the control from the handler fails the guard',
);

const not44 = mutate(viewer, /headerButton: \{\s*width: 44,\s*height: 44,/, 'headerButton: { width: 36, height: 36,');
assert(
  !readerChromeCarriesExportControl(not44),
  'mutation: shrinking the control below 44 dp fails the guard',
);

const noImmersive = mutate(viewer, 'testID="score-viewer-share-pdf-immersive"', 'testID="y"');
assert(
  !readerChromeCarriesExportControl(noImmersive),
  'mutation: dropping the immersive control fails the guard',
);

const noCall = mutate(viewer, 'shareScorePdf({', 'shareScorePdfDisabled({');
assert(
  !readerExportUsesHostedDevicePath(noCall),
  'mutation: dropping the shareScorePdf call fails the guard',
);

const noEdition = mutate(viewer, 'edition: decision.edition,', 'edition: null,');
assert(
  !readerExportUsesHostedDevicePath(noEdition),
  'mutation: dropping the edition tuple fails the guard',
);

const noPageCount = mutate(viewer, 'pageCount: decision.pageCount,', 'pageCount: null,');
assert(
  !readerExportUsesHostedDevicePath(noPageCount),
  'mutation: dropping the row page count fails the guard',
);

const claimsComplete = mutate(
  viewer,
  'score: { is_complete: row?.isComplete === true },',
  'score: { is_complete: true },',
);
assert(
  !readerExportUsesHostedDevicePath(claimsComplete),
  'mutation: claiming complete regardless of the row fails the guard',
);

const silentFailure = mutate(
  viewer,
  "Alert.alert('PDF', outcome.message ?? SCORE_PDF_HOSTED_FAILED_MESSAGE);",
  '/* silent */',
);
assert(
  !readerExportUsesHostedDevicePath(silentFailure),
  'mutation: swallowing the export failure fails the guard',
);

const silentRefusal = mutate(
  viewer,
  "if (decision.action !== 'share') {\n        Alert.alert('PDF', decision.message);\n        return;\n      }",
  'if (decision.action !== \'share\') { return; }',
);
assert(
  !readerExportUsesHostedDevicePath(silentRefusal),
  'mutation: swallowing the refusal fails the guard',
);

const noLookup = mutate(viewer, 'findHostedScore(', 'findHostedScoreDisabled(');
assert(
  !readerResolvesHostedEdition(noLookup),
  'mutation: dropping the catalogue lookup fails the guard',
);

const byTitleOnly = mutate(viewer, 'edition: hostedEditionRef(row),', 'edition: null,');
assert(
  !readerResolvesHostedEdition(byTitleOnly),
  'mutation: dropping the edition tuple from the decision fails the guard',
);

const noStaleGuard = mutate(
  decisionSrc,
  'if (hostedSheetPath(hosted.url) !== hostedSheetPath(shown)) {',
  'if (false) {',
);
assert(
  !readerDecisionKeepsGuards(noStaleGuard),
  'mutation: dropping the stale-sheet guard fails the guard',
);

const noNotReadyGuard = mutate(
  decisionSrc,
  'if (facts.loading || facts.error) {',
  'if (false) {',
);
assert(
  !readerDecisionKeepsGuards(noNotReadyGuard),
  'mutation: dropping the not-ready guard fails the guard',
);

const bypassPlan = mutate(decisionSrc, 'scoreExportPlan(', 'scoreExportPlanDisabled(');
assert(
  !readerDecisionKeepsGuards(bypassPlan),
  'mutation: bypassing the one export decision fails the guard',
);

// ─── 3. THE DECISION IS THE ONE EXPORT DECISION ─────────────────

console.log('\n=== 3. the refusal/success copy is the shared PDF copy ===');

assert(
  SCORE_PDF_HOSTED_FAILED_MESSAGE.length > 0,
  'the hosted failure sentence is the shared one the piece page uses',
);
assert(
  decisionSrc.indexOf('scoreExportPlan(') >= 0,
  'the reader decision calls the one export decision',
);
assert(
  viewer.indexOf("Alert.alert('PDF', SCORE_PDF_HOSTED_HANDED_OVER);") >= 0,
  'the reader speaks the hosted hand-over confirmation',
);
assert(
  viewer.indexOf('testID="score-viewer-share-pdf"') >= 0 &&
    viewer.indexOf('testID="score-viewer-share-pdf-immersive"') >= 0,
  'both reader chrome controls carry distinct testIDs',
);

// ─── SUMMARY ────────────────────────────────────────────────────

console.log(`\nvc75ReaderPdf: ${passes} passed, ${failures} failed`);
if (failures > 0) {
  console.error(`\n${failures} FAILURE(S)`);
  process.exit(1);
}
console.log('ALL PASSED');
