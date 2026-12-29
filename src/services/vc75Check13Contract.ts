/**
 * vc75Check13Contract.ts — THE SOURCE GUARDS for vc75 Check 13 (P0).
 *
 * THE OWNER'S SCREENSHOT (`/home/team/shared/uploads/vc75/check13.png`, Für Elise
 * piece page, vc74 device pass 2026-12-26) showed four defects on ONE page:
 *
 *   • the white "Sample · 4-bar excerpt · tap f…" chip was NESTED INSIDE the
 *     crimson "Open full score" pressable — a control inside a control, its
 *     label squeezed to a truncation;
 *   • the outlined Share pill carried its icon + label at the TOP with a large
 *     empty interior below it (it stretched to the tallest child in the row,
 *     which was the primary pill while the badge lived inside it);
 *   • the CC BY 3.0 credit line repeated the typeset string the scope line
 *     above it already printed;
 *   • the bottom tab bar ellipsized two labels ("Find …", "M…").
 *
 * WHAT IS PINNED HERE (the three source-level fixes; the credit dedupe is pure
 * logic and is asserted straight against `fullScorePlan` in the suite):
 *   1. no `<SampleBadge` inside the score pressable, and the badge that moved
 *      out makes NO tap claim (services/sampleBadge.ts: "· tap for the full
 *      piece" is only reachable where tapping the element that carries the
 *      badge opens the full score);
 *   2. both pills in the action row centre their own label vertically;
 *   3. every tab declares a short `tabBarLabel` that fits a six-tab bar.
 *
 * PURE: string in, boolean out. `scripts/vc75Check13.test.ts` feeds each
 * predicate a mutated copy of the REAL source to prove it bites.
 */

/** Strip comments so a guard is never satisfied by prose and never fails on it. */
function maskComments(source: string): string {
  return (typeof source === 'string' ? source : '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
}

/** The piece page whose action row and excerpt badge are under test. */
export const PIECE_PAGE_FILE = 'src/screens/PieceDetailScreen.tsx';
/** The bottom tab bar whose labels are under test. */
export const TAB_NAVIGATOR_FILE = 'src/navigation/TabNavigator.tsx';

/** The longest tab label a six-tab bar on a 393dp phone holds without ellipsis. */
export const TAB_LABEL_MAX_CHARS = 8;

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
 * PREDICATE 1 — THE EXCERPT BADGE IS NOT INSIDE THE SCORE PRESSABLE.
 * The pressable is the TouchableOpacity that carries `styles.viewSheetBtn`; its
 * own body must hold the pill's label and NOTHING else (no badge, no second
 * control). The page still renders the badge somewhere — this is a move, not a
 * deletion.
 */
export function excerptBadgeIsOutsideTheScorePressable(source: string): boolean {
  const src = maskComments(source);
  if (src.length < 5000) return false;
  if (src.indexOf('<SampleBadge') < 0) return false;
  const open = src.indexOf('style={styles.viewSheetBtn}');
  if (open < 0) return false;
  const close = src.indexOf('</TouchableOpacity>', open);
  if (close < 0) return false;
  return src.slice(open, close).indexOf('<SampleBadge') < 0;
}

/**
 * PREDICATE 2 — THE BADGE THAT MOVED OUT MAKES NO TAP CLAIM.
 * The honest-copy rule (services/sampleBadge.ts): "· tap for the full piece" may
 * appear ONLY where tapping the element that CARRIES the badge opens the full
 * score. The badge opens the EXCERPT (vc76 item 1), never the full piece, so no
 * badge on the page may be handed the `full-score-opens-on-tap` state, and the
 * page's hosted-score badge states the claim-free `unverified` state explicitly.
 */
export function excerptBadgeMakesNoTapClaim(source: string): boolean {
  const src = maskComments(source);
  if (src.length < 5000) return false;
  const blocks = badgeBlocks(src);
  if (blocks.length === 0) return false;
  if (blocks.some((b) => b.indexOf('full-score-opens-on-tap') >= 0)) return false;
  return blocks.some((b) => /libraryState=\{SAMPLE_LIBRARY_STATE_UNVERIFIED\}/.test(b));
}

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

/**
 * PREDICATE 3 — BOTH PILLS CENTRE THEIR OWN LABEL.
 * The action row stretches its children to a common height; a pill with no
 * vertical centring draws its label at the top and leaves a large empty
 * interior below it (the owner's clipped Share pill).
 */
export function bothPillsCentreTheirLabels(source: string): boolean {
  const src = maskComments(source);
  const share = styleBlock(src, 'shareBtn');
  const open = styleBlock(src, 'viewSheetBtn');
  if (share === null || open === null) return false;
  return (
    /justifyContent:\s*'center'/.test(share) && /justifyContent:\s*'center'/.test(open)
  );
}

/**
 * THE LABEL THE BAR ACTUALLY DRAWS, one per `<Tab.Screen>`: `tabBarLabel` when
 * the screen declares one, else the `title` React Navigation falls back to
 * ('' when neither exists).
 */
export function tabBarLabels(source: string): string[] {
  const src = maskComments(source);
  const out: string[] = [];
  const screens = src.split('<Tab.Screen').slice(1);
  for (const block of screens) {
    const label = /tabBarLabel:\s*'([^']*)'/.exec(block);
    if (label) {
      out.push(label[1]);
      continue;
    }
    const title = /title:\s*'([^']*)'/.exec(block);
    out.push(title ? title[1] : '');
  }
  return out;
}

/**
 * PREDICATE 4 — EVERY TAB DRAWS A SHORT LABEL THAT FITS ITS SLOT.
 * Six tabs on a 393dp phone give each slot ~65dp; a two-word title at 10pt
 * ellipsized to "Find …" / "M…". The label the bar actually draws (its
 * `tabBarLabel`, else its `title`) must be short: ≤ TAB_LABEL_MAX_CHARS, with
 * no surrounding blanks — a screen keeps its full title and declares the short
 * tab label beside it.
 */
export function tabLabelsFitTheirSlots(source: string): boolean {
  const labels = tabBarLabels(source);
  if (labels.length < 6) return false;
  return labels.every(
    (label) =>
      label.length > 0 &&
      label.length <= TAB_LABEL_MAX_CHARS &&
      label === label.trim(),
  );
}
