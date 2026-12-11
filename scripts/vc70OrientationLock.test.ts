/**
 * vc70 — THE ORIENTATION LOCK THAT NEVER REACHED ANDROID.
 *
 * THE OWNER'S REPORT (steps 2, 19, 19b): with the phone's auto-rotate switch OFF,
 * opening a score and turning the phone sideways changed nothing, and closing the
 * reader did not put the app back upright. vc69's Play note said the score followed
 * the phone. It did not.
 *
 * WHY. Every lock the app took was the STRING `'ALL_BUT_UPSIDE_DOWN'` (or
 * `'PORTRAIT_UP'`), cast to `OrientationLock` at the call site. The pinned wrapper
 * (`expo-screen-orientation@8.0.4`, `build/ScreenOrientation.js:22-29`) validates
 * the value against `Object.values(OrientationLock)` and throws
 * `TypeError: Invalid Orientation Lock` BEFORE the native call — and that enum has
 * no `ALL_BUT_UPSIDE_DOWN` member at all. Every call site swallowed the throw, so
 * no lock was ever applied, in any build. The second half: `getOrientationLockAsync()`
 * answers the enum's NUMBER, but the restore path tested `typeof lock === 'string'`,
 * so the previous lock was never restored either.
 *
 * WHAT THIS SUITE PINS — nothing before it could fail:
 *   1. EVERY NAME IS A REAL MEMBER. Each name the app can ask for is a key of the
 *      INSTALLED enum and resolves to a number through it. The old string is
 *      asserted NOT to be a key, so putting it back turns this red.
 *   2. THE REAL CALL. The installed `lockAsync` is loaded and executed against a
 *      stubbed native module: the app's resolved members must RESOLVE and must
 *      arrive at native; the old strings must REJECT and must arrive nowhere. A
 *      swallowed throw cannot pass this — the call is asserted to have happened.
 *   3. THE RESTORE. The number the service answers is turned back into a lock and
 *      put back, and an unreadable one restores the app's own upright lock.
 *   4. NO CAST, NO LITERAL, NO SILENT CATCH. The call sites resolve a member with a
 *      typed index into the installed enum, never a cast, never a literal, and
 *      report a failure instead of swallowing it.
 *
 * The installed package must be present: this suite's whole subject is what is
 * INSTALLED. Without `node_modules` it fails loudly rather than passing blind.
 */
import { maskComments } from '../src/services/modalBackContract';
import { APP_ORIENTATION_LOCK } from '../src/services/landscapeLayout';
import type { OrientationLockName } from '../src/services/orientationLockNames';
import {
  RESTORABLE_LOCK_NAMES,
  orientationLockName,
} from '../src/services/orientationLockNames';
import {
  SCORE_WINDOW_ORIENTATION_LOCK,
  SCORE_WINDOW_RESTORE_LOCK,
  scoreWindowOrientationPlan,
} from '../src/services/scoreWindow';

// The tier1 tsconfig compiles with `types: []`, so there are no Node typings —
// same convention as the repo's other source-scan suites.
declare const require: (name: string) => any;
declare const process: { cwd(): string; exit(code: number): void };
declare const console: { log(...args: unknown[]): void };

const fs = require('fs');
const path = require('path');

let failures = 0;
function ok(name: string, condition: boolean, detail?: string): void {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const root = process.cwd();
function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

const ENUM_MODULE = path.join(
  root,
  'node_modules/expo-screen-orientation/build/ScreenOrientation.types.js',
);
const WRAPPER_MODULE = path.join(
  root,
  'node_modules/expo-screen-orientation/build/ScreenOrientation.js',
);

if (!fs.existsSync(ENUM_MODULE) || !fs.existsSync(WRAPPER_MODULE)) {
  console.log(
    'FAIL expo-screen-orientation is not installed — this suite asserts against the INSTALLED enum',
  );
  process.exit(1);
}

/** The installed enum, exactly as the package's own `lockAsync` reads it. */
const { OrientationLock } = require(ENUM_MODULE);

/**
 * What the call sites do: `ScreenOrientation.OrientationLock[name]`. Typed by the
 * name union, so a name that is not one of ours does not type-check — the same
 * guarantee the call sites get.
 */
const lockValueOf = (name: OrientationLockName): number => OrientationLock[name];

/** The same index, for a name that is NOT ours (the defect's value). */
const memberOrUndefined = (name: string): unknown => OrientationLock[name];

// ─────────────────────────────────────────────────────────────────────────────
console.log('vc70/1 — EVERY LOCK NAME RESOLVES TO A MEMBER OF THE INSTALLED ENUM');
// ─────────────────────────────────────────────────────────────────────────────

ok(
  'the installed enum was actually loaded',
  OrientationLock.ALL === 1 && OrientationLock.PORTRAIT_UP === 3,
  `ALL=${String(OrientationLock.ALL)} PORTRAIT_UP=${String(OrientationLock.PORTRAIT_UP)}`,
);

ok(
  'the app-wide lock (App.tsx startup) resolves to a real member — OrientationLock.ALL',
  lockValueOf(APP_ORIENTATION_LOCK) === OrientationLock.ALL,
  `APP_ORIENTATION_LOCK=${APP_ORIENTATION_LOCK} -> ${String(lockValueOf(APP_ORIENTATION_LOCK))}`,
);
ok(
  'the score window lock resolves to a real member',
  lockValueOf(SCORE_WINDOW_ORIENTATION_LOCK) === OrientationLock.ALL,
  `SCORE_WINDOW_ORIENTATION_LOCK=${SCORE_WINDOW_ORIENTATION_LOCK} -> ${String(lockValueOf(SCORE_WINDOW_ORIENTATION_LOCK))}`,
);
ok(
  'the restore lock resolves to a real member — OrientationLock.PORTRAIT_UP (step 19b)',
  lockValueOf(SCORE_WINDOW_RESTORE_LOCK) === OrientationLock.PORTRAIT_UP,
  `SCORE_WINDOW_RESTORE_LOCK=${SCORE_WINDOW_RESTORE_LOCK} -> ${String(lockValueOf(SCORE_WINDOW_RESTORE_LOCK))}`,
);
ok(
  'the score window opens sensor-driven (ALL), so the score follows the phone with auto-rotate OFF',
  SCORE_WINDOW_ORIENTATION_LOCK === 'ALL' && APP_ORIENTATION_LOCK === 'ALL',
);

// EVERY name this app can ever ask for must exist in the installed enum: a name
// that does not would resolve to `undefined` and be refused at runtime.
const missing = RESTORABLE_LOCK_NAMES.filter((name) => typeof lockValueOf(name) !== 'number');
ok(
  'every lock name this app can ask for exists in the installed enum',
  missing.length === 0,
  `not in the installed enum: ${missing.join(', ')}`,
);
ok(
  'the name list is complete for the package (no restorable member is missing)',
  // `OTHER` and `UNKNOWN` are members the package refuses as locks; every other
  // member must be in our list, or a previous lock could not be restored.
  // The package's member NAMES are the string values of the enum object (a numeric
  // enum also stores the reverse mapping, so `Object.values` holds numbers too).
  (Object.values(OrientationLock).filter((v) => typeof v === 'string') as string[])
    .filter((name) => name !== 'OTHER' && name !== 'UNKNOWN')
    .every((name) => RESTORABLE_LOCK_NAMES.some((ours) => ours === name)),
  `our list: ${RESTORABLE_LOCK_NAMES.join(', ')}`,
);

// THE MUTATION FACT: the old value is not a member, which is why the package threw.
ok(
  "the old string 'ALL_BUT_UPSIDE_DOWN' does NOT resolve to a member (the vc69 defect)",
  memberOrUndefined('ALL_BUT_UPSIDE_DOWN') === undefined,
  `resolved to ${String(memberOrUndefined('ALL_BUT_UPSIDE_DOWN'))}`,
);
ok(
  'a lock NAME is a key into the enum, not a lock VALUE — the value is its number',
  lockValueOf('PORTRAIT_UP') === 3 && lockValueOf('ALL') === 1,
  `PORTRAIT_UP -> ${String(lockValueOf('PORTRAIT_UP'))}`,
);

// ─────────────────────────────────────────────────────────────────────────────
console.log('vc70/2 — THE RESTORE PATH READS A NUMBER, NOT A STRING');
// ─────────────────────────────────────────────────────────────────────────────

// `getOrientationLockAsync()` answers the enum's number. The old read required a
// string, so nothing was ever restored.
ok(
  'the number the service answers is turned back into the previous lock',
  orientationLockName(OrientationLock.PORTRAIT_UP, lockValueOf) === 'PORTRAIT_UP' &&
    orientationLockName(OrientationLock.LANDSCAPE_LEFT, lockValueOf) === 'LANDSCAPE_LEFT' &&
    orientationLockName(OrientationLock.DEFAULT, lockValueOf) === 'DEFAULT',
  `3 -> ${String(orientationLockName(3, lockValueOf))}`,
);
ok(
  'a previous lock found on open is put back exactly',
  scoreWindowOrientationPlan('PORTRAIT_UP').close === 'PORTRAIT_UP' &&
    scoreWindowOrientationPlan('LANDSCAPE_LEFT').close === 'LANDSCAPE_LEFT',
);
ok(
  'an unreadable / unset previous lock restores the app lock (step 19b)',
  scoreWindowOrientationPlan(null).close === SCORE_WINDOW_RESTORE_LOCK &&
    scoreWindowOrientationPlan(undefined).close === SCORE_WINDOW_RESTORE_LOCK &&
    scoreWindowOrientationPlan({}).close === SCORE_WINDOW_RESTORE_LOCK &&
    scoreWindowOrientationPlan(NaN).close === SCORE_WINDOW_RESTORE_LOCK &&
    // A raw NUMBER is not a name: the call site must convert it first, which is
    // exactly what the restore path now does.
    scoreWindowOrientationPlan(OrientationLock.LANDSCAPE_LEFT).close ===
      SCORE_WINDOW_RESTORE_LOCK,
);
ok(
  "OTHER / UNKNOWN / the old string are not restorable locks",
  orientationLockName(OrientationLock.OTHER, lockValueOf) === null &&
    orientationLockName(OrientationLock.UNKNOWN, lockValueOf) === null &&
    scoreWindowOrientationPlan('OTHER').close === SCORE_WINDOW_RESTORE_LOCK &&
    scoreWindowOrientationPlan('ALL_BUT_UPSIDE_DOWN').close === SCORE_WINDOW_RESTORE_LOCK,
);
ok(
  'every plan value resolves to a member of the installed enum',
  typeof lockValueOf(scoreWindowOrientationPlan(null).open) === 'number' &&
    typeof lockValueOf(scoreWindowOrientationPlan(null).close) === 'number' &&
    typeof lockValueOf(scoreWindowOrientationPlan('LANDSCAPE_RIGHT').close) === 'number',
);

// ─────────────────────────────────────────────────────────────────────────────
console.log('vc70/3 — THE REAL lockAsync IS CALLED, AND THE OLD VALUE IS REFUSED BY IT');
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The INSTALLED wrapper, executed. Its own code is used unmodified; only its three
 * imports are stubbed (a mocked native module is what the brief allows). Babel turns
 * its ESM into CommonJS so plain `node` can run it — no bundler, no emulator.
 */
function loadInstalledWrapper(record: number[]): any {
  const babel = require(path.join(root, 'node_modules/@babel/core'));
  const wrapperSrc = fs.readFileSync(WRAPPER_MODULE, 'utf8');
  const transformed = babel.transformSync(wrapperSrc, {
    filename: WRAPPER_MODULE,
    babelrc: false,
    configFile: false,
    plugins: [path.join(root, 'node_modules/@babel/plugin-transform-modules-commonjs')],
  }).code as string;

  const nativeModule = {
    lockAsync: async (lock: number): Promise<void> => {
      record.push(lock);
    },
    getOrientationLockAsync: async (): Promise<number> => OrientationLock.PORTRAIT_UP,
  };
  const stubs: Record<string, unknown> = {
    'expo-modules-core': {
      Platform: { OS: 'android' },
      UnavailabilityError: class UnavailabilityError extends Error {},
      EventEmitter: class {
        addListener(): { remove(): void } {
          return { remove(): void {} };
        }
      },
    },
    'react-native': {
      Dimensions: {
        get: () => ({ width: 400, height: 800 }),
        addEventListener: () => ({ remove(): void {} }),
      },
    },
    './ExpoScreenOrientation': { __esModule: true, default: nativeModule },
    './ScreenOrientation.types': require(ENUM_MODULE),
  };
  const moduleObject: { exports: any } = { exports: {} };
  const req = (name: string): unknown => {
    if (!(name in stubs)) throw new Error(`unexpected import from the installed wrapper: ${name}`);
    return stubs[name];
  };
  new Function('exports', 'require', 'module', '__filename', '__dirname', transformed)(
    moduleObject.exports,
    req,
    moduleObject,
    WRAPPER_MODULE,
    path.dirname(WRAPPER_MODULE),
  );
  return moduleObject.exports;
}

async function rejection(fn: () => Promise<void>): Promise<unknown> {
  try {
    await fn();
    return null;
  } catch (error) {
    return error;
  }
}

(async () => {
  const wrapperSrc = read('node_modules/expo-screen-orientation/build/ScreenOrientation.js');
  ok(
    "the harness drives the package's OWN guard, not a copy of it",
    wrapperSrc.indexOf('orientationLocks.includes(orientationLock)') >= 0 &&
      wrapperSrc.indexOf('Object.values(OrientationLock)') >= 0 &&
      wrapperSrc.indexOf('Invalid Orientation Lock') >= 0,
    'the installed wrapper no longer validates this way — re-read it before trusting this suite',
  );

  const calls: number[] = [];
  const installed = loadInstalledWrapper(calls);
  ok(
    'the installed lockAsync was loaded and is callable',
    typeof installed.lockAsync === 'function' &&
      typeof installed.getOrientationLockAsync === 'function',
  );

  const appLock = lockValueOf(APP_ORIENTATION_LOCK) as number;
  const appLockError = await rejection(() => installed.lockAsync(appLock));
  ok(
    'the app-wide lock RESOLVES and reaches the native module',
    appLockError === null && calls.length === 1 && calls[0] === appLock,
    `error=${String(appLockError)} calls=${JSON.stringify(calls)}`,
  );

  const windowLock = lockValueOf(scoreWindowOrientationPlan(null).open);
  const windowLockError = await rejection(() => installed.lockAsync(windowLock));
  ok(
    'the score window lock RESOLVES and reaches the native module',
    windowLockError === null && calls.length === 2 && calls[1] === windowLock,
    `error=${String(windowLockError)} calls=${JSON.stringify(calls)}`,
  );

  // THE RESTORE, end to end: read the previous lock from the service (the mock
  // answers a NUMBER, as the real one does), convert, plan, lock it back.
  const priorLock = orientationLockName(await installed.getOrientationLockAsync(), lockValueOf);
  const plan = scoreWindowOrientationPlan(priorLock);
  const restoreError = await rejection(() => installed.lockAsync(lockValueOf(plan.close)));
  ok(
    'the previous lock is put back on close, through the real lockAsync',
    restoreError === null &&
      calls.length === 3 &&
      calls[2] === OrientationLock.PORTRAIT_UP &&
      priorLock === 'PORTRAIT_UP',
    `error=${String(restoreError)} calls=${JSON.stringify(calls)} prior=${String(priorLock)}`,
  );

  // THE DEFECT, proven against the installed code: this is what every build did.
  const before = calls.length;
  const oldOpenError = await rejection(() => installed.lockAsync('ALL_BUT_UPSIDE_DOWN'));
  ok(
    "the old string 'ALL_BUT_UPSIDE_DOWN' is REFUSED by the installed lockAsync (vc69's defect)",
    oldOpenError instanceof TypeError &&
      /Invalid Orientation Lock/.test(String((oldOpenError as Error).message)),
    `error=${String(oldOpenError)}`,
  );
  ok(
    'a refused lock never reaches the native module (so nothing rotated, silently)',
    calls.length === before,
    `native calls went from ${before} to ${calls.length}`,
  );

  // The old RESTORE value is subtler, and worth pinning exactly: a numeric enum also
  // stores the reverse mapping, so `'PORTRAIT_UP'` IS one of the enum object's values
  // and the JS guard lets the name through — it reaches native as a STRING, which the
  // native enum (an Int) cannot convert. Either way it is not a lock, and the catch
  // hid it.
  const oldRestoreError = await rejection(() => installed.lockAsync('PORTRAIT_UP'));
  ok(
    'the old restore string is not a lock value — it reaches native as a string, not the enum number',
    oldRestoreError === null && typeof calls[calls.length - 1] !== 'number',
    `error=${String(oldRestoreError)} last native call=${String(calls[calls.length - 1])}`,
  );

  // ───────────────────────────────────────────────────────────────────────────
  console.log('vc70/4 — NO CAST, NO LITERAL, NO SILENT CATCH AT THE CALL SITES');
  // ───────────────────────────────────────────────────────────────────────────

  const callSites = [
    'App.tsx',
    'src/components/ScoreViewer.tsx',
    'src/components/FullScreenScore.tsx',
    'src/screens/PdfViewerScreen.tsx',
  ];
  for (const rel of callSites) {
    const src = maskComments(read(rel));
    ok(
      `${rel} resolves a member of the installed enum, never a cast`,
      src.indexOf('as unknown as ScreenOrientation.OrientationLock') < 0 &&
        src.indexOf('as unknown as OrientationLock') < 0 &&
        src.indexOf('ScreenOrientation.OrientationLock[') >= 0,
      'the cast that hid the invalid value for five builds is back, or the member is not resolved',
    );
    ok(
      `${rel} never passes a string literal to lockAsync`,
      src.indexOf('lockAsync(') >= 0 && !/lockAsync\(\s*['"]/.test(src),
      'a string literal is being handed to lockAsync',
    );
    ok(
      `${rel} reports a failed lock instead of swallowing it`,
      src.indexOf("console.warn('[orientation]") >= 0,
      'a silent catch is how a lock that never happened looked like a lock that worked',
    );
  }

  // The pure modules must stay free of the package, or the gate cannot run on a
  // machine without `node_modules` — the reason the name travels instead.
  for (const rel of [
    'src/services/scoreWindow.ts',
    'src/services/landscapeLayout.ts',
    'src/services/orientationLockNames.ts',
  ]) {
    const src = maskComments(read(rel));
    ok(
      `${rel} imports no expo module at runtime`,
      src.indexOf("from 'expo-screen-orientation'") < 0 && src.indexOf('require(') < 0,
      'a package import here breaks every tier1 suite on a machine without node_modules',
    );
  }

  const scoreWindowSrc = maskComments(read('src/services/scoreWindow.ts'));
  ok(
    'the restore path no longer tests for a string',
    scoreWindowSrc.indexOf("typeof priorLock === 'string'") < 0 &&
      scoreWindowSrc.indexOf("typeof lock === 'string'") < 0,
    'the string test is back — no previous lock can ever satisfy it',
  );

  console.log('');
  if (failures) {
    console.log(`vc70OrientationLock: ${failures} FAILED`);
    process.exit(1);
  }
  console.log('vc70OrientationLock: ALL PASSED');
})();
