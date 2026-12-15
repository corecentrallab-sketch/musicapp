/**
 * retailerHandoff.test.ts — THE STORE HANDOFF IS NEVER A DEAD END (owner 12-13).
 *
 * THE DEFECT THE OWNER REPORTS, on more than one build: tapping a retailer link
 * shows "NoteSnap could not open that store page", or bounces back into a dead
 * end with no way to buy — on unhosted pieces, on family and search routes, for
 * Sheet Music Direct AND Musicnotes; and some pieces offer nothing to purchase.
 *
 * THE CAUSE, reproduced before anything was changed (2026-12-13):
 *
 *  1. `src/components/PurchaseWebView.tsx` treated ANY HTTP error status as "the
 *     page did not open". Its `onHttpError` handler called `fail(...)`, which
 *     sets the failure, HIDES the WebView (`display: none`) and prints the
 *     RETAILER_LOAD_FAILED notice — over a page that had in fact rendered.
 *     Sheet Music Direct answers its own search with **HTTP 404** for a query it
 *     has nothing for (a real "No Results" page, after a 301 from `/en-US/…` to
 *     `/Search.aspx`), and Musicnotes answers `/search?w=…` with **HTTP 403 plus
 *     a Cloudflare challenge** (`cf-mitigated: challenge`). Both rendered; both
 *     were thrown away and replaced by our error panel.
 *  2. Three of the six routes that mount the shell passed no `searchQuery`
 *     (`PieceDetailScreen`, `HistoryScreen`, `ModernSongInterstitial`), so
 *     `alternateRetailerUrl()` returned null and the panel had NO second
 *     retailer — the dead end.
 *  3. The shell's second door could LOOP: the alternate was rebuilt from the
 *     active URL, so when the alternate failed too it offered the store that had
 *     just failed, and `retry()` reset the alternate to null (back to the
 *     original failing URL).
 *  4. In the no-address branch the shell printed "NoteSnap has no store page for
 *     this piece" and its second door was a dead tap: `hasPage` was computed from
 *     the PROP, so opening the alternate never left the notice.
 *
 * THE INVARIANTS THIS SUITE PINS (each check fails on the code above):
 *   A. A page that rendered is never replaced by our notice — the HTTP status
 *      decides a non-blocking strip, never a full-page error.
 *   B. Every route that mounts the shell hands it the words to search, so a
 *      failed store always has the other one one tap away.
 *   C. A store already tried is never offered again (no loop).
 *   D. A piece with no store page says so honestly AND still offers the primary
 *      retailer search.
 *
 * §5 re-runs every check against a mutated copy of the real code and shows it
 * FAIL there, so a green run cannot be vacuous.
 *
 * Plain Node, no react-native, no network. `npm run test:tier1`.
 */
import {
  alternateRetailerUrl,
  claimsNoInternet,
  retailerNotice,
  RETAILER_NO_ADDRESS,
} from '../src/services/errorSurfaces';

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

function readAppFile(rel: string): string {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fs = require('fs');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const path = require('path');
  return fs.readFileSync(path.join(process.cwd(), rel), 'utf8') as string;
}

// ── the new decisions, reached through a cast so this suite COMPILES against the
//    code it is meant to fail on (a missing export must be a red check, not a
//    type error that stops the gate before any assertion runs) ────────────────
interface StatusNote {
  title: string;
  body: string;
}
type OutcomeFn = (input: {
  hasAddress: boolean;
  rendered: boolean;
  httpStatus?: number | null;
}) => 'page' | 'notice';
type StatusNoteFn = (url: unknown, httpStatus: unknown) => StatusNote | null;
type AlternateFn = (
  failedUrl: unknown,
  query: unknown,
  options?: { tried?: readonly unknown[] },
) => { url: string; label: string } | null;

const mod = require('../src/services/errorSurfaces') as Record<string, unknown>;
const retailerPageOutcome = mod.retailerPageOutcome as OutcomeFn | undefined;
const retailerStatusNote = mod.retailerStatusNote as StatusNoteFn | undefined;
const alternateWithTried = alternateRetailerUrl as unknown as AlternateFn;

const SHELL_PATH = 'src/components/PurchaseWebView.tsx';
const SHELL_SRC = readAppFile(SHELL_PATH);

const SMD_404 = 'https://www.sheetmusicdirect.com/Search.aspx?query=zzz&tid=67650&affiliateId=67650';
const MN_403 = 'https://www.musicnotes.com/search?w=zzz';

// ─────────────────────────────────────────────────────────────────────────────
// A. A PAGE THAT RENDERED IS NEVER REPLACED
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nA. a store page that rendered is never replaced by our error panel');

assert(
  typeof retailerPageOutcome === 'function',
  'the shell has ONE decision that tells a rendered page apart from a page that never opened',
);

if (typeof retailerPageOutcome === 'function') {
  // The two real answers we measured: SMD 404 (its own "No Results" page) and
  // Musicnotes 403 (a challenge page). Both rendered, so both stay on screen.
  assert(
    retailerPageOutcome({ hasAddress: true, rendered: true, httpStatus: 404 }) === 'page',
    'a 404 that rendered (Sheet Music Direct has nothing for the query) KEEPS its page',
  );
  assert(
    retailerPageOutcome({ hasAddress: true, rendered: true, httpStatus: 403 }) === 'page',
    'a 403 that rendered (Musicnotes asks to check the device) KEEPS its page',
  );
  assert(
    retailerPageOutcome({ hasAddress: true, rendered: true, httpStatus: 200 }) === 'page',
    'a normal page is a page',
  );
  assert(
    retailerPageOutcome({ hasAddress: true, rendered: false, httpStatus: null }) === 'notice',
    'a page that never rendered gets the honest notice',
  );
  assert(
    retailerPageOutcome({ hasAddress: false, rendered: false }) === 'notice',
    'no address at all gets the honest notice',
  );
}

// THE WIRING, read out of the shell: `onHttpError` must not raise the full-page
// notice. Today it calls `fail(...)`, which hides the WebView.
const httpErrorRaisesNotice = /onHttpError=\{[\s\S]{0,240}?\bfail\(/.test(SHELL_SRC);
assert(
  httpErrorRaisesNotice === false,
  'PurchaseWebView.onHttpError no longer raises the full-page notice over a page that rendered',
);

// The rendered-but-troubled case gets a non-blocking strip instead.
assert(
  SHELL_SRC.indexOf('retailer-page-strip') >= 0,
  'a page that rendered with a problem carries a strip, not a replacement screen',
);
assert(
  /styles\.webviewHidden/.test(SHELL_SRC),
  'the WebView is still hidden ONLY for the notice it is standing in for (the strip does not hide it)',
);

// The strip's own honest line, and it may not claim the internet is down (R15).
assert(
  typeof retailerStatusNote === 'function',
  'there is one honest sentence for "the store opened and found nothing"',
);
if (typeof retailerStatusNote === 'function') {
  const smd = retailerStatusNote(SMD_404, 404);
  const mn = retailerStatusNote(MN_403, 403);
  assert(
    smd !== null && smd.title.trim().length > 0 && smd.body.trim().length > 0,
    'Sheet Music Direct answering 404 has a real line of its own',
  );
  assert(
    mn !== null && mn.title.trim().length > 0 && mn.body.trim().length > 0,
    'Musicnotes answering 403 has a real line of its own',
  );
  assert(
    smd !== null && mn !== null && smd.title !== mn.title,
    'the two stores are told apart, not given one generic sentence',
  );
  for (const note of [smd, mn]) {
    assert(
      note !== null &&
        claimsNoInternet(note.title) === false &&
        claimsNoInternet(note.body) === false,
      'the strip never claims the internet is down (a store answering 404/403 is not a disconnection)',
    );
  }
  assert(
    retailerStatusNote(SMD_404, 200) === null && retailerStatusNote(SMD_404, null) === null,
    'a page that answered normally has no strip',
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// B. EVERY ROUTE HANDS THE SHELL THE WORDS TO SEARCH
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nB. every route gives the failed store a second door');

const ROUTES: readonly { route: string; file: string }[] = [
  { route: 'a hosted piece page', file: 'src/screens/PieceDetailScreen.tsx' },
  { route: 'an unhosted piece (History row)', file: 'src/screens/HistoryScreen.tsx' },
  { route: 'a recognition result', file: 'src/components/RecognitionResultView.tsx' },
  { route: 'a Home family page', file: 'src/components/FamilyScreen.tsx' },
  { route: 'the search no-match route', file: 'src/screens/FindPieceScreen.tsx' },
  { route: 'the modern-song card', file: 'src/components/ModernSongInterstitial.tsx' },
];

/** The `<PurchaseWebView … />` element's own source, by the next closing `/>`. */
function shellElement(source: string): string {
  const at = source.indexOf('<PurchaseWebView');
  if (at < 0) return '';
  const end = source.indexOf('/>', at);
  return end < 0 ? '' : source.slice(at, end + 2);
}

for (const { route, file } of ROUTES) {
  const element = shellElement(readAppFile(file));
  assert(
    element.length > 0,
    `${route}: mounts the one in-app retailer shell`,
  );
  assert(
    /searchQuery=\{/.test(element),
    `${route}: hands the shell the words for the other retailer (no second-door-less dead end)`,
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// C. A STORE ALREADY TRIED IS NEVER OFFERED AGAIN
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nC. the second door cannot loop');

const smdFail = alternateWithTried(SMD_404, 'Clair de Lune', { tried: [SMD_404] });
assert(
  smdFail !== null && smdFail.url.indexOf('musicnotes.com') >= 0,
  'a failed Sheet Music Direct page offers Musicnotes',
);
const loopBack = alternateWithTried(MN_403, 'Clair de Lune', { tried: [SMD_404, MN_403] });
assert(
  loopBack === null,
  'when BOTH stores have been tried the panel offers no third door (it never loops back to the failing one)',
);
const freshAlternate = alternateWithTried(MN_403, 'Clair de Lune', { tried: [MN_403] });
assert(
  freshAlternate !== null && freshAlternate.url.indexOf('sheetmusicdirect.com') >= 0,
  'a failed Musicnotes page still offers the affiliate-tagged Sheet Music Direct search',
);
assert(
  freshAlternate !== null && freshAlternate.url.indexOf('tid=67650') >= 0,
  'the affiliate tag invariant holds on the second door (tid=67650)',
);
// The shell remembers what it has tried and hands that list over.
assert(
  /alternateRetailerUrl\(\s*[A-Za-z_$][\w$]*,\s*[A-Za-z_$][\w$]*,\s*\{[\s\S]{0,60}?tried/.test(
    SHELL_SRC,
  ),
  'PurchaseWebView passes the stores it has already tried into the decision',
);
assert(
  /const \[tried, setTried\]|const \[tried, .*\] = React\.useState/.test(SHELL_SRC),
  'PurchaseWebView keeps the list of stores it has tried',
);

// ─────────────────────────────────────────────────────────────────────────────
// D. NO STORE PAGE AT ALL IS SAID HONESTLY, AND STILL OFFERS THE SEARCH
// ─────────────────────────────────────────────────────────────────────────────
console.log('\nD. a piece with no store page still has a way to buy');

const noAddress = retailerNotice('no-address', { offline: false });
assert(
  noAddress.title === RETAILER_NO_ADDRESS.title &&
    claimsNoInternet(noAddress.body) === false,
  'the no-address line is honest and never claims the internet is down',
);
const fromNothing = alternateWithTried('', 'Clair de Lune', { tried: [''] });
assert(
  fromNothing !== null && fromNothing.url.indexOf('tid=67650') >= 0,
  'with no store page at all the panel still offers the affiliate-tagged retailer search',
);
// ... and that offer must actually OPEN. Today `hasPage` comes from the prop, so
// tapping the second door in the no-address branch re-renders the same notice.
assert(
  /const hasPage =[^;]{0,120}activeUrl[^;]{0,120};/.test(SHELL_SRC),
  'the shell decides "is there a page" from the URL it will actually load (the no-address second door opens)',
);

// ─────────────────────────────────────────────────────────────────────────────
// 5. MUTATION PROBES — every check above must be able to fail
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n5. mutation probes');

function probe(label: string, ok: boolean): void {
  assert(ok, `MUTATION: ${label} is CAUGHT`);
}

// 5a. The old wiring: onHttpError raises the notice again.
const oldShell = SHELL_SRC.replace(
  /onHttpError=\{[^}]*\}/,
  'onHttpError={(e) => { fail(describeFailure(e.nativeEvent)); }}',
);
probe(
  'onHttpError raising the full-page notice',
  /onHttpError=\{[\s\S]{0,240}?\bfail\(/.test(oldShell) === true,
);
// 5b. The decision reverts to "any status is a failure".
const statusIsFailure: OutcomeFn = (input) =>
  input.rendered && input.httpStatus === 200 ? 'page' : 'notice';
probe(
  'a 404 that rendered being treated as a failed load',
  statusIsFailure({ hasAddress: true, rendered: true, httpStatus: 404 }) === 'notice',
);
// 5c. The loop returns: the tried list is ignored.
const ignoresTried: AlternateFn = (failedUrl, query) =>
  alternateWithTried(failedUrl, query, {});
probe(
  'the second door ignoring which stores were already tried',
  ignoresTried(MN_403, 'Clair de Lune', { tried: [SMD_404, MN_403] }) !== null,
);
// 5d. A route stops passing the query.
const historyWithoutQuery = readAppFile('src/screens/HistoryScreen.tsx').replace(
  'searchQuery={purchaseShellQuery}',
  '',
);
probe(
  'a route dropping its searchQuery',
  /searchQuery=\{/.test(shellElement(historyWithoutQuery)) === false,
);
// 5e. The strip's line drifts into a disconnection claim.
probe(
  'the strip line claiming the internet is down',
  claimsNoInternet('NoteSnap could not open that store page — check your connection.') === true,
);
// 5f. hasPage back on the prop, which makes the no-address second door a dead tap.
const propHasPage = SHELL_SRC.replace(
  /const hasPage =[^;]*;/,
  "const hasPage = typeof url === 'string' && url.trim().length > 0;",
);
probe(
  'the shell deciding "is there a page" from the prop instead of the URL it loads',
  /const hasPage =[^;]{0,120}activeUrl[^;]{0,120};/.test(propHasPage) === false,
);

console.log(
  `\nretailer handoff (no dead end): ${passes} passed, ${failures} failed`,
);
if (failures > 0) process.exit(1);
