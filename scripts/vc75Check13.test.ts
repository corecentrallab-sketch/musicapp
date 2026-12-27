/**
 * vc75Check13.test.ts — vc75 Check 13 (P0): the Für Elise piece page's nested
 * sample chip, the clipped Share pill, the repeated CC BY typeset string and the
 * truncated bottom tabs (owner screenshot /home/team/shared/uploads/vc75/check13.png,
 * vc74 device pass 2026-12-26).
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

import { fullScorePlan, hostedScoreCredit } from '../src/services/fullScore';
import { sampleBadgeLabel } from '../src/services/sampleBadge';
import {
  PIECE_PAGE_FILE,
  TAB_LABEL_MAX_CHARS,
  TAB_NAVIGATOR_FILE,
  bothPillsCentreTheirLabels,
  excerptBadgeIsOutsideTheScorePressable,
  excerptBadgeMakesNoTapClaim,
  tabBarLabels,
  tabLabelsFitTheirSlots,
} from '../src/services/vc75Check13Contract';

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
const TABS = read(TAB_NAVIGATOR_FILE);

// ─── 1. the CC BY credit never repeats the scope sentence's typeset string ────
console.log('\n1. the credit line vs the scope sentence (vc75 Check 13)');
const EDITION = 'IMSLP #249954 — typeset Jonathan Faiman (Faiman Music, ASCAP), 2012';
const CC_BY_PLAN = fullScorePlan({
  sheetMusicUrl: 'https://notesnap.app/api/sheets/furelise.pdf',
  isComplete: true,
  pageCount: 4,
  editionSource: EDITION,
  licence: 'CC BY 3.0',
});
assertEq(
  CC_BY_PLAN.sentence,
  `Full score — 4 pages · ${EDITION}.`,
  'the scope sentence names the edition source (the one place it is printed)',
);
assertEq(
  CC_BY_PLAN.credit,
  'Credit: CC BY 3.0 (Creative Commons Attribution 3.0)',
  'the credit line carries the licence and NOT the typeset string the sentence already printed',
);
assert(
  (CC_BY_PLAN.credit ?? '').indexOf('IMSLP #249954') < 0 &&
    (CC_BY_PLAN.credit ?? '').indexOf('Faiman') < 0,
  'no part of the typeset string is repeated in the credit',
);
assertEq(
  hostedScoreCredit('CC BY 3.0', EDITION),
  `Credit: CC BY 3.0 (Creative Commons Attribution 3.0) · ${EDITION}`,
  'called with no sentence beside it, the credit still names the edition source',
);
assertEq(
  hostedScoreCredit('CC BY 3.0', 'Mutopia 1654', 'Full score — 3 pages.'),
  'Credit: CC BY 3.0 (Creative Commons Attribution 3.0) · Mutopia 1654',
  'a sentence that does NOT name the edition source keeps it in the credit',
);
assertEq(
  fullScorePlan({ sheetMusicUrl: 'https://x/y.pdf', licence: 'Public Domain', editionSource: EDITION }).credit,
  null,
  'a Public Domain row still prints no credit line',
);

// ─── 2. the live sources (floors first) ───────────────────────────────────────
console.log('\n2. the live piece page + tab bar');
assert(PIECE.length > 20000, `read ${PIECE_PAGE_FILE} (${PIECE.length} chars)`);
assert(TABS.length > 1000, `read ${TAB_NAVIGATOR_FILE} (${TABS.length} chars)`);

console.log('\n3. the sample chip is OUTSIDE the score pressable and claims no tap');
assertEq(
  excerptBadgeIsOutsideTheScorePressable(PIECE),
  true,
  'no <SampleBadge> inside the "Open full score" TouchableOpacity',
);
assertEq(
  excerptBadgeMakesNoTapClaim(PIECE),
  true,
  'the badge that moved out is the claim-free state (no "tap for the full piece" on a plain chip)',
);
assertEq(
  sampleBadgeLabel({
    abc: 'K:C\nE E F G | G F E D | C C D E | E2 D2 |]',
    libraryState: 'unverified',
  }),
  'Sample · 4-bar excerpt — a short excerpt, not the whole piece',
  'the wording the moved badge now carries is the claim-free one',
);

console.log('\n4. both pills centre their own label');
assertEq(bothPillsCentreTheirLabels(PIECE), true, 'the Share pill and the score pill both centre their label');

console.log('\n5. the bottom tab labels fit their slots');
const labels = tabBarLabels(TABS);
assertEq(labels.length, 6, 'six tabs read from the navigator');
assertEq(labels.join(','), 'Home,History,Find,Library,Editor,Settings', 'every tab draws its own short label (tabBarLabel, else title)');
assert(
  labels.every((l) => l.length <= TAB_LABEL_MAX_CHARS),
  `every tab label is ≤ ${TAB_LABEL_MAX_CHARS} chars (none ellipsizes)`,
);
assertEq(tabLabelsFitTheirSlots(TABS), true, 'tabLabelsFitTheirSlots accepts the real navigator');

// ─── 6. MUTATION PROBES — every guard must bite ───────────────────────────────
console.log('\n6. mutation probes (a green run must not be blind)');
{
  // The chip back inside the pressable — the exact vc74 defect.
  const backInside = PIECE.replace(
    '<Text style={styles.viewSheetText}>{primaryAction.label}</Text>\n          </TouchableOpacity>',
    '<Text style={styles.viewSheetText}>{primaryAction.label}</Text>\n            <SampleBadge abc={pieceExcerptAbc} libraryState={SAMPLE_LIBRARY_STATE_UNVERIFIED} />\n          </TouchableOpacity>',
  );
  assert(backInside !== PIECE, 'probe: the chip really was put back inside the pill');
  assertEq(
    excerptBadgeIsOutsideTheScorePressable(backInside),
    false,
    'MUTATION FAILS THE GUARD — a sample chip nested inside the score pressable',
  );

  const tapClaim = PIECE.replace(
    'libraryState={SAMPLE_LIBRARY_STATE_UNVERIFIED}',
    'libraryState="full-score-opens-on-tap"',
  );
  assert(tapClaim !== PIECE, 'probe: the claim-free state really was replaced');
  assertEq(
    excerptBadgeMakesNoTapClaim(tapClaim),
    false,
    'MUTATION FAILS THE GUARD — "tap for the full piece" on a chip that is not a tap target',
  );

  const noBadge = PIECE.split('<SampleBadge').join('<SamplePill');
  assert(noBadge !== PIECE, 'probe: the badge really was removed from the page');
  assertEq(excerptBadgeIsOutsideTheScorePressable(noBadge), false, 'MUTATION FAILS THE GUARD — the badge deleted instead of moved');
  assertEq(excerptBadgeMakesNoTapClaim(noBadge), false, 'MUTATION FAILS THE GUARD — no badge left to state anything');

  const uncentred = PIECE.replace(
    "    justifyContent: 'center',\n  },\n  shareBtnDisabled: {",
    '  },\n  shareBtnDisabled: {',
  );
  assert(uncentred !== PIECE, 'probe: the Share pill\'s centring really was removed');
  assertEq(
    bothPillsCentreTheirLabels(uncentred),
    false,
    'MUTATION FAILS THE GUARD — the Share pill back to a label at the top of a stretched pill',
  );

  const longLabels = TABS.replace("tabBarLabel: 'Library',", '');
  assert(longLabels !== TABS, 'probe: the Library tab\'s short label really was removed');
  assertEq(
    tabLabelsFitTheirSlots(longLabels),
    false,
    'MUTATION FAILS THE GUARD — a tab falling back to its two-word title ("M…")',
  );

  const titleAsLabel = TABS.replace("tabBarLabel: 'Find',", "tabBarLabel: 'Find a Piece',");
  assert(titleAsLabel !== TABS, 'probe: the Find tab\'s label really was made two words again');
  assertEq(
    tabLabelsFitTheirSlots(titleAsLabel),
    false,
    'MUTATION FAILS THE GUARD — "Find a Piece" back as the tab label',
  );
}

// ─── 7. gate registration ─────────────────────────────────────────────────────
console.log('\n7. the gate knows about this suite');
const tsconfig = read('tsconfig.tier1.json');
const pkg = read('package.json');
assert(tsconfig.indexOf('src/services/vc75Check13Contract.ts') >= 0, 'the contract is compiled by the gate');
assert(tsconfig.indexOf('scripts/vc75Check13.test.ts') >= 0, 'this suite is compiled by the gate');
assert(pkg.indexOf('vc75Check13.test.js') >= 0, 'and it is chained into npm run test:tier1');

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
