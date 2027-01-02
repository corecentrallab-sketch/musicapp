/**
 * vc82DeviceFixes.test.ts — the two vc82 device-pass fixes, guard + mutation probes.
 *
 * 1. "Send your practice" bottom inset (3-button AND gesture nav).
 * 2. Shared file staged in persistent storage + native non-zero read proof
 *    (Gmail "Failed to download the attachment").
 */
declare const require: (name: string) => any;
declare const console: { log(...args: unknown[]): void };
declare const process: { cwd(): string };

const fs = require('fs');
const path = require('path');
import { shareStagingDir, shareStagingRoot, sheetBottomInset } from '../src/services/shareStaging';
import {
  SCORE_DEVICE_PATH,
  SHARE_MODULE_KOTLIN_PATH,
  SHEET_PATH,
  TAKE_DEVICE_PATH,
  nativeShareVerifiesReadableBytes,
  shareStagingIsPersistent,
  sheetBottomInsetOnContainer,
} from '../src/services/vc82DeviceFixesContract';

const ROOT = process.cwd();

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error('FAIL: ' + msg);
  console.log('  ok  ' + msg);
}

function mutate(src: string, from: string, to: string): string {
  if (src.indexOf(from) < 0) throw new Error('mutation anchor missing: ' + from);
  return src.replace(from, to);
}

const sheet = read(SHEET_PATH);
const scoreDevice = read(SCORE_DEVICE_PATH);
const takeDevice = read(TAKE_DEVICE_PATH);
const kotlin = read(SHARE_MODULE_KOTLIN_PATH);

// ── 1. the inset helpers, both nav modes ────────────────────────────────────
console.log('\n1. sheetBottomInset: 3-button (~48) and gesture (~24) nav both clear');
assert(sheetBottomInset(48, 'android') === 48, '3-button nav inset 48 dp is used as reported');
assert(sheetBottomInset(24, 'android') === 48, 'gesture nav 24 dp is floored to 48 dp on Android');
assert(sheetBottomInset(0, 'android') === 48, 'a zero reported inset still clears the 3-button bar (48 dp)');
assert(sheetBottomInset(0, 'ios') === 0, 'iOS keeps the reported inset (no Android floor)');
assert(sheetBottomInset(34, 'ios') === 34, 'iOS reported inset is used as-is');

// ── 2. the sheet wires that inset onto the scroll content + footer ───────────
console.log('\n2. the sheet insets the scroll content and the pinned footer');
assert(sheetBottomInsetOnContainer(sheet), 'the real source insets scroll content + footer');
assert(
  !sheetBottomInsetOnContainer(mutate(sheet, 'contentContainerStyle={[styles.body, { paddingBottom: 24 + bottomInset }]}', 'contentContainerStyle={styles.body}')),
  'probe: dropping the inset from the scroll content fails the guard',
);
assert(
  !sheetBottomInsetOnContainer(mutate(sheet, 'style={[styles.footer, { paddingBottom: 12 + bottomInset }]}', 'style={styles.footer}')),
  'probe: dropping the inset from the footer fails the guard',
);
assert(
  !sheetBottomInsetOnContainer(mutate(sheet, 'sheetBottomInset(insets.bottom, Platform.OS)', '0')),
  'probe: replacing the inset derivation with 0 fails the guard',
);

// ── 3. shared files are staged in persistent storage ────────────────────────
console.log('\n3. shared files are staged in the persistent documents directory');
assert(shareStagingIsPersistent(scoreDevice), 'scorePdfDevice stages in documentDirectory via shareStagingDir');
assert(shareStagingIsPersistent(takeDevice), 'takeSendDevice stages in documentDirectory via shareStagingDir');
assert(
  !shareStagingIsPersistent(mutate(scoreDevice, 'FileSystem.documentDirectory', 'FileSystem.cacheDirectory')),
  'probe: staging the score PDF back in the cache directory fails the guard',
);
assert(
  !shareStagingIsPersistent(mutate(takeDevice, 'FileSystem.documentDirectory', 'FileSystem.cacheDirectory')),
  'probe: staging the take PDF back in the cache directory fails the guard',
);
assert(
  shareStagingRoot('/data/user/0/app/files/', '/data/user/0/app/cache/') === '/data/user/0/app/files/',
  'the persistent root wins over the cache root',
);
assert(
  shareStagingRoot(null, '/data/user/0/app/cache/') === '/data/user/0/app/cache/',
  'cache is only a fallback when no documents directory exists',
);
assert(
  shareStagingDir('notesnap-pdfs', '/data/user/0/app/files/', '/data/user/0/app/cache/') ===
    '/data/user/0/app/files/notesnap-pdfs/',
  'shareStagingDir builds <persistent root><name>/',
);

// ── 4. the native hand-over proves readable non-zero bytes before the chooser ─
console.log('\n4. NoteSnapShare proves the content URI reads non-zero bytes before the chooser');
assert(nativeShareVerifiesReadableBytes(kotlin), 'the real Kotlin source verifies bytes before createChooser');
assert(
  !nativeShareVerifiesReadableBytes(mutate(kotlin, 'if (!file.isFile || file.length() <= 0L) {', 'if (false) {')),
  'probe: dropping the non-zero length check fails the guard',
);
assert(
  !nativeShareVerifiesReadableBytes(mutate(kotlin, 'val probed = probeStream.use { input -> input.read(ByteArray(5)) }', 'val probed = 1')),
  'probe: dropping the content-URI read probe fails the guard',
);

console.log('\nvc82 device fixes: all checks passed');
