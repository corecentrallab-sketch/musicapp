/**
 * r28ReviewPlayControl.test.ts — THE TAKE HAS A PLAY/PAUSE THE MOMENT YOU PRESS STOP
 * (R28, owner-reported on device: "no play control on the take screen").
 *
 * WHAT THIS SUITE PROVES. The review page (`phase === 'review'`) renders the take
 * the user has just filmed. Its comment claimed "the same three controls as the
 * watch page", but only two were ever built: the full-screen button and the scrub
 * bar. The player mounts paused with `useNativeControls={false}`, so the take could
 * be scrubbed and opened full screen and could never simply be PLAYED.
 *
 * The three guards the repo already had all missed this, by construction:
 *   • `v40FixContract.ts:300` only needs a play binding to exist SOMEWHERE in the
 *     file (it lives on the watch page);
 *   • `v40FixBatch.test.ts:689` names the watch surface explicitly;
 *   • `vc53MediaControls.test.ts` guard 7 pins only the full-screen label.
 * So this suite asks the question none of them ask: is there a play control bound
 * to the REVIEW player, on the review surface, reading the REVIEW player's state?
 *
 * The owner's three constraints, each one a clause below:
 *   1. never `videoRef` (that player is unmounted on this page — a copied watch
 *      button renders and does nothing);
 *   2. no re-seek on play (the trim position set on load stands; the control only
 *      toggles/starts playback);
 *   3. the label mirrors the PLAYER's own `isPlaying`, never our hope.
 *
 * Every guard is proven to BITE: a mutation of the real bytes in memory must turn
 * it false, or the probe itself fails.
 *
 * Plain Node. Run with: npm run test:tier1
 */

declare const process: { cwd(): string; exit(code: number): never };
declare const require: (name: string) => any;
declare const console: { log(...args: unknown[]): void; error(...args: unknown[]): void };

// This file is its own module: the gate compiles every suite into ONE program, so
// a suite without an import or export shares the global scope with every other
// importless suite and its declarations collide.
export {};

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
  const same = JSON.stringify(actual) === JSON.stringify(expected);
  assert(same, `${msg} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`);
}

// ─── REPO FILE ACCESS (the guards read the REAL files, as text) ──────────────

function repoRoot(): string {
  const fs = require('fs');
  const path = require('path');
  let dir = process.cwd();
  for (let i = 0; i < 6; i += 1) {
    if (fs.existsSync(path.join(dir, 'app.json'))) return dir;
    dir = path.dirname(dir);
  }
  return process.cwd();
}

function readRepoFile(rel: string): string {
  const fs = require('fs');
  const path = require('path');
  return fs.readFileSync(path.join(repoRoot(), rel), 'utf8');
}

/** Comments explain the rules in prose; a scan of the CODE must not read them. */
function maskComments(source: string): string {
  const noBlock = source.replace(/\/\*[\s\S]*?\*\//g, ' ');
  return noBlock
    .split('\n')
    .map((line) => {
      const at = line.indexOf('//');
      return at < 0 ? line : line.slice(0, at);
    })
    .join('\n');
}

const SCREEN_PATH = 'src/screens/PracticeVideoScreen.tsx';
const SUITE_PATH = '/tmp/tier1-test/scripts/r28ReviewPlayControl.test.js';

// ─────────────────────────────────────────────────────────────────────────────
// THE GUARD
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GUARD — THE REVIEW PAGE'S OWN PLAY/PAUSE.
 *
 * Read the review surface from the review player's own ref, and demand, in order:
 *
 *   1. THE CONTROL IS IN THE REVIEW TRANSPORT ROW — the row that already holds the
 *      full-screen button, so it is on the page the user lands on after Stop, not
 *      on the watch page. It is wired to the review page's action, it says Play or
 *      Pause in the shared words, and its label reads the review state.
 *   2. THE ACTION TARGETS THE REVIEW PLAYER — `reviewVideoRef`, never the watch
 *      page's `videoRef` (owner constraint 1), and it really plays and really
 *      pauses.
 *   3. IT NEVER RE-SEEKS — no `setPositionAsync` in the action at all (owner
 *      constraint 2: `handleVideoLoad` owns where playback starts).
 *   4. THE BUTTON MIRRORS THE PLAYER — the review player's own status handler
 *      feeds `setReviewVideoPlaying` from `isPlaying` (owner constraint 3), which
 *      is the line the review handler never had.
 */
function reviewTakeHasItsOwnPlayControl(screenSource: string): boolean {
  const src = maskComments(screenSource);
  if (src.length < 40000) return false;

  // ── the review player, found by the ref it is bound to ──
  const playerAt = src.indexOf('ref={reviewVideoRef}');
  if (playerAt < 0) return false;

  // 1. THE CONTROL, in the review player's own transport row.
  const rowAt = src.indexOf('<View style={styles.syncRow}>', playerAt);
  if (rowAt < 0) return false;
  const rowEnd = src.indexOf('</View>', rowAt);
  if (rowEnd < 0) return false;
  const row = src.slice(rowAt, rowEnd);
  if (row.indexOf('onPress={() => void toggleReviewVideo()}') < 0) return false;
  // …it reads Play when stopped and Pause when playing, in the shared words…
  if (row.indexOf('VIDEO_PLAY_CTA') < 0 || row.indexOf('VIDEO_PAUSE_CTA') < 0) return false;
  // …and the full-screen control is still beside it (this page keeps every control).
  if (row.indexOf('{FULL_SCREEN_VIDEO_CTA}') < 0) return false;
  // 4a. the label follows the review player's state, not the watch page's.
  if (row.indexOf('reviewVideoPlaying') < 0) return false;

  // 2. THE ACTION, read from its own body (up to its dependency list).
  const toggleAt = src.indexOf('const toggleReviewVideo = useCallback(');
  if (toggleAt < 0) return false;
  const depsAt = src.indexOf('}, [', toggleAt);
  if (depsAt < 0) return false;
  const body = src.slice(toggleAt, depsAt);
  if (body.length < 120) return false;
  // it drives the review player…
  if (body.indexOf('reviewVideoRef.current') < 0) return false;
  // …and never the watch page's ref (owner constraint 1).
  if (body.split('reviewVideoRef').join('').indexOf('videoRef') >= 0) return false;
  // …it really plays and really pauses…
  if (body.indexOf('playAsync') < 0) return false;
  if (body.indexOf('pauseAsync') < 0) return false;
  // 3. …and it never moves the playhead (owner constraint 2).
  if (body.indexOf('setPositionAsync') >= 0) return false;

  // 4b. THE STATE COMES FROM THE PLAYER: the review player's status handler.
  const handlerAt = src.indexOf('onPlaybackStatusUpdate', playerAt);
  if (handlerAt < 0) return false;
  const handler = src.slice(handlerAt, handlerAt + 2000);
  if (handler.indexOf('isPlaying') < 0) return false;
  if (handler.indexOf('setReviewVideoPlaying(playing)') < 0) return false;

  return true;
}

/** The suite is in the tier1 gate: compiled by it, and run by it. */
function theReviewPlayControlIsGated(tsconfig: string, pkg: string): boolean {
  if (tsconfig.indexOf('"scripts/r28ReviewPlayControl.test.ts"') < 0) return false;
  return pkg.indexOf(SUITE_PATH) >= 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. THE LIVE GUARD, ON THE REAL FILE
// ─────────────────────────────────────────────────────────────────────────────

function testTheLiveGuard(): void {
  console.log('\n— THE TAKE SCREEN, on the real file —');
  const screen = readRepoFile(SCREEN_PATH);
  const pkg = readRepoFile('package.json');
  const tsconfig = readRepoFile('tsconfig.tier1.json');
  assert(screen.length > 40000, 'the practice-video screen is the real file');
  assert(reviewTakeHasItsOwnPlayControl(screen),
    'GUARD 1: the review page has its own play/pause, bound to its own player');
  assert(theReviewPlayControlIsGated(tsconfig, pkg),
    'GUARD 2: this suite is in the tier1 gate');
  // NOT VACUOUS: an empty or truncated source passes nothing.
  assertEq(reviewTakeHasItsOwnPlayControl(''), false, 'an empty screen has no play control');
  assertEq(reviewTakeHasItsOwnPlayControl(screen.slice(0, 20000)), false,
    'a truncated screen has no play control');
  assertEq(theReviewPlayControlIsGated('', ''), false, 'empty lists do not gate this suite');
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. MUTATION PROBES — every clause must bite on the defect it names
// ─────────────────────────────────────────────────────────────────────────────

function probe(name: string, mutated: string, original: string, guard: () => boolean): void {
  assert(mutated !== original, `${name}: the mutation really changed the source`);
  assertEq(guard(), false, `MUTATION FAILS THE GUARD — ${name}`);
}

/**
 * The watch page carries the same `playAsync`/`pauseAsync` calls as the review
 * action, so a mutation must hit the LAST one — the review page is the last
 * surface in the file. (A first-match replace would silently mutate the watch
 * page and prove nothing.)
 */
function replaceLast(source: string, find: string, replacement: string): string {
  const at = source.lastIndexOf(find);
  if (at < 0) return source;
  return source.slice(0, at) + replacement + source.slice(at + find.length);
}

function testMutations(): void {
  console.log('\n— MUTATION PROBES: each guard must fail on its own defect —');
  const screen = readRepoFile(SCREEN_PATH);
  const pkg = readRepoFile('package.json');
  const tsconfig = readRepoFile('tsconfig.tier1.json');

  // CLAUSE 1 — the control is gone from the review row, or wired to the wrong action.
  const controlGone = screen.replace('onPress={() => void toggleReviewVideo()}', 'onPress={openFullScreen}');
  probe('clause 1: the review row no longer carries a play control',
    controlGone, screen, () => reviewTakeHasItsOwnPlayControl(controlGone));
  const wiredToTheWatchPage = screen.replace(
    'onPress={() => void toggleReviewVideo()}',
    'onPress={() => void toggleVideo()}',
  );
  probe('clause 1: the row is wired to the watch page action',
    wiredToTheWatchPage, screen, () => reviewTakeHasItsOwnPlayControl(wiredToTheWatchPage));

  // CLAUSE 2 — the action drives the watch page's ref (the copied-button defect).
  const watchRef = screen.replace(
    'const player = reviewVideoRef.current;',
    'const player = videoRef.current;',
  );
  probe('clause 2: the action targets the unmounted watch player',
    watchRef, screen, () => reviewTakeHasItsOwnPlayControl(watchRef));

  // CLAUSE 2 — the action no longer really plays, or no longer really pauses.
  const neverPlays = replaceLast(screen, '() => player.playAsync()', '() => Promise.resolve()');
  probe('clause 2: the action never starts playback',
    neverPlays, screen, () => reviewTakeHasItsOwnPlayControl(neverPlays));
  const neverPauses = replaceLast(screen, 'await player.pauseAsync();', 'await Promise.resolve();');
  probe('clause 2: the action never stops playback',
    neverPauses, screen, () => reviewTakeHasItsOwnPlayControl(neverPauses));

  // CLAUSE 3 — the action re-seeks on play (the owner's second constraint).
  const reseeks = screen.replace(
    'const player = reviewVideoRef.current;',
    'const player = reviewVideoRef.current;\n    await player?.setPositionAsync(0);',
  );
  probe('clause 3: the action re-seeks on play',
    reseeks, screen, () => reviewTakeHasItsOwnPlayControl(reseeks));

  // CLAUSE 4 — the label reads our hope instead of the player's own status.
  const hopefulLabel = screen.split('reviewVideoPlaying ?').join('videoPlaying ?');
  probe('clause 4: the label reads the watch page state',
    hopefulLabel, screen, () => reviewTakeHasItsOwnPlayControl(hopefulLabel));
  const handlerStopsMirroring = screen.replace(
    'setReviewVideoPlaying(playing);',
    'setReviewVideoPlaying(false);',
  );
  probe('clause 4: the review status handler stops reporting isPlaying',
    handlerStopsMirroring, screen, () => reviewTakeHasItsOwnPlayControl(handlerStopsMirroring));

  // GUARD 2 — the gate itself.
  const ungated = pkg.split(SUITE_PATH).join('');
  probe('guard 2: this suite dropped from test:tier1',
    ungated, pkg, () => theReviewPlayControlIsGated(tsconfig, ungated));
  const suiteUngated = tsconfig.split('"scripts/r28ReviewPlayControl.test.ts"').join('"scripts/other.test.ts"');
  probe('guard 2: this suite dropped from tsconfig.tier1.json',
    suiteUngated, tsconfig, () => theReviewPlayControlIsGated(suiteUngated, pkg));
}

// ─────────────────────────────────────────────────────────────────────────────
// RUN
// ─────────────────────────────────────────────────────────────────────────────

console.log('R28 — the take screen has a play/pause of its own');
testTheLiveGuard();
testMutations();

console.log(`\n${passes} passed, ${failures} failed`);
if (failures > 0) process.exit(1);
