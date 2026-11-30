/**
 * v39Fixes.test.ts — THE v39 BUG-FIX GATE (owner-reported 10-11, riding the v39
 * build): the three bugs from the v38 on-device pass.
 *
 * Three layers, the team's usual shape:
 *   1. PURE LOGIC — the scanned page's way into the search (`services/scanFind`):
 *      a failed read, a wordless page and a missing reader each keep their own
 *      honest state, no query is ever invented, the finish/resume copy is driven
 *      by the real page count, and the search decision is the cover scan's own
 *      (`coverQueryFromScan`) rather than a second one;
 *   2. LIVE-SOURCE GUARDS — the wiring, read from the REAL files: the scan writes
 *      each page through the store as it is taken and resumes an open scan, the
 *      scan reaches the ONE search and builds no URL, the record surface films
 *      only after a Start press, and a History row is the playback phase rendered
 *      as the tab's own body;
 *   3. MUTATION PROBES — every guard run against a mutated copy that MUST fail,
 *      and the mutation is asserted to have really changed the source first (a
 *      probe whose mutation missed is not evidence).
 *
 * Plain Node, no react-native, no network. Run with: npm run test:tier1
 */
import {
  SCAN_FIND_NO_PAGE_LINE,
  SCAN_FIND_TYPED_SEARCH_CTA,
  SCAN_IMPORT_LINE,
  SCAN_IMPORT_NOTE,
  SCAN_SAVED_AS_YOU_GO_LINE,
  scanFindQuery,
  scanFindView,
  scanFinishCta,
  scanPageFileLabel,
  scanSessionResumedLine,
  scanSessionTitle,
} from '../src/services/scanFind';
import {
  V39_FIND_PIECE_PATH,
  V39_HISTORY_PATH,
  V39_LIBRARY_STORE_PATH,
  V39_OCR_PATH,
  V39_SCAN_FIND_PATH,
  V39_SCAN_SCREEN_PATH,
  V39_SCAN_SECTION_PATH,
  V39_SCANNED_VIEWER_PATH,
  V39_TIER1_MODULES,
  V39_TIER1_SUITES,
  V39_VIDEO_REF_PATH,
  V39_VIDEO_SCREEN_PATH,
  historyPracticeVideoStartsInPlayback,
  practiceVideoFilmsOnlyAfterAPress,
  scanFindCopyClaimsNoNoteReading,
  scanFindOpensTheOneSearch,
  scanSavesEveryPageAsItIsTaken,
  scanStorePersistsBeforeItNamesThePage,
  tier1ListsTheV39Fixes,
} from '../src/services/v39FixContract';

declare const process: { cwd(): string; exit(code: number): never };
declare const require: (name: string) => any;
declare const console: { log(...args: unknown[]): void; error(...args: unknown[]): void };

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
/** Is `at` inside a comment, rather than in code the app actually runs? */
function startsInsideAComment(source: string, at: number): boolean {
  const lineStart = source.lastIndexOf('\n', at - 1) + 1;
  const before = source.slice(lineStart, at);
  const trimmed = before.trim();
  return (
    trimmed.startsWith('//') ||
    trimmed.startsWith('/*') ||
    trimmed.startsWith('*') ||
    before.indexOf('//') >= 0
  );
}

/**
 * Replace the first occurrence **in code** — the shape every probe below uses.
 *
 * Not simply the first occurrence anywhere. A comment that quotes the anchor
 * text (e.g. one explaining the v39 mode test by writing it out) moves the first
 * match into the comment: the mutation then edits prose, nothing that renders
 * changes, the guard stays true, and the probe reports green without biting.
 * That is how vc55's screen comment silently killed the "playback branch stops
 * being the mode test" probe. Anchors are skipped inside comments; if no code
 * match is left, the source comes back unchanged and the probe's own
 * `mutated !== original` assertion fails loudly instead of passing blind.
 */
function mutate(source: string, from: string, to: string): string {
  let at = source.indexOf(from);
  while (at >= 0 && startsInsideAComment(source, at)) {
    at = source.indexOf(from, at + from.length);
  }
  if (at < 0) return source;
  return source.slice(0, at) + to + source.slice(at + from.length);
}

const SCAN_SCREEN = readAppFile(V39_SCAN_SCREEN_PATH);
const SCANNED_VIEWER = readAppFile(V39_SCANNED_VIEWER_PATH);
const SCAN_SECTION = readAppFile(V39_SCAN_SECTION_PATH);
const SCAN_FIND = readAppFile(V39_SCAN_FIND_PATH);
const LIBRARY_STORE = readAppFile(V39_LIBRARY_STORE_PATH);
const FIND_PIECE = readAppFile(V39_FIND_PIECE_PATH);
const VIDEO_SCREEN = readAppFile(V39_VIDEO_SCREEN_PATH);
const VIDEO_REF = readAppFile(V39_VIDEO_REF_PATH);
const HISTORY = readAppFile(V39_HISTORY_PATH);
const OCR_READER = readAppFile(V39_OCR_PATH);
const TSCONFIG = readAppFile('tsconfig.tier1.json');
const PACKAGE = readAppFile('package.json');

// ─────────────────────────────────────────────────────────────────────────────
// 1. PURE LOGIC — the scanned page's decision
// ─────────────────────────────────────────────────────────────────────────────

console.log('\nv39 fixes — the scanned page\u2019s own decision (pure, and read-free)');

// RE-POINTED BY THE OWNER'S 11-28 DECISION: the panel no longer reads the photo.
// What is left to decide is small and honest — is there a page, and has the user
// typed a title of their own?
const scanIdle = scanFindView(null);
assertEq(scanIdle.status, 'idle', 'nothing captured yet is its own state');
assertEq(scanIdle.line, SCAN_FIND_NO_PAGE_LINE, 'and it says there is nothing to search yet');
assertEq(scanIdle.canSearch, false, 'the idle state cannot search');
assertEq(scanFindQuery(null, 'Für Elise'), null, 'no page = no query, whatever is typed');

const PAGE = { uri: 'file:///library/scanned/page-001.jpg' };
const imported = scanFindView(PAGE, '');
assertEq(imported.status, 'import', 'a captured page lands on the import state');
assertEq(imported.line, SCAN_IMPORT_LINE, 'the import state says the pages are saved and readable offline');
assertEq(imported.canSearch, false, 'a page alone searches nothing — nothing is read off it');
assertEq(scanFindQuery(PAGE, '   '), null, 'whitespace is not a title');

const typed = scanFindView(PAGE, '  Clair de Lune  ');
assertEq(typed.canSearch, true, 'a title the USER typed may be searched');
assertEq(scanFindQuery(PAGE, '  Clair de Lune  '), 'Clair de Lune', 'the query is exactly the user\u2019s own title, trimmed');
assertEq(
  scanFindQuery(PAGE, 'Für Elise'),
  'Für Elise',
  'and it is never rewritten, re-ordered or dressed up',
);

assertEq(scanFinishCta(0), 'Done', 'no pages = a plain Done');
assertEq(scanFinishCta(1), 'Done (1 page)', 'one page reads in the singular');
assertEq(scanFinishCta(4), 'Done (4 pages)', 'four pages read in the plural');
assertEq(scanFinishCta(Number.NaN), 'Done', 'a nonsense count never prints a number');

assertEq(scanSessionResumedLine(0), null, 'nothing captured = nothing to resume');
assert(scanSessionResumedLine(1)!.indexOf('1 page') >= 0, 'a resumed single page says so');
assert(scanSessionResumedLine(3)!.indexOf('3 pages') >= 0, 'a resumed three-page scan says so');
assert(scanSessionResumedLine(3)!.indexOf('Done') < 0, 'the resume line does not invent a button name');

assertEq(scanPageFileLabel(0), 'page-001.jpg', 'the first page is page-001');
assertEq(scanPageFileLabel(9), 'page-010.jpg', 'the tenth page is zero-padded to page-010');
assertEq(scanPageFileLabel(-3), 'page-001.jpg', 'a nonsense index cannot produce a nonsense name');
assertEq(scanSessionTitle('1/2/2026'), 'Scanned score 1/2/2026', 'the title carries the device\u2019s own date');
assertEq(scanSessionTitle('  '), 'Scanned score', 'an empty date label is not printed');

assert(SCAN_FIND_TYPED_SEARCH_CTA.length > 0 && SCAN_SAVED_AS_YOU_GO_LINE.length > 0, 'the flow carries its own copy');
assert(
  SCAN_IMPORT_NOTE.toLowerCase().indexOf('notes into a score') >= 0,
  'the money-path note states the boundary: the photo is imported, not interpreted',
);

// ─────────────────────────────────────────────────────────────────────────────
// 2. LIVE-SOURCE GUARDS
// ─────────────────────────────────────────────────────────────────────────────

console.log('\nv39 fixes — the live-source walk (floors first)');
assert(SCAN_SCREEN.length > 5000, `read ${V39_SCAN_SCREEN_PATH} (${SCAN_SCREEN.length} chars)`);
assert(SCANNED_VIEWER.length > 3000, `read ${V39_SCANNED_VIEWER_PATH} (${SCANNED_VIEWER.length} chars)`);
assert(SCAN_SECTION.length > 2000, `read ${V39_SCAN_SECTION_PATH} (${SCAN_SECTION.length} chars)`);
assert(SCAN_FIND.length > 2000, `read ${V39_SCAN_FIND_PATH} (${SCAN_FIND.length} chars)`);
assert(LIBRARY_STORE.length > 8000, `read ${V39_LIBRARY_STORE_PATH} (${LIBRARY_STORE.length} chars)`);
assert(VIDEO_SCREEN.length > 8000, `read ${V39_VIDEO_SCREEN_PATH} (${VIDEO_SCREEN.length} chars)`);
assert(HISTORY.length > 20000, `read ${V39_HISTORY_PATH} (${HISTORY.length} chars)`);
assert(OCR_READER.indexOf('readCoverText') >= 0, 'the ONE on-device reader is still where the flow reads it');

assertEq(
  scanSavesEveryPageAsItIsTaken(SCAN_SCREEN),
  true,
  'FIX 1a: the scan writes each page through the store as it is taken, and resumes an open scan',
);
assertEq(
  scanStorePersistsBeforeItNamesThePage(LIBRARY_STORE),
  true,
  'FIX 1a: the store copies the page in before naming it, marks the scan open, and undo deletes the file',
);
assertEq(
  scanFindOpensTheOneSearch({
    scanScreen: SCAN_SCREEN,
    viewer: SCANNED_VIEWER,
    section: SCAN_SECTION,
    host: FIND_PIECE,
  }),
  true,
  'FIX 1b: both scan doors import the page and open the ONE find-a-piece search with the title the user types',
);
assertEq(
  scanFindCopyClaimsNoNoteReading([SCAN_FIND, SCAN_SECTION, SCAN_SCREEN, SCANNED_VIEWER]),
  true,
  'FIX 1b: no note-reading / OMR / edition claim anywhere in the flow',
);
assertEq(
  practiceVideoFilmsOnlyAfterAPress(VIDEO_SCREEN, VIDEO_REF),
  true,
  'FIX 2: the camera coming up arms the control, and only the Start press films',
);
assertEq(
  historyPracticeVideoStartsInPlayback(VIDEO_SCREEN, HISTORY),
  true,
  'FIX 3: a History row starts in the playback phase, rendered as the tab\u2019s own body',
);
assertEq(
  tier1ListsTheV39Fixes(TSCONFIG, PACKAGE),
  true,
  'the gate lists this round\u2019s new module and suite in both files',
);

// ─────────────────────────────────────────────────────────────────────────────
// 3. MUTATION PROBES — every guard above must bite
// ─────────────────────────────────────────────────────────────────────────────

console.log('\nv39 fixes — the mutation probes');

/** A probe is only evidence when its mutation really changed the source. */
function probe(label: string, mutated: string, original: string, guard: () => boolean): void {
  assert(mutated !== original, `${label}: the mutation really changed the source`);
  assertEq(guard(), false, `MUTATION FAILS THE GUARD — ${label}`);
}

// ── THE HARNESS ITSELF ────────────────────────────────────────────────────────
// A probe only means something if its mutation lands on code the app runs. The
// vc55 screen comment quoted the v39 mode test verbatim, the first match moved
// into the comment, and the probe went green without biting. This asserts the
// harness now skips a comment that quotes the anchor.
{
  const harnessSample = [
    'const a = 1;',
    '// the render reads `if (phase === \'playback\') {` — quoted on purpose',
    "if (phase === 'playback') {",
    '  return <Video />;',
    '}',
  ].join('\n');
  const harnessMutated = mutate(harnessSample, "if (phase === 'playback') {", 'if (false) {');
  assert(
    harnessMutated.indexOf("  if (phase === 'playback') {") < 0,
    'HARNESS: the anchor is mutated in the code, not in the comment that quotes it',
  );
  assert(
    harnessMutated.indexOf("// the render reads `if (phase === 'playback') {`") >= 0,
    'HARNESS: the comment quoting the anchor is left untouched',
  );
  assert(
    harnessMutated.indexOf('  return <Video />;') >= 0,
    'HARNESS: the code around the anchor survives the mutation',
  );
}

const screenWithoutAppend = mutate(SCAN_SCREEN, 'appendScanSessionPage(sessionId, photo.uri)', 'readOnlyPage(sessionId)');
probe('the scan holds later pages in state instead of writing them', screenWithoutAppend, SCAN_SCREEN, () =>
  scanSavesEveryPageAsItIsTaken(screenWithoutAppend),
);

const screenWithoutResume = mutate(SCAN_SCREEN, 'getOpenScanSession()', 'noResumeAtAll()');
probe('the scan forgets the session the user left', screenWithoutResume, SCAN_SCREEN, () =>
  scanSavesEveryPageAsItIsTaken(screenWithoutResume),
);

const screenBackToTheOneShot = mutate(SCAN_SCREEN, 'startScanSession(photo.uri, scanSessionTitle(', 'createScannedScore([{ uri: photo.uri }], ');
probe('the scan saves once at the end again', screenBackToTheOneShot, SCAN_SCREEN, () =>
  scanSavesEveryPageAsItIsTaken(screenBackToTheOneShot),
);

const screenNoClose = mutate(SCAN_SCREEN, 'await endScanSession(sessionId);', 'await Promise.resolve();');
probe('the scan is left open in the library for ever', screenNoClose, SCAN_SCREEN, () =>
  scanSavesEveryPageAsItIsTaken(screenNoClose),
);

const storeWithoutOpenMark = mutate(LIBRARY_STORE, 'scanSessionOpen: true,', 'scanSessionOpen: false,');
probe('the open scan is no longer marked', storeWithoutOpenMark, LIBRARY_STORE, () =>
  scanStorePersistsBeforeItNamesThePage(storeWithoutOpenMark),
);

const storeWithoutUndoDelete = mutate(LIBRARY_STORE, 'export async function removeScanSessionPage(', 'async function unusableRemoval(');
probe('the undo stops deleting the file it dropped', storeWithoutUndoDelete, LIBRARY_STORE, () =>
  scanStorePersistsBeforeItNamesThePage(storeWithoutUndoDelete),
);

const sectionWithoutHandOff = mutate(SCAN_SECTION, 'onSearch(query)', 'noHandOff(query)');
probe('the typed title never reaches the search', sectionWithoutHandOff, SCAN_SECTION, () =>
  scanFindOpensTheOneSearch({ scanScreen: SCAN_SCREEN, viewer: SCANNED_VIEWER, section: sectionWithoutHandOff, host: FIND_PIECE }),
);

// THE 11-28 MUTATION: put the recogniser back on the scan path. The guard must go
// red — an import panel that starts reading the photo again is the defect the
// owner ruled out.
const sectionReadingAgain = mutate(
  SCAN_SECTION,
  'export const ScanFindSection',
  'const firstLook = await readCoverText(pageUri);\nexport const ScanFindSection',
);
probe('the panel reads the photo again', sectionReadingAgain, SCAN_SECTION, () =>
  scanFindOpensTheOneSearch({ scanScreen: SCAN_SCREEN, viewer: SCANNED_VIEWER, section: sectionReadingAgain, host: FIND_PIECE }),
);

const viewerWithoutTheDoor = mutate(SCANNED_VIEWER, '<FindPieceScreen initialQuery={findQuery}', '<View');
probe('the saved scan loses its way into the money path', viewerWithoutTheDoor, SCANNED_VIEWER, () =>
  scanFindOpensTheOneSearch({ scanScreen: SCAN_SCREEN, viewer: viewerWithoutTheDoor, section: SCAN_SECTION, host: FIND_PIECE }),
);

// RE-POINTED by v42 fix D: the pre-fix auto-seed is gone, so the mutation is the
// proposal losing the one control that turns it into a search — a read the user
// can never act on is as dead as a silent auto-query.
const hostWithoutTheConfirm = mutate(FIND_PIECE, 'onPress={handleSubmitPrefill}', 'onPress={() => {}}');
probe('the search cannot turn the words a scan handed it into a search', hostWithoutTheConfirm, FIND_PIECE, () =>
  scanFindOpensTheOneSearch({ scanScreen: SCAN_SCREEN, viewer: SCANNED_VIEWER, section: SCAN_SECTION, host: hostWithoutTheConfirm }),
);

const sectionBuildingItsOwnUrl = mutate(
  SCAN_SECTION,
  'export const ScanFindSection',
  'const retailerNote = "https://www.sheetmusicdirect.com/";\nexport const ScanFindSection',
);
probe('the scan section builds its own retailer link', sectionBuildingItsOwnUrl, SCAN_SECTION, () =>
  scanFindOpensTheOneSearch({
    scanScreen: SCAN_SCREEN,
    viewer: SCANNED_VIEWER,
    section: sectionBuildingItsOwnUrl,
    host: FIND_PIECE,
  }),
);

const screenClaimingOmr = mutate(SCAN_SCREEN, 'Capture at least one page first.', 'We use OMR to read this sheet music for you.');
probe('the scan claims the notes were read', screenClaimingOmr, SCAN_SCREEN, () =>
  scanFindCopyClaimsNoNoteReading([screenClaimingOmr]),
);

const videoStillAutoStarts = mutate(VIDEO_SCREEN, 'setCameraReady(true);', 'startBothCaptures();');
probe('the surface films the moment the camera comes up again (the owner\u2019s bug)', videoStillAutoStarts, VIDEO_SCREEN, () =>
  practiceVideoFilmsOnlyAfterAPress(videoStillAutoStarts, VIDEO_REF),
);

const videoWithoutTheStartControl = mutate(VIDEO_SCREEN, 'onPress={handleStart}', 'onPress={() => undefined}');
probe('the record surface has no Start control', videoWithoutTheStartControl, VIDEO_SCREEN, () =>
  practiceVideoFilmsOnlyAfterAPress(videoWithoutTheStartControl, VIDEO_REF),
);

const refBackToAutoCopy = mutate(VIDEO_REF, 'Ready — filming starts when you press Start.', 'Ready — recording starts on its own.');
probe('the arming copy promises an automatic start again', refBackToAutoCopy, VIDEO_REF, () =>
  practiceVideoFilmsOnlyAfterAPress(VIDEO_SCREEN, refBackToAutoCopy),
);

const screenNotStartingInPlayback = mutate(VIDEO_SCREEN, "watchMode ? 'playback' : 'permissions',", "'permissions',");
probe('a History row no longer starts in the playback phase', screenNotStartingInPlayback, VIDEO_SCREEN, () =>
  historyPracticeVideoStartsInPlayback(screenNotStartingInPlayback, HISTORY),
);

const screenRecordingFirst = mutate(
  VIDEO_SCREEN,
  "if (phase === 'playback') {",
  "if (phase === 'playback' && false) {\n    return <View />;\n  }\n  if (false) {",
);
probe('the playback branch stops being the mode test', screenRecordingFirst, VIDEO_SCREEN, () =>
  historyPracticeVideoStartsInPlayback(screenRecordingFirst, HISTORY),
);

const historySiblingAgain = mutate(HISTORY, 'if (watchVideoId) {', 'if (false) {');
probe('the watch surface is appended below the list again (the owner\u2019s bug)', historySiblingAgain, HISTORY, () =>
  historyPracticeVideoStartsInPlayback(VIDEO_SCREEN, historySiblingAgain),
);

const historyInsideTheGesture = mutate(HISTORY, 'requestAnimationFrame(() => setWatchVideoId(item.id))', 'setWatchVideoId(item.id)');
probe('the player is mounted inside the press event again', historyInsideTheGesture, HISTORY, () =>
  historyPracticeVideoStartsInPlayback(VIDEO_SCREEN, historyInsideTheGesture),
);

const packageWithoutTheSuite = mutate(PACKAGE, '/tmp/tier1-test/scripts/v39Fixes.test.js', '/tmp/tier1-test/scripts/never-run.test.js');
probe('the new suite is missing from the gate chain', packageWithoutTheSuite, PACKAGE, () =>
  tier1ListsTheV39Fixes(TSCONFIG, packageWithoutTheSuite),
);

const tsconfigWithoutTheModule = mutate(TSCONFIG, `"${V39_TIER1_MODULES[0]}"`, '"src/services/not-this-file.ts"');
probe('the new module is missing from the compiled set', tsconfigWithoutTheModule, TSCONFIG, () =>
  tier1ListsTheV39Fixes(tsconfigWithoutTheModule, PACKAGE),
);

assertEq(V39_TIER1_SUITES.length, 1, 'this suite names itself once');
assert(V39_TIER1_MODULES.length >= 3, 'the module list names the pure module, the contract and this suite');

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
