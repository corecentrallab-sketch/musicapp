/**
 * v471bMoneyCta.test.ts — ITEMS 1 + 2 + 3 (v47.1 Part B).
 *
 * ITEM 1 — ONE full-width primary money CTA on a page with no hosted score, and
 *          NOTHING laid out on the same row (the #199 / v46 red-bar class: a
 *          primary CTA sharing `styles.actions` collapses to its padding).
 * ITEM 2 — the metadata-only rows' honest path: a retailer SEARCH pre-filled
 *          with THAT ROW's own composer + title, carrying affiliate id 67650 on
 *          every route (the v47 Part A D0 class: a query that silently drops the
 *          affiliate id pays nobody).
 * ITEM 3 — the disclosure line is RENDERED on every surface that renders an
 *          affiliate CTA — enumerated, not sampled, and the enumeration cannot
 *          silently miss a new surface.
 *
 * Every layout/hosting predicate is run against the REAL files, and each one is
 * shown to FAIL on a mutated copy (the pre-fix shape) so a green result cannot
 * be vacuous. Plain Node, no react-native, no network. `npm run test:tier1`.
 */
import {
  AFFILIATE_CTA_EXEMPTIONS,
  AFFILIATE_CTA_SURFACES,
  AFFILIATE_DISCLOSURE,
  MONEY_CTA_BLOCK_STYLE,
  MONEY_CTA_EDITIONS_LABEL,
  MONEY_CTA_OFFICIAL_LABEL,
  MONEY_CTA_COMPONENT_FILE,
  PIECE_SCREEN_FILE,
  affiliateSurfacePaths,
  affiliateSurfaceRendersDisclosure,
  affiliateSurfaceScan,
  editionsQuery,
  moneyCtaBlockHasNoRowSibling,
  moneyCtaBlockIsFullWidth,
  moneyCtaIsHostedOnUnscoredPiecePath,
  moneyCtaIsOutsideTheActionRow,
  moneyCtaUrlKeepsTheAffiliateId,
  publishedEditionsUrl,
  resolveUnscoredMoneyCta,
} from '../src/services/v471bMoneyCta';
import { maskComments } from '../src/services/modalBackContract';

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
  const ok = actual === expected;
  if (!ok) {
    console.log(`    expected ${String(expected)}, got ${String(actual)}`);
  }
  assert(ok, label);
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

function srcFiles(): Record<string, string> {
  const fs = require('fs');
  const path = require('path');
  const root = repoRoot();
  const out: Record<string, string> = {};
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.tsx?$/.test(entry.name)) {
        out[path.relative(root, full).replace(/\\/g, '/')] = fs.readFileSync(full, 'utf8');
      }
    }
  };
  walk(path.join(root, 'src'));
  return out;
}

/** Two REAL catalog shapes: a classical work and a family (folk) row. */
const CLASSICAL_ROW = { composer: 'Bach', title: 'Prelude in C major, BWV 846' };
const FAMILY_ROW = { composer: 'Traditional', title: 'Greensleeves' };

// ─── 1. the pre-fill is THAT ROW's own words ─────────────────────
function prefillTests(): void {
  console.log('\nthe retailer query is built from the row itself');
  assertEq(
    editionsQuery(CLASSICAL_ROW.composer, CLASSICAL_ROW.title),
    'Bach Prelude in C major, BWV 846',
    'a classical row searches its own composer + title',
  );
  assertEq(
    editionsQuery(FAMILY_ROW.composer, FAMILY_ROW.title),
    'Traditional Greensleeves',
    'a family row searches its own composer + title',
  );
  assertEq(editionsQuery('Unknown', 'Greensleeves'), 'Greensleeves', 'an unknown composer is dropped, the title is kept');
  assertEq(editionsQuery('', 'Greensleeves'), 'Greensleeves', 'an empty composer degrades to the title alone');
  assertEq(
    editionsQuery('Bach', 'Bach — Prelude in C'),
    'Bach — Prelude in C',
    'a composer already inside the title is not doubled',
  );
  assertEq(editionsQuery('Bach', ''), '', 'a row with no title has no query at all');
  assertEq(editionsQuery(null, null), '', 'nulls produce no query (never a generic placeholder)');

  const classicalUrl = publishedEditionsUrl(CLASSICAL_ROW.composer, CLASSICAL_ROW.title) as string;
  const familyUrl = publishedEditionsUrl(FAMILY_ROW.composer, FAMILY_ROW.title) as string;
  assert(!!classicalUrl && !!familyUrl, 'both real rows resolve to a retailer URL');
  assertEq(
    classicalUrl,
    'https://www.sheetmusicdirect.com/en-US/Search.aspx?query=' +
      encodeURIComponent('Bach Prelude in C major, BWV 846') +
      '&tid=67650&affiliateId=67650',
    'the classical row URL is the SMD search shape with BOTH affiliate params',
  );
  assertEq(
    familyUrl,
    'https://www.sheetmusicdirect.com/en-US/Search.aspx?query=' +
      encodeURIComponent('Traditional Greensleeves') +
      '&tid=67650&affiliateId=67650',
    'the family row URL is the SMD search shape with BOTH affiliate params',
  );
  assertEq(publishedEditionsUrl('', ''), undefined, 'no title → no URL (never a generic search)');
}

// ─── 2. the affiliate id survives every route (the D0 class) ─────
function affiliateTests(): void {
  console.log('\nthe affiliate id survives URL construction on every route');
  const rows = [
    CLASSICAL_ROW,
    FAMILY_ROW,
    { composer: 'Chopin', title: 'Nocturne in E-flat major, Op. 9 No. 2' },
    { composer: '', title: 'Amazing Grace' },
  ];
  for (const row of rows) {
    const url = publishedEditionsUrl(row.composer, row.title) as string;
    assert(!!url, `a URL was built for "${row.title}"`);
    assert(moneyCtaUrlKeepsTheAffiliateId(url), `"${row.title}" keeps tid=67650 + affiliateId=67650`);
    assert(
      url.indexOf('query=' + encodeURIComponent(editionsQuery(row.composer, row.title))) >= 0,
      `"${row.title}" searches its OWN words, not a shared generic query`,
    );
  }
  // The defect class, by shape.
  assert(
    !moneyCtaUrlKeepsTheAffiliateId('https://www.sheetmusicdirect.com/en-US/Search.aspx?query=bach'),
    'probe: a URL that dropped tid is refused (the D0 defect)',
  );
  assert(
    !moneyCtaUrlKeepsTheAffiliateId('https://www.sheetmusicdirect.com/genre/ragtime'),
    'probe: a canonical page is refused by shape (that is what loses the id)',
  );
  assert(
    !moneyCtaUrlKeepsTheAffiliateId(undefined),
    'an absent URL is refused',
  );
}

// ─── 3. the decision ────────────────────────────────────────────
function decisionTests(): void {
  console.log('\nwhat the unscored page offers');
  const official = resolveUnscoredMoneyCta({
    title: 'Blinding Lights',
    composer: 'The Weeknd',
    purchaseUrl: 'https://www.sheetmusicdirect.com/en-US/Product.aspx?ID=1&tid=67650&affiliateId=67650',
  });
  assertEq(official.kind, 'official', 'a row with its own licensed page → the official CTA');
  assertEq(official.label, MONEY_CTA_OFFICIAL_LABEL, '…labelled "Get Official Sheet Music"');

  const editions = resolveUnscoredMoneyCta({ title: 'Greensleeves', composer: 'Traditional' });
  assertEq(editions.kind, 'published-editions', 'a metadata-only row → the published-editions search');
  assertEq(editions.label, MONEY_CTA_EDITIONS_LABEL, '…labelled "Search Official Published Editions"');
  assertEq(editions.query, 'Traditional Greensleeves', '…pre-filled with the row own words');
  assert(
    moneyCtaUrlKeepsTheAffiliateId(editions.url),
    '…and the URL it opens still carries the affiliate id',
  );

  const none = resolveUnscoredMoneyCta({ title: '', composer: '' });
  assertEq(none.kind, 'none', 'a row with nothing to search renders NO money block');
  const notAUrl = resolveUnscoredMoneyCta({ title: 'Greensleeves', composer: '', purchaseUrl: 'soon' });
  assertEq(notAUrl.kind, 'published-editions', 'a non-URL purchase value is ignored, not rendered');
}

// ─── 4. the layout (the #199 class) ─────────────────────────────
function layoutTests(): void {
  console.log('\nONE full-width primary CTA, nothing on its row');
  const component = readSrc(MONEY_CTA_COMPONENT_FILE);
  assert(component.length > 1500, 'the component source was really read');
  assert(moneyCtaBlockIsFullWidth(component), 'the money block is full width (stretch, column, no flex)');
  assert(
    moneyCtaBlockHasNoRowSibling(component),
    'the block holds exactly TWO pressables (the two retailer doors), and the disclosure',
  );
  assert(
    component.indexOf('{AFFILIATE_DISCLOSURE}') >= 0,
    'the disclosure is RENDERED under the button, from the shared constant',
  );

  // Probes: the defect shapes must fail.
  const rowBlock = component.replace(
    "    alignSelf: 'stretch',\n    marginHorizontal: 20,",
    "    flexDirection: 'row',\n    flex: 1,\n    marginHorizontal: 20,",
  );
  assert(rowBlock !== component, 'probe: the row/flex shape was reconstructed');
  assert(!moneyCtaBlockIsFullWidth(rowBlock), 'probe: a row/flex block fails the full-width rule');

  const squeezed = component.replace(
    "    alignSelf: 'stretch',\n    backgroundColor: colors.brand.anchor,",
    "    flex: 1,\n    backgroundColor: colors.brand.anchor,",
  );
  assert(!moneyCtaBlockIsFullWidth(squeezed), 'probe: a `flex: 1` button fails the full-width rule');

  const withSibling = component.replace(
    '      <Text style={styles.moneyCtaDisclosure}>{AFFILIATE_DISCLOSURE}</Text>',
    '      <Text style={styles.moneyCtaDisclosure}>{AFFILIATE_DISCLOSURE}</Text>\n' +
      '      <TouchableOpacity accessibilityRole="button" onPress={() => onOpen(url)}>\n' +
      '        <Text>Share</Text>\n' +
      '      </TouchableOpacity>',
  );
  assert(withSibling !== component, 'probe: a second control was added to the block');
  assert(
    !moneyCtaBlockHasNoRowSibling(withSibling),
    'probe: a sibling control in the block fails the one-pressable rule',
  );
}

// ─── 5. hosting on the unscored-piece path (v46 lesson) ─────────
function hostingTests(): void {
  console.log('\nthe block is HOSTED, not merely defined');
  const screen = readSrc(PIECE_SCREEN_FILE);
  assert(screen.length > 5000, 'the piece screen source was really read');
  assert(
    moneyCtaIsHostedOnUnscoredPiecePath(screen),
    'the piece screen renders it inside the honest no-score state, wired to openInAppPurchase',
  );
  assert(
    moneyCtaIsOutsideTheActionRow(screen),
    'the money CTA is NOT a child of the two-CTA action row',
  );

  // Probes.
  const unhosted = screen.replace('<OfficialEditionsCta', '<SomethingElse');
  assert(
    !moneyCtaIsHostedOnUnscoredPiecePath(unhosted),
    'probe: removing the host fails the hosting rule (defined-but-unrendered)',
  );
  const unwired = screen.replace('onOpen={openInAppPurchase}', 'onOpen={() => undefined}');
  assert(
    !moneyCtaIsHostedOnUnscoredPiecePath(unwired),
    'probe: an unwired tap fails the hosting rule (a lever with no destination)',
  );
  const rowAt = screen.indexOf('style={styles.actions}');
  const ctaAt = screen.indexOf('<OfficialEditionsCta');
  assert(rowAt >= 0 && ctaAt > rowAt, 'the money CTA really renders after the action row');
  assert(
    !moneyCtaIsOutsideTheActionRow('<View style={styles.actions}><OfficialEditionsCta /></View>'),
    'probe: a money CTA INSIDE the action row is refused (the #199 defect)',
  );
  assert(MONEY_CTA_BLOCK_STYLE === 'moneyCtaBlock', 'the pinned block style key is unchanged');
}

// ─── 6. the disclosure on every affiliate surface ───────────────
function disclosureTests(): void {
  console.log('\nthe disclosure is on EVERY surface that shows an affiliate CTA');
  assert(AFFILIATE_DISCLOSURE.length > 40, 'the disclosure is a real sentence');
  assert(
    AFFILIATE_DISCLOSURE.indexOf('commission') >= 0 &&
      AFFILIATE_DISCLOSURE.indexOf('no extra cost') >= 0 &&
      AFFILIATE_DISCLOSURE.indexOf('in-app browser') >= 0,
    'it says the three true things: commission, no extra cost, opens in-app',
  );
  assert(
    !/urgent|only \d+ left|recommended by|hurry/i.test(AFFILIATE_DISCLOSURE),
    'no urgency, no scarcity, no "recommended by" implication',
  );

  const files = srcFiles();
  const paths = Object.keys(files);
  assert(paths.length >= 200, `the surface scan really walked src/ (${paths.length} files)`);
  const audit = affiliateSurfaceScan(files);
  assertEq(audit.checked, affiliateSurfacePaths().length, 'every enumerated surface was actually checked');
  assert(audit.checked >= 10, `the enumeration covers the app (${audit.checked} surfaces, floor 10)`);
  assertEq(audit.missing.join(', '), '', 'no affiliate surface is missing the disclosure');
  assertEq(audit.undiscovered.join(', '), '', 'no NEW affiliate surface escaped the enumeration');
  assert(
    Object.keys(AFFILIATE_CTA_EXEMPTIONS).length >= 1,
    'the exemption list is explicit (and documented), not empty by accident',
  );

  // Probes.
  const surface = 'src/components/SearchExternalSection.tsx';
  const stripped = files[surface].replace('{AFFILIATE_DISCLOSURE}', 'NoteSnap');
  const probe = affiliateSurfaceScan({ ...files, [surface]: stripped });
  assert(
    probe.missing.indexOf(surface) >= 0,
    'probe: a surface with the disclosure removed is reported missing',
  );
  const stranger = 'src/components/BrandNewRetailerCard.tsx';
  const strangerScan = affiliateSurfaceScan({
    ...files,
    [stranger]: "const u = sheetMusicDirectSearchUrl('x');\n<TouchableOpacity onPress={open} />",
  });
  assert(
    strangerScan.undiscovered.indexOf(stranger) >= 0,
    'probe: a NEW affiliate surface with no disclosure is caught by the enumeration',
  );
  assert(
    affiliateSurfaceRendersDisclosure('const x = 1;', { mode: 'direct' }) === false,
    'probe: a tiny/empty source cannot satisfy the check',
  );
  assert(
    affiliateSurfaceScan({
      ...files,
      'src/components/CoachPracticeCard.tsx': 'purchaseUrl',
    }).undiscovered.indexOf('src/components/CoachPracticeCard.tsx') < 0,
    'the documented exemption (signal-only card) is honoured',
  );
  // The four direct surfaces this build touched are all in the enumeration.
  for (const path of [
    'src/components/OfficialEditionsCta.tsx',
    'src/components/SearchExternalSection.tsx',
    'src/components/RecognitionResultView.tsx',
    'src/components/ModernSongInterstitial.tsx',
    'src/components/FamilyScreen.tsx',
    'src/screens/PieceDetailScreen.tsx',
    'src/screens/HistoryScreen.tsx',
  ]) {
    assert(AFFILIATE_CTA_SURFACES[path] !== undefined, `${path} is an enumerated affiliate surface`);
  }
  // …and each of them really renders the line.
  for (const path of Object.keys(AFFILIATE_CTA_SURFACES)) {
    const entry = AFFILIATE_CTA_SURFACES[path];
    if (entry.mode !== 'direct') continue;
    assert(
      maskComments(files[path]).indexOf('{AFFILIATE_DISCLOSURE}') >= 0,
      `${path} renders the disclosure`,
    );
  }
}

/**
 * PARSE GUARD — the class no other assertion in this repo could see.
 *
 * WHY IT EXISTS: the first cut of this feature put the purchase button and the
 * disclosure side by side inside one ternary branch, with no enclosing element.
 * Metro/Babel refuse to bundle that ("Adjacent JSX elements must be wrapped in
 * an enclosing tag"), so the whole app was unbuildable — and every gate we had
 * was still green: `tsc -p tsconfig.tier1.json` does not include `src/screens/`
 * or `src/components/`, and the source-scan suites read these files as TEXT and
 * never parse them. A file that does not compile as JSX passes both.
 *
 * WHAT IT DOES: parses the touched components with the repo's OWN TypeScript in
 * TSX mode and demands zero parse diagnostics, then proves the modern purchase
 * branch is ONE root element and that the disclosure lives inside it. This is a
 * real parse — not a regex — so a fragment-less file cannot slip through it.
 * (`npm run test:tier1` also runs the full babel pre-flight in CI evidence; this
 * is the in-gate version of the same rule for the files this feature touched.)
 */
const PARSE_GUARD_FILES = [
  'src/components/RecognitionResultView.tsx',
  'src/components/FamilyScreen.tsx',
  'src/components/SearchExternalSection.tsx',
  'src/components/ModernSongInterstitial.tsx',
  'src/components/OfficialEditionsCta.tsx',
  'src/components/ShareCard.tsx',
  'src/screens/PieceDetailScreen.tsx',
  'src/screens/HistoryScreen.tsx',
];

/** The repo's own TypeScript, resolved from the repo root (the gate runs tsc). */
function typescriptModule(): any {
  return require(require.resolve('typescript', { paths: [repoRoot()] }));
}

/** Parse one TSX source file; return its parse diagnostics as readable lines. */
function tsxParseDiagnostics(ts: any, rel: string): string[] {
  const path = require('path');
  const file = path.join(repoRoot(), rel);
  const sf = ts.createSourceFile(
    file,
    readSrc(rel),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const diags: any[] = sf.parseDiagnostics ?? [];
  return diags.map(
    (d: any) => `${rel}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`,
  );
}

/** Depth-first search for the conditional whose test is exactly `condText`. */
function findConditional(ts: any, node: any, condText: string): any | null {
  if (
    ts.isConditionalExpression(node) &&
    node.condition.getText().trim() === condText
  ) {
    return node;
  }
  let found: any = null;
  ts.forEachChild(node, (child: any) => {
    if (!found) found = findConditional(ts, child, condText);
  });
  return found;
}

function parseGuardTests(): void {
  console.log('\n── PARSE GUARD: the touched surfaces must PARSE (not just scan)');
  const ts = typescriptModule();
  for (const rel of PARSE_GUARD_FILES) {
    const diags = tsxParseDiagnostics(ts, rel);
    assert(
      diags.length === 0,
      `${rel} parses as TSX` + (diags.length ? ` — ${diags[0]}` : ''),
    );
  }
  // The exact defect: the modern branch must return ONE root element, and the
  // disclosure must ride inside that branch (never hoisted, never in the else).
  const path = require('path');
  const rel = 'src/components/RecognitionResultView.tsx';
  const sf = ts.createSourceFile(
    path.join(repoRoot(), rel),
    readSrc(rel),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const branch = findConditional(ts, sf, 'hasPurchaseUrl');
  assert(branch !== null, 'the modern purchase branch is still a hasPurchaseUrl ternary');
  if (branch) {
    const whenTrue = branch.whenTrue;
    const whenFalse = branch.whenFalse;
    // `? ( <X/> )` parses as ParenthesizedExpression → the JSX node inside it.
    let root = whenTrue;
    while (ts.isParenthesizedExpression(root)) root = root.expression;
    assert(
      ts.isJsxFragment(root) || ts.isJsxElement(root),
      'the purchase branch returns ONE root JSX element',
    );
    const trueText = whenTrue.getText();
    assert(
      trueText.indexOf('AFFILIATE_DISCLOSURE') >= 0,
      'the disclosure renders INSIDE the purchase branch',
    );
    assert(
      whenFalse.getText().indexOf('AFFILIATE_DISCLOSURE') < 0,
      'the disclosure is NOT in the no-link branch',
    );
    assert(
      trueText.indexOf('purchaseBtn') >= 0,
      'the purchase button is still in that branch',
    );
  }
}

/**
 * DISCLOSURE PLACEMENT GUARD — the class the string scan cannot see.
 *
 * WHY IT EXISTS: `affiliateSurfaceScan` proves the line is RENDERED on every
 * affiliate surface. It cannot tell WHERE. So four surfaces shipped with the
 * `<Text>{AFFILIATE_DISCLOSURE}</Text>` nested INSIDE the purchase pressable:
 * the legal microcopy became part of the buy tap target (tapping the small print
 * opened the retailer) and part of the button's accessible name (a screen reader
 * read the commission line out as the button label). Every gate stayed green,
 * because "the disclosure renders on this surface" was true in all four files.
 *
 * WHAT IT DOES: parses each surface that renders BOTH a purchase pressable and
 * the disclosure with the repo's own TypeScript in TSX mode and asserts, per
 * disclosure element:
 *   1. its PARENT is not a pressable (TouchableOpacity, Pressable, Touchable…,
 *      Button);
 *   2. its immediately preceding JSX sibling IS a pressable — i.e. the line sits
 *      directly under the button, in the same visual block, not hoisted to a
 *      footer and not inside the button;
 *   3. NO pressable ancestor opens a retailer/purchase destination (tapping the
 *      line can never buy);
 *   4. pressable ANCESTORS: zero on every surface, except the one documented
 *      exception — the History row CARD, which is itself the press that opens
 *      the piece page. The line stays inside that card (it belongs to the row's
 *      buy button) and that card never opens a retailer, which rule 3 proves.
 * A textual scan cannot express any of this: the pre-fix files and the fixed
 * files contain the identical `<Text …>{AFFILIATE_DISCLOSURE}</Text>` line.
 */
const DISCLOSURE_PLACEMENT_SURFACES = [
  'src/components/OfficialEditionsCta.tsx',
  'src/components/RecognitionResultView.tsx',
  'src/components/ModernSongInterstitial.tsx',
  'src/screens/HistoryScreen.tsx',
  'src/screens/PieceDetailScreen.tsx',
];

/** The one surface whose disclosure legitimately has a pressable ancestor. */
const DISCLOSURE_PRESSABLE_ANCESTOR_ALLOWANCE: Record<string, string> = {
  'src/screens/HistoryScreen.tsx':
    'the History row CARD is the press that opens the piece page; the line belongs to the row',
};

/** Every primitive that makes its subtree a tap target. */
const PRESSABLE_TAGS = [
  'TouchableOpacity',
  'TouchableHighlight',
  'TouchableWithoutFeedback',
  'TouchableNativeFeedback',
  'Pressable',
  'Button',
];

/** What a pressable must NOT do if it encloses the disclosure. */
const RETAILER_OPENER =
  /setPurchaseWebUrl|setPurchaseShellTitle|setRetailerUrl|openInAppPurchase|rowPurchaseUrl|sheetCardUrl|purchaseUrl|retailerUrl|familyAffiliateUrl|sheetMusicDirectSearchUrl|onOpen\(/;

interface DisclosureHit {
  /** JSX tag of the disclosure element (`Text`). */
  tag: string;
  /** JSX tag of the parent, or `<>` for a fragment. */
  parentTag: string;
  /** Parent is a pressable → the defect. */
  parentIsPressable: boolean;
  /** The immediately preceding JSX sibling is a pressable → correct shape. */
  followsAPressable: boolean;
  /** Tag + attributes of every pressable ancestor. */
  pressableAncestors: { tag: string; attrs: string }[];
  /** Pressable ancestors whose handler opens a retailer → the defect. */
  retailerAncestors: string[];
}

function jsxTagOf(ts: any, node: any): string {
  if (ts.isJsxFragment(node)) return '<>';
  const opening = ts.isJsxElement(node) ? node.openingElement : node;
  const name = opening.tagName;
  if (!name) return '?';
  return ts.isIdentifier(name) ? name.text : name.getText();
}

function jsxOpeningAttrs(ts: any, node: any): string {
  if (ts.isJsxFragment(node)) return '';
  const opening = ts.isJsxElement(node) ? node.openingElement : node;
  const attrs = opening.attributes;
  if (!attrs) return '';
  return attrs.properties.map((p: any) => p.getText()).join(' ');
}

function isPressableJsx(ts: any, node: any): boolean {
  if (!node || ts.isJsxFragment(node)) return false;
  return PRESSABLE_TAGS.indexOf(jsxTagOf(ts, node)) >= 0;
}

/** The previous JSX ELEMENT sibling (whitespace/text nodes skipped). */
function previousElementSibling(ts: any, parent: any, node: any): any {
  if (!parent || ts.isJsxSelfClosingElement(parent)) return null;
  const kids: any[] = parent.children ?? [];
  let prev: any = null;
  for (const kid of kids) {
    if (kid === node) return prev;
    if (
      ts.isJsxElement(kid) ||
      ts.isJsxSelfClosingElement(kid) ||
      ts.isJsxFragment(kid)
    ) {
      prev = kid;
    }
  }
  return null;
}

/** Every `<Text …>{AFFILIATE_DISCLOSURE}</Text>` in one source, with context. */
function auditDisclosurePlacement(ts: any, source: string, fileName: string): DisclosureHit[] {
  const sf = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const hits: DisclosureHit[] = [];
  const walk = (node: any, parent: any, ancestors: any[]): void => {
    const isJsxNode =
      ts.isJsxElement(node) || ts.isJsxFragment(node) || ts.isJsxSelfClosingElement(node);
    if (ts.isJsxElement(node)) {
      const renders = (node.children ?? []).some(
        (c: any) =>
          ts.isJsxExpression(c) &&
          c.expression &&
          ts.isIdentifier(c.expression) &&
          c.expression.text === 'AFFILIATE_DISCLOSURE',
      );
      if (renders) {
        const pressables = ancestors.filter((a: any) => isPressableJsx(ts, a));
        hits.push({
          tag: jsxTagOf(ts, node),
          parentTag: parent ? jsxTagOf(ts, parent) : '(root)',
          parentIsPressable: isPressableJsx(ts, parent),
          followsAPressable: isPressableJsx(ts, previousElementSibling(ts, parent, node)),
          pressableAncestors: pressables.map((p: any) => ({
            tag: jsxTagOf(ts, p),
            attrs: jsxOpeningAttrs(ts, p),
          })),
          retailerAncestors: pressables
            .filter((p: any) => RETAILER_OPENER.test(jsxOpeningAttrs(ts, p)))
            .map((p: any) => jsxTagOf(ts, p)),
        });
      }
    }
    const nextParent = isJsxNode ? node : parent;
    const nextAncestors = isJsxNode ? ancestors.concat([node]) : ancestors;
    ts.forEachChild(node, (child: any) => walk(child, nextParent, nextAncestors));
  };
  walk(sf, null, []);
  return hits;
}

function disclosurePlacementTests(): void {
  console.log('\n── DISCLOSURE PLACEMENT: outside the pressable, directly under it');
  const ts = typescriptModule();
  for (const rel of DISCLOSURE_PLACEMENT_SURFACES) {
    const source = readSrc(rel);
    assert(source.length > 1500, `${rel} was really read (${source.length} chars)`);
    const hits = auditDisclosurePlacement(ts, source, rel);
    assertEq(hits.length, 1, `${rel} renders the disclosure exactly once`);
    if (hits.length === 0) continue;
    const hit = hits[0];
    assert(
      !hit.parentIsPressable,
      `${rel}: the disclosure is NOT a child of a pressable (parent is <${hit.parentTag}>)`,
    );
    assert(
      hit.followsAPressable,
      `${rel}: it sits directly under the purchase button (previous sibling is a pressable)`,
    );
    assertEq(
      hit.retailerAncestors.join(', '),
      '',
      `${rel}: tapping the disclosure cannot open the retailer (no retailer pressable ancestor)`,
    );
    const allowance = DISCLOSURE_PRESSABLE_ANCESTOR_ALLOWANCE[rel];
    if (allowance === undefined) {
      assertEq(
        hit.pressableAncestors.map((p) => p.tag).join(', '),
        '',
        `${rel}: the disclosure is outside EVERY pressable`,
      );
    } else {
      assertEq(
        hit.pressableAncestors.length,
        1,
        `${rel}: exactly ONE pressable ancestor, the documented ${allowance}`,
      );
      assert(
        /handleRowTap/.test(hit.pressableAncestors[0]?.attrs ?? ''),
        `${rel}: that ancestor is the row card's own press (handleRowTap), not the buy button`,
      );
    }
  }

  // ── PROBES: the defect shapes must be caught, on synthetic sources ──
  const nestedInBuyButton = [
    'const C = () => (',
    '  <TouchableOpacity',
    '    style={styles.buyBtn}',
    '    onPress={() => setPurchaseWebUrl(rowPurchaseUrl)}',
    '  >',
    '    <Text style={styles.buyBtnText}>Buy</Text>',
    '    <Text style={styles.sheetDisclosure}>{AFFILIATE_DISCLOSURE}</Text>',
    '  </TouchableOpacity>',
    ');',
  ].join('\n');
  const nestedHits = auditDisclosurePlacement(ts, nestedInBuyButton, 'probe-nested.tsx');
  assertEq(nestedHits.length, 1, 'probe: the nested disclosure was found');
  assert(
    nestedHits[0].parentIsPressable === true,
    'probe: a disclosure whose parent is a pressable is a DEFECT (this is the bug that shipped)',
  );
  assert(
    nestedHits[0].retailerAncestors.length === 1,
    'probe: …and its pressable ancestor really opens the retailer (tap-the-small-print-buys)',
  );
  assert(
    nestedHits[0].followsAPressable === false,
    'probe: …and it does NOT follow a button as a sibling',
  );

  const hoistedToFooter = [
    'const C = () => (',
    '  <View>',
    '    <TouchableOpacity onPress={() => setPurchaseWebUrl(u)}>',
    '      <Text>Buy</Text>',
    '    </TouchableOpacity>',
    '    <View><Text>footer</Text></View>',
    '    <Text>{AFFILIATE_DISCLOSURE}</Text>',
    '  </View>',
    ');',
  ].join('\n');
  const hoisted = auditDisclosurePlacement(ts, hoistedToFooter, 'probe-hoisted.tsx');
  assert(
    hoisted.length === 1 && hoisted[0].parentIsPressable === false,
    'probe: a hoisted disclosure is outside the pressable',
  );
  assert(
    hoisted[0].followsAPressable === false,
    'probe: …but it is REFUSED, because it no longer sits directly under the button',
  );

  // The correct shape (a sibling after the button) passes both rules.
  const correct = [
    'const C = () => (',
    '  <View>',
    '    <TouchableOpacity onPress={() => setPurchaseWebUrl(u)}>',
    '      <Text>Buy</Text>',
    '    </TouchableOpacity>',
    '    <Text>{AFFILIATE_DISCLOSURE}</Text>',
    '  </View>',
    ');',
  ].join('\n');
  const ok = auditDisclosurePlacement(ts, correct, 'probe-correct.tsx');
  assert(
    ok.length === 1 && !ok[0].parentIsPressable && ok[0].followsAPressable,
    'probe: the correct shape (sibling directly under the button) passes',
  );
}

// ─── 9. the sales order on both modern-song surfaces (vc66 N7) ───
//
// Owner, 12-01: "too much unnecessary text under the Get official sheet music
// button" and "the other retailers are at the bottom of the page almost out of
// the users sight". The ratified order is: the song's identity, then the buy
// button, then its disclosure (a SIBLING), then the second retailer, and only
// then the copyright paragraph and the retention levers.
//
// A REORDER IS INVISIBLE TO EVERY OTHER SUITE — none of them reads block order —
// so the next edit could put the button back under four paragraphs and stay
// green. This section is that missing guard, and it is shown to FAIL on a
// mutated copy of each file.

const MODERN_INTERSTITIAL_FILE = 'src/components/ModernSongInterstitial.tsx';
const RESULT_VIEW_FILE = 'src/components/RecognitionResultView.tsx';

interface OrderMarker {
  label: string;
  needle: string;
}

/** The region between two markers (the sales branch of one surface). */
function salesBranch(source: string, startMarker: string, endMarker: string): string {
  const start = source.indexOf(startMarker);
  if (start < 0) return '';
  const end = source.indexOf(endMarker, start + startMarker.length);
  return end > start ? source.slice(start, end) : '';
}

/**
 * Every way `source` breaks `order`: a marker that is not rendered at all, or
 * one that renders ABOVE a marker it must follow. Empty = the order holds.
 */
function salesOrderViolations(source: string, order: readonly OrderMarker[]): string[] {
  const problems: string[] = [];
  let previousAt = -1;
  let previousLabel = '';
  for (const marker of order) {
    const at = source.indexOf(marker.needle);
    if (at < 0) {
      problems.push(`"${marker.label}" is not rendered at all`);
      continue;
    }
    if (previousAt >= 0 && at < previousAt) {
      problems.push(`"${marker.label}" renders ABOVE "${previousLabel}"`);
    }
    previousAt = at;
    previousLabel = marker.label;
  }
  return problems;
}

function modernSalesOrderTests(): void {
  console.log('\nthe buy button sits directly under the song, on both modern surfaces');

  // ── (a) the modern-song interstitial ──
  const interstitial = readSrc(MODERN_INTERSTITIAL_FILE);
  const recognized = salesBranch(
    interstitial,
    "surface === 'recognized' && match",
    '// ── No modern match',
  );
  assert(recognized.length > 500, 'the interstitial\u2019s recognized branch was really read');

  const interstitialOrder: readonly OrderMarker[] = [
    { label: 'the song title', needle: 'styles.songTitle' },
    { label: 'the buy button', needle: 'styles.buyBtn' },
    { label: 'the affiliate disclosure', needle: '{AFFILIATE_DISCLOSURE}' },
    { label: 'the second retailer', needle: 'styles.musicnotesBtn' },
    { label: 'the copyright paragraph', needle: 'styles.footerNote' },
    { label: 'the retention levers', needle: 'styles.humBtn' },
  ];
  assertEq(
    salesOrderViolations(recognized, interstitialOrder).join(' | '),
    '',
    'the interstitial renders: title → buy → disclosure → 2nd retailer → copyright → levers',
  );

  // MUTATION — put the copyright paragraph back above the buy button (the shape
  // the owner complained about) and watch the assertion go red.
  const footerNoteBlock = /<Text style=\{styles\.footerNote\}>[\s\S]*?<\/Text>/.exec(recognized);
  const hoistedNote =
    footerNoteBlock && recognized.indexOf('<Text style={styles.songTitle}') >= 0
      ? recognized
          .replace(footerNoteBlock[0], '')
          .replace(
            '<Text style={styles.songTitle}',
            footerNoteBlock[0] + '\n<Text style={styles.songTitle}',
          )
      : '';
  assert(
    !!footerNoteBlock && hoistedNote !== '' && hoistedNote !== recognized,
    'probe: the copyright paragraph was hoisted above the song title',
  );
  const hoistedViolations = salesOrderViolations(hoistedNote, interstitialOrder);
  assert(
    hoistedViolations.length > 0,
    `probe: …and the order assertion FAILS on it (${hoistedViolations.join('; ')})`,
  );

  // ── (b) the modern match on the result card ──
  const resultView = readSrc(RESULT_VIEW_FILE);
  const modernBlock = salesBranch(resultView, "kind === 'modern' ?", '{/* ── THE INLINE SCORE');
  assert(modernBlock.length > 500, 'the result card\u2019s modern branch was really read');

  const resultOrder: readonly OrderMarker[] = [
    { label: 'the buy button', needle: 'styles.purchaseBtn' },
    { label: 'the affiliate disclosure', needle: '{AFFILIATE_DISCLOSURE}' },
    { label: 'the second retailer', needle: 'SecondaryOfferButton' },
    { label: 'the copyright paragraph', needle: 'MODERN_COPYRIGHT_NOTE' },
    { label: 'the retention levers', needle: 'styles.leversTitle' },
  ];
  assertEq(
    salesOrderViolations(modernBlock, resultOrder).join(' | '),
    '',
    'the result card renders: buy → disclosure → 2nd retailer → copyright → levers',
  );

  // MUTATION — the pre-fix shape: the copyright note first, the buy button after.
  const noteBlock = /<Text style=\{styles\.copyrightNote\}>\{MODERN_COPYRIGHT_NOTE\}<\/Text>/.exec(
    modernBlock,
  );
  const noteFirst =
    noteBlock && modernBlock.indexOf('styles.purchaseBtn') >= 0
      ? modernBlock
          .replace(noteBlock[0], '')
          .replace('{hasPurchaseUrl ? (', noteBlock[0] + '\n{hasPurchaseUrl ? (')
      : '';
  assert(
    !!noteBlock && noteFirst !== '' && noteFirst !== modernBlock,
    'probe: the copyright note was hoisted above the buy button',
  );
  const noteFirstViolations = salesOrderViolations(noteFirst, resultOrder);
  assert(
    noteFirstViolations.length > 0,
    `probe: …and the order assertion FAILS on it (${noteFirstViolations.join('; ')})`,
  );

  // ── (c) the PD printed-arrangement search SURVIVES the move ──
  //
  // `secondaryOffer` is resolved for BOTH kinds, and the shared block near the
  // bottom of the card is the ONLY render a library/PD (or hum) result gets.
  // Moving that block into the modern branch would delete the PD search, so the
  // offer markup is built ONCE and rendered in two MUTUALLY EXCLUSIVE places:
  // inside the modern branch, and in the shared block gated to the other kinds.
  // Both are asserted here — and the markup existing once is what keeps the card
  // at one secondary purchase ACTION (purchaseCta.uniquePurchaseActionPerSurface).
  const secondaryMarkup = resultView.split('style={styles.secondaryOfferBtn}').length - 1;
  assertEq(
    secondaryMarkup,
    1,
    'the secondary-offer markup exists ONCE (one action, two mutually exclusive render sites)',
  );
  assert(
    modernBlock.indexOf('SecondaryOfferButton') >= 0,
    'the modern branch renders the secondary retailer under the buy button (N7)',
  );
  assert(
    resultView.indexOf("secondaryOffer && kind !== 'modern'") >= 0,
    'the shared secondary-offer block is gated to the non-modern kinds (the PD search stays)',
  );

  // MUTATION — delete the shared render, as a "move" into the modern branch
  // would, and watch the PD assertion go red.
  const sharedGate = "secondaryOffer && kind !== 'modern' ? (";
  const withoutShared = resultView.replace(sharedGate, '');
  assert(
    withoutShared !== resultView && withoutShared !== '',
    'probe: the shared (library/PD) render was deleted',
  );
  assert(
    withoutShared.indexOf("secondaryOffer && kind !== 'modern'") < 0,
    'probe: …and the PD-gate assertion FAILS on it (the printed-arrangement search would be gone)',
  );
}

// ─── run ────────────────────────────────────────────────────────
function main(): void {
  console.log('v47.1 Part B items 1-3 — the money CTA, its pre-fill, its disclosure');
  prefillTests();
  affiliateTests();
  decisionTests();
  layoutTests();
  hostingTests();
  disclosureTests();
  parseGuardTests();
  disclosurePlacementTests();
  modernSalesOrderTests();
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
