/**
 * shareStaging.ts — WHERE A SHARED FILE LIVES, AND HOW MUCH BOTTOM ROOM A SHEET
 * GIVES THE SYSTEM NAVIGATION BAR (vc82).
 *
 * PURE: strings and numbers in, strings and numbers out. Tier1-compiled, so the
 * device halves (`scorePdfDevice.ts`, `takeSendDevice.ts`) and the sheet
 * (`PracticeVideoSendToSheet.tsx`) all take their answer from ONE derivation.
 */

/**
 * THE SHARE STAGING ROOT (vc82 — the root cause of the Gmail "Failed to download
 * the attachment" repeat).
 *
 * A shared file is handed to the receiver as a `content://` URI from the NoteSnap
 * FileProvider, and the receiver (Gmail) re-opens that URI ASYNCHRONOUSLY — once
 * when it attaches the file to the draft, and AGAIN when the attachment chip is
 * tapped. Staging the file in `FileSystem.cacheDirectory` pointed that URI at the
 * ONE directory Android is free to reclaim at any moment (and the one an app
 * update wipes). The file therefore belongs in the app's PERSISTENT documents
 * directory, which `notesnap_share_paths.xml` already maps as `files-path`.
 * Cache is only a fallback for a platform that reports no documents directory.
 */
export function shareStagingRoot(
  documentDirectory: unknown,
  cacheDirectory: unknown,
): string {
  const doc = typeof documentDirectory === 'string' ? documentDirectory : '';
  if (doc.length > 0) return doc;
  return typeof cacheDirectory === 'string' ? cacheDirectory : '';
}

/** `<persistent root><name>/` — the directory a shared file is staged in. */
export function shareStagingDir(
  name: unknown,
  documentDirectory: unknown,
  cacheDirectory: unknown,
): string {
  const dir = typeof name === 'string' ? name : 'notesnap-share';
  return `${shareStagingRoot(documentDirectory, cacheDirectory)}${dir}/`;
}

/**
 * THE BOTTOM CLEARANCE FOR A FULL-SCREEN SHEET'S SCROLL CONTENT + FOOTER (vc82,
 * owner device pass vc80 Step 1).
 *
 * The owner saw the Chords / Timing / The ending pills clipped behind the
 * Android 3-button nav bar (~48 dp) while gesture nav (~24 dp) hid it. The
 * reported `insets.bottom` is used when it is larger; on Android it is floored
 * at 48 dp so BOTH nav modes clear the bar even when the modal window reports a
 * zero inset. iOS keeps the reported inset exactly.
 */
export function sheetBottomInset(insetBottom: unknown, platform: unknown): number {
  const raw =
    typeof insetBottom === 'number' && Number.isFinite(insetBottom) && insetBottom > 0
      ? insetBottom
      : 0;
  if (platform === 'android') return Math.max(raw, 48);
  return raw;
}
