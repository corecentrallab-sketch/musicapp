/**
 * vc77GmailShareContract.ts — THE SOURCE GUARDS for vc77 item 1.
 *
 * THE DEFECT (owner device pass vc76 step 3, 2026-12-30; repeat of vc75 Check 2):
 * the shared 4-page Für Elise PDF arrived in Gmail but opening the attachment
 * still failed. Root cause (AUDIT-GMAIL-PDF-SHARE-2026-12-30.md §2.3-2.4): the
 * share intent came from expo-sharing 13.0.1, which never sets ClipData and
 * whose per-recipient grantUriPermission loop queries the CHOOSER intent, so
 * com.google.android.gm never received an explicit read grant.
 *
 * WHAT IS PINNED HERE, over the local NoteSnap share module (Kotlin) and the
 * device halves that call it:
 *   • the ACTION_SEND intent carries ClipData.newUri(...) via setClipData(...)
 *     BEFORE the chooser is built;
 *   • the send intent carries FLAG_GRANT_READ_URI_PERMISSION;
 *   • the grant loop queries the ACTION_SEND intent (never the chooser);
 *   • com.google.android.gm gets an explicit read grant, guarded so a device
 *     without Gmail never throws PackageManager.NameNotFoundException;
 *   • the MIME type is the passed mimeType (setType + setTypeAndNormalize);
 *   • the chooser keeps the read flag;
 *   • scorePdfDevice.ts (hosted + ABC), takeSendDevice.ts and videoSendDevice.ts
 *     route through the new module and no longer call Sharing.shareAsync.
 *
 * PURE: string in, boolean out. `scripts/vc77GmailShare.test.ts` feeds each
 * predicate mutated copies of the REAL sources to prove it bites.
 */

/** Strip comments, so a guard is never satisfied by prose and never fails on one. */
function maskComments(source: string): string {
  return (typeof source === 'string' ? source : '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
}

/** The local Expo share module's Kotlin source. */
export const SHARE_MODULE_KOTLIN_PATH =
  'modules/notesnap-share/android/src/main/java/expo/modules/notesnapshare/NoteSnapShareModule.kt';
/** The device halves routed through the module. */
export const PDF_DEVICE_PATH = 'src/services/scorePdfDevice.ts';
export const TAKE_SEND_DEVICE_PATH = 'src/services/takeSendDevice.ts';
export const VIDEO_SEND_DEVICE_PATH = 'src/services/videoSendDevice.ts';

/**
 * THE SEND INTENT CARRIES CLIPDATA, set before the chooser is built.
 * ClipData is the documented carrier for a content:// grant across a chooser;
 * expo-sharing never set it.
 */
export function shareIntentCarriesClipData(source: string): boolean {
  const src = maskComments(source);
  if (src.indexOf('Intent(Intent.ACTION_SEND)') < 0) return false;
  const newUriAt = src.indexOf('ClipData.newUri(');
  const setClipAt = src.indexOf('setClipData(');
  const chooserAt = src.indexOf('Intent.createChooser(');
  if (newUriAt < 0 || setClipAt < 0 || chooserAt < 0) return false;
  return newUriAt < chooserAt && setClipAt < chooserAt;
}

/** THE ACTION_SEND INTENT CARRIES THE READ GRANT FLAG. */
export function readGrantOnIntent(source: string): boolean {
  const src = maskComments(source);
  const sendAt = src.indexOf('Intent(Intent.ACTION_SEND)');
  if (sendAt < 0) return false;
  const flagAt = src.indexOf('addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)', sendAt);
  const chooserAt = src.indexOf('Intent.createChooser(', sendAt);
  if (flagAt < 0 || chooserAt < 0) return false;
  return flagAt < chooserAt;
}

/**
 * THE READ GRANT GOES TO THE RESOLVED ACTION_SEND TARGETS.
 * Fails if queryIntentActivities is handed the chooser intent — the exact
 * expo-sharing 13.0.1 defect that granted the system chooser instead of Gmail.
 */
export function grantsGoToRecipients(source: string): boolean {
  const src = maskComments(source);
  if (/queryIntentActivities\(\s*chooser/.test(src)) return false;
  if (/queryIntentActivities\(\s*Intent\.createChooser/.test(src)) return false;
  const queryMatch = /queryIntentActivities\(\s*sendIntent/.exec(src);
  if (!queryMatch) return false;
  const queryAt = queryMatch.index;
  const loopAt = src.indexOf('resInfoList.forEach', queryAt);
  const grantAt = src.indexOf('grantUriPermission(', queryAt);
  const chooserAt = src.indexOf('Intent.createChooser(', queryAt);
  if (loopAt < 0 || grantAt < 0) return false;
  if (grantAt < loopAt) return false;
  if (chooserAt >= 0 && grantAt > chooserAt) return false;
  return true;
}

/**
 * GMAIL GETS AN EXPLICIT READ GRANT — GUARDED so a device without Gmail never
 * throws PackageManager.NameNotFoundException.
 */
export function explicitGmailGrantGuarded(source: string): boolean {
  const src = maskComments(source);
  const gmAt = src.search(/grantUriPermission\(\s*"com\.google\.android\.gm"/);
  if (gmAt < 0) return false;
  const tryAt = src.lastIndexOf('try {', gmAt);
  if (tryAt < 0) return false;
  if (gmAt - tryAt > 400) return false;
  const after = src.slice(gmAt);
  const catchAt = after.search(/catch\s*\([^)]*NameNotFoundException/);
  if (catchAt < 0) return false;
  return catchAt < 400;
}

/** THE MIME TYPE IS THE ONE PASSED IN, normalised on the send intent. */
export function mimeIsPassedThrough(source: string): boolean {
  const src = maskComments(source);
  return src.indexOf('setType(mimeType)') >= 0 && src.indexOf('setTypeAndNormalize(mimeType)') >= 0;
}

/** THE CHOOSER KEEPS THE READ GRANT FLAG. */
export function chooserKeepsReadGrant(source: string): boolean {
  const src = maskComments(source);
  const chooserAt = src.indexOf('Intent.createChooser(');
  if (chooserAt < 0) return false;
  const tail = src.slice(chooserAt, chooserAt + 400);
  return /chooser\.addFlags\(Intent\.FLAG_GRANT_READ_URI_PERMISSION\)/.test(tail);
}

/**
 * THE SCORE-PDF DEVICE HALF USES THE NEW MODULE ON BOTH BRANCHES.
 * The hosted branch and the ABC branch both call shareFile with the PDF mime
 * type, and Sharing.shareAsync is gone.
 */
export function deviceHalfUsesNewShare(source: string): boolean {
  const src = maskComments(source);
  if (src.length < 3000) return false;
  if (src.indexOf("from '../../modules/notesnap-share'") < 0) return false;
  if (src.indexOf('Sharing.shareAsync(') >= 0) return false;
  const hostAt = src.indexOf('async function shareHostedScorePdf(');
  const end = src.indexOf('export async function shareScorePdf(', hostAt);
  if (hostAt < 0 || end < 0) return false;
  const host = src.slice(hostAt, end);
  if (host.indexOf('shareFile(uri, SCORE_PDF_MIME_TYPE,') < 0) return false;
  const rest = src.slice(end);
  return rest.indexOf('shareFile(uri, SCORE_PDF_MIME_TYPE,') >= 0;
}

/** THE TAKE AND PRACTICE-VIDEO HAND-OVERS ALSO ROUTE THROUGH THE NEW MODULE. */
export function takeAndVideoRouteThroughNewShare(takeSource: string, videoSource: string): boolean {
  const take = maskComments(takeSource);
  const video = maskComments(videoSource);
  if (take.indexOf("from '../../modules/notesnap-share'") < 0) return false;
  if (video.indexOf("from '../../modules/notesnap-share'") < 0) return false;
  if (take.indexOf('Sharing.shareAsync(') >= 0) return false;
  if (video.indexOf('Sharing.shareAsync(') >= 0) return false;
  return take.indexOf('shareFile(fileUri,') >= 0 && video.indexOf('shareFile(fileUri,') >= 0;
}
