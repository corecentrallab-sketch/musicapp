/**
 * THE SECOND RETAILER DOOR — the Virtual Sheet Music search line under the
 * piece page's primary money CTA (audit F2).
 *
 * WHY IT EXISTS: Sheet Music Direct does not stock roughly 37% of the catalogue's
 * rows, so the primary "Search Official Published Editions" tap lands the user on
 * a retailer page that has nothing for that work. The backend already carries the
 * second door on every `/api/pieces` row — `affiliate_fallback_url`, a Virtual
 * Sheet Music SEARCH pre-filled with that row's own title and tagged
 * `af=notesnap` (signed, 30% own / 20% Hal Leonard, Alfred, Schott, 90-day
 * cookie) — and the app had never rendered it, so the second door earned nothing.
 *
 * HONESTY RULES (the same shape as the money CTA's own):
 *   • the app NEVER builds this URL, and never names the retailer's host
 *     either: the backend's string is validated here and rendered verbatim, so
 *     there is no second query builder to drift.
 *   • a URL that does not survive the affiliate check is treated as ABSENT — a
 *     second door that pays nobody is not a door, and shipping it silently is the
 *     D0 defect. It must be https and still carry `af=notesnap`.
 *   • no URL → NO LINE. Never a disabled link, never a placeholder.
 *   • the line is QUIET: it sits under the primary CTA and its disclosure, is a
 *     plain text link (not a second accent pill), and carries the shared
 *     `AFFILIATE_DISCLOSURE` OUTSIDE its own tap target.
 *   • it opens through the page's ONE in-app shell (`openInAppPurchase` →
 *     PurchaseWebView), so it inherits the disconnected notice, the http-error
 *     notice and the empty-URL notice the primary CTA already gets (F6).
 */
import { maskComments } from './modalBackContract';
import { OFFICIAL_EDITIONS_CTA_COMPONENT } from './v471bMoneyCta';

/** The quiet second-door label. One string, one place. */
export const VSM_FALLBACK_LABEL = "Can't find it? Search Virtual Sheet Music";

/** The retailer's own host is deliberately NOT named here — see below. */

/** The signed affiliate parameter the backend puts on every fallback URL. */
export const VSM_AFFILIATE_PARAM = 'af=notesnap';

/** The component that renders the door, and the screen that hosts it. */
export const VSM_DOOR_COMPONENT_FILE = 'src/components/OfficialEditionsCta.tsx';
export const VSM_DOOR_SCREEN_FILE = 'src/screens/PieceDetailScreen.tsx';

/** The style keys the layout guard pins (quiet link, full-width tap target). */
export const VSM_DOOR_BUTTON_STYLE = 'vsmFallbackBtn';
export const VSM_DOOR_TEXT_STYLE = 'vsmFallbackText';

/**
 * The query string of an https URL, without a `URL` polyfill (React Native's is
 * partial, and this module must run in plain Node under the gate too).
 */
function httpsQuery(url: string): string | null {
  if (!/^https:\/\/[^/?#]+/i.test(url)) return null;
  const q = url.indexOf('?');
  return q >= 0 ? url.slice(q + 1) : '';
}

/**
 * THE RESOLVER: the backend's `affiliate_fallback_url`, or null.
 *
 * Null when the value is not a string, is blank, is not https, or has lost
 * `af=notesnap` — each of those is a door that cannot be rendered honestly.
 *
 * The HOST is deliberately not checked: naming a retailer's host in the app is
 * the defect `purchaseCta`'s hardcoded-hostname guard exists for, and this URL is
 * the backend's own string, never ours to construct. `af=notesnap` is the part
 * that decides whether the tap pays us.
 */
export function vsmFallbackUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const url = raw.trim();
  if (url === '') return null;
  const query = httpsQuery(url);
  if (query === null) return null;
  const params = query.split('&').map((p) => p.trim().toLowerCase());
  if (params.indexOf(VSM_AFFILIATE_PARAM) < 0) return null;
  return url;
}

// ── source-scan predicates (the guard) ─────────────────────────────────────

/**
 * PREDICATE 1 — THE DOOR IS HOSTED ON THE PIECE PAGE.
 * "Defined but never rendered" looks identical to a fix in a component-only
 * scan, so the SCREEN must hand the row's own backend field to the CTA, on the
 * same tag that already wires the shared shell opener.
 */
export function vsmDoorIsHostedOnPiecePage(screenSource: string): boolean {
  if (typeof screenSource !== 'string' || screenSource.length < 5000) return false;
  const masked = maskComments(screenSource);
  const at = masked.indexOf(OFFICIAL_EDITIONS_CTA_COMPONENT);
  if (at < 0) return false;
  const tag = masked.slice(at, at + 700);
  if (!/fallbackUrl=\{/.test(tag)) return false;
  // The URL is the row's own backend field — never a query built here.
  if (tag.indexOf('affiliateFallbackUrl') < 0) return false;
  if (tag.indexOf('onOpen={openInAppPurchase}') < 0) return false;
  return true;
}

/**
 * PREDICATE 2 — THE DOOR OPENS THROUGH THE SAME SHELL AS THE PRIMARY.
 * The primary button and this line call the SAME `onOpen` the page hands the
 * component (which is `openInAppPurchase`, the PurchaseWebView opener), the line
 * is GATED on the resolved URL, and nothing here reaches the system browser.
 */
export function vsmDoorOpensTheSharedShell(componentSource: string): boolean {
  if (typeof componentSource !== 'string' || componentSource.length < 800) return false;
  const masked = maskComments(componentSource);
  if (masked.indexOf('{VSM_FALLBACK_LABEL}') < 0) return false;
  if (!/\{\s*fallback\s*\?/.test(masked)) return false;
  const calls = masked.match(/onPress=\{\(\)\s*=>\s*onOpen\(/g);
  if (!calls || calls.length < 2) return false;
  if (/Linking\.openURL/.test(masked)) return false;
  return true;
}

/**
 * PREDICATE 3 — THE DISCLOSURE IS OUTSIDE THE DOOR'S TAP TARGET.
 * The line is itself an affiliate action, so the shared disclosure must be on
 * the surface but NOT inside the pressable: tapping the small print must not buy
 * anything. (The same rule the v47.1 sheet card was fixed for.)
 */
export function vsmDisclosureIsOutsideTheDoor(componentSource: string): boolean {
  if (typeof componentSource !== 'string' || componentSource.length < 800) return false;
  const masked = maskComments(componentSource);
  const labelAt = masked.indexOf('{VSM_FALLBACK_LABEL}');
  if (labelAt < 0) return false;
  const open = masked.lastIndexOf('<TouchableOpacity', labelAt);
  if (open < 0) return false;
  const close = masked.indexOf('</TouchableOpacity>', labelAt);
  if (close < 0) return false;
  const door = masked.slice(open, close);
  if (door.indexOf('{AFFILIATE_DISCLOSURE}') >= 0) return false;
  return masked.indexOf('{AFFILIATE_DISCLOSURE}') >= 0;
}

/** One-line report for a surface that breaks the second-door rules. */
export const VSM_DOOR_HINT =
  'the second retailer door is a quiet line under the primary money CTA: its URL is the ' +
  'backend\'s affiliate_fallback_url (validated, never built here), it opens through the page\'s ' +
  'one in-app shell, it renders only when that URL really pays us, and the disclosure sits ' +
  'outside its tap target.';
