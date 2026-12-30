/**
 * vc77GmailShare.test.ts — vc77 item 1: Gmail cannot open the shared 4-page PDF
 * (owner device pass vc76 step 3, 2026-12-30; repeat of vc75 Check 2).
 *
 * WHAT THIS SUITE PROVES:
 *   1. the local NoteSnap share module (Kotlin) sets ClipData.newUri on the
 *      ACTION_SEND intent before the chooser, carries FLAG_GRANT_READ_URI_PERMISSION,
 *      grants the read permission to the RESOLVED ACTION_SEND targets (never the
 *      chooser), grants com.google.android.gm explicitly inside a NameNotFoundException
 *      guard, passes the MIME type through and keeps the read flag on the chooser;
 *   2. scorePdfDevice.ts (hosted + ABC), takeSendDevice.ts and videoSendDevice.ts
 *      route through the module and no longer call Sharing.shareAsync;
 *   3. EVERY predicate FAILS on a mutated copy of the real source — the guard bites.
 *
 * Plain Node, no react-native, no network. Run with: npm run test:tier1
 */
declare const require: (name: string) => any;
declare const process: { cwd(): string; exit(code: number): void };
declare const console: { log(...args: unknown[]): void; error(...args: unknown[]): void };

const fs = require('fs');
const path = require('path');

import {
  PDF_DEVICE_PATH,
  SHARE_MODULE_KOTLIN_PATH,
  TAKE_SEND_DEVICE_PATH,
  VIDEO_SEND_DEVICE_PATH,
  chooserKeepsReadGrant,
  deviceHalfUsesNewShare,
  explicitGmailGrantGuarded,
  grantsGoToRecipients,
  mimeIsPassedThrough,
  readGrantOnIntent,
  shareIntentCarriesClipData,
  takeAndVideoRouteThroughNewShare,
} from '../src/services/vc77GmailShareContract';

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

const kotlin = read(SHARE_MODULE_KOTLIN_PATH);
const device = read(PDF_DEVICE_PATH);
const takeDevice = read(TAKE_SEND_DEVICE_PATH);
const videoDevice = read(VIDEO_SEND_DEVICE_PATH);

// ─── 1. THE MODULE SOURCE (positive) ─────────────────────────────────

console.log('\n=== 1. the NoteSnap share module sets ClipData + grants + guard ===');

assert(kotlin.length > 1000, 'the local share module Kotlin source exists');
assert(
  shareIntentCarriesClipData(kotlin),
  'the ACTION_SEND intent sets ClipData.newUri via setClipData before the chooser',
);
assert(readGrantOnIntent(kotlin), 'the ACTION_SEND intent carries FLAG_GRANT_READ_URI_PERMISSION');
assert(
  grantsGoToRecipients(kotlin),
  'grantUriPermission loops over queryIntentActivities(sendIntent), never the chooser',
);
assert(
  explicitGmailGrantGuarded(kotlin),
  'com.google.android.gm gets an explicit read grant guarded against NameNotFoundException',
);
assert(mimeIsPassedThrough(kotlin), 'setType(mimeType) + setTypeAndNormalize(mimeType) pass the MIME through');
assert(chooserKeepsReadGrant(kotlin), 'the chooser keeps FLAG_GRANT_READ_URI_PERMISSION');

// The module ships its own provider + paths and is autolinked.
const moduleConfig = read('modules/notesnap-share/expo-module.config.json');
const moduleManifest = read('modules/notesnap-share/android/src/main/AndroidManifest.xml');
const modulePaths = read('modules/notesnap-share/android/src/main/res/xml/notesnap_share_paths.xml');
assert(
  moduleConfig.indexOf('expo.modules.notesnapshare.NoteSnapShareModule') >= 0,
  'expo-module.config.json registers the NoteSnapShareModule class for autolinking',
);
assert(
  moduleManifest.indexOf('${applicationId}.notesnap.fileprovider') >= 0 &&
    moduleManifest.indexOf('grantUriPermissions="true"') >= 0,
  'the module manifest declares its own FileProvider authority with grantUriPermissions',
);
assert(
  modulePaths.indexOf('<cache-path') >= 0 && modulePaths.indexOf('<files-path') >= 0,
  'the provider paths cover the cache (PDFs) and files (practice video) directories',
);
assert(
  kotlin.indexOf('.notesnap.fileprovider') >= 0,
  'the module asks FileProvider for its own notesnap.fileprovider authority',
);

// ─── 2. THE DEVICE HALVES (positive) ─────────────────────────────────

console.log('\n=== 2. the device halves route through the new module ===');

assert(
  deviceHalfUsesNewShare(device),
  'scorePdfDevice.ts uses shareFile on the hosted AND ABC branches, with no Sharing.shareAsync',
);
assert(
  takeAndVideoRouteThroughNewShare(takeDevice, videoDevice),
  'takeSendDevice.ts and videoSendDevice.ts use shareFile, with no Sharing.shareAsync',
);

// ─── 3. MUTATION PROBES — each guard must bite ───────────────────────

console.log('\n=== 3. mutation probes — every guard fails on the defect ===');

// Drop setClipData entirely.
const noSetClip = mutate(kotlin, /\n\s*setClipData\([^\n]*\)\n/, '\n');
assert(noSetClip !== kotlin, 'mutation applied: setClipData line removed');
assert(!shareIntentCarriesClipData(noSetClip), 'mutation: dropping setClipData fails the ClipData guard');

// Drop ClipData.newUri.
const noNewUri = mutate(
  kotlin,
  'ClipData.newUri(ctx.contentResolver, "NoteSnap share", contentUri)',
  'null',
);
assert(noNewUri !== kotlin, 'mutation applied: ClipData.newUri removed');
assert(!shareIntentCarriesClipData(noNewUri), 'mutation: dropping ClipData.newUri fails the ClipData guard');

// Move ClipData after the chooser is built.
const clipLine = '        setClipData(ClipData.newUri(ctx.contentResolver, "NoteSnap share", contentUri))\n';
const movedClip = mutate(
  mutate(kotlin, clipLine, ''),
  '      val chooser = Intent.createChooser(sendIntent, dialogTitle)\n',
  '      val chooser = Intent.createChooser(sendIntent, dialogTitle)\n      sendIntent.setClipData(ClipData.newUri(ctx.contentResolver, "NoteSnap share", contentUri))\n',
);
assert(movedClip !== kotlin, 'mutation applied: ClipData moved after Intent.createChooser');
assert(
  !shareIntentCarriesClipData(movedClip),
  'mutation: ClipData set after the chooser fails the ClipData guard',
);

// Drop the read flag on the send intent.
const noSendFlag = mutate(
  kotlin,
  '        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)\n',
  '        addFlags(0)\n',
);
assert(noSendFlag !== kotlin, 'mutation applied: read flag dropped from the send intent');
assert(!readGrantOnIntent(noSendFlag), 'mutation: dropping the send-intent read flag fails the read-grant guard');

// Query the chooser instead of the send intent (the expo-sharing 13.0.1 defect).
const queriesChooser = mutate(kotlin, /queryIntentActivities\(\s*sendIntent,/, 'queryIntentActivities(chooserIntent,');
assert(queriesChooser !== kotlin, 'mutation applied: queryIntentActivities handed the chooser intent');
assert(
  !grantsGoToRecipients(queriesChooser),
  'mutation: querying the chooser intent fails the recipient-grant guard',
);

// Drop the grant loop.
const noGrantLoop = mutate(kotlin, 'resInfoList.forEach', 'resInfoList.none');
assert(noGrantLoop !== kotlin, 'mutation applied: grant loop removed');
assert(!grantsGoToRecipients(noGrantLoop), 'mutation: dropping the grant loop fails the recipient-grant guard');

// Drop the explicit Gmail grant.
const noGmail = mutate(kotlin, '"com.google.android.gm"', '"com.example.other"');
assert(noGmail !== kotlin, 'mutation applied: Gmail package name replaced');
assert(!explicitGmailGrantGuarded(noGmail), 'mutation: dropping the Gmail grant fails the Gmail-grant guard');

// Drop the try/catch guard around the Gmail grant.
const unguardedGmail = mutate(kotlin, 'try {', 'run {');
assert(unguardedGmail !== kotlin, 'mutation applied: try block removed from the Gmail grant');
assert(
  !explicitGmailGrantGuarded(unguardedGmail),
  'mutation: an unguarded Gmail grant fails the NameNotFoundException guard',
);

// Drop the NameNotFoundException catch type.
const broadCatch = mutate(kotlin, /PackageManager\.NameNotFoundException/g, 'Exception');
assert(broadCatch !== kotlin, 'mutation applied: NameNotFoundException catch replaced');
assert(
  !explicitGmailGrantGuarded(broadCatch),
  'mutation: dropping NameNotFoundException fails the guard',
);

// Drop setType(mimeType).
const typedWrong = mutate(kotlin, 'setType(mimeType)', 'setType("*/*")');
assert(typedWrong !== kotlin, 'mutation applied: setType no longer uses the passed mimeType');
assert(!mimeIsPassedThrough(typedWrong), 'mutation: hard-coded MIME fails the MIME guard');

// Drop the chooser read flag.
const chooserNoFlag = mutate(
  kotlin,
  'chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)',
  'chooser.addFlags(0)',
);
assert(chooserNoFlag !== kotlin, 'mutation applied: chooser read flag dropped');
assert(!chooserKeepsReadGrant(chooserNoFlag), 'mutation: dropping the chooser flag fails the chooser guard');

// Restore Sharing.shareAsync in scorePdfDevice.ts.
const restoredShareAsync = mutate(
  device,
  'await shareFile(uri, SCORE_PDF_MIME_TYPE, `${title} — full score (PDF)`);',
  'await Sharing.shareAsync(uri, { mimeType: SCORE_PDF_MIME_TYPE, dialogTitle: `${title} — full score (PDF)` });',
);
assert(restoredShareAsync !== device, 'mutation applied: Sharing.shareAsync restored in the hosted branch');
assert(
  !deviceHalfUsesNewShare(restoredShareAsync),
  'mutation: restoring Sharing.shareAsync fails the device-half guard',
);

// Drop the ABC branch's shareFile call.
const abcNotRouted = mutate(
  device,
  'await shareFile(uri, SCORE_PDF_MIME_TYPE, `${input.title} — transposed score (PDF)`);',
  'await Sharing.shareAsync(uri, { mimeType: SCORE_PDF_MIME_TYPE });',
);
assert(abcNotRouted !== device, 'mutation applied: ABC branch back on Sharing.shareAsync');
assert(!deviceHalfUsesNewShare(abcNotRouted), 'mutation: unrouted ABC branch fails the device-half guard');

// Restore Sharing.shareAsync in takeSendDevice.ts / videoSendDevice.ts.
const takeRestored = mutate(
  takeDevice,
  "await shareFile(fileUri, 'application/pdf', title);",
  "await Sharing.shareAsync(fileUri, { mimeType: 'application/pdf' });",
);
assert(takeRestored !== takeDevice, 'mutation applied: take share back on Sharing.shareAsync');
assert(
  !takeAndVideoRouteThroughNewShare(takeRestored, videoDevice),
  'mutation: take path on shareAsync fails the take/video guard',
);

const videoRestored = mutate(
  videoDevice,
  'await shareFile(fileUri, mime, title);',
  'await Sharing.shareAsync(fileUri, { mimeType: mime });',
);
assert(videoRestored !== videoDevice, 'mutation applied: video share back on Sharing.shareAsync');
assert(
  !takeAndVideoRouteThroughNewShare(takeDevice, videoRestored),
  'mutation: video path on shareAsync fails the take/video guard',
);

// ─── SUMMARY ─────────────────────────────────────────────────────────

console.log(`\nvc77GmailShare: ${passes} passed, ${failures} failed`);
if (failures > 0) {
  console.error(`\n${failures} FAILURE(S)`);
  process.exit(1);
}
