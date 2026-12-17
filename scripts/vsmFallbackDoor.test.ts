/**
 * vsmFallbackDoor.test.ts — THE SECOND RETAILER DOOR (audit F2).
 *
 * WHAT IT PROVES
 *   1. the resolver accepts ONLY a URL that really pays us (https, the Virtual
 *      Sheet Music host, `af=notesnap` still on it) and returns null for
 *      everything else — a second door that pays nobody renders nothing;
 *   2. the field travels: `/api/pieces` row → CatalogPiece → the piece page's
 *      DailyChallengePiece payload, with no client-side URL building;
 *   3. it is HOSTED on the real piece page, it opens through the page's ONE
 *      in-app shell (the same `onOpen` the primary CTA uses, so it inherits the
 *      offline/error notices), and the disclosure sits OUTSIDE its tap target;
 *   4. the door does not become a second primary CTA: the v47.1 money-block
 *      guards (one pressable, full width, hosted on the unscored path) still pass.
 *
 * Every predicate is also run against a MUTATED copy of the real file and shown
 * to FAIL there, so a green result cannot be vacuous.
 *
 * Plain Node, no react-native, no network. `npm run test:tier1`.
 */
import {
  VSM_AFFILIATE_PARAM,
  VSM_DOOR_COMPONENT_FILE,
  VSM_DOOR_SCREEN_FILE,
  VSM_FALLBACK_LABEL,
  vsmDisclosureIsOutsideTheDoor,
  vsmDoorIsHostedOnPiecePage,
  vsmDoorOpensTheSharedShell,
  vsmFallbackUrl,
} from '../src/services/vsmFallbackDoor';
import {
  moneyCtaBlockHasNoRowSibling,
  moneyCtaBlockIsFullWidth,
  moneyCtaIsHostedOnUnscoredPiecePath,
} from '../src/services/v471bMoneyCta';
import {
  catalogPieceToDetail,
  parseCatalogPiece,
} from '../src/services/catalogSearch';
import type { CatalogPiece } from '../src/types';

let passes = 0;
let failures = 0;

declare const require: ((id: string) => any) & {
  resolve(id: string, options?: { paths?: string[] }): string;
};
declare const process: { cwd(): string; exit(code: number): never };

function assert(ok: boolean, label: string): void {
  if (ok) {
    passes++;
    console.log(`  ✓ ${label}`);
  } else {
    failures++;
    console.log(`  ✗ FAILED: ${label}`);
  }
}

function assertEq<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    console.log(`    expected ${String(expected)}, got ${String(actual)}`);
  }
  assert(actual === expected, label);
}

function repoRoot(): string {
  const fs = require('fs');
  const path = require('path');
  let dir = process.cwd();
  for (let i = 0; i < 6; i += 1) {
    if (fs.existsSync(path.join(dir, 'app.json')) && fs.existsSync(path.join(dir, 'src'))) {
      return dir;
    }
    dir = path.dirname(dir);
  }
  throw new Error('repo root not found from ' + process.cwd());
}

function readSrc(rel: string): string {
  const fs = require('fs');
  const path = require('path');
  return fs.readFileSync(path.join(repoRoot(), rel), 'utf8');
}

/** The URL the LIVE backend serves on every `/api/pieces` row (probed 12-01). */
const LIVE_FALLBACK_URL =
  'https://www.virtualsheetmusic.com/cgi-bin/search/search2.php?k=A+Musical+Snuffbox&af=notesnap';

/** The row shape the live endpoint returns (the fields this feature reads). */
const LIVE_ROW = {
  id: '5244807c-a64e-4cd8-84ff-e740be1cdb87',
  title: 'A Musical Snuffbox',
  composer: 'Anatoly Lyadov',
  catalog: 'Op. 40',
  genre: 'Romantic',
  difficulty: 5,
  difficulty_label: 'Intermediate',
  is_public_domain: true,
  sheet_music_available: false,
  sheet_music_url: null,
  album_art_url: null,
  affiliate_fallback_url: LIVE_FALLBACK_URL,
};

// ─── 1. the resolver: only a door that pays us ───────────────────
function resolverTests(): void {
  console.log('\nthe second door renders ONLY a URL that really pays us');
  assertEq(
    vsmFallbackUrl(LIVE_FALLBACK_URL),
    LIVE_FALLBACK_URL,
    'the live backend URL (https, af=notesnap) is accepted verbatim',
  );
  assertEq(
    vsmFallbackUrl('  ' + LIVE_FALLBACK_URL + '  '),
    LIVE_FALLBACK_URL,
    'surrounding whitespace is trimmed, the URL itself is untouched',
  );
  assertEq(
    vsmFallbackUrl('https://virtualsheetmusic.com/cgi-bin/search/search2.php?k=Bach&af=notesnap'),
    'https://virtualsheetmusic.com/cgi-bin/search/search2.php?k=Bach&af=notesnap',
    'a URL with no www. is accepted too',
  );
  assertEq(vsmFallbackUrl(undefined), null, 'an absent field renders nothing');
  assertEq(vsmFallbackUrl(null), null, 'a null field renders nothing');
  assertEq(vsmFallbackUrl(''), null, 'an empty string renders nothing');
  assertEq(vsmFallbackUrl(42), null, 'a non-string renders nothing');
  assertEq(
    vsmFallbackUrl('http://www.virtualsheetmusic.com/x?af=notesnap'),
    null,
    'http (not https) is refused',
  );
  assertEq(
    vsmFallbackUrl('https://example.com/search?k=Bach&tid=67650'),
    null,
    'a URL carrying no signed parameter of ours is refused',
  );
  assertEq(
    vsmFallbackUrl('https://www.virtualsheetmusic.com/cgi-bin/search/search2.php?k=Bach'),
    null,
    'a VSM URL that has LOST af=notesnap is refused (a door that pays nobody)',
  );
  assertEq(
    vsmFallbackUrl('https://www.virtualsheetmusic.com/x?af=someoneelse'),
    null,
    'a VSM URL tagged for another affiliate is refused',
  );
  assert(VSM_AFFILIATE_PARAM === 'af=notesnap', 'the signed parameter is pinned');
}

// ─── 2. the field travels from the API row to the page payload ───
function plumbingTests(): void {
  console.log('\nthe row\'s own fallback URL travels to the piece page payload');
  const parsed = parseCatalogPiece(LIVE_ROW);
  assert(parsed !== null, 'the live row parses');
  assertEq(
    parsed ? parsed.affiliateFallbackUrl : 'PARSE_FAILED',
    LIVE_FALLBACK_URL,
    'parseCatalogPiece keeps the backend URL verbatim (no query built here)',
  );
  const withoutField = parseCatalogPiece({
    id: LIVE_ROW.id,
    title: LIVE_ROW.title,
    composer: LIVE_ROW.composer,
    sheet_music_available: false,
  });
  assertEq(
    withoutField ? withoutField.affiliateFallbackUrl : 'PARSE_FAILED',
    null,
    'a row without the field carries null (the page then renders no line)',
  );
  assertEq(parseCatalogPiece({ id: '', title: '' }), null, 'a row with no id/title is still dropped');

  const detail = catalogPieceToDetail(parsed as CatalogPiece);
  assertEq(
    detail.affiliateFallbackUrl,
    LIVE_FALLBACK_URL,
    'catalogPieceToDetail carries the door into the piece page payload',
  );
  const noDoor = catalogPieceToDetail({
    id: 'x',
    title: 'Greensleeves',
    composer: 'Traditional',
    catalog: null,
    difficulty: 2,
    difficultyLabel: 'Beginner',
    isPublicDomain: true,
    sheetMusicAvailable: false,
    sheetMusicUrl: null,
    albumArtUrl: null,
  } as CatalogPiece);
  assertEq(noDoor.affiliateFallbackUrl, null, 'a row with no door yields no door on the page');
}

// ─── 3. the real files: hosted, same shell, disclosure outside ──
function liveScanTests(): void {
  console.log('\nlive scan: the door is on the piece page, in the one shell, disclosed');
  const screen = readSrc(VSM_DOOR_SCREEN_FILE);
  const component = readSrc(VSM_DOOR_COMPONENT_FILE);

  assertEq(
    vsmDoorIsHostedOnPiecePage(screen),
    true,
    'PieceDetailScreen hands the row\'s affiliateFallbackUrl to the money CTA',
  );
  assertEq(
    vsmDoorOpensTheSharedShell(component),
    true,
    'the door renders the label, is gated on the resolved URL, and calls the SAME onOpen',
  );
  assertEq(
    vsmDisclosureIsOutsideTheDoor(component),
    true,
    'the disclosure is on the surface and OUTSIDE the door\'s tap target',
  );
  assert(
    component.indexOf('Linking') < 0,
    'the component never reaches the system browser',
  );
  assert(
    VSM_FALLBACK_LABEL === "Can't find it? Search Virtual Sheet Music",
    'the quiet line says exactly what the owner asked for',
  );

  // …and the v47.1 money-block guards still pass on the real files.
  assertEq(
    moneyCtaBlockHasNoRowSibling(component),
    true,
    'the primary block still holds exactly ONE pressable (the door sits outside it)',
  );
  assertEq(
    moneyCtaBlockIsFullWidth(component),
    true,
    'the primary block is still full width with no row sibling',
  );
  assertEq(
    moneyCtaIsHostedOnUnscoredPiecePath(screen),
    true,
    'the money CTA is still hosted on the unscored-piece path',
  );
}

// ─── 4. mutation probes: put each defect back, watch the guard fail ─
function mutationTests(): void {
  console.log('\nmutation probes: each way the door could break, the guard bites');
  const screen = readSrc(VSM_DOOR_SCREEN_FILE);
  const component = readSrc(VSM_DOOR_COMPONENT_FILE);

  // (a) the screen stops passing the field → the door is defined but never fed.
  const noField = screen.replace(
    'fallbackUrl={piece.affiliateFallbackUrl ?? null}',
    '',
  );
  assert(noField !== screen, 'the hosting mutation changed PieceDetailScreen');
  assertEq(
    vsmDoorIsHostedOnPiecePage(noField),
    false,
    'MUTATION: a screen that never passes the row\'s URL FAILS the hosting guard',
  );

  // (b) the door opens the system browser instead of the in-app shell.
  const browserDoor = component.replace(
    'onPress={() => onOpen(fallback)}',
    'onPress={() => Linking.openURL(fallback)}',
  );
  assert(browserDoor !== component, 'the browser mutation changed the component');
  assertEq(
    vsmDoorOpensTheSharedShell(browserDoor),
    false,
    'MUTATION: a door that leaves the app FAILS the shared-shell guard',
  );

  // (c) the door renders unconditionally (no resolved URL to gate on).
  const ungated = component.replace('{fallback ? (', '{true ? (');
  assert(ungated !== component, 'the gate mutation changed the component');
  assertEq(
    vsmDoorOpensTheSharedShell(ungated),
    false,
    'MUTATION: a door rendered without a resolved URL FAILS the guard',
  );

  // (d) the label is dropped → the line renders nothing a user can read.
  const noLabel = component
    .split('{VSM_FALLBACK_LABEL}')
    .join('{"Can\'t find it?"}');
  assert(noLabel !== component, 'the label mutation changed the component');
  assertEq(
    vsmDoorOpensTheSharedShell(noLabel),
    false,
    'MUTATION: a door without its pinned label FAILS the guard',
  );

  // (e) the disclosure is moved INSIDE the door's tap target.
  const insideDoor = component.replace(
    '<Text style={styles.vsmFallbackText}>{VSM_FALLBACK_LABEL}</Text>',
    '<Text style={styles.vsmFallbackText}>{VSM_FALLBACK_LABEL}</Text>\n' +
      '          <Text style={styles.moneyCtaDisclosure}>{AFFILIATE_DISCLOSURE}</Text>',
  );
  assert(insideDoor !== component, 'the disclosure mutation changed the component');
  assertEq(
    vsmDisclosureIsOutsideTheDoor(insideDoor),
    false,
    'MUTATION: a disclosure inside the tap target FAILS the placement guard',
  );

  // (f) the door is moved INTO the primary block → the owner's duplicate-CTA
  //     class, and the block's one-pressable rule breaks.
  //
  // RETARGETED (vc73): this used to anchor on `{AFFILIATE_DISCLOSURE}</Text>`
  // followed immediately by the block's `</View>`. The format cue now follows
  // the disclosure, so that anchor no longer exists and the mutation silently
  // no-opped. It now lands the extra pressable right after the disclosure —
  // still INSIDE `moneyCtaBlock` — so the defect it proves is unchanged.
  const insideBlock = component.replace(
    '{AFFILIATE_DISCLOSURE}</Text>',
    '{AFFILIATE_DISCLOSURE}</Text>\n        <TouchableOpacity accessibilityRole="button" />',
  );
  assert(insideBlock !== component, 'the block mutation changed the component');
  assertEq(
    moneyCtaBlockHasNoRowSibling(insideBlock),
    false,
    'MUTATION: a second pressable inside the money block FAILS the one-CTA guard',
  );
}

// ─── run ────────────────────────────────────────────────────────
function main(): void {
  console.log('audit F2 — the second retailer door (Virtual Sheet Music)');
  resolverTests();
  plumbingTests();
  liveScanTests();
  mutationTests();
  console.log(`\n${passes} passed, ${failures} failed\n`);
  process.exit(failures === 0 ? 0 : 1);
}

try {
  main();
} catch (err) {
  failures++;
  console.error('  ✗ FAILED: suite threw', err);
  console.log(`\n${passes} passed, ${failures} failed\n`);
  process.exit(1);
}
