/**
 * vc79ShareParityContract.ts — THE SOURCE GUARDS for the two vc78 device FAILs
 * (owner device pass vc78, 2026-12-31, steps 9 and 10).
 *
 * THE TWO DEFECTS:
 *
 *   1. PRACTICE-VIDEO SHARE (step 9). "Send your practice" opened with the clip
 *      UI (0:00–0:32) and NO share button visible or reachable: the video
 *      destination was rendered inside the scrolling body, BELOW the tall clip +
 *      label editor. Pinned now: `videoShareAction(sendRecord)` — the SAME
 *      `video` destination of `videoSendActions`, never a notation PDF — is
 *      rendered in a footer BELOW the ScrollView, so the button is on screen the
 *      moment the sheet opens, and it runs `run('video')` → `sendPracticeVideo`,
 *      which hands the `.mp4` (video/mp4) to the share sheet.
 *
 *   2. HOSTED-EDITION EXPORT NAME (step 10). The piece page exported the hosted
 *      edition as the CATALOGUE row's title ("Bagatelle in A Minor (Für Elise)"),
 *      while the notation editor and the reader exported the same edition (same
 *      tuple) as the bundled ABC's title ("Für Elise"). One derivation now:
 *      `hostedExportTitle(catalogueTitle, screenTitle)` inside the hosted branch
 *      of `shareScorePdf`, and every surface hands over the catalogue row's own
 *      title (`HostedScoreRow.title`).
 *
 * PURE: string in, boolean out. `scripts/vc79ShareParity.test.ts` feeds each
 * predicate the REAL source (must pass) and a mutated copy (must fail).
 */

function maskComments(source: string): string {
  return (typeof source === 'string' ? source : '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
}

export const VIDEO_SEND_SHEET_PATH = 'src/components/PracticeVideoSendToSheet.tsx';
export const VIDEO_SEND_TO_PATH = 'src/services/videoSendTo.ts';
export const VIDEO_SEND_DEVICE_PATH = 'src/services/videoSendDevice.ts';
export const SCORE_PDF_DEVICE_PATH = 'src/services/scorePdfDevice.ts';
export const SCORE_PDF_SERVICE_PATH = 'src/services/scorePdf.ts';
export const SCORE_EDITION_PATH = 'src/services/scoreEdition.ts';
export const HOSTED_SCORE_PATH = 'src/services/hostedScore.ts';
export const PIECE_PAGE_SCREEN_PATH = 'src/screens/PieceDetailScreen.tsx';
export const EDITOR_SCREEN_PATH = 'src/screens/NotationEditorScreen.tsx';
export const READER_SCREEN_PATH = 'src/screens/TransposedScoreReaderScreen.tsx';
export const SCORE_VIEWER_PATH = 'src/components/ScoreViewer.tsx';

/** A style block's `minHeight` in the stylesheet, or -1 when it has none. */
function minHeightOf(src: string, styleKey: string): number {
  const at = src.indexOf(`${styleKey}: {`);
  if (at < 0) return -1;
  const close = src.indexOf('}', at);
  if (close < 0) return -1;
  const block = src.slice(at, close);
  const match = /minHeight:\s*(\d+)/.exec(block);
  return match ? Number(match[1]) : -1;
}

/**
 * THE VIDEO SHARE BUTTON IS PINNED OUTSIDE THE SCROLL (vc79, step 9).
 *
 * Not "mentions a video action": the video destination must be rendered in a
 * footer element that sits AFTER `</ScrollView>` in the sheet's own tree, wired
 * to `run('video')`, carrying a 44 pt+ target, and the scrolling body must NOT
 * render the video action again (it is `bodyActions`, which excludes it).
 */
export function videoShareActionPinnedOutsideScroll(sheet: string): boolean {
  const src = maskComments(sheet);
  if (src.length < 2000) return false;

  // THE ONE DERIVATION: the pinned action is `videoShareAction(sendRecord)`.
  if (src.indexOf('const videoAction = useMemo(() => videoShareAction(sendRecord), [sendRecord]);') < 0) {
    return false;
  }
  // The body renders every destination EXCEPT the video one.
  if (src.indexOf('actions.filter((action) => action.kind !== \'video\')') < 0) return false;
  if (src.indexOf('bodyActions.map((action) => {') < 0) return false;
  // The old defect shape — the whole list rendered inside the scroll — is gone.
  if (src.indexOf('actions.map((action) => {') >= 0) return false;

  // THE FOOTER: a sibling AFTER the ScrollView closes.
  const scrollCloseAt = src.indexOf('</ScrollView>');
  if (scrollCloseAt < 0) return false;
  const footerAt = src.indexOf('{videoAction ? (', scrollCloseAt);
  if (footerAt < 0) return false;
  if (src.indexOf('{videoAction ? (') !== footerAt) return false; // never rendered in the body
  const footer = src.slice(footerAt, footerAt + 1400);
  if (footer.indexOf('testID="practice-video-share-footer"') < 0) return false;
  if (footer.indexOf('testID="practice-video-share"') < 0) return false;
  // THE WIRING: it fires the VIDEO destination, never the PDF one.
  if (footer.indexOf("onPress={() => void run('video')}") < 0) return false;
  if (footer.indexOf('run(\'pdf\')') >= 0) return false;
  if (footer.indexOf('accessibilityRole="button"') < 0) return false;
  if (footer.indexOf('accessibilityLabel={videoAction.label}') < 0) return false;
  if (footer.indexOf('accessibilityHint={videoAction.hint}') < 0) return false;
  if (footer.indexOf('{busy === \'video\' ? VIDEO_SEND_BUSY_LABEL : videoAction.label}') < 0) return false;
  // The outcome sentence is printed under the button that was pressed.
  if (footer.indexOf('{lines.video ?') < 0) return false;
  // vc80: the device inset moved to the sheet's FRAME (`videoSheetInsetsTheFrame`)
  // — the footer must never add a second inset padding of its own.
  if (footer.indexOf('sheetBottomPadding(insets.bottom)') >= 0) return false;

  // THE TARGET: a 44 pt+ button (measured in the stylesheet, never assumed).
  if (minHeightOf(src, 'videoBtn') < 44) return false;
  return src.indexOf('style={[styles.videoBtn, busy === \'video\' && styles.actionBtnOff]}') >= 0;
}

/**
 * THE SHEET'S FRAME INSETS THE VIEWPORT (vc80, owner device pass vc79 Step 1).
 *
 * THE DEFECT: on vc79 the crimson video share button was pinned below the scroll
 * but was not visible above the fold, and the top/bottom backdrop framing was
 * wrong. The modal window was not edge-to-edge (`statusBarTranslucent` missing),
 * the header carried a FIXED 56 dp top padding instead of the real status-bar
 * inset, and the device inset was sprinkled on the footer's padding instead of
 * framing the viewport.
 *
 * THE FIX PINNED HERE: the Modal is edge-to-edge (`statusBarTranslucent`); its
 * ROOT view paints the backdrop and pads the content by `insets.top` and
 * `insets.bottom` BEFORE the header is rendered; the header no longer carries a
 * fixed 56 dp top padding; the scroll body yields to the pinned footer
 * (`flex: 1` + `minHeight: 0`); and the footer adds no second bottom inset.
 */
export function videoSheetInsetsTheFrame(sheet: string): boolean {
  const src = maskComments(sheet);
  if (src.length < 2000) return false;
  const modalAt = src.indexOf('<Modal');
  if (modalAt < 0) return false;
  const modal = src.slice(modalAt, modalAt + 240);
  // The modal window is edge-to-edge so the backdrop fills behind the system bars.
  if (modal.indexOf('statusBarTranslucent') < 0) return false;
  // THE FRAME: one root view pads the top (status bar / notch) and bottom
  // (navigation / gesture) insets.
  const topAt = src.indexOf('paddingTop: insets.top', modalAt);
  if (topAt < 0) return false;
  // The frame is the ROOT inside the Modal — applied before the header renders.
  const headerAt = src.indexOf('<View style={styles.header}>');
  if (headerAt < 0 || topAt > headerAt) return false;
  // vc82: the BOTTOM inset belongs to the real screen container — the scroll
  // content and the pinned footer — not to the frame alone (owner device pass
  // vc80: the frame-only inset still left the pills under the 3-button nav bar).
  const bottomAt = src.indexOf('sheetBottomInset(insets.bottom, Platform.OS)', modalAt);
  if (bottomAt < 0 || bottomAt > headerAt) return false;
  if (src.indexOf('contentContainerStyle={[styles.body, { paddingBottom: 24 + bottomInset }]}') < 0) return false;
  if (src.indexOf('style={[styles.footer, { paddingBottom: 12 + bottomInset }]}') < 0) return false;
  if (src.indexOf('styles.frame') < 0) return false;
  // The header no longer carries the fixed 56 dp top padding (a double inset).
  const headerStyleAt = src.indexOf('header: {');
  if (headerStyleAt < 0) return false;
  const headerStyle = src.slice(headerStyleAt, src.indexOf('}', headerStyleAt));
  if (/paddingTop:\s*56/.test(headerStyle)) return false;
  // THE SCROLL BODY YIELDS TO THE PINNED FOOTER.
  const pageAt = src.indexOf('page: {');
  if (pageAt < 0) return false;
  const page = src.slice(pageAt, src.indexOf('}', pageAt));
  if (!/flex:\s*1/.test(page) || !/minHeight:\s*0/.test(page)) return false;
  // THE FOOTER carries no second bottom inset — the frame owns `insets.bottom`.
  const footerAt = src.indexOf('testID="practice-video-share-footer"');
  if (footerAt < 0) return false;
  const footer = src.slice(Math.max(0, footerAt - 400), footerAt + 900);
  return footer.indexOf('sheetBottomPadding(insets.bottom)') < 0;
}

/**
 * THE EXPORTED ATTACHMENT NAME IS A PURE ASCII SLUG + `.pdf` (vc80, Step 4).
 *
 * THE DEFECT: the exported PDF was named `Bagatelle in A Minor (Für Elise)
 * [hosted r3f9a2b1c 741700db] - NoteSnap.pdf` — spaces, parentheses, square
 * brackets and a non-ASCII letter — and Gmail answered the share with a false
 * "Failed to download" toast. The name is now `[a-z0-9-]+` + `.pdf`, nothing
 * else, while the DISPLAY title keeps the accent (never slugged).
 */
export function exportedFileNameIsAsciiSlug(name: unknown): boolean {
  if (typeof name !== 'string') return false;
  if (name.length === 0 || name.length > 200) return false;
  return /^[a-z0-9]+(?:-[a-z0-9]+)*\.pdf$/.test(name);
}

/**
 * BOTH EXPORTED NAMES ARE BUILT FROM `fileSlug` — never from a raw title.
 * `scorePdfFileName` and `hostedScoreFileName` each slug every part they put in
 * the name and end in `-notesnap.pdf`; the old spaced/bracketed shape is gone.
 */
export function scoreFileNamesAreSlugs(source: string): boolean {
  const src = maskComments(source);
  const fnAt = src.indexOf('export function scorePdfFileName(');
  const hostAt = src.indexOf('export function hostedScoreFileName(');
  if (fnAt < 0 || hostAt < 0) return false;
  if (src.indexOf('export function fileSlug(') < 0) return false;
  const fn = src.slice(fnAt, hostAt);
  const host = src.slice(hostAt, hostAt + 400);
  if (fn.indexOf('fileSlug(') < 0 || host.indexOf('fileSlug(') < 0) return false;
  if (fn.indexOf('-notesnap.pdf') < 0 || host.indexOf('-notesnap.pdf') < 0) return false;
  if (fn.indexOf(' - NoteSnap.pdf') >= 0 || host.indexOf(' - NoteSnap.pdf') >= 0) return false;
  // Every variable part of the assembled name is slugged: the base, the key,
  // and the edition tag.
  if ((fn.match(/fileSlug\(editionTag\(/g) || []).length < 1) return false;
  if ((host.match(/fileSlug\(editionTag\(/g) || []).length < 1) return false;
  return (
    fn.indexOf("fileSlug(input?.keyLabel, 'c')") >= 0 &&
    host.indexOf("fileSlug(title, 'notesnap-score')") >= 0
  );
}

/**
 * THE VIDEO DESTINATION IS THE VIDEO — never a notation PDF.
 * `videoShareAction` returns the `video` entry of the same `videoSendActions`
 * list (the video action is pushed FIRST when a usable video exists).
 */
export function videoShareActionIsOnlyTheVideo(videoSendTo: string): boolean {
  const src = maskComments(videoSendTo);
  const fnAt = src.indexOf('export function videoShareAction(');
  if (fnAt < 0) return false;
  const fn = src.slice(fnAt, fnAt + 400);
  if (fn.indexOf('const actions = videoSendActions(rec);') < 0) return false;
  if (fn.indexOf("if (action.kind === 'video') return action;") < 0) return false;
  // The video action is the first one pushed, and it is the video's own words.
  const videoPushAt = src.indexOf('actions.push({\n      kind: \'video\',');
  const pdfPushAt = src.indexOf("kind: 'pdf'");
  if (videoPushAt < 0 || pdfPushAt < 0) return false;
  if (!(videoPushAt < pdfPushAt)) return false;
  const videoPush = src.slice(videoPushAt, videoPushAt + 120);
  return videoPush.indexOf('VIDEO_SEND_VIDEO_LABEL') >= 0;
}

/**
 * THE VIDEO SHARE HANDS THE `.mp4` TO THE SHARE SHEET (vc79, step 9).
 * `sendPracticeVideo` shares `video.uri` with the video mime type — and the
 * video device half never imports or builds a notation PDF.
 */
export function videoShareAttachesTheMp4(device: string): boolean {
  const src = maskComments(device);
  const fnAt = src.indexOf('export async function sendPracticeVideo(');
  if (fnAt < 0) return false;
  const fn = src.slice(fnAt);
  if (fn.indexOf('const uri = video.uri;') < 0) return false;
  if (fn.indexOf('share(uri, dialogTitle, videoMimeByExt(uri), videoUtiByExt(uri))') < 0) return false;
  // NEVER A NOTATION PDF: no PDF engine in the video send half at all.
  if (/takeNotationPdf|buildTakeNotationPdf|exportTakePdfFromTake|application\/pdf/.test(src)) return false;
  return true;
}

/**
 * THE SHEET'S VIDEO PATH CALLS `sendPracticeVideo` (never the PDF export).
 * The one `run(kind)` switch routes `'video'` to the video sender, and the PDF
 * destination stays the only caller of `exportTakePdfFromTake`.
 */
export function videoRunRoutesToVideoSender(sheet: string): boolean {
  const src = maskComments(sheet);
  const runAt = src.indexOf('const run = useCallback(');
  if (runAt < 0) return false;
  const run = src.slice(runAt, runAt + 900);
  const videoAt = run.indexOf('kind === \'video\'');
  const sendAt = run.indexOf('await sendPracticeVideo(sendRecord,');
  const pdfAt = run.indexOf('await exportTakePdfFromTake(');
  if (videoAt < 0 || sendAt < 0 || pdfAt < 0) return false;
  return videoAt < sendAt && sendAt < pdfAt;
}

/**
 * ONE TITLE DERIVATION FOR A HOSTED EXPORT (vc79, step 10).
 * `shareScorePdf`'s hosted branch names the file through
 * `hostedExportTitle(input.hostedTitle, input.title)` and hands THAT title to
 * `shareHostedScorePdf` (which builds both the file name and the dialog title).
 */
export function hostedExportUsesCatalogueTitle(device: string, edition: string): boolean {
  const src = maskComments(device);
  const ed = maskComments(edition);
  if (ed.indexOf('export function hostedExportTitle(hostedTitle: unknown, fallbackTitle: unknown): string') < 0) {
    return false;
  }
  if (src.indexOf("import { hostedExportTitle, pdfEditionCheck, type ScoreEditionRef } from './scoreEdition';") < 0) {
    return false;
  }
  if (src.indexOf('hostedTitle?: string | null;') < 0) return false;
  const at = src.indexOf('export async function shareScorePdf(');
  if (at < 0) return false;
  const fn = src.slice(at, at + 900);
  if (fn.indexOf('const exportTitle = hostedExportTitle(input.hostedTitle, input.title);') < 0) return false;
  const callAt = fn.indexOf('return shareHostedScorePdf(');
  if (callAt < 0) return false;
  const call = fn.slice(callAt, callAt + 120);
  if (call.indexOf('exportTitle,') < 0) return false;
  if (call.indexOf('input.title,') >= 0) return false;
  return true;
}

/**
 * THE CATALOGUE ROW CARRIES ITS OWN TITLE (the name a hosted export travels
 * under). The row's title is read from the payload, whichever spelling it used.
 */
export function hostedRowCarriesCatalogueTitle(hostedScore: string): boolean {
  const src = maskComments(hostedScore);
  if (!/title:\s*string \| null;/.test(src)) return false;
  return src.indexOf("title: rowText(row, 'title', 'title'),") >= 0;
}

/**
 * EVERY HOSTED EXPORT SURFACE HANDS OVER THE CATALOGUE ROW'S TITLE.
 * Piece page: its own row title. Editor: the row it looked up (+ the reader
 * route param it hands on). Reader: the param. Reader's hosted overlay: the row
 * it resolved at share time.
 */
export function everyHostedExportPassesCatalogueTitle(
  piecePage: string,
  editor: string,
  reader: string,
  viewer: string,
): boolean {
  const page = maskComments(piecePage);
  const ed = maskComments(editor);
  const rd = maskComments(reader);
  const vw = maskComments(viewer);

  // PIECE PAGE — the reference name (the catalogue row's own title).
  const pageCallAt = page.indexOf('shareScorePdf({');
  if (pageCallAt < 0) return false;
  const pageCall = page.slice(pageCallAt, pageCallAt + 500);
  if (pageCall.indexOf('hostedTitle: piece.title,') < 0) return false;

  // EDITOR — the row it resolved, and the same title on the reader route.
  const edCallAt = ed.indexOf('shareScorePdf({');
  if (edCallAt < 0) return false;
  const edCall = ed.slice(edCallAt, edCallAt + 500);
  if (edCall.indexOf('hostedTitle: hosted?.title ?? null,') < 0) return false;
  const navAt = ed.indexOf("navigation.navigate('TransposedScoreReader', {");
  if (navAt < 0) return false;
  const nav = ed.slice(navAt, navAt + 900);
  if (nav.indexOf('hostedTitle: hosted?.title ?? null,') < 0) return false;

  // READER — reads the param and passes it to its own export.
  if (rd.indexOf('const openedHostedTitle = route.params.hostedTitle ?? null;') < 0) return false;
  const rdCallAt = rd.indexOf('shareScorePdf({');
  if (rdCallAt < 0) return false;
  const rdCall = rd.slice(rdCallAt, rdCallAt + 500);
  if (rdCall.indexOf('hostedTitle: openedHostedTitle,') < 0) return false;

  // READER'S HOSTED OVERLAY (ScoreViewer) — the row it resolved at share time.
  const vwCallAt = vw.indexOf('shareScorePdf({');
  if (vwCallAt < 0) return false;
  const vwCall = vw.slice(vwCallAt, vwCallAt + 500);
  return vwCall.indexOf('hostedTitle: row?.title ?? null,') >= 0;
}
