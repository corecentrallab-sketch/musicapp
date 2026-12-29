/**
 * vc76ExcerptTapContract.ts — THE SOURCE GUARDS for vc76 item 1 (the excerpt
 * badge on the piece page is a 44 pt tap control that opens the excerpt).
 *
 * THE OWNER'S FINDING (vc75 device pass 2026-12-26): on Für Elise's piece page
 * the `Sample · 4-bar excerpt` badge is plain text with no press handler —
 * tapping it does nothing.
 *
 * WHAT IS PINNED HERE (the source-level half; the tap decision itself is pure
 * logic in services/excerptTap.ts and asserted straight against
 * `excerptTapPlan` in the suite):
 *   1. every `<SampleBadge>` on the piece page is handed an `onPress` — the
 *      press handler cannot be silently dropped again;
 *   2. the tap opens `NotationEditor` with `{ sourcePieceId: <the plan's id> }`
 *      (the same door FindPieceScreen uses for a melody excerpt), gated on
 *      `excerptTap.state === 'open'` so a badge with no openable excerpt stays
 *      plain text;
 *   3. the badge is still OUTSIDE the two pills (not inside the score pill,
 *      not inside the Share pill);
 *   4. the badge COMPONENT renders a pressable 44 pt target with
 *      `accessibilityRole="button"` when given `onPress`, and the plain
 *      `accessibilityRole="text"` View when it is not (every other surface).
 *
 * PURE: string in, boolean out. `scripts/vc76ExcerptTap.test.ts` feeds each
 * predicate a mutated copy of the REAL source to prove it bites.
 */

/** Strip comments so a guard is never satisfied by prose and never fails on it. */
function maskComments(source: string): string {
  return (typeof source === 'string' ? source : '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
}

export const PIECE_PAGE_FILE = 'src/screens/PieceDetailScreen.tsx';
export const BADGE_COMPONENT_FILE = 'src/components/SampleBadge.tsx';

/** The minimum tap target (dp) the design system sets for every control. */
export const MIN_TAP_TARGET_DP = 44;

/** Every `<SampleBadge … />` element in a comment-free source. */
function badgeBlocks(src: string): string[] {
  const out: string[] = [];
  let at = src.indexOf('<SampleBadge');
  while (at >= 0) {
    const end = src.indexOf('>', at);
    if (end < 0) break;
    out.push(src.slice(at, end + 1));
    at = src.indexOf('<SampleBadge', end + 1);
  }
  return out;
}

/** The body of a `key: { … }` entry inside a StyleSheet.create block. */
function styleBlock(source: string, key: string): string | null {
  const src = maskComments(source);
  const start = src.indexOf(key + ': {');
  if (start < 0) return null;
  const open = src.indexOf('{', start);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(open + 1, i);
    }
  }
  return null;
}

/**
 * PREDICATE 1 — EVERY EXCERPT BADGE ON THE PIECE PAGE CARRIES A PRESS HANDLER.
 * Both render sites (the hosted-score branch and the no-score branch) must hand
 * the badge an `onPress`, and it must be the gated one: the handler only when
 * the plan says `open`, never an unconditional navigate on a badge that might
 * describe no openable excerpt.
 */
export function excerptBadgeIsTappableOn(source: string): boolean {
  const src = maskComments(source);
  if (src.length < 5000) return false;
  const blocks = badgeBlocks(src);
  if (blocks.length === 0) return false;
  return blocks.every((block) => /\bonPress=\{excerptTap\.state === 'open' \? openExcerpt : undefined\}/.test(block));
}

/**
 * PREDICATE 2 — THE TAP OPENS THE NOTATION EDITOR ON THE EXCERPT'S SEED ID.
 * The handler navigates to `NotationEditor` with `{ sourcePieceId: … }` built
 * from `excerptTap.sourcePieceId` — the same route param FindPieceScreen uses
 * for a melody excerpt — and refuses to navigate when the plan has no id.
 */
export function excerptTapOpensNotationEditorOnSeedId(source: string): boolean {
  const src = maskComments(source);
  if (src.length < 5000) return false;
  const handler = src.indexOf('const openExcerpt = useCallback(');
  if (handler < 0) return false;
  const end = src.indexOf('}, [excerptTap, navigation]);', handler);
  if (end < 0) return false;
  const body = src.slice(handler, end);
  return (
    /const id = excerptTap\.sourcePieceId;/.test(body) &&
    /if \(!id\) return;/.test(body) &&
    /navigation\.navigate\('NotationEditor',\s*\{\s*sourcePieceId: id\s*\}\)/.test(body)
  );
}

/**
 * PREDICATE 3 — THE BADGE IS STILL OUTSIDE THE PILLS.
 * vc75 Check 13 moved it out of the crimson score pill; the Share pill is the
 * other control in that row. Neither pressable's body may hold a badge.
 */
export function excerptBadgeStaysOutsideBothPills(source: string): boolean {
  const src = maskComments(source);
  if (src.length < 5000) return false;
  if (src.indexOf('<SampleBadge') < 0) return false;
  for (const marker of ['style={styles.viewSheetBtn}', 'style={[styles.shareBtn, sharing && styles.shareBtnDisabled]}']) {
    const open = src.indexOf(marker);
    if (open < 0) return false;
    const close = src.indexOf('</TouchableOpacity>', open);
    if (close < 0) return false;
    if (src.slice(open, close).indexOf('<SampleBadge') >= 0) return false;
  }
  return true;
}

/**
 * PREDICATE 4 — THE BADGE COMPONENT IS A 44 PT PRESSABLE WHEN GIVEN `onPress`.
 * A TouchableOpacity receives the handler with `accessibilityRole="button"`, and
 * the tap-target style declares at least the 44 dp minimum height and width.
 */
export function badgeComponentOffersATapTarget(componentSource: string): boolean {
  const src = maskComments(componentSource);
  if (src.length < 800) return false;
  if (!/\bonPress\?:\s*\(\)\s*=>\s*void/.test(src)) return false;
  if (src.indexOf('<TouchableOpacity') < 0) return false;
  if (!/onPress=\{onPress\}/.test(src)) return false;
  if (!/accessibilityRole="button"/.test(src)) return false;
  const tap = styleBlock(src, 'tapTarget');
  if (tap === null) return false;
  const minH = /minHeight:\s*(\d+)/.exec(tap);
  const minW = /minWidth:\s*(\d+)/.exec(tap);
  return (
    minH !== null && Number(minH[1]) >= MIN_TAP_TARGET_DP &&
    minW !== null && Number(minW[1]) >= MIN_TAP_TARGET_DP
  );
}

/**
 * PREDICATE 5 — WITHOUT A HANDLER THE BADGE IS STILL THE PLAIN LABEL.
 * Every other surface (reader, editor, Library) renders the badge with no
 * `onPress`: that path must keep its plain `accessibilityRole="text"` View, so
 * no surface gains a button it cannot back with an action.
 */
export function badgeComponentKeepsItsPlainTextPath(componentSource: string): boolean {
  const src = maskComments(componentSource);
  if (src.length < 800) return false;
  return /accessibilityRole="text"/.test(src) && /typeof onPress === 'function'/.test(src);
}
