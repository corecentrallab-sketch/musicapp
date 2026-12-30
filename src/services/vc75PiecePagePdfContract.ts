/**
 * vc75PiecePagePdfContract.ts — THE SOURCE GUARDS for vc75 Check 2.
 *
 * THE DEFECT (owner device pass vc74, 2026-12-26). Sharing Für Elise's full
 * score from the piece page opened the OS share sheet with a sentence and NO
 * attachment — Gmail arrived with an empty message. The page's Share control
 * called `Share.share({ message })` and never touched the hosted 4-page PDF;
 * the export path that does (`shareScorePdf` → download → prove → expo-sharing)
 * was wired into the reader and the editor only.
 *
 * WHAT IS PINNED HERE:
 *   • the piece page's Share handler exports the hosted edition through
 *     `shareScorePdf`, gated on the ONE export decision (`scoreExportPlan`),
 *     keyed by the edition tuple and the row's page count;
 *   • a failed export is spoken out loud — never a silent dead tap;
 *   • the device half proves the file EXISTS and is NON-EMPTY before the share
 *     intent (`getInfoAsync(uri, { size: true })` + `hostedPdfFileProblem`),
 *     and hands it over through `Sharing.shareAsync` (expo-sharing's
 *     FileProvider path with the read grant).
 *
 * PURE: string in, boolean out. `scripts/vc75PiecePagePdf.test.ts` feeds each
 * predicate a mutated copy of the REAL source to prove it bites.
 */

/** Strip comments, so a guard is never satisfied by prose and never fails on one. */
function maskComments(source: string): string {
  return (typeof source === 'string' ? source : '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
}

/** The piece page whose Share control is under test. */
export const PIECE_PAGE_SCREEN_PATH = 'src/screens/PieceDetailScreen.tsx';
/** The device half of the PDF export. */
export const PDF_DEVICE_PATH = 'src/services/scorePdfDevice.ts';

/**
 * THE PIECE PAGE'S SHARE CONTROL EXPORTS THE 4-PAGE HOSTED PDF.
 *
 * Not "mentions shareScorePdf": the call must sit INSIDE `handleShare`, be
 * GATED on the hosted plan (`sharePlan.target === 'hosted' && sharePlan.url`),
 * carry the hosted URL, the edition tuple and the row's page count — and the
 * plan itself must come from `scoreExportPlan`, never a typed condition.
 */
export function piecePageShareExportsHostedPdf(source: string): boolean {
  const src = maskComments(source);
  if (src.length < 6000) return false;
  const handlerAt = src.indexOf('const handleShare = useCallback(');
  if (handlerAt < 0) return false;
  const callAt = src.indexOf('shareScorePdf({', handlerAt);
  if (callAt < 0) return false;

  // THE GATE: only a verified-complete hosted edition takes the PDF branch.
  const handler = src.slice(handlerAt, callAt);
  if (!/if \(Platform\.OS !== 'web' && sharePlan\.target === 'hosted' && sharePlan\.url\)/.test(handler)) {
    return false;
  }

  // THE CALL: the hosted URL, the completeness statement, the edition tuple
  // and the row's own page count all travel with it.
  const call = src.slice(callAt, callAt + 500);
  if (!/\babc[,:]/.test(call)) return false;
  if (!/\bhostedUrl: sharePlan\.url,/.test(call)) return false;
  if (!/\bscore: \{ is_complete: pieceIsComplete === true \},/.test(call)) return false;
  if (!/\bedition: hostedEdition,/.test(call)) return false;
  if (!/\bpageCount: piecePageCount,/.test(call)) return false;

  // THE PLAN comes from the ONE export decision, with the row's own statement.
  if (
    !/const sharePlan = scoreExportPlan\(\s*\{ is_complete: pieceIsComplete === true \},\s*scorePlan\.url,?\s*\);/.test(
      src,
    )
  ) {
    return false;
  }
  // THE EDITION is keyed by the tuple (pieceId, editionKind, scoreRevision) —
  // never by the title alone. vc78: ONE derivation (`hostedEditionRefFor`), shared
  // with the reader; the old inline `editionRevision({...})` is accepted too so
  // this guard still bites on a pre-vc78 copy.
  if (!/hostedEditionRefFor\(\{/.test(src) && !/scoreRevision: editionRevision\(\{/.test(src)) {
    return false;
  }

  // A FAILED EXPORT IS SPOKEN, never swallowed: the outcome is branched on and
  // the message reaches an alert.
  if (!/if \(outcome\.status === 'shared'\)/.test(src)) return false;
  if (!/Alert\.alert\('PDF', outcome\.message \?\? SCORE_PDF_HOSTED_FAILED_MESSAGE\)/.test(src)) {
    return false;
  }

  // The announcement sentence stays the fallback for every other piece.
  return src.indexOf('await Share.share({') >= 0;
}

/**
 * THE DEVICE HALF PROVES THE FILE BEFORE THE SHARE INTENT.
 *
 * In the hosted branch: the file's existence and size are read off disk
 * (`getInfoAsync(uri, { size: true })`), the bytes are read back, and
 * `hostedPdfFileProblem` decides — returning a failed outcome with its own
 * sentence, BEFORE `Sharing.shareAsync` is ever reached. The share itself goes
 * through expo-sharing (FileProvider content URI, read grant) with the PDF
 * mime type.
 */
export function hostedPdfProvedBeforeShare(source: string): boolean {
  const src = maskComments(source);
  if (src.length < 3000) return false;
  const hostAt = src.indexOf('async function shareHostedScorePdf(');
  if (hostAt < 0) return false;
  const host = src.slice(hostAt);

  const infoAt = host.indexOf('FileSystem.getInfoAsync(uri, { size: true })');
  const readAt = host.indexOf('readScorePdfBase64(uri)');
  const proofAt = host.indexOf('hostedPdfFileProblem(fileInfo, readBack, pageCount)');
  // vc77 item 1: the hand-over is the NoteSnap share module's FileProvider path
  // (ClipData + read grant to resolved targets and Gmail), never expo-sharing.
  const shareAt = host.indexOf('shareFile(uri, SCORE_PDF_MIME_TYPE,');
  if (infoAt < 0 || readAt < 0 || proofAt < 0 || shareAt < 0) return false;
  if (!(infoAt < proofAt && readAt < proofAt && proofAt < shareAt)) return false;
  if (host.indexOf('Sharing.shareAsync(') >= 0) return false;

  // THE REFUSAL: a problem returns the failed outcome (with its message) and
  // the share intent below is never launched.
  const between = host.slice(proofAt, shareAt);
  if (!/if \(problem\) \{\s*return \{ status: 'failed', message: problem, bars: 0 \};\s*\}/.test(between)) {
    return false;
  }

  // THE HAND-OVER carries the PDF mime type and a dialog title naming the score.
  const shareCall = host.slice(shareAt, shareAt + 240);
  if (!/SCORE_PDF_MIME_TYPE/.test(shareCall)) return false;
  return /full score \(PDF\)/.test(shareCall);
}

/**
 * THE PIECE PAGE NEVER HANDS OVER A SENTENCE WHERE A SCORE WAS CLAIMED.
 * The old control's text share must not be reachable from the hosted branch:
 * the `Share.share({` call comes AFTER the hosted branch's `return`.
 */
export function hostedBranchReturnsBeforeTextShare(source: string): boolean {
  const src = maskComments(source);
  const handlerAt = src.indexOf('const handleShare = useCallback(');
  if (handlerAt < 0) return false;
  const handler = src.slice(handlerAt);
  const returnAt = handler.indexOf('return;');
  const textShareAt = handler.indexOf('await Share.share({');
  if (returnAt < 0 || textShareAt < 0) return false;
  return returnAt < textShareAt;
}
