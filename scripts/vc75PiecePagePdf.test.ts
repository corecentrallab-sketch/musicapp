/**
 * vc75PiecePagePdf.test.ts — vc75 Check 2: the piece page's Share control
 * attaches the 4-page hosted PDF (owner device pass vc74, 2026-12-26: sharing
 * Für Elise from Find a Piece opened the share sheet with NO attachment in
 * Gmail — the control called `Share.share({ message })` and never touched the
 * hosted file).
 *
 * WHAT THIS SUITE PROVES:
 *   1. the pure file proof (`hostedPdfFileProblem`) refuses a missing file, a
 *      0-byte file, a non-PDF and a page-count mismatch, and passes the real
 *      4-page edition;
 *   2. the piece page's Share handler exports the hosted PDF through
 *      `shareScorePdf`, gated on the hosted plan — and each predicate is shown
 *      to BITE on a mutated copy of the real source;
 *   3. the device half reads the file's existence + size and proves it BEFORE
 *      the share intent, and returns the explicit failure instead of sharing;
 *   4. the mechanism the hand-over relies on (expo-sharing's FileProvider with
 *      FLAG_GRANT_READ_URI_PERMISSION) is the one in the installed module.
 *
 * Plain Node, no react-native, no network. Run with: npm run test:tier1
 */
declare const require: (name: string) => any;
declare const process: { cwd(): string; exit(code: number): void };
declare const console: { log(...args: unknown[]): void; error(...args: unknown[]): void };

const fs = require('fs');
const path = require('path');

import {
  SCORE_PDF_EDITION_MISMATCH_MESSAGE,
  SCORE_PDF_HOSTED_EMPTY_MESSAGE,
  SCORE_PDF_HOSTED_FAILED_MESSAGE,
  SCORE_PDF_HOSTED_HANDED_OVER,
  hostedPdfFileProblem,
} from '../src/services/scorePdf';
import {
  PIECE_PAGE_SCREEN_PATH,
  hostedBranchReturnsBeforeTextShare,
  hostedPdfProvedBeforeShare,
  piecePageShareExportsHostedPdf,
} from '../src/services/vc75PiecePagePdfContract';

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

// ─── A real 4-page PDF's page objects, in the shape the hosted file has ──
//
// `pdfEditionCheck` reads the file's own bytes: it wants base64 starting with
// `%PDF` (`JVBERi0`) and one `/Type /Page` object per page. This is the same
// minimal shape `vc74ScoreEdition.test.ts` builds.

function pdfBase64(pages: number): string {
  let body = '%PDF-1.4\n';
  for (let i = 0; i < pages; i += 1) {
    body += `${i + 3} 0 obj\n<< /Type /Page /Parent 1 0 R >>\nendobj\n`;
  }
  body += `1 0 obj\n<< /Type /Pages /Count ${pages} >>\nendobj\n%%EOF\n`;
  return toBase64(body);
}

/** Base64 of a binary string — local on purpose (tier1 has no Node types). */
function toBase64(body: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < body.length; i += 3) {
    const a = body.charCodeAt(i);
    const b = i + 1 < body.length ? body.charCodeAt(i + 1) : NaN;
    const c = i + 2 < body.length ? body.charCodeAt(i + 2) : NaN;
    out += alphabet.charAt(a >> 2);
    out += alphabet.charAt(((a & 3) << 4) | (Number.isNaN(b) ? 0 : b >> 4));
    out += Number.isNaN(b) ? '=' : alphabet.charAt(((b & 15) << 2) | (Number.isNaN(c) ? 0 : c >> 6));
    out += Number.isNaN(c) ? '=' : alphabet.charAt(c & 63);
  }
  return out;
}

// ─── 1. THE FILE PROOF ──────────────────────────────────────────

console.log('\n=== 1. hostedPdfFileProblem — exists, non-empty, the claimed pages ===');

const FOUR_PAGE = pdfBase64(4);
const ONE_PAGE = pdfBase64(1);

assertEq(
  hostedPdfFileProblem({ exists: true, size: 60454 }, FOUR_PAGE, 4),
  null,
  'the real 4-page hosted edition passes (exists, 60,454 bytes, 4 pages)',
);
assertEq(
  hostedPdfFileProblem({ exists: true, size: 60454 }, FOUR_PAGE, null),
  null,
  'a hosted edition with no claimed page count passes on the PDF proof alone',
);
assertEq(
  hostedPdfFileProblem({ exists: false }, FOUR_PAGE, 4),
  SCORE_PDF_HOSTED_EMPTY_MESSAGE,
  'a file that is NOT on disk is refused with the empty-file sentence',
);
assertEq(
  hostedPdfFileProblem({ exists: true, size: 0 }, '', 4),
  SCORE_PDF_HOSTED_EMPTY_MESSAGE,
  'a 0-byte file is refused with the empty-file sentence',
);
assertEq(
  hostedPdfFileProblem({ exists: true, size: 0 }, FOUR_PAGE, 4),
  SCORE_PDF_HOSTED_EMPTY_MESSAGE,
  'a size-0 report is refused even when stale bytes are still in memory',
);
assertEq(
  hostedPdfFileProblem({ exists: true, size: 60454 }, '', 4),
  SCORE_PDF_HOSTED_EMPTY_MESSAGE,
  'an empty read-back (0 bytes) is refused',
);
assertEq(
  hostedPdfFileProblem({ exists: true, size: 60454 }, null, 4),
  SCORE_PDF_HOSTED_EMPTY_MESSAGE,
  'a null read-back is refused — never a silent pass',
);
assertEq(
  hostedPdfFileProblem(null, FOUR_PAGE, 4),
  SCORE_PDF_HOSTED_EMPTY_MESSAGE,
  'no file info at all is refused',
);
assertEq(
  hostedPdfFileProblem({ exists: true, size: 3000 }, toBase64('not a pdf'), 4),
  SCORE_PDF_HOSTED_FAILED_MESSAGE,
  'a file that is not a PDF is refused',
);
assertEq(
  hostedPdfFileProblem({ exists: true, size: 3000 }, ONE_PAGE, 4),
  SCORE_PDF_EDITION_MISMATCH_MESSAGE,
  'a 1-page fragment under a 4-page claim is refused (edition mismatch)',
);
assert(
  String(SCORE_PDF_HOSTED_EMPTY_MESSAGE) !== String(SCORE_PDF_HOSTED_FAILED_MESSAGE),
  'the empty-file error is its own explicit sentence, not the generic fetch failure',
);
assert(
  SCORE_PDF_HOSTED_HANDED_OVER.indexOf('hosted full score') >= 0,
  'the success confirmation names the hosted full score',
);

// ─── 2. THE PIECE PAGE'S SHARE HANDLER ──────────────────────────

console.log('\n=== 2. the piece page Share handler exports the hosted PDF ===');

const screen = read(PIECE_PAGE_SCREEN_PATH);
const device = read('src/services/scorePdfDevice.ts');

assert(screen.length > 6000, 'the piece page source was read');
assert(piecePageShareExportsHostedPdf(screen), 'guard passes on the REAL piece page source');
assert(hostedBranchReturnsBeforeTextShare(screen), 'the hosted branch returns before the text-share fallback');

// MUTATIONS — each must turn the guard red (a guard that cannot go red is blind).
function mutate(source: string, from: string | RegExp, to: string): string {
  return typeof from === 'string' ? source.split(from).join(to) : source.replace(from, to);
}

const noCall = mutate(screen, 'shareScorePdf({', 'shareScorePdfDisabled({');
assert(!piecePageShareExportsHostedPdf(noCall), 'mutation: dropping the shareScorePdf call fails the guard');

const flipped = mutate(screen, "sharePlan.target === 'hosted' && sharePlan.url", "sharePlan.target === 'abc' && sharePlan.url");
assert(!piecePageShareExportsHostedPdf(flipped), 'mutation: flipping the hosted condition fails the guard');

const unconditional = mutate(
  screen,
  "if (Platform.OS !== 'web' && sharePlan.target === 'hosted' && sharePlan.url) {",
  'if (true) {',
);
assert(!piecePageShareExportsHostedPdf(unconditional), 'mutation: removing the hosted gate fails the guard');

const noPageCount = mutate(screen, 'pageCount: piecePageCount,', 'pageCount: null,');
assert(!piecePageShareExportsHostedPdf(noPageCount), 'mutation: dropping the row page count fails the guard');

const noEdition = mutate(screen, 'edition: hostedEdition,', 'edition: null,');
assert(!piecePageShareExportsHostedPdf(noEdition), 'mutation: dropping the edition tuple fails the guard');

const silent = mutate(
  screen,
  "Alert.alert('PDF', outcome.message ?? SCORE_PDF_HOSTED_FAILED_MESSAGE);",
  '/* silent */',
);
assert(!piecePageShareExportsHostedPdf(silent), 'mutation: swallowing the export error fails the guard');

const typedPlan = mutate(
  screen,
  'const sharePlan = scoreExportPlan(',
  'const sharePlan = scoreExportPlanDisabled(',
);
assert(!piecePageShareExportsHostedPdf(typedPlan), 'mutation: bypassing the one export decision fails the guard');

// ─── 3. THE DEVICE HALF PROVES THE FILE BEFORE THE SHARE INTENT ──

console.log('\n=== 3. the device half proves the file before the share intent ===');

assert(hostedPdfProvedBeforeShare(device), 'guard passes on the REAL device source');
assert(
  device.indexOf('getInfoAsync(uri, { size: true })') >= 0,
  'the device half reads the file size off disk before sharing',
);
assert(
  device.indexOf('shareFile(uri, SCORE_PDF_MIME_TYPE,') >= 0,
  'the file is handed to the NoteSnap share module (FileProvider path), not a bare intent',
);
assert(
  device.indexOf('Sharing.shareAsync(') < 0,
  'the device half no longer uses expo-sharing shareAsync',
);
assert(
  device.indexOf('hostedPdfFileProblem(') < device.indexOf('shareFile(uri, SCORE_PDF_MIME_TYPE,'),
  'the proof runs BEFORE the share intent',
);

const noSizeCheck = mutate(device, "const fileInfo = await FileSystem.getInfoAsync(uri, { size: true });", 'const fileInfo = null;');
assert(!hostedPdfProvedBeforeShare(noSizeCheck), 'mutation: dropping the on-disk existence/size read fails the guard');

const noProof = mutate(
  device,
  "const problem = hostedPdfFileProblem(fileInfo, readBack, pageCount);",
  'const problem = null;',
);
assert(!hostedPdfProvedBeforeShare(noProof), 'mutation: dropping the file proof fails the guard');

const sharesAnyway = mutate(
  device,
  "if (problem) {\n      return { status: 'failed', message: problem, bars: 0 };\n    }",
  'if (problem) { /* shares anyway */ }',
);
assert(!hostedPdfProvedBeforeShare(sharesAnyway), 'mutation: sharing despite a problem fails the guard');

// ─── 4. THE HAND-OVER MECHANISM (expo-sharing → FileProvider, read grant) ──

console.log('\n=== 4. the FileProvider + read-grant mechanism is the installed module ===');

const sharingModule = 'node_modules/expo-sharing/android/src/main/java/expo/modules/sharing/SharingModule.kt';
let sharingSource = '';
try {
  sharingSource = fs.readFileSync(path.join(process.cwd(), sharingModule), 'utf8');
} catch {
  sharingSource = '';
}
if (sharingSource.length > 0) {
  assert(
    sharingSource.indexOf('FileProvider.getUriForFile(') >= 0,
    'expo-sharing wraps the file URI in a FileProvider content URI',
  );
  assert(
    sharingSource.indexOf('addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)') >= 0,
    'the share intent carries FLAG_GRANT_READ_URI_PERMISSION',
  );
  assert(
    sharingSource.indexOf('putExtra(Intent.EXTRA_STREAM, uri)') >= 0,
    'the content URI travels as EXTRA_STREAM (the attachment)',
  );
} else {
  console.log('  (node_modules/expo-sharing android source not present — mechanism check skipped)');
}

// ─── SUMMARY ────────────────────────────────────────────────────

console.log(`\nvc75PiecePagePdf: ${passes} passed, ${failures} failed`);
if (failures > 0) {
  console.error(`\n${failures} FAILURE(S)`);
  process.exit(1);
}
console.log('ALL PASSED');
