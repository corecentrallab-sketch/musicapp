/**
 * C5 — THE MONEY LADDER UNDER A PHOTOGRAPHED SCORE (owner, 11-27).
 *
 * The finding, in the owner's words: after a photo of sheet music is captured,
 * the scanner gives no reliable money path to find a score for that image.
 *
 * This suite pins the fix at both levels the team's rule requires:
 *   1. THE PURE MODEL (services/scanSheetRoute.ts): for any words, the ladder is
 *      catalogue → Virtual Sheet Music → Sheet Music Direct, all three rungs,
 *      both retailer URLs, in that order; the words are encoded and never a
 *      recording code; an empty read produces no ladder at all.
 *   2. THE LIVE SOURCE (components/ScanFindSection.tsx — the ONE resolve page
 *      both scan doors render): the page renders that model, maps its steps in
 *      the model's order, opens the retailers in the shared IN-APP shell (never
 *      `Linking`), and prints the affiliate disclosure as a SIBLING of the rungs
 *      — outside every tap target.
 *
 * A pure-logic test cannot see a page that computes the right ladder and renders
 * it nowhere, or renders it inside the branch that only fires when the read
 * succeeded — the dead-end class this team has shipped before. Hence the scan.
 *
 * Plain Node, no react-native, no network. Run with: npm run test:tier1
 */
import {
  SCAN_SHEET_CATALOGUE_LABEL,
  SCAN_SHEET_SMD_LABEL,
  SCAN_SHEET_VSM_LABEL,
  scanSheetRoute,
} from '../src/services/scanSheetRoute';
import {
  VSM_AFFILIATE_ID,
  VSM_SEARCH_PATH,
  VSM_SEARCH_QUERY_PARAM,
  SMD_AFFILIATE_ID,
  sheetMusicDirectSearchUrl,
  vsmSearchUrl,
} from '../src/services/searchExternal';
import { maskComments } from '../src/services/modalBackContract';

declare const require: (id: string) => any;
declare const process: { cwd(): string; exit(code: number): never };
declare const console: { log(...args: unknown[]): void; error(...args: unknown[]): void };

let failures = 0;
let passes = 0;
function assert(cond: boolean, msg: string): void {
  if (cond) {
    passes++;
    console.log(`  ✓ ${msg}`);
  } else {
    failures++;
    console.error(`  ✗ FAILED: ${msg}`);
  }
}
function assertEq(actual: unknown, expected: unknown, msg: string): void {
  if (actual === expected) {
    passes++;
    console.log(`  ✓ ${msg}`);
  } else {
    failures++;
    console.error(`  ✗ FAILED: ${msg} — expected ${String(expected)}, got ${String(actual)}`);
  }
}

const fs = require('fs');
const pathMod = require('path');
const resolvePage = pathMod.join(process.cwd(), 'src/components/ScanFindSection.tsx');
const routeModule = pathMod.join(process.cwd(), 'src/services/scanSheetRoute.ts');
const urlModule = pathMod.join(process.cwd(), 'src/services/searchExternal.ts');

// The words the read produced for the owner's own photographed cover.
const READ = 'Moonlight Sonata';

try {
  console.log('\nTHE LADDER — three rungs, in the only order that serves the user');
  const route = scanSheetRoute(READ);
  assertEq(route.visible, true, 'a read with words produces a ladder');
  assertEq(route.query, READ, 'the words are echoed back unchanged (they are the user’s)');
  assertEq(route.steps.length, 3, 'exactly three rungs — never one, never a catalogue-only answer');
  assertEq(
    route.steps.map((s) => s.kind).join(','),
    'catalogue,vsm,smd',
    'catalogue (free) FIRST, then Virtual Sheet Music, then Sheet Music Direct',
  );
  assertEq(
    route.steps.map((s) => s.order).join(','),
    '1,2,3',
    'the rungs are numbered in that order, so the page cannot print them shuffled',
  );
  assertEq(route.steps[0]!.label, SCAN_SHEET_CATALOGUE_LABEL, 'rung 1 is the free public-domain catalogue');
  assertEq(route.steps[1]!.label, SCAN_SHEET_VSM_LABEL, 'rung 2 is Virtual Sheet Music');
  assertEq(route.steps[2]!.label, SCAN_SHEET_SMD_LABEL, 'rung 3 is Sheet Music Direct');
  assertEq(
    route.steps[0]!.url,
    undefined,
    'the catalogue rung carries no retailer URL — it stays inside NoteSnap',
  );
  assert(!!route.steps[1]!.url, 'the VSM rung carries a URL');
  assert(!!route.steps[2]!.url, 'the SMD rung carries a URL');

  console.log('\nTHE URLS — affiliate ids intact, words encoded, never a code');
  assertEq(
    route.vsmUrl,
    `https://www.virtualsheetmusic.com/search/?q=Moonlight%20Sonata&af=notesnap`,
    'VSM search is ?q=<words>&af=notesnap on the live path',
  );
  assertEq(
    route.smdUrl,
    sheetMusicDirectSearchUrl(READ),
    'SMD comes from the ONE existing builder (tid/affiliateId tail cannot be lost)',
  );
  assert(!!route.smdUrl && route.smdUrl.includes(`tid=${SMD_AFFILIATE_ID}&affiliateId=${SMD_AFFILIATE_ID}`), 'SMD carries 67650 in both affiliate params');
  assertEq(VSM_AFFILIATE_ID, 'notesnap', 'the VSM affiliate tag is `notesnap`');
  assertEq(VSM_SEARCH_PATH, '/search/', 'VSM’s search route is pinned');
  assertEq(VSM_SEARCH_QUERY_PARAM, 'q', 'VSM’s search parameter is pinned');
  const vsm = vsmSearchUrl(READ) ?? '';
  assert(!/ISRC|recording|\b[A-Z]{2}[A-Z0-9]{3}\d{7}\b/.test(vsm), 'no recording/ISRC code is ever appended (the 09-22 “No Results” bug)');
  assertEq(
    vsmSearchUrl('  Moonlight   Sonata  '),
    vsmSearchUrl('Moonlight Sonata'),
    'a pasted title with a whitespace run normalises to the same search',
  );
  assert(
    (vsmSearchUrl("(I Can't Get No) Satisfaction") ?? '').includes("q=(I%20Can't%20Get%20No)%20Satisfaction"),
    'a real title survives the link intact — spaces encoded, punctuation kept',
  );
  assertEq(vsmSearchUrl('   '), undefined, 'no words → no URL (nothing is invented)');
  assertEq(vsmSearchUrl(null), undefined, 'a non-string query builds nothing');

  console.log('\nNO DEAD END — the empty read has an honest way forward, not a hole');
  const empty = scanSheetRoute('');
  assertEq(empty.visible, false, 'no words → no ladder (a heading with no rung is worse than nothing)');
  assertEq(empty.steps.length, 0, 'no words → no rungs at all, not a partial ladder');
  assertEq(empty.vsmUrl, undefined, 'no words → no VSM URL');
  assertEq(empty.smdUrl, undefined, 'no words → no SMD URL');
  assertEq(scanSheetRoute('   ').visible, false, 'whitespace is not words');
  assertEq(scanSheetRoute(null).visible, false, 'a null read is not words');
  assertEq(scanSheetRoute(undefined).visible, false, 'an undefined read is not words');
  // A page of printed music has no title to read — but the user's own typed
  // title produces the SAME full ladder, so that door is never a dead end.
  const typed = scanSheetRoute('Aguado Study in A minor');
  assertEq(typed.visible, true, 'a typed title gets the full ladder (the page’s field is the route)');
  assertEq(typed.steps.length, 3, '…all three rungs, not a shortened one');

  console.log('\nTHE PAGE RENDERS THE LADDER — from the model, in the model’s order');
  const page = fs.readFileSync(resolvePage, 'utf8');
  const masked = maskComments(page);
  assert(masked.includes("from '../services/scanSheetRoute'"), 'the resolve page imports the ladder model');
  assert(/scanSheetRoute\(\s*confirmed\s*\)/.test(masked), 'the ladder is built from the SAME words the page’s search CTA submits');
  assert(/\{sheetRoute\.visible \? \(/.test(masked), 'the ladder renders on the model’s own visibility flag');
  assert(/sheetRoute\.steps\.map\(/.test(masked), 'the rungs are rendered by mapping the model’s steps (order cannot drift)');
  assert(masked.includes('onPress={() => openSheetStep(step)}'), 'every rung is a real tap wired to one dispatch');
  assert(/step\.kind === 'catalogue'/.test(masked), 'the catalogue rung is handled (free, in-app)');
  assert(/onSearch\(sheetRoute\.query\)/.test(masked), '…by opening the app’s own 595-row search with those words');
  assert(masked.includes('setRetailerUrl(step.url)'), 'the retailer rungs open their model-built URL');
  assert(masked.includes('<PurchaseWebView'), 'the retailers open in the shared IN-APP shell (the purchase route never leaves NoteSnap)');
  assert(!/Linking\.openURL/.test(masked), 'nothing is handed to the system browser');
  assert(!/https?:\/\//.test(masked), 'the page writes no URL of its own — every link comes from services/searchExternal');
  assert(!/af=notesnap|tid=67650|affiliateId/.test(masked), 'no affiliate parameter is spelled on the page');

  console.log('\nTHE DISCLOSURE — printed, and OUTSIDE every tap target');
  const at = masked.indexOf('{AFFILIATE_DISCLOSURE}');
  assert(at > 0, 'the affiliate disclosure is rendered on the ladder’s surface');
  const lastOpen = masked.lastIndexOf('<Pressable', at);
  const lastClose = masked.lastIndexOf('</Pressable>', at);
  assert(
    lastClose > lastOpen,
    'the disclosure sits AFTER a closed rung — a sibling, never inside the tap target',
  );
  assert(
    at > masked.indexOf('sheetRoute.steps.map('),
    '…and it comes after the rungs it applies to',
  );

  console.log('\nTHE AFFILIATE FUNNEL — the ladder’s taps are measurable');
  assert(masked.includes("trackAffiliateCta('cover_scan', 'viewed')"), 'a shown ladder records affiliate_cta_viewed on the scan door');
  assert(masked.includes("trackAffiliateCta('cover_scan', 'clicked')"), 'a tapped retailer rung records affiliate_cta_clicked');

  console.log('\nTHE ONE BUILDER — VSM and SMD come from the same module');
  const urlSource = fs.readFileSync(urlModule, 'utf8');
  assert(/export function vsmSearchUrl/.test(urlSource), 'services/searchExternal.ts owns the VSM builder');
  assert(urlSource.includes('&af=${VSM_AFFILIATE_ID}'), 'the affiliate tag is appended in ONE place');
  assert(/export function sheetMusicDirectSearchUrl/.test(urlSource), 'the SMD builder is unchanged and still there');
  const routeSource = fs.readFileSync(routeModule, 'utf8');
  assert(/from '\.\/searchExternal'/.test(routeSource), 'the ladder imports both builders instead of writing URLs');
  assert(!/https?:\/\//.test(routeSource), 'the ladder module hard-codes no host');
} catch (err) {
  failures++;
  console.error(`  ✗ FAILED: the suite threw — ${String(err)}`);
}

console.log(`\nC5 scan-sheet ladder: ${passes} passed, ${failures} failed`);
if (failures > 0) process.exit(1);
