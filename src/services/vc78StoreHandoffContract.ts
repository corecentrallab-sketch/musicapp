/**
 * vc78StoreHandoffContract.ts — THE SOURCE GUARDS for the vc78 P0 / P1 fixes.
 *
 * PURE: string in, boolean out. `scripts/vc78StoreHandoff.test.ts` feeds each
 * predicate the REAL source (must pass) and a mutated copy (must fail), so
 * every guard here is proven to bite.
 *
 * What is pinned:
 *   • PurchaseWebView (vc78 P0, the money-path store handoff):
 *       – logs one value-free `storeLaunchLogLine` per outbound store launch;
 *       – renders the QA attribution readout ONLY under `__DEV__`;
 *       – mounts the WebView only after the Modal is ready (`onShow`);
 *       – silently retries a failed load once before the notice;
 *   • scorePdfDevice.shareHostedScorePdf: atomic temp-then-rename finalize
 *     before the proof and the share;
 *   • ONE hosted-edition derivation shared by the piece page and the reader;
 *   • Library row routes to the practice-video surface when a video exists;
 *   • the take PDF yields to the UI before `buildTakeNotationPdf` and the
 *     sheet shows "Preparing PDF…" while it runs.
 */

function maskComments(source: string): string {
  return (typeof source === 'string' ? source : '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
}

export const PURCHASE_WEBVIEW_PATH = 'src/components/PurchaseWebView.tsx';
export const SCORE_PDF_DEVICE_PATH = 'src/services/scorePdfDevice.ts';
export const PIECE_PAGE_SCREEN_PATH = 'src/screens/PieceDetailScreen.tsx';
export const HOSTED_SCORE_PATH = 'src/services/hostedScore.ts';
export const SCORE_EDITION_PATH = 'src/services/scoreEdition.ts';
export const LIBRARY_SCREEN_PATH = 'src/screens/LibraryScreen.tsx';
export const TAKE_SEND_DEVICE_PATH = 'src/services/takeSendDevice.ts';
export const TAKE_SEND_SHEET_PATH = 'src/components/TakeSendToSheet.tsx';
export const VIDEO_SEND_SHEET_PATH = 'src/components/PracticeVideoSendToSheet.tsx';
export const VIDEO_SEND_TO_PATH = 'src/services/videoSendTo.ts';

/**
 * The WebView opening tag, assembled from pieces so this pure scanner module is
 * never mistaken for a screen that RENDERS a WebView by the in-app-browser
 * contract's source walker.
 */
const WEBVIEW_OPEN_TAG = ['<', 'Web', 'View'].join('');

/** The purchase shell imports the store-handoff facts it logs and renders. */
export function purchaseWebViewWiresStoreHandoff(source: string): boolean {
  const src = maskComments(source);
  if (src.indexOf("from '../services/storeHandoff'") < 0) return false;
  return (
    src.indexOf('storeLaunchLogLine') >= 0 &&
    src.indexOf('storeAttributionReadout') >= 0 &&
    src.indexOf('STORE_ATTRIBUTION_READOUT_TESTID') >= 0
  );
}

/** Every outbound store launch writes ONE structured, value-free logcat line. */
export function purchaseWebViewLogsStoreLaunch(source: string): boolean {
  const src = maskComments(source);
  const at = src.indexOf('console.log(storeLaunchLogLine(activeUrl))');
  if (at < 0) return false;
  // It must sit in an effect keyed on the active URL / attempt, so a retry or
  // the second door logs its own launch.
  const effectAt = src.lastIndexOf('React.useEffect(', at);
  if (effectAt < 0 || at - effectAt > 400) return false;
  const tail = src.slice(at, at + 200);
  return tail.indexOf('}, [activeUrl, attempt, hasPage]);') >= 0;
}

/** The QA attribution readout prints VALUES — so it is gated on `__DEV__`. */
export function purchaseWebViewReadoutIsDevOnly(source: string): boolean {
  const src = maskComments(source);
  const gateAt = src.indexOf('const devReadout = __DEV__ ? (');
  if (gateAt < 0) return false;
  const useAt = src.indexOf('storeAttributionReadout(activeUrl)', gateAt);
  if (useAt < 0) return false;
  const closeAt = src.indexOf(') : null;', useAt);
  if (closeAt < 0 || closeAt - useAt > 400) return false;
  // The testID rides on the same element, and the readout is never rendered
  // anywhere else in the file.
  const between = src.slice(gateAt, closeAt);
  if (between.indexOf('STORE_ATTRIBUTION_READOUT_TESTID') < 0) return false;
  return src.indexOf('storeAttributionReadout(activeUrl)', closeAt + 1) < 0;
}

/** The WebView mounts only after the Modal is ready (`onShow` gate). */
export function purchaseWebViewModalReadyGate(source: string): boolean {
  const src = maskComments(source);
  if (src.indexOf('const [modalReady, setModalReady] = React.useState(false);') < 0) return false;
  if (src.indexOf('onShow={() => setModalReady(true)}') < 0) return false;
  const gateAt = src.indexOf('{modalReady ? (');
  const webAt = src.indexOf(WEBVIEW_OPEN_TAG, gateAt);
  if (gateAt < 0 || webAt < 0) return false;
  const closeAt = src.indexOf(') : null}', webAt);
  if (closeAt < 0) return false;
  // No second, ungated WebView anywhere in the file.
  return src.indexOf(WEBVIEW_OPEN_TAG, closeAt) < 0;
}

/** A failed first load is silently retried once before the notice speaks. */
export function purchaseWebViewSilentRetryBeforeNotice(source: string): boolean {
  const src = maskComments(source);
  const failAt = src.indexOf('const fail = React.useCallback(');
  if (failAt < 0) return false;
  const failBlock = src.slice(failAt, failAt + 900);
  const retryAt = failBlock.indexOf('if (hasPage && !silentRetryUsed.current) {');
  if (retryAt < 0) return false;
  const usedAt = failBlock.indexOf('silentRetryUsed.current = true;', retryAt);
  const returnAt = failBlock.indexOf('return;', usedAt);
  const noticeAt = failBlock.indexOf('setFailure(detail);', retryAt);
  if (usedAt < 0 || returnAt < 0 || noticeAt < 0) return false;
  return retryAt < usedAt && usedAt < returnAt && returnAt < noticeAt;
}

/**
 * THE PRODUCTION URL BAR (vc78, owner-approved): on screen in EVERY build
 * (never `__DEV__`-gated), showing host + path + query of the page the WebView
 * is actually on, and updated on navigation / redirects.
 */
export function purchaseWebViewUrlBarAlwaysVisible(source: string): boolean {
  const src = maskComments(source);
  if (src.indexOf('STORE_URL_BAR_TESTID') < 0 || src.indexOf('storeUrlBarText') < 0) return false;
  // The bar's state starts at the URL being loaded and resets when it changes.
  if (src.indexOf('const [pageUrl, setPageUrl] = React.useState(activeUrl);') < 0) return false;
  // The bar reads the LIVE page URL through the pure formatter.
  const textAt = src.indexOf('const urlBarText = storeUrlBarText(pageUrl);');
  if (textAt < 0) return false;
  // The bar element carries the stable testID, is NOT gated on __DEV__, and
  // renders the formatted URL.
  const barAt = src.indexOf('const urlBar =', textAt);
  if (barAt < 0) return false;
  const bar = src.slice(barAt, barAt + 500);
  if (bar.indexOf('__DEV__') >= 0) return false;
  if (bar.indexOf('testID={STORE_URL_BAR_TESTID}') < 0) return false;
  if (bar.indexOf('{urlBarText}') < 0) return false;
  // Rendered from the shared header — unconditionally, in BOTH arms of the shell.
  const headerAt = src.indexOf('const header = (', barAt);
  if (headerAt < 0) return false;
  const headerBlock = src.slice(headerAt, headerAt + 700);
  if (headerBlock.indexOf('{urlBar}') < 0) return false;
  if (headerBlock.indexOf('__DEV__') >= 0) return false;
  if ((src.match(/\{header\}/g) || []).length < 2) return false;
  // Navigation / redirects update the bar to the page on screen.
  const navAt = src.indexOf('onNavigationStateChange={(nav) => {');
  if (navAt < 0) return false;
  const nav = src.slice(navAt, navAt + 300);
  if (nav.indexOf('setPageUrl(nav.url)') < 0) return false;
  // A load that starts also resets the bar to the URL it is loading.
  const startAt = src.indexOf('onLoadStart={(e) => {');
  if (startAt < 0) return false;
  const start = src.slice(startAt, startAt + 900);
  return start.indexOf('setPageUrl(started)') >= 0;
}

/** The hosted score PDF is downloaded to a temp name and renamed before share. */
export function hostedScoreFinalizedBeforeShare(source: string): boolean {
  const src = maskComments(source);
  const start = src.indexOf('async function shareHostedScorePdf(');
  const end = src.indexOf('export async function shareScorePdf(', start);
  if (start < 0 || end < 0) return false;
  const host = src.slice(start, end);
  if (host.indexOf('const tempUri = `${uri}.part`;') < 0) return false;
  const dlAt = host.indexOf('FileSystem.downloadAsync(url, tempUri)');
  if (dlAt < 0) return false;
  if (host.indexOf('FileSystem.downloadAsync(url, uri)') >= 0) return false;
  const moveAt = host.indexOf('FileSystem.moveAsync({ from: tempUri, to: uri })');
  if (moveAt < 0) return false;
  const infoAt = host.indexOf('FileSystem.getInfoAsync(uri, { size: true })');
  const shareAt = host.indexOf('shareFile(uri, SCORE_PDF_MIME_TYPE,');
  if (infoAt < 0 || shareAt < 0) return false;
  return dlAt < moveAt && moveAt < infoAt && infoAt < shareAt;
}

/** ONE hosted-edition derivation (`hostedEditionRefFor`) for page and reader. */
export function oneEditionDerivationForPiecePageAndReader(
  piecePage: string,
  hostedScore: string,
  scoreEdition: string,
): boolean {
  const page = maskComments(piecePage);
  const hosted = maskComments(hostedScore);
  const edition = maskComments(scoreEdition);
  if (edition.indexOf('export function hostedEditionRefFor(') < 0) return false;
  // The piece page uses the shared derivation and no local one.
  if (page.indexOf('hostedEditionRefFor({') < 0) return false;
  if (page.indexOf('editionRevision({') >= 0) return false;
  if (page.indexOf("import { hostedEditionRefFor } from '../services/scoreEdition'") < 0) return false;
  // The reader's row identity goes through the SAME function.
  if (hosted.indexOf('hostedEditionRefFor({') < 0) return false;
  if (hosted.indexOf('editionRevision(') >= 0) return false;
  return true;
}

/** A Library row whose saved take still has a practice video opens the video surface. */
export function libraryRowRoutesToPracticeVideo(source: string): boolean {
  const src = maskComments(source);
  if (src.indexOf("import { PracticeVideoScreen } from './PracticeVideoScreen'") < 0) return false;
  if (src.indexOf('practiceVideoIsUsable(row.practiceVideo)') < 0) return false;
  if (src.indexOf('setWatchVideoRowId(row.id)') < 0) return false;
  const guardAt = src.indexOf('if (watchVideoRowId) {');
  if (guardAt < 0) return false;
  return src.indexOf('<PracticeVideoScreen rowId={watchVideoRowId}', guardAt) > guardAt;
}

/** The take PDF yields to the UI before the synchronous build. */
export function takePdfYieldsBeforeBuild(source: string): boolean {
  const src = maskComments(source);
  if (src.indexOf('export function yieldToUi(): Promise<void>') < 0) return false;
  if (src.indexOf('setTimeout(resolve, 0)') < 0) return false;
  const builds = src.match(/buildTakeNotationPdf\(/g) || [];
  const yields = src.match(/await yieldToUi\(\);/g) || [];
  if (builds.length === 0) return false;
  if (yields.length < builds.length) return false;
  // Every build call must be preceded by a yield close to it.
  let from = 0;
  for (const _ of builds) {
    const buildAt = src.indexOf('buildTakeNotationPdf(', from);
    const yieldAt = src.lastIndexOf('await yieldToUi();', buildAt);
    if (yieldAt < 0 || buildAt - yieldAt > 200) return false;
    from = buildAt + 1;
  }
  return true;
}

/** The take sheet shows "Preparing PDF…" for the PDF destination, set before await. */
export function takeSheetShowsPreparingPdfLabel(sheet: string, videoSheet: string, videoSendTo: string): boolean {
  const take = maskComments(sheet);
  const video = maskComments(videoSheet);
  const sendTo = maskComments(videoSendTo);
  if (take.indexOf("TAKE_SEND_PDF_BUSY_LABEL = 'Preparing PDF…'") < 0) return false;
  if (take.indexOf('TAKE_SEND_PDF_BUSY_LABEL') < 0) return false;
  const runAt = take.indexOf('const run = useCallback(');
  if (runAt < 0) return false;
  const run = take.slice(runAt, runAt + 900);
  const busyAt = run.indexOf('setBusy(kind);');
  const pdfAt = run.indexOf('exportTakePdfFromTake(');
  if (busyAt < 0 || pdfAt < 0 || busyAt > pdfAt) return false;

  if (sendTo.indexOf("VIDEO_SEND_PDF_BUSY_LABEL = 'Preparing PDF…'") < 0) return false;
  if (video.indexOf('VIDEO_SEND_PDF_BUSY_LABEL') < 0) return false;
  const vRunAt = video.indexOf('const run = useCallback(');
  if (vRunAt < 0) return false;
  const vRun = video.slice(vRunAt, vRunAt + 900);
  const vBusyAt = vRun.indexOf('setBusy(kind);');
  const vPdfAt = vRun.indexOf('exportTakePdfFromTake(');
  return vBusyAt >= 0 && vPdfAt >= 0 && vBusyAt < vPdfAt;
}
