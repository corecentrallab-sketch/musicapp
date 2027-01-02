/**
 * vc82DeviceFixesContract.ts — THE SOURCE GUARDS for the two vc82 device-pass
 * fixes (owner pass on vc80, 2027-01-02: `vc80-DEVICE-PASS-2027-01-02.md`).
 *
 * 1. "Send your practice" sheet: the bottom inset must sit on the REAL screen
 *    container — the scroll content and the pinned footer — not on the modal
 *    frame alone (the frame-only inset left the Chords / Timing / The ending
 *    pills clipped behind the 3-button nav bar).
 * 2. Gmail "Failed to download the attachment": the shared file is staged in the
 *    app's PERSISTENT documents directory (never the reclaimable cache dir), and
 *    the native hand-over proves the file is non-empty and that the content URI
 *    it is about to hand over opens and yields bytes BEFORE the chooser exists.
 *
 * PURE: string in, boolean out. `scripts/vc82DeviceFixes.test.ts` feeds mutated
 * copies of the real sources to prove each predicate bites.
 */

/** Strip comments, so a guard is never satisfied by prose and never fails on one. */
function maskComments(source: string): string {
  return (typeof source === 'string' ? source : '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
}

export const SHEET_PATH = 'src/components/PracticeVideoSendToSheet.tsx';
export const SCORE_DEVICE_PATH = 'src/services/scorePdfDevice.ts';
export const TAKE_DEVICE_PATH = 'src/services/takeSendDevice.ts';
export const SHARE_MODULE_KOTLIN_PATH =
  'modules/notesnap-share/android/src/main/java/expo/modules/notesnapshare/NoteSnapShareModule.kt';

/** The sheet's bottom inset is on the scroll content AND the pinned footer. */
export function sheetBottomInsetOnContainer(sheet: string): boolean {
  const src = maskComments(sheet);
  if (src.indexOf('sheetBottomInset(insets.bottom, Platform.OS)') < 0) return false;
  if (src.indexOf('contentContainerStyle={[styles.body, { paddingBottom: 24 + bottomInset }]}') < 0) return false;
  if (src.indexOf('style={[styles.footer, { paddingBottom: 12 + bottomInset }]}') < 0) return false;
  // The frame must no longer be the ONLY carrier of the bottom inset.
  if (src.indexOf('paddingTop: insets.top, paddingBottom: insets.bottom') >= 0) return false;
  return true;
}

/** A device half stages its shared file in the PERSISTENT documents directory. */
export function shareStagingIsPersistent(device: string): boolean {
  const src = maskComments(device);
  if (src.indexOf('shareStagingDir(') < 0) return false;
  if (src.indexOf('FileSystem.documentDirectory') < 0) return false;
  // The cache-rooted staging literal must be gone.
  if (src.indexOf("cacheDirectory ?? ''") >= 0) return false;
  return true;
}

/** The native hand-over proves non-zero readable bytes before the chooser. */
export function nativeShareVerifiesReadableBytes(kotlin: string): boolean {
  const src = maskComments(kotlin);
  const lengthAt = src.indexOf('file.length() <= 0L');
  const openAt = src.indexOf('openInputStream(contentUri)');
  const readAt = src.indexOf('input.read(ByteArray(5))');
  const zeroAt = src.indexOf('probed <= 0');
  const chooserAt = src.indexOf('Intent.createChooser(');
  if (lengthAt < 0 || openAt < 0 || readAt < 0 || zeroAt < 0 || chooserAt < 0) return false;
  return lengthAt < chooserAt && openAt < chooserAt && readAt < chooserAt && zeroAt < chooserAt;
}
