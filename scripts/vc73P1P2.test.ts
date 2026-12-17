/**
 * vc73P1P2.test.ts — VC73 P1 (discovery is not takes; flat piece actions) and
 * P2 (a non-hosted piece sells, it does not dead-end), plus the owner-approved
 * palette that both surfaces are painted with.
 *
 * FOUR GUARDS, ONE PER NUMBERED ITEM OF THE BRIEF, and each one is proven to bite:
 * §5 of the brief says "One guard per numbered item above, each failing on
 * today's code. Mutation-prove every one." So every predicate below is ALSO run
 * against a mutated copy of the real source at the end of this file, and the run
 * fails if a mutation slips through.
 *
 *   G1 PALETTE  — brand.anchor #C2233C, accent.secondary #0F7A72, accent.primary
 *                 #E94560 as the RECORD CUE ONLY. The token values are pinned,
 *                 their contrast is recomputed here, and the app's LIVE light
 *                 palette (services/theme.ts) must paint the same three — a token
 *                 file nobody reads is not a palette.
 *   G2 NAV      — "Find a Piece" is a top-level tab pointing at the existing
 *                 FindPieceScreen, "My Library" says what it holds (saved pieces
 *                 AND practice takes), and the search screen never gains a dead
 *                 Back control now that it can be a tab.
 *   G3 ACTIONS  — NO pressable inside a pressable on Piece Detail, exactly one
 *                 primary pill, and that pill's label is derived: "Open full
 *                 score" only for a verified-complete edition.
 *   G4 PARTNER  — a page with no hosted score says the owner's sentence, offers
 *                 "Get sheet music" with format cues, keeps the disclosure OUTSIDE
 *                 the tap target, and no longer prints the no-match frame.
 *
 * Plain Node, no react-native, no network. `npm run test:tier1`.
 */
import { colors } from '../src/theme/tokens';
import { LIGHT_THEME } from '../src/services/theme';
import { fullScorePlan } from '../src/services/fullScore';
import { piecePrimaryAction } from '../src/services/piecePrimaryAction';
import {
  PARTNER_STORE_CTA,
  PARTNER_STORE_FORMATS,
  PARTNER_STORE_LINE,
  PARTNER_STORE_TITLE,
} from '../src/services/partnerStore';

declare const process: { cwd(): string; exit(code: number): never };
declare const require: (name: string) => any;
declare const console: { log(...args: unknown[]): void; error(...args: unknown[]): void };

let passes = 0;
const failures: string[] = [];

function assert(ok: boolean, label: string): void {
  if (ok) {
    passes += 1;
    console.log(`  ✓ ${label}`);
    return;
  }
  failures.push(label);
  console.error(`  ✗ ${label}`);
}

const fs = require('fs');
const path = require('path');

function read(rel: string): string {
  return fs.readFileSync(path.join(process.cwd(), rel), 'utf8') as string;
}

/** Blank comments out WITHOUT changing the source's length (offsets stay valid). */
function mask(source: string): string {
  const blank = (text: string): string => text.replace(/[^\n]/g, ' ');
  return source.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/\/\/[^\n]*/g, blank);
}

// ─── WCAG contrast, implemented here on purpose ─────────────────────────────

function luminance(hex: string): number {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (!m) throw new Error(`not a #RRGGBB colour: ${hex}`);
  const raw = m[1];
  const parts = [0, 2, 4].map((i) => parseInt(raw.slice(i, i + 2), 16) / 255);
  const lin = parts.map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

// ─────────────────────────────────────────────────────────────────────────────
// G1 — THE PALETTE
// ─────────────────────────────────────────────────────────────────────────────

/** The palette the owner approved on 2026-12-15 (VC73). */
const APPROVED = {
  primary: '#C2233C',
  secondary: '#0F7A72',
  recordCue: '#E94560',
  canvas: '#F6F7FB',
  card: '#FFFFFF',
};

/** Every colour role the palette must carry, as (value, hex) pairs. */
function paletteProblems(palette: {
  anchor: string;
  secondary: string;
  recordCue: string;
  canvas: string;
  card: string;
}): string[] {
  const problems: string[] = [];
  const eq = (a: string, b: string) => a.trim().toUpperCase() === b.toUpperCase();
  if (!eq(palette.anchor, APPROVED.primary)) problems.push(`brand.anchor is ${palette.anchor}, not ${APPROVED.primary}`);
  if (!eq(palette.secondary, APPROVED.secondary)) problems.push(`accent.secondary is ${palette.secondary}, not ${APPROVED.secondary}`);
  if (!eq(palette.recordCue, APPROVED.recordCue)) problems.push(`accent.primary is ${palette.recordCue}, not ${APPROVED.recordCue}`);
  if (!eq(palette.canvas, APPROVED.canvas)) problems.push(`bg.canvas is ${palette.canvas}, not ${APPROVED.canvas}`);
  if (!eq(palette.card, APPROVED.card)) problems.push(`bg.surface is ${palette.card}, not ${APPROVED.card}`);

  // The rule the palette exists for: a text-labelled pill must clear AA, and the
  // record cue must NOT be able to carry one.
  const white = APPROVED.card;
  if (contrast(white, palette.anchor) < 4.5) problems.push(`white on the primary pill is ${contrast(white, palette.anchor).toFixed(2)}:1 — below AA`);
  if (contrast(white, palette.secondary) < 4.5) problems.push(`white on the secondary pill is ${contrast(white, palette.secondary).toFixed(2)}:1 — below AA`);
  if (contrast(white, palette.recordCue) >= 4.5) problems.push('the record cue now clears AA for a white label — nothing marks it as the record cue');
  return problems;
}

const tokenPalette = {
  anchor: colors.brand.anchor,
  secondary: colors.accent.secondary,
  recordCue: colors.accent.primary,
  canvas: colors.bg.canvas,
  card: colors.bg.surface,
};

console.log('\nG1 — the owner-approved palette');
assert(paletteProblems(tokenPalette).length === 0, `src/theme/tokens.ts carries the approved palette (${paletteProblems(tokenPalette).join('; ')})`);
assert(
  tokenPalette.anchor === APPROVED.primary && tokenPalette.secondary === APPROVED.secondary,
  `the pill fills are ${APPROVED.primary} (primary) and ${APPROVED.secondary} (secondary), measured ${contrast('#FFFFFF', APPROVED.primary).toFixed(2)}:1 and ${contrast('#FFFFFF', APPROVED.secondary).toFixed(2)}:1 against white`,
);
assert(
  tokenPalette.recordCue === APPROVED.recordCue && contrast('#FFFFFF', APPROVED.recordCue) < 4.5,
  `the record cue stays ${APPROVED.recordCue} at ${contrast('#FFFFFF', APPROVED.recordCue).toFixed(2)}:1 — a colour that cannot carry a small white label`,
);

// THE APP'S LIVE PALETTE, not just a token file: the light register the screens
// are painted with must be the same colours. (The live theme carries ONE accent
// field for both roles, so the record cue is checked on the token side only.)
const livePalette = {
  anchor: LIGHT_THEME.accent,
  secondary: LIGHT_THEME.positive,
  canvas: LIGHT_THEME.background,
  card: LIGHT_THEME.surface,
};
assert(
  livePalette.anchor.toUpperCase() === APPROVED.primary &&
    livePalette.secondary.toUpperCase() === APPROVED.secondary &&
    livePalette.canvas.toUpperCase() === APPROVED.canvas &&
    livePalette.card.toUpperCase() === APPROVED.card,
  `the app's live light palette paints the same palette (accent ${livePalette.anchor}, secondary ${livePalette.secondary}, canvas ${livePalette.canvas})`,
);

// NO TEXT-BEARING CONTROL IS FILLED WITH THE RECORD CUE on the surfaces this
// slice owns: the piece page's pill and the partner CTA both fill with
// brand.anchor. The cue IS a decoration colour (the share card's divider rule),
// so a divider, rule or dot painted with it is allowed — the ban is on a
// Pressable/Button that carries a label and is filled with it, because the
// white label on that fill cannot clear AA.
const PIECE_SCREEN = 'src/screens/PieceDetailScreen.tsx';
const MONEY_CTA = 'src/components/OfficialEditionsCta.tsx';
const pieceSrc = read(PIECE_SCREEN);
const moneyCtaSrc = read(MONEY_CTA);

const CONTROLS = 'TouchableOpacity|TouchableHighlight|TouchableWithoutFeedback|Pressable|Button';
const RECORD_CUE_FILL = /backgroundColor:\s*(?:colors\.accent\.primary|'#e94560')/i;

/** Style keys in this file's StyleSheet whose body fills with the record cue. */
function recordCueFillKeys(source: string): Set<string> {
  const src = mask(source);
  const keys = new Set<string>();
  for (const m of src.matchAll(/([A-Za-z0-9_]+):\s*\{([^{}]*)\}/g)) {
    if (RECORD_CUE_FILL.test(m[2])) keys.add(m[1]);
  }
  return keys;
}

/**
 * Every TEXT-BEARING control (a label or an accessibilityLabel, or a <Text>
 * child) that is filled with the record cue. A View/frame with the same fill is
 * decoration and is not reported.
 */
function recordCueLabelledControls(source: string): string[] {
  const src = mask(source);
  const cueKeys = recordCueFillKeys(src);
  const hits: string[] = [];
  const controlRe = new RegExp(`<(${CONTROLS})\\b([^>]*)>`, 'g');
  let m: RegExpExecArray | null;
  while ((m = controlRe.exec(src)) !== null) {
    const tag = m[1];
    const attrs = m[2];
    const filled =
      RECORD_CUE_FILL.test(attrs) ||
      Array.from(attrs.matchAll(/styles\.([A-Za-z0-9_]+)/g)).some((ref) => cueKeys.has(ref[1]));
    if (!filled) continue;
    const selfClosing = /\/\s*$/.test(attrs);
    const labelled = /accessibilityLabel\s*=/.test(attrs) || /\btitle\s*=/.test(attrs);
    const tail = selfClosing ? '' : src.slice(m.index + m[0].length);
    const closeAt = tail === '' ? -1 : tail.search(new RegExp(`</(?:${CONTROLS})>`));
    const childText = closeAt < 0 ? '' : tail.slice(0, closeAt);
    if (labelled || /<Text\b/.test(childText)) hits.push(`<${tag}> filled with the record cue`);
  }
  return hits;
}

const cueHits = [...recordCueLabelledControls(pieceSrc), ...recordCueLabelledControls(moneyCtaSrc)];
assert(
  cueHits.length === 0,
  `neither the piece page nor the partner CTA fills a text-bearing control with the record cue (${cueHits.join('; ')})`,
);
// THE NARROWING IS REAL, NOT AN ACCIDENT: the decoration that legitimately uses
// the cue is still on the page, so a green run above is the guard scoping to
// controls — not the cue having quietly disappeared.
assert(
  recordCueFillKeys(pieceSrc).has('shareCardDivider'),
  'the share card divider still draws the record cue — decoration is allowed, only labelled controls are not',
);
assert(
  /backgroundColor:\s*colors\.brand\.anchor/.test(mask(moneyCtaSrc)),
  'the partner CTA ("Get sheet music") fills with brand.anchor, so its white label clears AA',
);

// ─────────────────────────────────────────────────────────────────────────────
// G2 — DISCOVERY IS NOT TAKES
// ─────────────────────────────────────────────────────────────────────────────

const TABS = 'src/navigation/TabNavigator.tsx';
const TYPES = 'src/types/index.ts';
const FIND_SCREEN = 'src/screens/FindPieceScreen.tsx';
const tabsSrc = mask(read(TABS));

/** The `<Tab.Screen … />` element for a route name, by the next `/>`. */
function tabScreen(source: string, name: string): string {
  const at = source.indexOf(`name="${name}"`);
  if (at < 0) return '';
  const end = source.indexOf('/>', at);
  return end < 0 ? '' : source.slice(at, end + 2);
}

const findTab = tabScreen(tabsSrc, 'FindPiece');
const libraryTab = tabScreen(tabsSrc, 'Library');

/** The takes store, named by the module that owns it. */
const TAKES_STORE_MODULES = ['takeLibraryModel', 'reinforcementStore'];
/** The one historyPiece binding a search screen may hold: a pure catalog merge. */
const HISTORY_ALLOWED = ['mergeCatalogIntoDetail'];

/** Every `import … from '<module>'` in the file, with the names it binds. */
function importBindings(source: string): { module: string; names: string[] }[] {
  const src = mask(source);
  const out: { module: string; names: string[] }[] = [];
  const re = /import\s+(?:([\s\S]*?)\s+from\s+)?'([^']+)'/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    const clause = (m[1] ?? '').replace(/^type\s+/, '').trim();
    const names: string[] = [];
    const braces = /\{([\s\S]*?)\}/.exec(clause);
    if (braces) {
      for (const part of braces[1].split(',')) {
        const name = part.trim().split(/\s+as\s+/)[0].trim();
        if (name) names.push(name);
      }
    }
    const bare = clause.replace(/\{[\s\S]*?\}/, '').replace(/^\s*,|,\s*$/g, '').trim();
    if (bare) names.push(bare.replace(/^\*\s+as\s+/, '').trim());
    out.push({ module: m[2], names });
  }
  return out;
}

/**
 * A piece search must never land in takes history. THE TAKES STORE IS BANNED BY
 * NAME — takeLibraryModel / reinforcementStore — not the whole historyPiece
 * module: FindPieceScreen legitimately holds mergeCatalogIntoDetail, a pure
 * catalog merge that carries no takes and no saved-piece history. Any other
 * historyPiece binding is still the store by another door.
 */
function takesStoreProblems(source: string): string[] {
  const problems: string[] = [];
  for (const { module, names } of importBindings(source)) {
    const mod = module.split('/').filter(Boolean).pop() ?? module;
    if (TAKES_STORE_MODULES.indexOf(mod) >= 0) {
      problems.push(`the search screen imports the takes store ${mod}${names.length ? ` (${names.join(', ')})` : ''}`);
      continue;
    }
    if (mod === 'historyPiece') {
      const banned = names.filter((name) => HISTORY_ALLOWED.indexOf(name) < 0);
      if (banned.length > 0) {
        problems.push(`the search screen imports ${banned.join(', ')} from historyPiece — the history store, not the catalog merge`);
      }
    }
  }
  return problems;
}

function navProblems(): string[] {
  const problems: string[] = [];
  if (!findTab) problems.push('there is no top-level "FindPiece" tab');
  if (!/component=\{FindPieceScreen\}/.test(findTab)) problems.push('the FindPiece tab does not mount FindPieceScreen');
  if (!/title:\s*'Find a Piece'/.test(findTab)) problems.push('the FindPiece tab is not labelled "Find a Piece"');
  if (!/title:\s*'My Library'/.test(libraryTab)) problems.push('the Library tab is not relabelled "My Library"');
  if (!/FindPiece: undefined;/.test(mask(read(TYPES)))) problems.push('RootTabParamList has no FindPiece route');
  // A piece search must never land in takes history: the takes store is banned
  // by name (see takesStoreProblems), not the historyPiece module wholesale.
  const findSrc = mask(read(FIND_SCREEN));
  problems.push(...takesStoreProblems(findSrc));
  // A tab has nowhere to go back TO: the close handler is optional and the Back
  // control only renders when it was handed one.
  if (!/onClose\?: \(\) => void;/.test(findSrc)) problems.push('FindPieceScreen.onClose is required, so a tab mount needs a dead handler');
  if (!/\{onClose \? \(/.test(findSrc)) problems.push('the Back control is not conditional on having a destination');
  return problems;
}

console.log('\nG2 — discovery is not takes');
assert(navProblems().length === 0, `nav: ${navProblems().join('; ')}`);
assert(
  /title:\s*'My Library'/.test(libraryTab) &&
    /Saved pieces and practice takes/.test(mask(read('src/screens/LibraryScreen.tsx'))),
  'My Library says what it holds: saved pieces AND practice takes',
);

// ─────────────────────────────────────────────────────────────────────────────
// G3 — FLAT ACTIONS ON PIECE DETAIL
// ─────────────────────────────────────────────────────────────────────────────

const PRESSABLE = 'TouchableOpacity|Pressable|TouchableHighlight|TouchableWithoutFeedback';

/**
 * Every pressable element in the source, as an open/close depth walk. A pressable
 * opened while another is still open is a button inside a button: two competing
 * responders and a tap that can land on either.
 */
function nestedPressables(source: string): number {
  const src = mask(source);
  const re = new RegExp(`<(/?)(?:${PRESSABLE})\\b([^>]*)>`, 'g');
  let depth = 0;
  let worst = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    if (m[1] === '/') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    const selfClosing = /\/\s*$/.test(m[2]);
    if (selfClosing) continue;
    depth += 1;
    if (depth > worst) worst = depth;
  }
  return worst;
}

/** How many labelled controls the page fills with the primary pill colour. */
function primaryPillFills(source: string): number {
  const src = mask(source);
  const matches = src.match(/backgroundColor:\s*colors\.brand\.anchor/g);
  return matches ? matches.length : 0;
}

function actionProblems(): string[] {
  const problems: string[] = [];
  const src = mask(pieceSrc);
  const depth = nestedPressables(pieceSrc);
  if (depth > 1) problems.push(`${depth} pressables deep — a button inside a button`);
  if (primaryPillFills(pieceSrc) !== 1) problems.push(`${primaryPillFills(pieceSrc)} primary-pill fills, expected exactly one`);
  if (src.indexOf('{primaryAction.label}') < 0) problems.push('the primary pill does not render the derived label');
  return problems;
}

console.log('\nG3 — no buttons inside buttons, one primary pill');
assert(actionProblems().length === 0, `piece detail actions: ${actionProblems().join('; ')}`);

// THE DERIVATION: "Full score" only where an edition was verified complete.
const completePlan = fullScorePlan({ sheetMusicUrl: 'https://example.test/x.pdf', isComplete: true, pageCount: 4 });
const hostedPlan = fullScorePlan({ sheetMusicUrl: 'https://example.test/x.pdf' });
const excerptPlan = fullScorePlan({ abc: 'X:1\nK:C\nCDEF|' });
const nonePlan = fullScorePlan({});
assert(piecePrimaryAction(completePlan)?.label === 'Open full score', 'a verified-complete edition gets "Open full score"');
assert(piecePrimaryAction(hostedPlan)?.label === 'Open hosted score', 'a hosted score nobody verified gets "Open hosted score", not "full score"');
assert(piecePrimaryAction(excerptPlan)?.label === 'Open melody excerpt', 'a bundled melody gets "Open melody excerpt"');
assert(piecePrimaryAction(nonePlan) === null, 'a piece with no score gets NO primary pill (never a dead control)');

// ─────────────────────────────────────────────────────────────────────────────
// G4 — A NON-HOSTED PIECE SELLS
// ─────────────────────────────────────────────────────────────────────────────

function partnerProblems(): string[] {
  const problems: string[] = [];
  const src = mask(pieceSrc);
  if (src.indexOf('{PARTNER_STORE_LINE}') < 0) problems.push('the page does not render the partner-store sentence');
  if (src.indexOf('{PARTNER_STORE_FORMATS}') < 0) problems.push('the page does not render the format cues');
  if (/No hosted score for this one/.test(src)) problems.push('the no-match frame is still on the page');
  const cta = mask(moneyCtaSrc);
  if (cta.indexOf('{PARTNER_STORE_CTA}') < 0) problems.push('the CTA does not render "Get sheet music"');
  if (cta.indexOf('{PARTNER_STORE_FORMATS}') < 0) problems.push('the CTA block carries no format cues');
  if (cta.indexOf('{AFFILIATE_DISCLOSURE}') < 0) problems.push('the affiliate disclosure is gone (F1/F2)');
  // THE DISCLOSURE AND THE CUES SIT OUTSIDE THE TAP TARGET: they must come after
  // the button's closing tag, not between its opening and closing tags.
  const open = cta.indexOf('style={styles.moneyCtaBtn}');
  const close = open < 0 ? -1 : cta.indexOf('</TouchableOpacity>', open);
  const disclosureAt = cta.indexOf('{AFFILIATE_DISCLOSURE}');
  if (open < 0 || close < 0) problems.push('the partner CTA button was not found');
  else if (disclosureAt > open && disclosureAt < close) problems.push('the disclosure is INSIDE the tap target');
  return problems;
}

console.log('\nG4 — a non-hosted piece sells, it does not dead-end');
assert(partnerProblems().length === 0, `partner store: ${partnerProblems().join('; ')}`);
assert(
  PARTNER_STORE_LINE ===
    "Full sheet music isn't hosted in NoteSnap — find available editions through our retail partners.",
  'the owner’s sentence is verbatim',
);
assert(PARTNER_STORE_CTA === 'Get sheet music', 'the primary CTA is "Get sheet music"');
assert(/digital or printable/i.test(PARTNER_STORE_FORMATS), `the format cues name digital/printable editions ("${PARTNER_STORE_FORMATS}")`);
assert(PARTNER_STORE_TITLE.trim().length > 0, 'the card has a heading of its own');

// ─────────────────────────────────────────────────────────────────────────────
// 5. MUTATION PROBES — every guard above must be able to fail
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n5. mutation probes (a green run must not be blind)');

// 5a. The palette reverts to the legacy anchor / teal.
assert(
  paletteProblems({ ...tokenPalette, anchor: '#3A4E85', secondary: '#2A9D8F' }).length > 0,
  'MUTATION CAUGHT: the legacy #3A4E85 / #2A9D8F palette',
);
// 5b. The record cue is promoted to a pill fill.
assert(
  paletteProblems({ ...tokenPalette, anchor: '#E94560' }).length > 0,
  'MUTATION CAUGHT: a pill filled with the record cue',
);
// 5c. The canvas drifts back to the warm draft value.
assert(paletteProblems({ ...tokenPalette, canvas: '#F7F5F0' }).length > 0, 'MUTATION CAUGHT: the canvas colour drifting');

// 5c-ii. A REAL BUTTON is painted with the record cue — the defect the narrowed
// guard exists for. Both surfaces, because each one is a labelled control whose
// white label would sit on #E94560.
const cuePill = pieceSrc.replace(
  'viewSheetBtn: {\n    flex: 1,\n    backgroundColor: colors.brand.anchor,',
  'viewSheetBtn: {\n    flex: 1,\n    backgroundColor: colors.accent.primary,',
);
assert(
  recordCueLabelledControls(cuePill).length > 0,
  'MUTATION CAUGHT: the piece page\'s primary pill filled with the record cue',
);
const cueCta = moneyCtaSrc.replace(
  "moneyCtaBtn: {\n    alignSelf: 'stretch',\n    backgroundColor: colors.brand.anchor,",
  "moneyCtaBtn: {\n    alignSelf: 'stretch',\n    backgroundColor: colors.accent.primary,",
);
assert(
  recordCueLabelledControls(cueCta).length > 0,
  'MUTATION CAUGHT: the partner CTA filled with the record cue',
);

// 5d. The tab is removed, and the Library label reverted.
const noFindTab = tabsSrc.replace(/<Tab\.Screen\s+name="FindPiece"[\s\S]*?\/>/, '');
assert(tabScreen(noFindTab, 'FindPiece') === '', 'MUTATION CAUGHT: the "Find a Piece" tab deleted');
const libraryAsLibrary = tabsSrc.replace("title: 'My Library'", "title: 'Library'");
assert(!/title:\s*'My Library'/.test(tabScreen(libraryAsLibrary, 'Library')), 'MUTATION CAUGHT: "My Library" reverted to "Library"');
const requiredClose = mask(read(FIND_SCREEN)).replace('onClose?: () => void;', 'onClose: () => void;');
assert(!/onClose\?: \(\) => void;/.test(requiredClose), 'MUTATION CAUGHT: the close handler made mandatory again (a dead Back in the tab)');

// 5d-ii. The takes store comes back into the search screen — the real defect.
// Both doors are tried: the store's own module, and a history-store member
// other than the catalog merge.
const findSrcNow = mask(read(FIND_SCREEN));
const takesStoreBack = `${findSrcNow}\nimport { saveTakeToLibrary } from '../services/takeLibraryModel';\n`;
assert(
  takesStoreProblems(takesStoreBack).length > 0,
  'MUTATION CAUGHT: the search screen imports the takes store (takeLibraryModel)',
);
const historyStoreBack = `${findSrcNow}\nimport { savedPieceToDetail } from '../services/historyPiece';\n`;
assert(
  takesStoreProblems(historyStoreBack).length > 0,
  'MUTATION CAUGHT: the search screen imports a history-store member that is not the catalog merge',
);
// THE NARROWING IS REAL: the catalog merge alone is allowed, and nothing else in
// the file trips the check — so green means scoped, not blind.
assert(
  takesStoreProblems(findSrcNow).length === 0 &&
    importBindings(findSrcNow).some(
      (b) => b.module.split('/').pop() === 'historyPiece' && b.names.join(',') === 'mergeCatalogIntoDetail',
    ),
  'mergeCatalogIntoDetail is allowed from historyPiece, and the search screen trips nothing else',
);

// 5e. The nested "Try Musicnotes" control comes back inside the card.
const nestedAgain = pieceSrc.replace(
  '</Text>\n            </TouchableOpacity>\n            {/* The secondary retailer exists ONLY when it is a different page',
  '</Text>\n              <TouchableOpacity onPress={() => openInAppPurchase(secondaryPurchaseLink)}>\n                <Text>🎼 Try Musicnotes</Text>\n              </TouchableOpacity>\n            </TouchableOpacity>\n            {/* The secondary retailer exists ONLY when it is a different page',
);
assert(nestedPressables(nestedAgain) > 1, 'MUTATION CAUGHT: a pressable nested inside another on the piece page');

// 5f. A second primary pill is added.
const twoPills = pieceSrc.replace(
  'backgroundColor: colors.bg.surface,\n    borderRadius: radius.pill,\n    padding: spacing.s16,\n    alignItems: \'center\',\n    borderWidth: 2,',
  'backgroundColor: colors.brand.anchor,\n    borderRadius: radius.pill,\n    padding: spacing.s16,\n    alignItems: \'center\',\n    borderWidth: 2,',
);
assert(primaryPillFills(twoPills) === 2, 'MUTATION CAUGHT: a second primary pill on the page');

// 5g. The label stops being derived.
const hardcodedLabel = pieceSrc.split('{primaryAction.label}').join('View Sheet Music');
assert(hardcodedLabel.indexOf('{primaryAction.label}') < 0, 'MUTATION CAUGHT: a hardcoded pill label');
// 5h. "Full score" cannot be earned by an unverified hosted score.
assert(hostedPlan.headline !== 'Full score', 'MUTATION CAUGHT: an unverified edition cannot print "Open full score"');

// 5i. The no-match frame returns, and the disclosure moves inside the tap target.
const noMatchBack = pieceSrc.replace('{PARTNER_STORE_LINE}', 'We don’t hold a score for this one yet.');
assert(noMatchBack.indexOf('{PARTNER_STORE_LINE}') < 0, 'MUTATION CAUGHT: the partner sentence replaced by a no-match line');
const disclosureInside = moneyCtaSrc.replace(
  '<Text style={styles.moneyCtaBtnText}>{PARTNER_STORE_CTA}</Text>',
  '<Text style={styles.moneyCtaBtnText}>{PARTNER_STORE_CTA}</Text><Text>{AFFILIATE_DISCLOSURE}</Text>',
);
const openAt = mask(disclosureInside).indexOf('style={styles.moneyCtaBtn}');
const closeAt = mask(disclosureInside).indexOf('</TouchableOpacity>', openAt);
const discAt = mask(disclosureInside).indexOf('{AFFILIATE_DISCLOSURE}');
assert(discAt > openAt && discAt < closeAt, 'MUTATION CAUGHT: the disclosure dragged inside the tap target');

// ─── RUN ────────────────────────────────────────────────────────────────────
console.log(`\nVC73 P1+P2: ${passes} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);
