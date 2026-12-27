/**
 * vc75ReaderPdfContract.ts — THE SOURCE GUARDS for vc75 Check 3.
 *
 * THE DEFECT (owner device pass vc74, 2026-12-26). The full-screen score reader
 * (`components/ScoreViewer`, opened from Home's Today's Piece card and from the
 * piece page's "Open full score" pill) carried NO share/export control — the
 * hosted 4-page edition could be exported from the piece page and the notation
 * editor, and nowhere from the reader the owner was reading it in.
 *
 * WHAT IS PINNED HERE:
 *   • the reader chrome carries a 44 dp export control (header + immersive),
 *     wired to the reader's own handler, labelled with the shared PDF CTA;
 *   • that handler decides through the pure `readerExportDecision` (which is
 *     `scoreExportPlan`, the ONE export decision) and hands the hosted edition to
 *     the same device path the piece page and the editor use (`shareScorePdf`),
 *     carrying the hosted URL, the edition tuple and the row's page count;
 *   • a refusal or a failed export is SPOKEN (an alert), never a silent tap;
 *   • the reader resolves the catalogue row that names its hosted edition
 *     (`findHostedScore` + `hostedEditionRef`) instead of trusting the title;
 *   • the pure decision keeps the stale (loading/error/other sheet) and fragment
 *     (not verified complete) refusals.
 *
 * PURE: string in, boolean out. `scripts/vc75ReaderPdf.test.ts` feeds each
 * predicate a mutated copy of the REAL source to prove it bites.
 */

/** Strip comments, so a guard is never satisfied by prose and never fails on one. */
function maskComments(source: string): string {
  return (typeof source === 'string' ? source : '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
}

/** The reader whose export control is under test. */
export const SCORE_VIEWER_PATH = 'src/components/ScoreViewer.tsx';
/** The pure decision the reader's export runs through. */
export const READER_DECISION_PATH = 'src/services/scoreReaderPdf.ts';

/**
 * THE READER CHROME CARRIES A 44 DP EXPORT CONTROL.
 * Not "mentions share": the control must sit in the header (and in the
 * immersive overlay), be the 44 dp button box, be wired to the reader's own
 * handler and carry the shared CTA as its accessible name.
 */
export function readerChromeCarriesExportControl(source: string): boolean {
  const src = maskComments(source);
  if (src.length < 6000) return false;

  // THE HEADER CONTROL: 44 dp `headerButton`, wired, labelled, testID'd.
  const headerAt = src.indexOf('testID="score-viewer-share-pdf"');
  if (headerAt < 0) return false;
  const header = src.slice(Math.max(0, headerAt - 500), headerAt + 200);
  if (!/style=\{styles\.headerButton\}/.test(header)) return false;
  if (!/onPress=\{handleSharePdf\}/.test(header)) return false;
  if (!/accessibilityLabel=\{SCORE_PDF_CTA\}/.test(header)) return false;

  // THE IMMERSIVE CONTROL: also 44 dp, also wired to the same handler.
  const immersiveAt = src.indexOf('testID="score-viewer-share-pdf-immersive"');
  if (immersiveAt < 0) return false;
  const immersive = src.slice(Math.max(0, immersiveAt - 500), immersiveAt + 200);
  if (!/onPress=\{handleSharePdf\}/.test(immersive)) return false;
  if (!/accessibilityLabel=\{SCORE_PDF_CTA\}/.test(immersive)) return false;
  if (!/floatingShare/.test(immersive)) return false;

  // THE 44 DP FLOOR, measured in the stylesheet (never assumed).
  if (!/headerButton: \{\s*width: 44,\s*height: 44,/.test(src)) return false;
  if (!/floatingShare: \{\s*width: 44,\s*height: 44,/.test(src)) return false;

  // Both controls live in their own action groups beside the close/expand chrome.
  return /<View style=\{styles\.headerActions\}>/.test(src);
}

/**
 * THE READER'S EXPORT RUNS THROUGH THE PURE DECISION AND THE HOSTED DEVICE PATH.
 * The call must sit INSIDE `handleSharePdf`, AFTER the decision, and carry the
 * decision's URL, edition tuple and page count — and the score's own
 * verification statement, never a typed `true`.
 */
export function readerExportUsesHostedDevicePath(source: string): boolean {
  const src = maskComments(source);
  const handlerAt = src.indexOf('const handleSharePdf = useCallback(async () => {');
  if (handlerAt < 0) return false;
  const handler = src.slice(handlerAt);

  const decisionAt = handler.indexOf('const decision = readerExportDecision({');
  const shareAt = handler.indexOf('shareScorePdf({');
  if (decisionAt < 0 || shareAt < 0) return false;
  if (!(decisionAt < shareAt)) return false;

  // THE REFUSAL PATH is spoken and returns BEFORE the share call.
  const gate = handler.slice(decisionAt, shareAt);
  if (!/if \(decision\.action !== 'share'\) \{\s*Alert\.alert\('PDF', decision\.message\);\s*return;\s*\}/.test(gate)) {
    return false;
  }

  // THE CALL carries the hosted URL, the edition tuple, the page count and the
  // row's own verification statement.
  const call = handler.slice(shareAt, shareAt + 420);
  if (!/\bhostedUrl: decision\.url,/.test(call)) return false;
  if (!/\bedition: decision\.edition,/.test(call)) return false;
  if (!/\bpageCount: decision\.pageCount,/.test(call)) return false;
  if (!/\bscore: \{ is_complete: row\?\.isComplete === true \},/.test(call)) return false;

  // THE OUTCOME IS SPOKEN both ways — never a silent dead tap.
  if (!/if \(outcome\.status === 'shared'\) \{\s*Alert\.alert\('PDF', SCORE_PDF_HOSTED_HANDED_OVER\);\s*\}/.test(handler)) {
    return false;
  }
  if (!/Alert\.alert\('PDF', outcome\.message \?\? SCORE_PDF_HOSTED_FAILED_MESSAGE\);/.test(handler)) {
    return false;
  }
  return true;
}

/**
 * THE READER RESOLVES THE CATALOGUE ROW THAT NAMES ITS HOSTED EDITION.
 * The row is looked up through `findHostedScore` with the piece's title and
 * composer — the same query the notation editor uses, because the catalogue's
 * search does not index ids (`/api/pieces?q=<piece-id>` returns 0 rows) — then
 * keyed by the edition tuple (`hostedEditionRef`). A tap during the lookup
 * waits for it instead of refusing on "no row yet".
 */
export function readerResolvesHostedEdition(source: string): boolean {
  const src = maskComments(source);
  const lookupAt = src.indexOf('findHostedScore(');
  if (lookupAt < 0) return false;
  const lookup = src.slice(lookupAt, lookupAt + 200);
  if (!/\{ title, composer \},/.test(lookup)) return false;
  if (!/\bsearchPieces\b/.test(lookup)) return false;

  const handlerAt = src.indexOf('const handleSharePdf = useCallback(async () => {');
  if (handlerAt < 0) return false;
  const handler = src.slice(handlerAt);
  // THE AWAIT: a tap during the lookup waits for that lookup.
  if (!/const lookup = await \(hostedLookupRef\.current \?\?/.test(handler)) return false;
  if (!/const row = lookup\.status === 'found' \? lookup\.row : hosted;/.test(handler)) return false;
  // THE TUPLE: the edition is the row's own identity, never the title.
  return /\bedition: hostedEditionRef\(row\),/.test(handler);
}

/**
 * THE PURE DECISION KEEPS THE ONE EXPORT RULE AND BOTH GUARDS.
 * Stale: loading / error / a different sheet than the catalogue's edition.
 * Fragment: not verified complete → refused, never shared.
 */
export function readerDecisionKeepsGuards(source: string): boolean {
  const src = maskComments(source);
  if (src.length < 1500) return false;
  // STALE — the reader's own load state.
  if (!/if \(facts\.loading \|\| facts\.error\) \{/.test(src)) return false;
  // STALE — the sheet path must be the catalogue's hosted sheet.
  if (!/if \(hostedSheetPath\(hosted\.url\) !== hostedSheetPath\(shown\)\) \{/.test(src)) return false;
  // FRAGMENT — the ONE export decision, on the row's own statement.
  if (!/scoreExportPlan\(\{ is_complete: hosted\.isComplete === true \}, hosted\.url\)/.test(src)) return false;
  if (!/if \(plan\.target !== 'hosted' \|\| !plan\.url\) \{/.test(src)) return false;
  // THE SHARE BRANCH carries the decision's URL, tuple and page count.
  return /return \{\s*action: 'share',\s*url: plan\.url,\s*edition: hosted\.edition,\s*pageCount: hosted\.pageCount,\s*\};/.test(src);
}
