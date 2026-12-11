/**
 * orientationLockNames.ts — THE NAMES OF THE INSTALLED ENUM'S LOCKS (vc70).
 *
 * WHY A NAME TRAVELS THROUGH THE PURE MODULES, AND THE MEMBER IS TAKEN AT THE
 * BOUNDARY. `expo-screen-orientation` cannot be imported by anything the tier1
 * gate runs: that gate compiles into `/tmp` and runs under plain `node`, with no
 * `node_modules` at all, so one bare package import inside a service breaks every
 * suite on a machine that has none. So the pure plan (`services/scoreWindow.ts`)
 * carries the NAME of a lock, and the call site resolves it against the INSTALLED
 * enum — `ScreenOrientation.OrientationLock[name]`, a typed index that yields the
 * real member (`OrientationLock.ALL`). Nothing but a member is ever handed to
 * `lockAsync`.
 *
 * WHY A CLOSED UNION AND NOT `string`. The value that cost five builds was the
 * string `'ALL_BUT_UPSIDE_DOWN'`: it type-checked through a cast, and
 * `expo-screen-orientation@8.0.4` refused it in JavaScript before the native call
 * (`build/ScreenOrientation.js:22-29`, `TypeError: Invalid Orientation Lock`),
 * while every call site swallowed the throw. A name outside this union does not
 * compile, and `ALL_BUT_UPSIDE_DOWN` is not in it.
 *
 * `scripts/vc70OrientationLock.test.ts` asserts every name here IS a key of the
 * INSTALLED enum and resolves to a number, so drift in the package turns that
 * suite red rather than silently shipping an unresolvable name.
 */

/**
 * The lock names this app may take. `OTHER` and `UNKNOWN` are members of the
 * package's enum but are NOT locks it accepts — its own `supportsOrientationLock`
 * excludes exactly those two (`android/…/enums/OrientationLock.kt:36-38`).
 */
export type OrientationLockName =
  | 'DEFAULT'
  | 'ALL'
  | 'PORTRAIT'
  | 'PORTRAIT_UP'
  | 'PORTRAIT_DOWN'
  | 'LANDSCAPE'
  | 'LANDSCAPE_LEFT'
  | 'LANDSCAPE_RIGHT';

/** The same list as a value, for validation and for the suite that pins it. */
export const RESTORABLE_LOCK_NAMES: readonly OrientationLockName[] = [
  'DEFAULT',
  'ALL',
  'PORTRAIT',
  'PORTRAIT_UP',
  'PORTRAIT_DOWN',
  'LANDSCAPE',
  'LANDSCAPE_LEFT',
  'LANDSCAPE_RIGHT',
];

/** Is this a lock name this app may take? (A value, not a lock.) */
export function asOrientationLockName(value: unknown): OrientationLockName | null {
  if (typeof value !== 'string') return null;
  return RESTORABLE_LOCK_NAMES.find((name) => name === value) ?? null;
}

/**
 * THE RESTORE PATH'S OTHER HALF (vc70).
 *
 * `getOrientationLockAsync()` answers the enum's NUMBER, not a string. The old
 * restore tested `typeof lock === 'string'`, which no answer can satisfy, so the
 * previous lock was never put back — the fallback constant was used every time.
 * This turns that number back into a name, asking the caller for the installed
 * enum's value of each name (`lockValueOf`), so the mapping is never a copy of the
 * package's numbering.
 */
export function orientationLockName(
  value: unknown,
  lockValueOf: (name: OrientationLockName) => number,
): OrientationLockName | null {
  if (typeof value !== 'number') return null;
  return RESTORABLE_LOCK_NAMES.find((name) => lockValueOf(name) === value) ?? null;
}
