/**
 * vc78StoreHandoff.test.ts — vc78 P0 (money-path store handoff & affiliate
 * attribution) + the vc77 share/P1 fixes riding in the same PR.
 *
 * WHAT THIS SUITE PROVES:
 *   1. URL construction for Sheet Music Direct, Musicnotes and Virtual Sheet
 *      Music — punctuation in titles ("Merry Christmas, Mr. Lawrence"), the
 *      SMD `tid=67650&affiliateId=67650` invariant, the Musicnotes `w=` search
 *      query surviving with NO SMD parameter leaking onto it, VSM `af=notesnap`;
 *   2. the production logcat line is VALUE-FREE (host + parameter KEYS only);
 *      the QA readout prints the values and is `__DEV__`-only in the component;
 *   3. PurchaseWebView wires the log line, the modal-ready gate and the one
 *      silent retry before the notice;
 *   4. scorePdfDevice.shareHostedScorePdf finalizes temp-then-rename before the
 *      proof and the share;
 *   5. one hosted-edition derivation for the piece page and the reader;
 *   6. a Library row routes to the practice-video surface when a video exists;
 *   7. the take PDF yields to the UI before buildTakeNotationPdf and the sheet
 *      shows "Preparing PDF…";
 *   8. EVERY source predicate FAILS on a mutated copy of the real source — the
 *      guard bites.
 *
 * Plain Node, no react-native, no network. Run with: npm run test:tier1
 */
declare const require: (name: string) => any;
declare const process: { cwd(): string; exit(code: number): void };
declare const console: { log(...args: unknown[]): void; error(...args: unknown[]): void };

const fs = require('fs');
const path = require('path');

import {
  STORE_ATTRIBUTION_READOUT_TESTID,
  STORE_HANDOFF_LOG_TAG,
  STORE_SMD_AFFILIATE_ID,
  STORE_URL_BAR_TESTID,
  STORE_VSM_AFFILIATE_CODE,
  isHttpsStoreUrl,
  storeAttributionReadout,
  storeHandoffFacts,
  storeHost,
  storeLaunchLogLine,
  storeParamKeys,
  storeParamValue,
  storeProviderFor,
  storeQueryParams,
  storeUrlBarText,
  storeUrlKeepsAttribution,
} from '../src/services/storeHandoff';
import {
  musicnotesSearchUrl,
  sheetMusicDirectSearchUrl,
  vsmSearchUrl,
} from '../src/services/searchExternal';
import { hostedEditionRefFor } from '../src/services/scoreEdition';
import {
  HOSTED_SCORE_PATH,
  LIBRARY_SCREEN_PATH,
  PIECE_PAGE_SCREEN_PATH,
  PURCHASE_WEBVIEW_PATH,
  SCORE_EDITION_PATH,
  SCORE_PDF_DEVICE_PATH,
  TAKE_SEND_DEVICE_PATH,
  TAKE_SEND_SHEET_PATH,
  VIDEO_SEND_SHEET_PATH,
  VIDEO_SEND_TO_PATH,
  hostedScoreFinalizedBeforeShare,
  libraryRowRoutesToPracticeVideo,
  oneEditionDerivationForPiecePageAndReader,
  purchaseWebViewLogsStoreLaunch,
  purchaseWebViewModalReadyGate,
  purchaseWebViewReadoutIsDevOnly,
  purchaseWebViewSilentRetryBeforeNotice,
  purchaseWebViewUrlBarAlwaysVisible,
  purchaseWebViewWiresStoreHandoff,
  takePdfYieldsBeforeBuild,
  takeSheetShowsPreparingPdfLabel,
} from '../src/services/vc78StoreHandoffContract';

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

function read(rel: string): string {
  try {
    return fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
  } catch (err) {
    console.error(`  ✗ FAILED: cannot read ${rel} (${String(err)})`);
    failures++;
    return '';
  }
}

function mutate(source: string, from: string | RegExp, to: string): string {
  return source.replace(from as any, to as any);
}

const purchase = read(PURCHASE_WEBVIEW_PATH);
const device = read(SCORE_PDF_DEVICE_PATH);
const piecePage = read(PIECE_PAGE_SCREEN_PATH);
const hostedScore = read(HOSTED_SCORE_PATH);
const scoreEdition = read(SCORE_EDITION_PATH);
const library = read(LIBRARY_SCREEN_PATH);
const takeDevice = read(TAKE_SEND_DEVICE_PATH);
const takeSheet = read(TAKE_SEND_SHEET_PATH);
const videoSheet = read(VIDEO_SEND_SHEET_PATH);
const videoSendTo = read(VIDEO_SEND_TO_PATH);

const TRICKY_TITLE = 'Merry Christmas, Mr. Lawrence';

// ─── 1. THE URLS (pure) ───────────────────────────────────────────────

console.log('\n=== 1. store URLs keep their attribution (piano + guitar paths) ===');

const smd = sheetMusicDirectSearchUrl(TRICKY_TITLE) ?? '';
assert(smd.length > 0, 'the SMD builder returns a URL for a title with a comma and a full stop');
assert(
  storeUrlKeepsAttribution(smd),
  'SMD URL keeps tid=67650 AND affiliateId=67650 with punctuation in the query',
);
assert(
  storeParamValue(smd, 'tid') === STORE_SMD_AFFILIATE_ID &&
    storeParamValue(smd, 'affiliateId') === STORE_SMD_AFFILIATE_ID,
  'the SMD affiliate id decoded from the URL is 67650 on both parameters',
);
assert(
  storeParamValue(smd, 'query') === TRICKY_TITLE,
  'the SMD query decodes back to the exact title (comma + full stop survived encoding)',
);
assert(
  storeProviderFor(smd) === 'sheetmusicdirect' && storeHost(smd) === 'sheetmusicdirect.com',
  'the SMD URL resolves to the sheetmusicdirect provider and host',
);
// A second title shape: accented characters and an apostrophe (guitar + piano).
const accented = sheetMusicDirectSearchUrl("L'Étude d'Automne — Op. 12") ?? '';
assert(
  storeUrlKeepsAttribution(accented) &&
    storeParamValue(accented, 'query') === "L'Étude d'Automne — Op. 12",
  'an accented, apostrophe title round-trips through SMD with attribution intact',
);
// A canonical SMD page (no search route) is NOT a valid money-path URL.
assert(
  !storeUrlKeepsAttribution('https://www.sheetmusicdirect.com/en-US/genre/Classical'),
  'an SMD /genre/ page without tid/affiliateId fails the attribution invariant',
);
assert(
  !storeUrlKeepsAttribution(
    'https://www.sheetmusicdirect.com/en-US/Search.aspx?query=x&tid=67650',
  ),
  'an SMD URL missing affiliateId fails the attribution invariant',
);

const musicnotes = musicnotesSearchUrl(TRICKY_TITLE) ?? '';
assert(musicnotes.length > 0, 'the Musicnotes builder returns a URL for the tricky title');
assert(
  storeParamValue(musicnotes, 'w') === TRICKY_TITLE,
  'Musicnotes keeps its own w= search query through encoding (no affiliate id exists)',
);
assert(
  storeUrlKeepsAttribution(musicnotes),
  'Musicnotes attribution = a non-empty w= query and NO SMD parameter',
);
assert(
  !storeQueryParams(musicnotes).some(
    (p) => p.key === 'tid' || p.key === 'affiliateId' || p.key === 'af',
  ),
  'no Sheet Music Direct or VSM parameter leaks onto a Musicnotes URL',
);
assert(
  !storeUrlKeepsAttribution(`${musicnotes}&tid=67650&affiliateId=67650`),
  'a Musicnotes URL carrying an SMD parameter FAILS the invariant (leak guard)',
);
assert(
  !storeUrlKeepsAttribution('https://www.musicnotes.com/search'),
  'a Musicnotes URL with no w= query FAILS the invariant',
);

const vsm = vsmSearchUrl(TRICKY_TITLE) ?? '';
assert(
  storeUrlKeepsAttribution(vsm) && storeParamValue(vsm, 'af') === STORE_VSM_AFFILIATE_CODE,
  'Virtual Sheet Music keeps af=notesnap on the search route',
);
assert(
  storeProviderFor(vsm) === 'virtualsheetmusic',
  'the VSM URL resolves to the virtualsheetmusic provider',
);

// Encoding / decoding facts (what the app parses back out of a URL).
assert(isHttpsStoreUrl(smd) && isHttpsStoreUrl(musicnotes), 'both store URLs are valid https URLs');
assert(!isHttpsStoreUrl('http://www.sheetmusicdirect.com/x'), 'a plain http URL is not a store page');
assert(!isHttpsStoreUrl(''), 'an empty string is not a store page');
assert(
  storeParamKeys(smd).join(',') === 'affiliateId,query,tid',
  'the SMD parameter KEYS are affiliateId, query, tid (sorted, de-duplicated)',
);
assert(
  storeParamValue('https://x.test/?a=1&a=2', 'a') === '1',
  'duplicate parameters read the first value deterministically',
);
assert(
  storeHandoffFacts(musicnotes).attribution === 'musicnotes-search',
  'the facts read Musicnotes as musicnotes-search',
);
assert(
  storeHandoffFacts(smd).attribution === 'smd-tagged',
  'the facts read SMD as smd-tagged',
);
assert(
  storeHandoffFacts('https://example.com/x').attribution === 'none',
  'an unknown host carries no attribution (none)',
);

// ─── 2. THE LOG LINE IS VALUE-FREE; THE READOUT HAS THE VALUES ────────

console.log('\n=== 2. production log line is value-free; QA readout prints values ===');

const smdLine = storeLaunchLogLine(smd);
assert(smdLine.indexOf(STORE_HANDOFF_LOG_TAG) === 0, 'the log line starts with the stable logcat tag');
assert(
  smdLine.indexOf('provider=sheetmusicdirect') >= 0 &&
    smdLine.indexOf('host=sheetmusicdirect.com') >= 0,
  'the log line names the provider and the host',
);
assert(
  smdLine.indexOf('params=affiliateId,query,tid') >= 0,
  'the log line carries the parameter KEYS only',
);
assert(
  smdLine.indexOf(STORE_SMD_AFFILIATE_ID) < 0 && smdLine.indexOf('Merry') < 0,
  'the log line contains NO parameter value (no 67650, no search text)',
);
assert(
  smdLine.indexOf('?') < 0 && smdLine.indexOf('query=') < 0,
  'the log line carries no query string and no query VALUE',
);
const mnLine = storeLaunchLogLine(musicnotes);
assert(
  mnLine.indexOf('Merry') < 0 && mnLine.indexOf('musicnotes.com') >= 0,
  'the Musicnotes log line carries the host but never the search words',
);
const vsmLine = storeLaunchLogLine(vsm);
assert(
  vsmLine.indexOf('notesnap') < 0 && vsmLine.indexOf('af') >= 0,
  'the VSM log line names the af key but never the affiliate value',
);
assert(
  smdLine.indexOf('attribution=smd-tagged') >= 0,
  'the log line states the attribution verdict',
);

const readout = storeAttributionReadout(smd);
assert(
  readout.indexOf(STORE_SMD_AFFILIATE_ID) >= 0 &&
    readout.indexOf('Merry Christmas, Mr. Lawrence') >= 0,
  'the QA readout DOES print the parameter values (dev-only diagnostic)',
);
assert(
  readout.indexOf('invariant OK') >= 0,
  'the QA readout states whether the money-path invariant holds',
);
assert(
  STORE_ATTRIBUTION_READOUT_TESTID.length > 0,
  'the QA readout has a stable testID for the device checklist',
);

// ─── 2b. THE PRODUCTION URL BAR TEXT (host + path + query) ─────────────

console.log('\n=== 2b. the production URL bar text: host + path + query ===');

const smdBar = storeUrlBarText(smd);
assert(
  smdBar.indexOf('tid=67650&affiliateId=67650') >= 0,
  'the SMD URL bar shows tid=67650&affiliateId=67650',
);
assert(
  smdBar.indexOf('sheetmusicdirect.com/') === 0 || smdBar.indexOf('sheetmusicdirect.com/') > 0,
  'the SMD URL bar shows the host and path',
);
assert(smdBar.indexOf('https://') < 0, 'the URL bar drops the scheme (host + path + query only)');
assert(
  smdBar.indexOf('query=') >= 0 && smdBar.indexOf('query=') < smdBar.indexOf('tid=67650'),
  'the SMD URL bar shows the path + full query in URL order',
);
assert(
  storeUrlBarText('https://www.sheetmusicdirect.com/en-US/Search.aspx?a=1#frag') ===
    'www.sheetmusicdirect.com/en-US/Search.aspx?a=1',
  'the URL bar drops the #fragment and keeps host + path + query',
);
assert(
  storeUrlBarText('https://www.musicnotes.com') === 'www.musicnotes.com/',
  'a bare host gets a / path',
);

const mnBar = storeUrlBarText(musicnotes);
assert(mnBar.indexOf('w=') >= 0, 'the Musicnotes URL bar keeps its own w= search query');
assert(
  mnBar.indexOf('tid') < 0 && mnBar.indexOf('affiliateId') < 0 && mnBar.indexOf('af=') < 0,
  'the Musicnotes URL bar carries NO SMD (tid/affiliateId) or VSM (af=) parameter — nothing leaks',
);
assert(
  storeParamValue(musicnotes, 'w') === TRICKY_TITLE &&
    mnBar.indexOf('musicnotes.com/') >= 0,
  'the Musicnotes URL bar shows the host + path + w= query',
);

// ─── 3. PURCHASEWEBVIEW WIRING (positive + mutation probes) ────────────

console.log('\n=== 3. PurchaseWebView: log line, __DEV__ readout, modal gate, silent retry ===');

assert(purchaseWebViewWiresStoreHandoff(purchase), 'the shell imports and uses the store-handoff facts');
assert(purchaseWebViewLogsStoreLaunch(purchase), 'the shell logs one value-free line per store launch');
assert(purchaseWebViewReadoutIsDevOnly(purchase), 'the QA readout is gated on __DEV__ at its render site');
assert(purchaseWebViewModalReadyGate(purchase), 'the WebView mounts only after the Modal is ready');
assert(
  purchaseWebViewSilentRetryBeforeNotice(purchase),
  'a failed load is silently retried once before the notice speaks',
);
assert(
  purchaseWebViewUrlBarAlwaysVisible(purchase),
  'the production URL bar (host + path + query) is rendered in every build and follows navigation',
);
assert(
  STORE_URL_BAR_TESTID === 'store-url-bar',
  'the URL bar has a stable testID for the device checklist',
);

// Mutation probes — reintroduce each defect, the guard must fail.
const noLog = mutate(purchase, 'console.log(storeLaunchLogLine(activeUrl));', 'console.log("opened");');
assert(noLog !== purchase && !purchaseWebViewLogsStoreLaunch(noLog), 'mutation: dropping the log line fails the guard');

const ungatedReadout = mutate(purchase, 'const devReadout = __DEV__ ? (', 'const devReadout = true ? (');
assert(
  ungatedReadout !== purchase && !purchaseWebViewReadoutIsDevOnly(ungatedReadout),
  'mutation: removing the __DEV__ gate fails the readout guard',
);

const noModalGate = mutate(purchase, '{modalReady ? (', '{true ? (');
assert(
  noModalGate !== purchase && !purchaseWebViewModalReadyGate(noModalGate),
  'mutation: removing the modal-ready gate fails the guard',
);

const noSilentRetry = mutate(
  purchase,
  'if (hasPage && !silentRetryUsed.current) {',
  'if (false) {',
);
assert(
  noSilentRetry !== purchase && !purchaseWebViewSilentRetryBeforeNotice(noSilentRetry),
  'mutation: removing the silent retry fails the guard',
);

// The URL bar must be production-visible and must follow navigation.
const devOnlyBar = mutate(purchase, '{urlBar}', '{__DEV__ ? urlBar : null}');
assert(
  devOnlyBar !== purchase && !purchaseWebViewUrlBarAlwaysVisible(devOnlyBar),
  'mutation: gating the URL bar on __DEV__ fails the guard',
);
const noNavUpdate = mutate(purchase, 'setPageUrl(nav.url);', 'setPageUrl(pageUrl);');
assert(
  noNavUpdate !== purchase && !purchaseWebViewUrlBarAlwaysVisible(noNavUpdate),
  'mutation: freezing the URL bar at the initial URL fails the guard',
);
const staticBar = mutate(purchase, 'const urlBarText = storeUrlBarText(pageUrl);', 'const urlBarText = storeUrlBarText(activeUrl);');
assert(
  staticBar !== purchase && !purchaseWebViewUrlBarAlwaysVisible(staticBar),
  'mutation: formatting the route URL instead of the live page URL fails the guard',
);
const noBar = mutate(purchase, 'testID={STORE_URL_BAR_TESTID}', '');
assert(
  noBar !== purchase && !purchaseWebViewUrlBarAlwaysVisible(noBar),
  'mutation: dropping the URL bar element fails the guard',
);

// ─── 4. ATOMIC FINALIZE IN scorePdfDevice ─────────────────────────────

console.log('\n=== 4. hosted score PDF is finalized temp-then-rename before share ===');

assert(
  hostedScoreFinalizedBeforeShare(device),
  'download → temp .part → moveAsync to final → proof → shareFile(final)',
);
const directDownload = mutate(
  device,
  'FileSystem.downloadAsync(url, tempUri)',
  'FileSystem.downloadAsync(url, uri)',
);
assert(
  directDownload !== device && !hostedScoreFinalizedBeforeShare(directDownload),
  'mutation: downloading straight to the final name fails the guard',
);
const noMove = mutate(
  device,
  'await FileSystem.moveAsync({ from: tempUri, to: uri });',
  '',
);
assert(
  noMove !== device && !hostedScoreFinalizedBeforeShare(noMove),
  'mutation: dropping the rename fails the guard',
);

// ─── 5. ONE EDITION DERIVATION ────────────────────────────────────────

console.log('\n=== 5. one hosted-edition derivation for piece page and reader ===');

assert(
  oneEditionDerivationForPiecePageAndReader(piecePage, hostedScore, scoreEdition),
  'the piece page and the reader both derive the hosted edition through hostedEditionRefFor',
);
const pageLocal = mutate(piecePage, 'const hostedEdition = hostedEditionRefFor({', 'const hostedEdition = localEdition({');
assert(
  pageLocal !== piecePage && !oneEditionDerivationForPiecePageAndReader(pageLocal, hostedScore, scoreEdition),
  'mutation: a local piece-page derivation fails the guard',
);
const readerLocal = mutate(hostedScore, /hostedEditionRefFor\(/g, 'localEditionRef(');
assert(
  readerLocal !== hostedScore && !oneEditionDerivationForPiecePageAndReader(piecePage, readerLocal, scoreEdition),
  'mutation: a local reader derivation fails the guard',
);

// The derivation itself is deterministic and keyed by the tuple.
const refA = hostedEditionRefFor({
  pieceId: 'fur-elise',
  url: 'https://notesnap.app/api/sheets/fur-elise.pdf',
  pageCount: 4,
  isComplete: true,
  verifiedAt: '2026-12-22',
});
const refB = hostedEditionRefFor({
  pieceId: 'fur-elise',
  url: 'https://notesnap.app/api/sheets/fur-elise.pdf',
  pageCount: 4,
  isComplete: true,
  verifiedAt: '2026-12-22',
});
const refChanged = hostedEditionRefFor({
  pieceId: 'fur-elise',
  url: 'https://notesnap.app/api/sheets/fur-elise.pdf',
  pageCount: 1,
  isComplete: true,
  verifiedAt: '2026-12-22',
});
assert(
  refA.pieceId === 'fur-elise' && refA.editionKind === 'hosted',
  'hostedEditionRefFor returns the hosted tuple with the piece id',
);
assert(JSON.stringify(refA) === JSON.stringify(refB), 'the same facts derive the same edition tuple');
assert(refA.scoreRevision !== refChanged.scoreRevision, 'a different page count derives a different revision');

// ─── 6. LIBRARY ROW → PRACTICE VIDEO ──────────────────────────────────

console.log('\n=== 6. Library row routes to the practice-video surface when a video exists ===');

assert(
  libraryRowRoutesToPracticeVideo(library),
  'a Library copy of a take with a usable practice video opens PracticeVideoScreen',
);
const noVideoRoute = mutate(library, 'setWatchVideoRowId(row.id);', '');
assert(
  noVideoRoute !== library && !libraryRowRoutesToPracticeVideo(noVideoRoute),
  'mutation: dropping the video route fails the guard',
);
const noVideoGuard = mutate(library, 'if (watchVideoRowId) {', 'if (false) {');
assert(
  noVideoGuard !== library && !libraryRowRoutesToPracticeVideo(noVideoGuard),
  'mutation: dropping the PracticeVideoScreen render fails the guard',
);

// ─── 7. "PREPARING PDF…" PAINTS BEFORE THE BUILD ──────────────────────

console.log('\n=== 7. take PDF yields to the UI before buildTakeNotationPdf ===');

assert(
  takePdfYieldsBeforeBuild(takeDevice),
  'every buildTakeNotationPdf call is preceded by await yieldToUi()',
);
const noYield = mutate(takeDevice, 'await yieldToUi();', '');
assert(
  noYield !== takeDevice && !takePdfYieldsBeforeBuild(noYield),
  'mutation: removing the yield fails the guard',
);
assert(
  takeSheetShowsPreparingPdfLabel(takeSheet, videoSheet, videoSendTo),
  'both take sheets show "Preparing PDF…" for the PDF destination and set busy before awaiting',
);
const oldLabel = mutate(takeSheet, "TAKE_SEND_PDF_BUSY_LABEL = 'Preparing PDF…'", "TAKE_SEND_PDF_BUSY_LABEL = 'Preparing…'");
assert(
  oldLabel !== takeSheet && !takeSheetShowsPreparingPdfLabel(oldLabel, videoSheet, videoSendTo),
  'mutation: the old generic busy label fails the guard',
);
const busyAfter = mutate(takeSheet, 'setBusy(kind);', '');
assert(
  busyAfter !== takeSheet && !takeSheetShowsPreparingPdfLabel(busyAfter, videoSheet, videoSendTo),
  'mutation: removing setBusy before the await fails the guard',
);

// ─── SUMMARY ─────────────────────────────────────────────────────────

console.log(`\nvc78StoreHandoff: ${passes} passed, ${failures} failed`);
if (failures > 0) {
  console.error(`\n${failures} FAILURE(S)`);
  process.exit(1);
}
