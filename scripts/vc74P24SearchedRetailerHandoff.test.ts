/**
 * vc74P24SearchedRetailerHandoff.test.ts — VC74 P1 #24: the retailer handoff
 * reaches SEARCHED songs, not only sampled (recognised) ones.
 *
 * THE DEFECT THIS PINS. On the vc73 device pass the two-retailer handoff — the
 * primary Sheet Music Direct search (tid=67650) plus the signed Virtual Sheet
 * Music second door (af=notesnap), with the affiliate disclosure OUTSIDE every
 * tap target — was reachable from a recognised song (the piece page's money
 * block, vc74 #20) and NOT from a song the user TYPED in Find a Piece: that
 * section carried the SMD card and the zero-commission Musicnotes backup only.
 *
 * WHAT IT ASSERTS, starting from a real catalog-shaped search decision and
 * running the whole path:
 *   1. UNIT — `externalSearchSection('Fields of Gold', 0)` (a searched song our
 *      catalog does NOT hold) yields BOTH doors: the SMD link still carrying
 *      tid=67650 + affiliateId=67650, and the signed VSM link on the live
 *      device-proven route `/cgi-bin/search/search2.php?k=…&af=notesnap`. The
 *      query is the user's own words, spaces as `+`; an empty query builds
 *      neither.
 *   2. LIVE SCAN — the section component renders the door gated on that URL, as
 *      a pressable that opens through the caller's one `onOpen` (the screen's
 *      shared in-app shell), with the disclosure AFTER both doors and OUTSIDE
 *      every tap target; the builder keeps the signed live route; the screen
 *      still hands the section `handleOpenRetailer`.
 *   3. MUTATION PROBES — put each defect back into the real source and show the
 *      guard FAILS: the door deleted, the gate flipped to unconditional, the
 *      door opening the system browser, the disclosure moved back between the
 *      doors, the disclosure moved inside a door, `af=notesnap` dropped, the
 *      retired VSM route reinstated, the screen bypassing its shell opener.
 *
 * Plain Node, no react-native, no network. `npm run test:tier1`.
 */
import {
  SMD_AFFILIATE_ID,
  VSM_AFFILIATE_CODE,
  VSM_AFFILIATE_PARAM,
  VSM_SEARCH_ORIGIN,
  VSM_SEARCH_PATH,
  VSM_SEARCH_QUERY_PARAM,
  externalSearchSection,
  sheetMusicDirectSearchUrl,
  vsmSearchUrl,
} from '../src/services/searchExternal';
import {
  searchedSongDisclosureFollowsBothDoors,
  searchedSongSecondDoorKeepsTheSignedRoute,
  searchedSongSectionCarriesSecondRetailerDoor,
  searchedSongSectionOpensThroughTheScreensShell,
  searchScreenUsesSharedUrlBuilder,
} from '../src/services/searchExternalContract';

declare const process: { exit(code: number): never; cwd(): string };
declare const require: (moduleName: string) => any;

let passes = 0;
let failures = 0;

function assert(ok: boolean, label: string): void {
  if (ok) {
    passes += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failures += 1;
    console.error(`  ✗ ${label}`);
  }
}

function assertEq(actual: unknown, expected: unknown, label: string): void {
  if (actual === expected) {
    passes += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failures += 1;
    console.error(`  ✗ ${label} (got ${String(actual)}, want ${String(expected)})`);
  }
}

function readAppFile(rel: string): string {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fs = require('fs');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const path = require('path');
  return fs.readFileSync(path.join(process.cwd(), rel), 'utf8') as string;
}

/** Dependency-free URL splitter (tier1 compiles with `types: []`). */
function splitUrl(url: string): {
  origin: string;
  pathname: string;
  params: Record<string, string>;
} {
  const m = /^([a-z]+:\/\/[^/?#]+)([^?#]*)(?:\?([^#]*))?$/i.exec(url);
  if (!m) throw new Error('not a URL: ' + url);
  const params: Record<string, string> = {};
  for (const part of (m[3] ?? '').split('&')) {
    if (part === '') continue;
    const eq = part.indexOf('=');
    params[part.slice(0, eq)] = decodeURIComponent(part.slice(eq + 1));
  }
  return { origin: m[1], pathname: m[2], params };
}

const SCREEN = 'src/screens/FindPieceScreen.tsx';
const SECTION = 'src/components/SearchExternalSection.tsx';
const BUILDER = 'src/services/searchExternal.ts';

// ─────────────────────────────────────────────────────────────────────────────
// 1. UNIT — a searched song resolves to BOTH retailer doors
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n1. a searched song gets the same two retailer doors as a recognised one');

const gold = externalSearchSection('Fields of Gold', 0);
assertEq(gold.visible, true, 'a zero-internal-match search still renders the retailer section');
assert(
  !!gold.smdUrl &&
    gold.smdUrl.includes(`tid=${SMD_AFFILIATE_ID}`) &&
    gold.smdUrl.includes(`affiliateId=${SMD_AFFILIATE_ID}`),
  'the PRIMARY door is unchanged: Sheet Music Direct with tid=67650 + affiliateId=67650',
);
assert(typeof gold.vsmUrl === 'string' && gold.vsmUrl.length > 0, 'the searched song carries the SECOND retailer door (VSM)');

if (typeof gold.vsmUrl === 'string') {
  const v = splitUrl(gold.vsmUrl);
  assertEq(v.origin, VSM_SEARCH_ORIGIN, 'the second door is on Virtual Sheet Music’s own host');
  assertEq(v.pathname, VSM_SEARCH_PATH, 'the second door uses the device-proven /cgi-bin/search/search2.php route');
  assertEq((v.params[VSM_SEARCH_QUERY_PARAM] || '').replace(/\+/g, ' '), 'Fields of Gold', 'the second door searches the user’s own words');
  assertEq(v.params[VSM_AFFILIATE_PARAM], VSM_AFFILIATE_CODE, 'the second door carries af=notesnap (the tap pays us)');
  assert(gold.vsmUrl.includes('k=Fields+of+Gold'), 'spaces are + in the VSM query (the owner’s real device URL)');
  assert(gold.vsmUrl !== gold.smdUrl, 'the two doors are two different retailers, not the same page twice');
}

// The same shape for an awkward real title, and no invented tokens.
const fur = externalSearchSection('Für Elise', 3);
if (typeof fur.vsmUrl === 'string') {
  const v = splitUrl(fur.vsmUrl);
  assertEq((v.params[VSM_SEARCH_QUERY_PARAM] || '').replace(/\+/g, ' '), 'Für Elise', 'a non-ASCII title round-trips through the VSM query');
  assert(fur.vsmUrl.includes('F%C3%BCr+Elise'), 'the VSM query is percent-encoded with + for spaces');
} else {
  assert(false, 'a matched query still carries the VSM second door');
}
assertEq(
  typeof externalSearchSection('Beethoven').vsmUrl === 'string',
  true,
  'a composer-only search carries the second door too',
);

// Empty / junk queries build neither door.
for (const empty of ['', '   ', null, undefined]) {
  const d = externalSearchSection(empty as unknown);
  assert(d.vsmUrl === undefined, `no query (${JSON.stringify(empty)}) → no VSM door at all`);
  assert(d.smdUrl === undefined, `no query (${JSON.stringify(empty)}) → no SMD door at all`);
}
assertEq(vsmSearchUrl('   '), undefined, 'vsmSearchUrl on blank words is undefined (never a dead link)');

// ─────────────────────────────────────────────────────────────────────────────
// 2. LIVE SCAN — the real screen, section and builder on disk
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n2. the real source: door rendered, gated, tap-driven, disclosure outside');

const screenSrc = readAppFile(SCREEN);
const sectionSrc = readAppFile(SECTION);
const builderSrc = readAppFile(BUILDER);

assertEq(
  searchedSongSectionCarriesSecondRetailerDoor(sectionSrc),
  true,
  'SearchExternalSection renders the VSM door from section.vsmUrl, gated on it, opening on a tap through onOpen',
);
assertEq(
  searchedSongDisclosureFollowsBothDoors(sectionSrc),
  true,
  'the affiliate disclosure follows BOTH doors and sits outside every tap target',
);
assertEq(
  searchedSongSecondDoorKeepsTheSignedRoute(builderSrc),
  true,
  'the builder keeps the live, signed VSM shape (search2.php, k, + spaces, af=notesnap)',
);
assertEq(
  searchedSongSectionOpensThroughTheScreensShell(screenSrc),
  true,
  'FindPieceScreen hands the section its one in-app shell opener (handleOpenRetailer)',
);
assertEq(
  searchScreenUsesSharedUrlBuilder(screenSrc),
  true,
  'the screen still builds no retailer URL itself — both doors come from the shared builder',
);

// ─────────────────────────────────────────────────────────────────────────────
// 3. MUTATION PROBES — every guard must be able to fail
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n3. mutation probes');

// (a) the second door is deleted outright.
const doorBlock = /\n      \{vsmUrl \? \([\s\S]*?\) : null\}\n/;
const noDoor = sectionSrc.replace(doorBlock, '\n');
assert(noDoor !== sectionSrc, 'probe: the VSM door was removed from the component');
assertEq(
  searchedSongSectionCarriesSecondRetailerDoor(noDoor),
  false,
  'MUTATION: deleting the second retailer door FAILS the guard',
);

// (b) the CONDITION FLIP — the door renders unconditionally (a dead link when
//     there is no URL).
const ungated = sectionSrc.replace('{vsmUrl ? (', '{true ? (');
assert(ungated !== sectionSrc, 'probe: the door gate was flipped to unconditional');
assertEq(
  searchedSongSectionCarriesSecondRetailerDoor(ungated),
  false,
  'MUTATION: an ungated second door (condition flip) FAILS the guard',
);

// (c) the door leaves the app's shared shell for the system browser.
const externalBrowser = sectionSrc.replace(
  '            onOpen(vsmUrl);',
  '            require("react-native").Linking.openURL(vsmUrl);',
);
assert(externalBrowser !== sectionSrc, 'probe: the door was re-pointed at Linking.openURL');
assertEq(
  searchedSongSectionCarriesSecondRetailerDoor(externalBrowser),
  false,
  'MUTATION: a second door that opens the system browser FAILS the guard',
);

// (d) the disclosure is wedged back BETWEEN the two doors (#20's defect).
const disclosureLine = '      <Text style={styles.disclosure}>{AFFILIATE_DISCLOSURE}</Text>\n';
const strippedDisclosure = sectionSrc.replace(disclosureLine, '');
const betweenDoors = strippedDisclosure.replace(
  '      {vsmUrl ? (',
  disclosureLine + '      {vsmUrl ? (',
);
assert(betweenDoors !== sectionSrc, 'probe: the disclosure was moved back between the two doors');
assertEq(
  searchedSongDisclosureFollowsBothDoors(betweenDoors),
  false,
  'MUTATION: the disclosure between the two doors FAILS the placement guard',
);

// (e) the disclosure is moved INSIDE the VSM door's tap target.
const insideDoor = sectionSrc.replace(
  '          <Text style={styles.vsmDoorText}>{VSM_FALLBACK_LABEL}</Text>\n        </TouchableOpacity>',
  '          <Text style={styles.vsmDoorText}>{VSM_FALLBACK_LABEL}</Text>\n' +
    '          <Text style={styles.disclosure}>{AFFILIATE_DISCLOSURE}</Text>\n        </TouchableOpacity>',
);
assert(insideDoor !== sectionSrc, 'probe: the disclosure was moved inside the VSM door');
assertEq(
  searchedSongDisclosureFollowsBothDoors(insideDoor),
  false,
  'MUTATION: a disclosure inside a door’s tap target FAILS the placement guard',
);

// (f) the affiliate code is dropped from the second door (the tap stops paying).
const noAffiliate = builderSrc.replace(
  '&${VSM_AFFILIATE_PARAM}=${VSM_AFFILIATE_CODE}',
  '',
);
assert(noAffiliate !== builderSrc, 'probe: af=notesnap was stripped from the builder');
assertEq(
  searchedSongSecondDoorKeepsTheSignedRoute(noAffiliate),
  false,
  'MUTATION: dropping af=notesnap from the second door FAILS the guard',
);

// (g) the retired VSM route comes back.
const retiredRoute = builderSrc.replace(
  "VSM_SEARCH_PATH = '/cgi-bin/search/search2.php'",
  "VSM_SEARCH_PATH = '/search/?q='",
);
assert(retiredRoute !== builderSrc, 'probe: the retired VSM search route was reinstated');
assertEq(
  searchedSongSecondDoorKeepsTheSignedRoute(retiredRoute),
  false,
  'MUTATION: the retired VSM search route FAILS the guard',
);

// (h) the screen bypasses its one in-app shell opener.
const bypassShell = screenSrc.replace(
  'onOpen={handleOpenRetailer}',
  'onOpen={(u) => { require("react-native").Linking.openURL(u); }}',
);
assert(bypassShell !== screenSrc, 'probe: the section was handed a non-shell opener');
assertEq(
  searchedSongSectionOpensThroughTheScreensShell(bypassShell),
  false,
  'MUTATION: a section opener that is not the screen’s shell FAILS the guard',
);

// ─────────────────────────────────────────────────────────────────────────────
// summary
// ─────────────────────────────────────────────────────────────────────────────
console.log(`\nvc74 #24 searched-song retailer handoff: ${passes} passed, ${failures} failed\n`);
process.exit(failures === 0 ? 0 : 1);
