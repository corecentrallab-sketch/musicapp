/**
 * vc76ExcerptTap.test.ts — vc76 item 1: the `Sample · 4-bar excerpt` badge on the
 * piece page (Für Elise) is a 44 pt tap control that opens the excerpt playback
 * in the Notation Editor (`sourcePieceId` = the excerpt's own seed id, e.g.
 * `fur-elise`), or stays plain text when there is nothing it can open.
 *
 * Layers, the team's usual shape: PURE LOGIC → LIVE SOURCE SCAN (with floors) →
 * MUTATION PROBES (each predicate shown to bite on a mutated copy of the REAL
 * source) → GATE REGISTRATION.
 *
 * Plain Node, no react-native, no network. Run with: npm run test:tier1
 */
declare const require: (name: string) => any;
declare const process: { cwd(): string; exit(code: number): void };
declare const console: { log(...args: unknown[]): void; error(...args: unknown[]): void };

const fs = require('fs');
const path = require('path');

import { excerptTapPlan, EXCERPT_EDITOR_OPENABLE_IDS } from '../src/services/excerptTap';
import { resolvePieceAbc } from '../src/services/pieceAbc';
import { sampleBadgeBlocks } from '../src/services/sampleBadge';
import {
  excerptBadgeIsOutsideTheScorePressable,
  excerptBadgeMakesNoTapClaim,
} from '../src/services/vc75Check13Contract';
import {
  BADGE_COMPONENT_FILE,
  MIN_TAP_TARGET_DP,
  PIECE_PAGE_FILE,
  badgeComponentKeepsItsPlainTextPath,
  badgeComponentOffersATapTarget,
  excerptBadgeIsTappableOn,
  excerptBadgeStaysOutsideBothPills,
  excerptTapOpensNotationEditorOnSeedId,
} from '../src/services/vc76ExcerptTapContract';

let passes = 0;
let failures = 0;
function assert(cond: boolean, msg: string): void {
  if (cond) {
    passes += 1;
    console.log(`  ✓ ${msg}`);
  } else {
    failures += 1;
    console.error(`  ✗ FAILED: ${msg}`);
  }
}
function assertEq(actual: unknown, expected: unknown, msg: string): void {
  if (actual === expected) {
    passes += 1;
    console.log(`  ✓ ${msg}`);
  } else {
    failures += 1;
    console.error(`  ✗ FAILED: ${msg} (got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)})`);
  }
}
function read(rel: string): string {
  try {
    return fs.readFileSync(path.join(process.cwd(), rel), 'utf8') as string;
  } catch (err) {
    console.error(`  ✗ FAILED: cannot read ${rel} (${String(err)})`);
    failures += 1;
    return '';
  }
}

const PIECE = read(PIECE_PAGE_FILE);
const BADGE = read(BADGE_COMPONENT_FILE);

const FOUR_BARS = 'K:C\nE E F G | G F E D | C C D E | E2 D2 |]';
const LONG_SCORE = 'K:C\n' + 'C D | '.repeat(20);

// ─── 1. the pure decision ─────────────────────────────────────────────────────
console.log('\n1. excerptTapPlan — what a tap on the excerpt badge does');

assertEq(
  EXCERPT_EDITOR_OPENABLE_IDS.indexOf('fur-elise') >= 0,
  true,
  'the bundled editor scores include fur-elise (the id the Notation Editor opens by)',
);
assertEq(
  excerptTapPlan({ abc: FOUR_BARS, seedPieceId: 'fur-elise' }).state,
  'open',
  'a four-bar excerpt whose seed id the editor can open IS a tap control',
);
assertEq(
  excerptTapPlan({ abc: FOUR_BARS, seedPieceId: 'fur-elise' }).sourcePieceId,
  'fur-elise',
  'and the tap carries the seed id as sourcePieceId',
);

const FUR_ELISE_RESOLVED = resolvePieceAbc({ title: 'Für Elise', composer: 'Ludwig van Beethoven' });
assertEq(
  FUR_ELISE_RESOLVED.seed?.pieceId,
  'fur-elise',
  'Für Elise resolves to the fur-elise seed',
);
assertEq(
  excerptTapPlan({ abc: FUR_ELISE_RESOLVED.abc, seedPieceId: FUR_ELISE_RESOLVED.seed?.pieceId }).state,
  'open',
  'the Für Elise piece page therefore gets a tap control (the owner’s item)',
);
assertEq(
  excerptTapPlan({ abc: FUR_ELISE_RESOLVED.abc, seedPieceId: FUR_ELISE_RESOLVED.seed?.pieceId }).sourcePieceId,
  'fur-elise',
  'and it opens NotationEditor on sourcePieceId = fur-elise',
);

assertEq(excerptTapPlan({ abc: '', seedPieceId: 'fur-elise' }).state, 'none', 'no excerpt = no badge and no control');
assertEq(excerptTapPlan({ abc: null, seedPieceId: 'fur-elise' }).state, 'none', 'a missing excerpt = no control');
assertEq(excerptTapPlan({ abc: null, seedPieceId: 'fur-elise' }).sourcePieceId, null, 'and no id to navigate to');
assertEq(excerptTapPlan({ abc: LONG_SCORE, seedPieceId: 'fur-elise' }).state, 'none', 'a full-length score is not badged, so it is no control either');
assertEq(excerptTapPlan({ abc: FOUR_BARS, seedPieceId: 'fur-elise', isSample: false }).state, 'none', 'a caller saying “not a sample” gets no control');
assertEq(excerptTapPlan({ abc: FOUR_BARS, seedPieceId: null }).state, 'unavailable', 'an excerpt with no seed id cannot be opened: plain text, no control');
assertEq(excerptTapPlan({ abc: FOUR_BARS, seedPieceId: '  ' }).state, 'unavailable', 'a blank seed id is no seed id');
assertEq(excerptTapPlan({ abc: FOUR_BARS, seedPieceId: 'not-a-bundled-score' }).state, 'unavailable', 'an id the editor does not know is never a tap target (it would open the wrong piece)');
assertEq(excerptTapPlan({ abc: FOUR_BARS, seedPieceId: 'air-on-the-g-string' }).state, 'unavailable', 'a seed with no bundled editor score (Air on the G String) stays plain text');
assertEq(excerptTapPlan({ abc: FOUR_BARS, seedPieceId: 'fur-elise', openableIds: ['ode-to-joy'] }).state, 'unavailable', 'the gate really reads the editor’s openable ids');
assertEq(excerptTapPlan({ abc: FOUR_BARS, seedPieceId: 'fur-elise', openableIds: ['ode-to-joy'] }).sourcePieceId, null, 'and hands back no id when it refuses');
assertEq(excerptTapPlan({ abc: FOUR_BARS, seedPieceId: 'ode-to-joy', openableIds: ['ode-to-joy'] }).sourcePieceId, 'ode-to-joy', 'an openable id is returned exactly as given');

// ─── 2. the live sources (floors first) ───────────────────────────────────────
console.log('\n2. the live piece page + badge component');
assert(PIECE.length > 20000, `read ${PIECE_PAGE_FILE} (${PIECE.length} chars)`);
assert(BADGE.length > 800, `read ${BADGE_COMPONENT_FILE} (${BADGE.length} chars)`);

console.log('\n3. the badge on the piece page is a control wired to the Notation Editor');
assertEq(excerptBadgeIsTappableOn(PIECE), true, 'every <SampleBadge> on the piece page carries the gated onPress');
assertEq(excerptTapOpensNotationEditorOnSeedId(PIECE), true, 'the handler opens NotationEditor with { sourcePieceId: <the plan’s id> }');
assertEq(excerptBadgeStaysOutsideBothPills(PIECE), true, 'the badge is still outside the score pill AND the Share pill');
assertEq(excerptBadgeIsOutsideTheScorePressable(PIECE), true, 'vc75 Check 13 guard stays green (outside the score pressable)');
assertEq(excerptBadgeMakesNoTapClaim(PIECE), true, 'vc75 Check 13 guard stays green (no “tap for the full piece” claim)');

console.log('\n4. only the piece page hands the badge a handler');
for (const rel of ['src/screens/TransposedScoreReaderScreen.tsx', 'src/screens/NotationEditorScreen.tsx', 'src/screens/LibraryScreen.tsx']) {
  const source = read(rel);
  const blocks = sampleBadgeBlocks(source);
  assert(blocks.length > 0, `${rel} still renders the badge`);
  assert(
    blocks.every((b) => b.indexOf('onPress') < 0),
    `${rel} keeps its badge plain text (no handler it cannot back with an action)`,
  );
}

console.log('\n5. the badge component is a 44 pt pressable when handed a handler');
assertEq(badgeComponentOffersATapTarget(BADGE), true, `TouchableOpacity + accessibilityRole="button" + ≥${MIN_TAP_TARGET_DP} dp min height and width`);
assertEq(badgeComponentKeepsItsPlainTextPath(BADGE), true, 'with no handler it still renders the plain accessibilityRole="text" View');

// ─── 6. MUTATION PROBES — every guard must bite ───────────────────────────────
console.log('\n6. mutation probes (a green run must not be blind)');
{
  const ON_PRESS = 'onPress={excerptTap.state === \'open\' ? openExcerpt : undefined}';

  const handlerDropped = PIECE.replace(ON_PRESS, '');
  assert(handlerDropped !== PIECE, 'probe: the hosted badge’s press handler really was removed');
  assertEq(excerptBadgeIsTappableOn(handlerDropped), false, 'MUTATION FAILS THE GUARD — one badge back to plain text (the owner’s vc75 defect)');

  const allHandlersDropped = PIECE.split(ON_PRESS).join('');
  assert(allHandlersDropped !== PIECE, 'probe: every badge press handler really was removed');
  assertEq(excerptBadgeIsTappableOn(allHandlersDropped), false, 'MUTATION FAILS THE GUARD — no badge on the page is a control');

  const ungated = PIECE.split(ON_PRESS).join('onPress={openExcerpt}');
  assert(ungated !== PIECE, 'probe: the state gate really was removed from onPress');
  assertEq(excerptBadgeIsTappableOn(ungated), false, 'MUTATION FAILS THE GUARD — an unconditional tap on a badge that may have no openable excerpt');

  const wrongRoute = PIECE.replace("navigation.navigate('NotationEditor', { sourcePieceId: id })", "navigation.navigate('Editor', { itemId: id })");
  assert(wrongRoute !== PIECE, 'probe: the navigate call really was changed');
  assertEq(excerptTapOpensNotationEditorOnSeedId(wrongRoute), false, 'MUTATION FAILS THE GUARD — the tap opens something other than the Notation Editor on sourcePieceId');

  const hardcodedId = PIECE.replace('const id = excerptTap.sourcePieceId;', "const id = 'fur-elise';");
  assert(hardcodedId !== PIECE, 'probe: the plan’s id really was hard-coded');
  assertEq(excerptTapOpensNotationEditorOnSeedId(hardcodedId), false, 'MUTATION FAILS THE GUARD — every piece opening Für Elise');

  const noGuard = PIECE.replace('if (!id) return;', '');
  assert(noGuard !== PIECE, 'probe: the empty-id guard really was removed');
  assertEq(excerptTapOpensNotationEditorOnSeedId(noGuard), false, 'MUTATION FAILS THE GUARD — navigating with no id');

  // Move the badge back inside the Share pill — the other control in that row.
  const inSharePill = PIECE.replace(
    '<Text style={styles.shareText}>\n            {sharing ? \'⏳ Sharing...\' : \'📤 Share\'}\n          </Text>\n        </TouchableOpacity>',
    '<Text style={styles.shareText}>\n            {sharing ? \'⏳ Sharing...\' : \'📤 Share\'}\n          </Text>\n          <SampleBadge abc={pieceExcerptAbc} libraryState={SAMPLE_LIBRARY_STATE_UNVERIFIED} onPress={excerptTap.state === \'open\' ? openExcerpt : undefined} />\n        </TouchableOpacity>',
  );
  assert(inSharePill !== PIECE, 'probe: the badge really was put back inside the Share pill');
  assertEq(excerptBadgeStaysOutsideBothPills(inSharePill), false, 'MUTATION FAILS THE GUARD — a badge nested inside the Share pill');

  const noTouchable = BADGE.replace('<TouchableOpacity', '<View').replace('</TouchableOpacity>', '</View>');
  assert(noTouchable !== BADGE, 'probe: the pressable really was turned back into a View');
  assertEq(badgeComponentOffersATapTarget(noTouchable), false, 'MUTATION FAILS THE GUARD — the badge is not pressable again');

  const smallTarget = BADGE.replace('minHeight: 44,', 'minHeight: 24,').replace('minWidth: 44,', 'minWidth: 24,');
  assert(smallTarget !== BADGE, 'probe: the tap target really was shrunk');
  assertEq(badgeComponentOffersATapTarget(smallTarget), false, 'MUTATION FAILS THE GUARD — a sub-44 pt tap target');

  const noOnPressProp = BADGE.replace('onPress?: () => void;', '');
  assert(noOnPressProp !== BADGE, 'probe: the onPress prop really was removed from the interface');
  assertEq(badgeComponentOffersATapTarget(noOnPressProp), false, 'MUTATION FAILS THE GUARD — the component cannot receive a handler');

  const noPlainPath = BADGE.replace('accessibilityRole="text"', 'accessibilityRole="none"');
  assert(noPlainPath !== BADGE, 'probe: the plain-text path really was altered');
  assertEq(badgeComponentKeepsItsPlainTextPath(noPlainPath), false, 'MUTATION FAILS THE GUARD — every other surface loses its plain label');
}

// ─── 7. gate registration ─────────────────────────────────────────────────────
console.log('\n7. the gate knows about this suite');
const tsconfig = read('tsconfig.tier1.json');
const pkg = read('package.json');
assert(tsconfig.indexOf('src/services/excerptTap.ts') >= 0, 'the helper is compiled by the gate');
assert(tsconfig.indexOf('src/services/vc76ExcerptTapContract.ts') >= 0, 'the contract is compiled by the gate');
assert(tsconfig.indexOf('scripts/vc76ExcerptTap.test.ts') >= 0, 'this suite is compiled by the gate');
assert(pkg.indexOf('vc76ExcerptTap.test.js') >= 0, 'and it is chained into npm run test:tier1');

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
