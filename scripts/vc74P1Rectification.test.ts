/**
 * vc74P1Rectification.test.ts — ONE GUARD FILE FOR THE THREE VC74 P1 ITEMS.
 *
 * The three items are independent fixes that all landed on the same branch, and
 * each one has a shape that a green gate would NOT have seen:
 *
 *   #2 THE SCOPE LINE BEYOND PAGE COUNT. `hostedScoreLine` printed "The complete
 *      edition — 4 pages." and nothing about what the edition is FOR or WHICH
 *      edition it is. `/api/pieces` has served `instrument` and `edition_source`
 *      all along; the parser dropped them, so every surface read a scope of
 *      pages alone. This asserts the whole path — API row → `parseCatalogPiece`
 *      → `catalogPieceToDetail` → `fullScorePlan` — and that a row with both
 *      fields null prints exactly the old sentence (nothing invented).
 *
 *   #3 THE TOGGLE'S WORD. The reader's full-page icon does NOT re-fit the page;
 *      it hides the header and footer. Calling it "Full screen" claimed a fit
 *      change that never happened (owner device pass vc73). The word is now ONE
 *      shared constant, and the surfaces that really DO open a full-screen modal
 *      keep the old word. A label is invisible to every other suite: this is the
 *      guard.
 *
 *   #20 BOTH RETAILER DOORS IN ONE SALE BLOCK. A page with no hosted score
 *      offers two retailers — the Sheet Music Direct "Get sheet music" pill and
 *      the quieter Virtual Sheet Music row — and the small print used to sit
 *      BETWEEN them, in the primary flow. Now both doors are grouped in one
 *      `moneyCtaBlock` and the disclosure follows them, still outside every tap
 *      target. The block must hold EXACTLY those two pressables, never a third.
 *
 * Every predicate is also run against a MUTATED copy of the REAL file and shown
 * to FAIL there, so a green result cannot be vacuous.
 *
 * Plain Node, no react-native, no network. `npm run test:tier1`.
 */
import {
  catalogPieceToDetail,
  parseCatalogPiece,
} from '../src/services/catalogSearch';
import { fullScorePlan, hostedScoreLine } from '../src/services/fullScore';
import {
  SCORE_EXPAND_LABEL,
  SCORE_EXPAND_MODAL_LABEL,
  SCORE_EXPAND_READONLY_LABEL,
} from '../src/services/scoreExpand';
import {
  IMMERSIVE_ENTER_LABEL,
  IMMERSIVE_EXIT_LABEL,
} from '../src/services/sheetViewerFit';
import {
  PARTNER_STORE_CTA,
  PARTNER_STORE_FORMATS,
} from '../src/services/partnerStore';
import { VSM_FALLBACK_LABEL } from '../src/services/vsmFallbackDoor';
import {
  MONEY_CTA_BLOCK_STYLE,
  MONEY_CTA_DOOR_COUNT,
  blockSpan,
  moneyCtaBlockHasNoRowSibling,
  moneyCtaDoorsAreLive,
  resolveUnscoredMoneyCta,
} from '../src/services/v471bMoneyCta';
import { maskComments } from '../src/services/modalBackContract';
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

const PIECE_SCREEN = 'src/screens/PieceDetailScreen.tsx';
const CTA_COMPONENT = 'src/components/OfficialEditionsCta.tsx';
const SCORE_VIEWER = 'src/components/ScoreViewer.tsx';
const PDF_VIEWER = 'src/screens/PdfViewerScreen.tsx';
const EXPAND_BUTTON = 'src/components/ExpandScoreButton.tsx';

// ─── #2: the scope line beyond page count ───────────────────────

/** A `/api/pieces` row as the live endpoint serves it (the fields #2 reads). */
const HOSTED_ROW = {
  id: '9f1d0c2a-0000-4000-8000-furelise0001',
  title: 'Für Elise',
  composer: 'Ludwig van Beethoven',
  catalog: 'WoO 59',
  genre: 'Classical',
  difficulty: 4,
  difficulty_label: 'Intermediate',
  is_public_domain: true,
  sheet_music_available: true,
  sheet_music_url: 'https://notesnap.app/api/sheets/9f1d0c2a-0000-4000-8000-furelise0001.pdf',
  page_count: 4,
  is_complete: true,
  instrument: 'Piano',
  edition_source: 'Mutopia 1654',
};

/** A row with no scope facts at all — the old behaviour must be untouched. */
const BARE_ROW = {
  id: '9f1d0c2a-0000-4000-8000-furelise0002',
  title: 'Für Elise',
  composer: 'Ludwig van Beethoven',
  is_public_domain: true,
  sheet_music_available: true,
  sheet_music_url: 'https://notesnap.app/api/sheets/9f1d0c2a-0000-4000-8000-furelise0002.pdf',
  page_count: 4,
  is_complete: true,
};

/** The piece screen must FEED the scope into the plan, not just hold it. */
function pieceScreenFeedsScope(source: string): boolean {
  const masked = maskComments(source);
  const at = masked.indexOf('fullScorePlan({');
  if (at < 0) return false;
  const call = masked.slice(at, at + 1400);
  if (call.indexOf('instrument:') < 0) return false;
  if (call.indexOf('editionSource:') < 0) return false;
  // The snake_case fallback is the half that carries the API row's own spelling.
  if (call.indexOf('edition_source?:') < 0) return false;
  return true;
}

function scopeLineTests(): void {
  console.log('\n#2 — the scope line carries instrumentation and edition, or nothing');

  const parsed = parseCatalogPiece(HOSTED_ROW) as CatalogPiece | null;
  assert(parsed !== null, 'the live-shaped hosted row parses');
  assertEq(parsed ? parsed.instrument : 'PARSE_FAILED', 'Piano', 'parseCatalogPiece keeps the row\'s instrument');
  assertEq(
    parsed ? parsed.editionSource : 'PARSE_FAILED',
    'Mutopia 1654',
    'parseCatalogPiece keeps the row\'s edition_source',
  );

  const detail = catalogPieceToDetail(parsed as CatalogPiece);
  assertEq(detail.instrument, 'Piano', 'catalogPieceToDetail carries the instrument to the page payload');
  assertEq(detail.editionSource, 'Mutopia 1654', 'catalogPieceToDetail carries the edition to the page payload');

  const plan = fullScorePlan({
    sheetMusicUrl: parsed?.sheetMusicUrl,
    isComplete: parsed?.isComplete === true,
    pageCount: parsed?.pageCount,
    instrument: detail.instrument,
    editionSource: detail.editionSource,
  });
  assertEq(plan.mode, 'hosted', 'a hosted score still wins over any ABC');
  assertEq(
    plan.line,
    'The complete edition — 4 pages, for Piano · Mutopia 1654.',
    'the page line names pages, instrumentation and edition (row → parse → detail → plan)',
  );
  assert(plan.line !== 'The complete edition — 4 pages.', 'the scope line is no longer page count alone');

  // THE OLD SENTENCE, UNCHANGED, when the row carries no scope facts.
  const bare = parseCatalogPiece(BARE_ROW) as CatalogPiece | null;
  assert(bare !== null, 'the bare row parses');
  assertEq(bare ? bare.instrument : 'PARSE_FAILED', null, 'an absent instrument is null, never a guess');
  assertEq(bare ? bare.editionSource : 'PARSE_FAILED', null, 'an absent edition_source is null');
  const bareDetail = catalogPieceToDetail(bare as CatalogPiece);
  const barePlan = fullScorePlan({
    sheetMusicUrl: bare?.sheetMusicUrl,
    isComplete: bare?.isComplete === true,
    pageCount: bare?.pageCount,
    instrument: bareDetail.instrument,
    editionSource: bareDetail.editionSource,
  });
  assertEq(
    barePlan.line,
    'The complete edition — 4 pages.',
    'with both fields null the line is EXACTLY the old sentence — nothing invented',
  );
  // A whitespace-only value is not a scope.
  assertEq(
    hostedScoreLine(4, true, { instrument: '   ', editionSource: '' }),
    'The complete edition — 4 pages.',
    'blank/whitespace scope values print nothing',
  );
  // One field alone prints only that field.
  assertEq(
    hostedScoreLine(4, true, { instrument: 'Guitar', editionSource: null }),
    'The complete edition — 4 pages, for Guitar.',
    'instrument alone prints the instrumentation',
  );
  assertEq(
    hostedScoreLine(4, true, { instrument: null, editionSource: 'Mutopia 1654' }),
    'The complete edition — 4 pages · Mutopia 1654.',
    'edition alone prints the edition',
  );

  // THE MUTATION: a plan that is NOT fed the scope is the pre-fix line.
  const unscoped = fullScorePlan({
    sheetMusicUrl: parsed?.sheetMusicUrl,
    isComplete: parsed?.isComplete === true,
    pageCount: parsed?.pageCount,
  });
  assertEq(
    unscoped.line,
    'The complete edition — 4 pages.',
    'MUTATION: a plan called without the scope falls back to the old page-count line',
  );
  assert(
    unscoped.line !== plan.line,
    'MUTATION: …so the two lines differ — the guard bites if the screen stops feeding it',
  );

  // THE SCREEN: it really passes both fields into the plan.
  const screen = readSrc(PIECE_SCREEN);
  assert(screen.length > 5000, 'the piece screen source was really read');
  assert(pieceScreenFeedsScope(screen), 'PieceDetailScreen feeds instrument + editionSource (both spellings) into fullScorePlan');
  const noSnake = screen.replace('edition_source?:', 'editionSrc?:');
  assert(noSnake !== screen, 'probe: the snake_case fallback was removed from the screen');
  assert(
    !pieceScreenFeedsScope(noSnake),
    'MUTATION: dropping the snake_case fallback FAILS the screen guard (the API row\'s spelling is lost)',
  );
  const noInstrument = screen.replace('instrument:', 'instrumentName:');
  assert(noInstrument !== screen, 'probe: the instrument prop was renamed');
  assert(
    !pieceScreenFeedsScope(noInstrument),
    'MUTATION: a screen that stops passing instrument FAILS the screen guard',
  );
}

// ─── #3: the header/footer toggle's word ────────────────────────

/** A surface carries the toggle's shared constant — not a local string. */
function surfaceUsesToggleConstant(source: string, needle: string): boolean {
  const masked = maskComments(source);
  return masked.indexOf(needle) >= 0;
}

function toggleWordTests(): void {
  console.log('\n#3 — the toggle says header & footer; only a real full-screen modal says "Full screen"');

  assertEq(SCORE_EXPAND_LABEL, 'Hide header & footer', 'the toggle\'s word is the owner\'s: "Hide header & footer"');
  assertEq(
    IMMERSIVE_ENTER_LABEL,
    SCORE_EXPAND_LABEL,
    'the score reader and the PDF reader share that ONE constant (the pin stays literally true)',
  );
  assertEq(IMMERSIVE_EXIT_LABEL, 'Show header & footer', 'the way back out says "Show header & footer"');
  assertEq(SCORE_EXPAND_MODAL_LABEL, 'Full screen', 'the real full-screen modal keeps "Full screen"');
  assert(
    String(SCORE_EXPAND_LABEL) !== String(SCORE_EXPAND_MODAL_LABEL),
    'the toggle word and the modal word are two different words',
  );
  assert(
    SCORE_EXPAND_READONLY_LABEL.indexOf(SCORE_EXPAND_MODAL_LABEL) === 0,
    'the read-only modal label still starts from the modal word',
  );
  // THE MUTATION at constant level: the pre-fix value was "Full screen".
  assert(
    String('Full screen') !== String(SCORE_EXPAND_LABEL) &&
      String('Full screen') !== String(IMMERSIVE_ENTER_LABEL),
    'MUTATION: the pre-fix word "Full screen" no longer satisfies the toggle constant',
  );

  // THE SURFACES: the two readers render the shared constant.
  const viewer = readSrc(SCORE_VIEWER);
  const pdf = readSrc(PDF_VIEWER);
  assert(viewer.length > 5000, 'the score viewer source was really read');
  assert(pdf.length > 5000, 'the PDF viewer screen source was really read');
  assert(
    surfaceUsesToggleConstant(viewer, 'accessibilityLabel={IMMERSIVE_ENTER_LABEL}'),
    'ScoreViewer\'s expander carries the shared toggle constant',
  );
  assert(
    surfaceUsesToggleConstant(pdf, 'label={IMMERSIVE_ENTER_LABEL}'),
    'PdfViewerScreen hands the shared toggle constant to its expander',
  );
  assert(
    maskComments(viewer).indexOf('accessibilityLabel="Full screen"') < 0,
    'ScoreViewer does not hard-code the modal word on the toggle',
  );

  // THE MODAL SURFACES keep the modal word: the shared button's DEFAULT label.
  const button = readSrc(EXPAND_BUTTON);
  assert(
    surfaceUsesToggleConstant(button, 'label = SCORE_EXPAND_MODAL_LABEL'),
    'ExpandScoreButton\'s default label is the modal word (the five real full-screen modals)',
  );

  // MUTATIONS — put the pre-fix label back on each surface.
  const viewerOld = viewer.replace(
    'accessibilityLabel={IMMERSIVE_ENTER_LABEL}',
    'accessibilityLabel="Full screen"',
  );
  assert(viewerOld !== viewer, 'probe: the score viewer\'s toggle was relabelled "Full screen"');
  assert(
    !surfaceUsesToggleConstant(viewerOld, 'accessibilityLabel={IMMERSIVE_ENTER_LABEL}'),
    'MUTATION: a hard-coded "Full screen" on the toggle FAILS the viewer guard',
  );
  const pdfOld = pdf.replace('label={IMMERSIVE_ENTER_LABEL}', 'label="Full screen"');
  assert(pdfOld !== pdf, 'probe: the PDF reader\'s expander was relabelled "Full screen"');
  assert(
    !surfaceUsesToggleConstant(pdfOld, 'label={IMMERSIVE_ENTER_LABEL}'),
    'MUTATION: a hard-coded "Full screen" on the PDF reader FAILS the guard',
  );
  const buttonOld = button.replace(
    'label = SCORE_EXPAND_MODAL_LABEL',
    'label = SCORE_EXPAND_LABEL',
  );
  assert(buttonOld !== button, 'probe: the modal button inherited the toggle\'s word');
  assert(
    !surfaceUsesToggleConstant(buttonOld, 'label = SCORE_EXPAND_MODAL_LABEL'),
    'MUTATION: a full-screen modal reading "Hide header & footer" FAILS the guard',
  );
}

// ─── #20: both retailer doors in one sale block ─────────────────

function blockInner(source: string): string {
  const masked = maskComments(source);
  const span = blockSpan(masked, MONEY_CTA_BLOCK_STYLE);
  return span ? masked.slice(span.start, span.end) : '';
}

/** Both doors sit in the block, in order, and the small print follows them. */
function bothDoorsBeforeSmallPrint(inner: string): boolean {
  const pill = inner.indexOf('{PARTNER_STORE_CTA}');
  const door = inner.indexOf('{VSM_FALLBACK_LABEL}');
  const disclosure = inner.indexOf('{AFFILIATE_DISCLOSURE}');
  if (pill < 0 || door < 0 || disclosure < 0) return false;
  return pill < door && door < disclosure;
}

/** The disclosure is plain text AFTER every pressable in the block. */
function disclosureOutsideEveryTapTarget(inner: string): boolean {
  const disclosure = inner.indexOf('{AFFILIATE_DISCLOSURE}');
  if (disclosure < 0) return false;
  const lastClose = inner.lastIndexOf('</TouchableOpacity>');
  if (lastClose < 0 || lastClose > disclosure) return false;
  if (inner.indexOf('<TouchableOpacity', disclosure) >= 0) return false;
  return true;
}

/** The block carries the two doors' own copy, verbatim, and exactly two pressables. */
function blockCarriesBothDoors(inner: string): boolean {
  if (inner.indexOf('{PARTNER_STORE_CTA}') < 0) return false;
  if (inner.indexOf('{VSM_FALLBACK_LABEL}') < 0) return false;
  if (inner.indexOf('{PARTNER_STORE_FORMATS}') < 0) return false;
  const controls = inner.match(/accessibilityRole="button"/g);
  return !!controls && controls.length === MONEY_CTA_DOOR_COUNT;
}

function groupedDoorsTests(): void {
  console.log('\n#20 — both retailer doors in ONE sale block, small print after them');

  assertEq(PARTNER_STORE_CTA, 'Get sheet music', 'the primary pill keeps the owner\'s copy, verbatim');
  assertEq(
    PARTNER_STORE_FORMATS,
    'Digital or printable editions, sold by our partner stores.',
    'the digital/printable format cue is unchanged',
  );
  assertEq(MONEY_CTA_DOOR_COUNT, 2, 'the block is pinned to TWO retailer doors');

  const component = readSrc(CTA_COMPONENT);
  assert(component.length > 1500, 'the CTA component source was really read');
  const inner = blockInner(component);
  assert(inner.length > 200, 'the money block span was really read');

  assert(moneyCtaBlockHasNoRowSibling(component), 'the block holds exactly the TWO retailer doors and the disclosure');
  assert(
    moneyCtaDoorsAreLive(component),
    'both doors\' own conditions are live (the block is skipped with no URL, the second door is gated on `fallback`)',
  );
  assert(blockCarriesBothDoors(inner), 'both doors\' labels and the format cue are rendered INSIDE the one block');
  assert(
    bothDoorsBeforeSmallPrint(inner),
    'order inside the block: primary pill → VSM door → small print',
  );
  assert(
    disclosureOutsideEveryTapTarget(inner),
    'the disclosure is plain text AFTER both doors, outside every tap target',
  );
  // Both doors open through the page's ONE shell opener.
  const taps = inner.match(/onPress=\{\(\)\s*=>\s*onOpen\(/g) || [];
  assertEq(taps.length, 2, 'both doors call the page\'s one in-app shell opener (onOpen)');
  // The primary door still pays us.
  const cta = resolveUnscoredMoneyCta({ title: 'Für Elise', composer: 'Ludwig van Beethoven' });
  assert(
    !!cta.url && cta.url.indexOf('tid=67650') >= 0 && cta.url.indexOf('affiliateId=67650') >= 0,
    'the primary door\'s URL still carries tid=67650 + affiliateId=67650',
  );
  assert(component.indexOf('Linking') < 0, 'the component never reaches the system browser');

  // ── MUTATIONS ──────────────────────────────────────────────────
  const disclosureLine =
    '      <Text style={styles.moneyCtaDisclosure}>{AFFILIATE_DISCLOSURE}</Text>\n';

  // (a) the pre-fix order: the small print back BETWEEN the two doors.
  const disclosureBetween = component
    .replace(disclosureLine, '')
    .replace(
      '      </TouchableOpacity>\n      {/*',
      '      </TouchableOpacity>\n' + disclosureLine + '      {/*',
    );
  assert(disclosureBetween !== component, 'probe: the disclosure was moved back up between the doors');
  assert(
    !bothDoorsBeforeSmallPrint(blockInner(disclosureBetween)),
    'MUTATION: a disclosure wedged between the two doors FAILS the order guard',
  );

  // (b) a third control joins the block (the owner's duplicate-CTA class).
  const withThird = component.replace(
    '{AFFILIATE_DISCLOSURE}</Text>',
    '{AFFILIATE_DISCLOSURE}</Text>\n      <TouchableOpacity accessibilityRole="button" />',
  );
  assert(withThird !== component, 'probe: a third pressable was added to the block');
  assert(
    !moneyCtaBlockHasNoRowSibling(withThird),
    'MUTATION: a THIRD pressable in the block FAILS the two-doors guard',
  );

  // (c) the disclosure is moved INSIDE the second door's tap target.
  const insideDoor = component.replace(
    '<Text style={styles.vsmFallbackText}>{VSM_FALLBACK_LABEL}</Text>',
    '<Text style={styles.vsmFallbackText}>{VSM_FALLBACK_LABEL}</Text>\n' +
      '        <Text style={styles.moneyCtaDisclosure}>{AFFILIATE_DISCLOSURE}</Text>',
  );
  assert(insideDoor !== component, 'probe: the disclosure was moved inside the door');
  assert(
    !disclosureOutsideEveryTapTarget(blockInner(insideDoor)),
    'MUTATION: a disclosure inside a door\'s tap target FAILS the placement guard',
  );

  // (d) the digital/printable format cue is dropped from the block.
  const noFormats = component.replace('{PARTNER_STORE_FORMATS}', "{'Digital editions.'}");
  assert(noFormats !== component, 'probe: the format cue was replaced');
  assert(
    !blockCarriesBothDoors(blockInner(noFormats)),
    'MUTATION: a block that stops rendering the shared format cue FAILS the guard',
  );

  // (e) the primary pill's copy is localised to a local string.
  const localCopy = component
    .split('{PARTNER_STORE_CTA}')
    .join("{'Buy now'}");
  assert(localCopy !== component, 'probe: the pill\'s copy was replaced with a local string');
  assert(
    !blockCarriesBothDoors(blockInner(localCopy)),
    'MUTATION: a pill that stops rendering PARTNER_STORE_CTA FAILS the guard',
  );

  // (f) THE CONDITION FLIP (the hole the owner found, 12-26): `{fallback ? (`
  // becomes `{false ? (` — both `accessibilityRole="button"` tags are still in
  // source, but the second door never renders. This MUST fail loudly.
  const flippedDoor = component.replace('{fallback ? (', '{false ? (');
  assert(flippedDoor !== component, 'probe: the second door\'s condition was flipped to `false`');
  assert(
    !moneyCtaDoorsAreLive(flippedDoor),
    'MUTATION: a flipped second-door condition (`{false ? (`) FAILS the doors-are-live guard',
  );
  assert(
    !moneyCtaBlockHasNoRowSibling(flippedDoor),
    'MUTATION: a flipped second-door condition FAILS the #20 two-doors guard itself',
  );

  // (g) the whole-block guard is flipped so a row with no URL still renders.
  const flippedNone = component.replace(
    "if (cta.kind === 'none' || !cta.url) return null;",
    'if (false) return null;',
  );
  assert(flippedNone !== component, 'probe: the no-destination guard was flipped');
  assert(
    !moneyCtaDoorsAreLive(flippedNone),
    'MUTATION: a flipped no-destination early return FAILS the doors-are-live guard',
  );

  // (h) the primary pill is hidden behind a constant condition.
  const hiddenPill = component.replace(
    '<TouchableOpacity\n        style={styles.moneyCtaBtn}',
    '{false ? (\n      <TouchableOpacity\n        style={styles.moneyCtaBtn}',
  );
  assert(hiddenPill !== component, 'probe: the primary door was put behind `{false ? (`');
  assert(
    !moneyCtaDoorsAreLive(hiddenPill),
    'MUTATION: a primary door behind a constant condition FAILS the doors-are-live guard',
  );
}

// ─── run ────────────────────────────────────────────────────────

function main(): void {
  console.log('vc74 P1 rectification — #2 scope line, #3 toggle word, #20 grouped retailer doors');
  scopeLineTests();
  toggleWordTests();
  groupedDoorsTests();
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
