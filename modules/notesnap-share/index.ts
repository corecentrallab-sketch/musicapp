import { requireOptionalNativeModule } from 'expo-modules-core';

interface NoteSnapShareNative {
  shareFile(fileUri: string, mimeType: string, dialogTitle: string): Promise<void>;
}

const NoteSnapShare = requireOptionalNativeModule<NoteSnapShareNative>('NoteSnapShare');

/**
 * Hand a local `file://` file to the OS share sheet through the NoteSnap share
 * module: the send intent carries ClipData + FLAG_GRANT_READ_URI_PERMISSION,
 * the read grant goes to every resolved ACTION_SEND target and explicitly to
 * com.google.android.gm, and the chooser keeps the read flag (vc77 item 1).
 */
export async function shareFile(
  fileUri: string,
  mimeType: string,
  dialogTitle: string,
): Promise<void> {
  if (!NoteSnapShare) {
    throw new Error('NoteSnapShare native module is unavailable on this platform.');
  }
  await NoteSnapShare.shareFile(fileUri, mimeType, dialogTitle);
}
