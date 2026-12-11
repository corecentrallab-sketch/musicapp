/**
 * landscapeLayout.ts — R24: BOTH ORIENTATIONS, ON EVERY DEVICE (owner 12-01).
 *
 * THE OWNER'S WORDS: *"users need to be able to use landscape — especially on
 * tablets"* and *"it should do both portrait and landscape easily"*. The lock is
 * the easy half (`App.tsx` takes ONE both-ways lock — `OrientationLock.ALL`, a real
 * member of the installed enum since vc70 — for every device instead of pinning
 * phones upright and unlocking tablets, which was a no-op on a device with
 * auto-rotate off). This file is the hard half: a screen that was built for a tall
 * box has to survive a short one.
 *
 * WHAT BREAKS IN LANDSCAPE IS HEIGHT, NEVER WIDTH. A phone held sideways is
 * ~360dp tall and ~800dp wide, so every surface that stacks a header, a score and
 * a transport down the page runs out of room at the bottom first: the transport
 * (play/pause, the scrub bar) ends up below the fold, or a fixed-height accessory
 * panel (the scan's find bar, a footer) squeezes the score to a strip. That is
 * exactly the trade the design system forbids — Thumb-First says the transport
 * lives in the thumb zone, and Score-First says the score keeps the room.
 *
 * THE TWO RULES THIS MODULE ANSWERS, in one place so the screens cannot drift:
 *
 *   • THE SCORE IS MAXIMISED. `scoreHeight` is the window minus the safe-area
 *     insets, the header and the transport band — the rest belongs to the music,
 *     in both orientations. Nothing here ever returns a negative box.
 *   • THE TRANSPORT IS ANCHORED TO THE BOTTOM EDGE and is never smaller than the
 *     44dp touch target. `thumbZone` is the rectangle a thumb can reach without
 *     regripping: the bottom band, full width upright, and in landscape the
 *     right half of that band (the hands are on the edges, so the right thumb
 *     owns the bottom-right corner).
 *
 * PURE: no react, no react-native, no expo (see APP_ORIENTATION_LOCK for why the
 * lock travels as a NAME and is resolved to the enum member at the call site).
 * Asserted by scripts/r24Orientation.test.ts, together with the source scans that
 * prove each surface actually reads it.
 */
import type { OrientationLockName } from './orientationLockNames';

/** The design system's minimum touch target (44 pt). */
export const MIN_TOUCH_TARGET_DP = 44;

/**
 * THE APP-WIDE ORIENTATION LOCK (vc70): the NAME of a member of the installed
 * `OrientationLock` enum, resolved at the call site with
 * `ScreenOrientation.OrientationLock[APP_ORIENTATION_LOCK]` — the member itself,
 * never a string handed to `lockAsync`. Used by `App.tsx` at startup and by the
 * score window (`services/scoreWindow.SCORE_WINDOW_ORIENTATION_LOCK` is the same).
 *
 * WHAT THIS USED TO BE, AND WHY IT NEVER WORKED. It was the string
 * `'ALL_BUT_UPSIDE_DOWN'`, cast to `OrientationLock` at the call site on the belief
 * that "the native module accepts the name". It does not:
 * `expo-screen-orientation@8.0.4`'s `lockAsync` (`build/ScreenOrientation.js:22-29`)
 * checks the value against `Object.values(OrientationLock)` and throws
 * `TypeError: Invalid Orientation Lock` before the native call, and that enum has
 * no such member. The call site swallowed the throw, so every build shipped with
 * no app-wide lock at all. The name is now one this file cannot invent: it is a
 * closed union in `services/orientationLockNames.ts`, and
 * `scripts/vc70OrientationLock.test.ts` pins every name in it to the installed
 * enum.
 *
 * WHY `ALL`. `OrientationLock.ALL` (1) maps to `OrientationAttr.FullSensor` →
 * `ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR`
 * (`node_modules/expo-screen-orientation/android/…/enums/OrientationLock.kt:6`),
 * which follows the phone's sensor whatever the auto-rotate switch says — the
 * behaviour the owner asked for. `DEFAULT` maps to `UNSPECIFIED`, i.e. it defers
 * to that switch. The cost is that upside down is permitted too: the enum has no
 * "everything but upside down" member.
 */
export const APP_ORIENTATION_LOCK: OrientationLockName = 'ALL';

/** The score window's header: one line + the ✕, compact when the window is short. */
export const SCORE_HEADER_LANDSCAPE_DP = 44;
export const SCORE_HEADER_PORTRAIT_DP = 56;

/** The transport band (play/pause, scrub bar) at the bottom edge. */
export const TRANSPORT_BAND_LANDSCAPE_DP = 56;
export const TRANSPORT_BAND_PORTRAIT_DP = 64;

export interface WindowBox {
  width: number;
  height: number;
}

/** A rectangle in window coordinates, for the thumb zone. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Everything a surface needs to lay itself out in either orientation. */
export interface ScreenChrome {
  /** True when the window is wider than it is tall. */
  landscape: boolean;
  width: number;
  height: number;
  /** The header band the surface should give its own header. */
  headerHeight: number;
  /** The transport band's height — never below `MIN_TOUCH_TARGET_DP`. */
  transportHeight: number;
  /** THE SCORE'S BOX: window − insets − header − transport. Maximised, never negative. */
  scoreHeight: number;
  /** The transport is pinned to the bottom edge, in both orientations. */
  transportAnchoredBottom: true;
  /** Where a thumb can reach: the bottom band (right half when sideways). */
  thumbZone: Rect;
  /** The most a secondary panel (a find bar, a footer, a hint row) may take. */
  accessoryMaxHeight: number;
}

function positive(value: unknown): number | null {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

/** An inset is never negative and never more than a third of the window. */
function inset(value: unknown, height: number): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.min(Math.round(number), Math.round(height / 3));
}

/**
 * IS THIS WINDOW SIDEWAYS? Junk in (zero, negative, NaN, missing) is answered
 * "no" — an unmeasurable window is laid out as portrait, which is what the app
 * was built for, rather than as a landscape box that does not exist.
 */
export function isLandscapeWindow(box: WindowBox | null | undefined): boolean {
  const width = positive(box?.width);
  const height = positive(box?.height);
  if (width === null || height === null) return false;
  return width > height;
}

/**
 * THE LAYOUT, for the window the surface is actually in.
 *
 * `transportHeight` is the caller's own band height when it has one (a surface
 * with a taller scrub bar); it is clamped into `[44, half the usable height]` so
 * a stray number can neither shrink a control below the touch target nor eat the
 * score.
 */
export function screenChrome(input: {
  width: unknown;
  height: unknown;
  topInset?: unknown;
  bottomInset?: unknown;
  transportHeight?: unknown;
}): ScreenChrome {
  const width = Math.round(positive(input.width) ?? 0);
  const height = Math.round(positive(input.height) ?? 0);
  const landscape = isLandscapeWindow({ width, height });

  const top = inset(input.topInset, height);
  const bottom = inset(input.bottomInset, height);
  const usable = Math.max(0, height - top - bottom);

  const wantedHeader = landscape ? SCORE_HEADER_LANDSCAPE_DP : SCORE_HEADER_PORTRAIT_DP;
  const headerHeight = Math.max(0, Math.min(wantedHeader, Math.round(usable / 3)));

  const wantedTransport =
    positive(input.transportHeight) ??
    (landscape ? TRANSPORT_BAND_LANDSCAPE_DP : TRANSPORT_BAND_PORTRAIT_DP);
  const transportCeiling = Math.max(MIN_TOUCH_TARGET_DP, Math.round(usable / 2));
  const transportHeight = Math.min(
    Math.max(MIN_TOUCH_TARGET_DP, Math.round(wantedTransport)),
    transportCeiling,
  );

  // THE SCORE GETS EVERYTHING THAT IS LEFT (Score-First).
  const scoreHeight = Math.max(0, usable - headerHeight - transportHeight);

  const thumbZone: Rect = {
    x: landscape ? Math.round(width / 2) : 0,
    y: Math.max(0, height - bottom - transportHeight),
    width: landscape ? Math.round(width / 2) : width,
    height: transportHeight,
  };

  // A secondary panel may take at most a third of a short window (a third of a
  // landscape phone is ~120dp) and 40% of a tall one, and never less than two
  // touch targets.
  const accessoryMaxHeight = Math.max(
    MIN_TOUCH_TARGET_DP * 2,
    Math.round(height * (landscape ? 0.3 : 0.4)),
  );

  return {
    landscape,
    width,
    height,
    headerHeight,
    transportHeight,
    scoreHeight,
    transportAnchoredBottom: true,
    thumbZone,
    accessoryMaxHeight,
  };
}

/**
 * HOW TALL A VIDEO / IMAGE BOX MAY BE, so the transport under it still lands on
 * the same screen. Upright the caller's own height stands (a 220dp video frame is
 * a comfortable card); sideways it is capped to 60% of the score box, which
 * leaves the play/pause row and the scrub bar inside the visible area instead of
 * below the fold. Never more than the caller asked for, never negative.
 */
export function mediaHeightFor(chrome: ScreenChrome, preferred: unknown): number {
  const want = positive(preferred) ?? 0;
  if (!chrome.landscape) return want;
  const room = Math.max(MIN_TOUCH_TARGET_DP * 2, Math.round(chrome.scoreHeight * 0.6));
  return Math.max(0, Math.min(want, room));
}
