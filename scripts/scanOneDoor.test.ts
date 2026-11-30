/**
 * v43 item C6 — THE ONE-DOOR GUARDS, run against the REAL sources.
 *
 * v43 retired the find-a-piece cover-scan door. v11-28 retired the READ behind the
 * surviving one. These assertions are what stop either coming back, and each one
 * is mutated below to prove it bites.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
import {
  SCAN_TAKE_SAVES_COPY,
  captureScreenShowsTheFramingNotice,
  findPieceHasNoCoverScanAffordance,
  framingHintPromisesNoLookup,
  framingTipCarriesTheOwnerCopy,
  framingTipColoursCannotInvert,
  framingTipIsNeverClipped,
  importPanelOffersTheTypedSearch,
  noScreenMountsTheRetiredModal,
  onlyTheUsersOwnTitleCanBeSearched,
  readCoverTextCallSites,
  theScanPathNeverReadsThePhoto,
} from '../src/services/scanOneDoorContract';
import { SCAN_COVER_ONLY_HINT } from '../src/services/scanFind';

declare const require: any;
declare const process: any;
let passes = 0;
let failures = 0;
function assertEq<T>(actual: T, expected: T, label: string): void {
  try {
    assert.deepStrictEqual(actual, expected);
    passes += 1;
    console.log(`  ✓ ${label}`);
  } catch (error) {
    failures += 1;
    console.error(`  ✗ ${label}\n    expected: ${JSON.stringify(expected)}\n    actual:   ${JSON.stringify(actual)}`);
  }
}

function repoRoot(): string {
  let dir = process.cwd();
  for (let i = 0; i < 8; i += 1) {
    if (fs.existsSync(path.join(dir, 'app.json'))) return dir;
    dir = path.dirname(dir);
  }
  throw new Error('could not find the repo root from ' + process.cwd());
}
function read(rel: string): string {
  return fs.readFileSync(path.join(repoRoot(), rel), 'utf8');
}

const RESOLVE = 'src/components/ScanFindSection.tsx';
const FIND_PIECE = 'src/screens/FindPieceScreen.tsx';
const SCAN_SCREEN = 'src/screens/ScanScoreScreen.tsx';
const SCANNED_VIEWER = 'src/screens/ScannedViewerScreen.tsx';
const SCAN_FIND_MODEL = 'src/services/scanFind.ts';
const RETIRED_MODAL = 'src/components/CoverScanModal.tsx';

const resolveSource = read(RESOLVE);
const findPieceSource = read(FIND_PIECE);
const scanScreenSource = read(SCAN_SCREEN);
const scannedViewerSource = read(SCANNED_VIEWER);
const scanFindSource = read(SCAN_FIND_MODEL);

console.log('\nv43 C6 — the live files');
assertEq(resolveSource.length > 4000, true, `read ${RESOLVE} (${resolveSource.length} chars)`);
assertEq(findPieceSource.length > 8000, true, `read ${FIND_PIECE} (${findPieceSource.length} chars)`);
assertEq(scanScreenSource.length > 8000, true, `read ${SCAN_SCREEN} (${scanScreenSource.length} chars)`);

console.log('\nv43 C6 — ONE door, and it reads nothing (owner 11-28)');
assertEq(readCoverTextCallSites(resolveSource), 0, 'the panel under the camera never calls the recogniser');
assertEq(
  theScanPathNeverReadsThePhoto({ section: resolveSource, model: scanFindSource }),
  true,
  'no recogniser, no title logic, no classifier, and a model with no place to put a read',
);
assertEq(
  fs.existsSync(path.join(repoRoot(), RETIRED_MODAL)),
  false,
  'the retired modal component is DELETED, not merely unmounted',
);
assertEq(
  noScreenMountsTheRetiredModal([findPieceSource, scanScreenSource, scannedViewerSource]),
  true,
  'no screen mounts the retired modal',
);
assertEq(findPieceHasNoCoverScanAffordance(findPieceSource), true, 'the find-a-piece screen has no cover-scan affordance');

console.log('\nv43 C6 — only the user’s own title can be searched');
assertEq(
  onlyTheUsersOwnTitleCanBeSearched(),
  true,
  'no page = no query, a page with no typing = no query, a typed title = exactly that title',
);
assertEq(importPanelOffersTheTypedSearch(resolveSource), true, 'the panel: one field, one control, the words it will search, the sale point');

console.log('\nv43 C6 — the camera says how to frame the shot, and promises no lookup');
assertEq(captureScreenShowsTheFramingNotice(scanScreenSource), true, 'the capture screen renders the framing notice over the viewfinder');
assertEq(framingHintPromisesNoLookup(SCAN_COVER_ONLY_HINT), true, 'the framing line asks for framing, not for a title to be read');

// ─── the guards bite ─────────────────────────────────────────────────────────
console.log('\nv43 C6 — mutations');
const readBack = `${resolveSource}\nconst again = await readCoverText(otherUri);\n`;
assert(readBack !== resolveSource, 'mutation 1 put the recogniser back in the panel');
assertEq(
  theScanPathNeverReadsThePhoto({ section: readBack, model: scanFindSource }),
  false,
  'MUTATION: a recogniser call back in the panel FAILS theScanPathNeverReadsThePhoto',
);

const modelWithARead = scanFindSource.replace(
  'export interface ScanFindPage {',
  'export interface ScanFindPage {\n  imageSize?: { width: number; height: number } | null;',
);
assert(modelWithARead !== scanFindSource, 'mutation 2 gave the model a place to put a read');
assertEq(
  theScanPathNeverReadsThePhoto({ section: resolveSource, model: modelWithARead }),
  false,
  'MUTATION: a read-shaped field back on the model FAILS theScanPathNeverReadsThePhoto',
);

const oldFraming = 'Fit the TITLE at the top of the score into the frame — not the whole page.';
assertEq(
  framingHintPromisesNoLookup(oldFraming),
  false,
  'MUTATION: the old "fit the TITLE" framing line FAILS framingHintPromisesNoLookup',
);

const secondField = resolveSource.replace(
  '<TextInput\n            style={styles.field}',
  '<TextInput style={styles.field} value={text} onChangeText={setText} />\n          <TextInput\n            style={styles.field}',
);
assert(secondField !== resolveSource, 'mutation 3 put a second field back on the panel');
assertEq(importPanelOffersTheTypedSearch(secondField), false, 'MUTATION: a second field FAILS importPanelOffersTheTypedSearch');

const noSalePoint = resolveSource.split('SCAN_FIND_SALE_POINT_LINE').join('SCAN_FIND_OTHER_LINE');
assert(noSalePoint !== resolveSource, 'mutation 4 dropped the sale point');
assertEq(importPanelOffersTheTypedSearch(noSalePoint), false, 'MUTATION: a panel with no sale point FAILS importPanelOffersTheTypedSearch');

const modalBack = `${findPieceSource}\nconst again = <CoverScanModal visible onClose={() => {}} />;\n`;
assertEq(noScreenMountsTheRetiredModal([modalBack, scanScreenSource]), false, 'MUTATION: a screen mounting the retired modal FAILS the one-door guard');
assertEq(findPieceHasNoCoverScanAffordance(modalBack), false, 'MUTATION: the modal mount back on the search screen FAILS findPieceHasNoCoverScanAffordance');

const affordanceBack = `${findPieceSource}\nconst label = coverScanAffordanceLabel();\n`;
assertEq(findPieceHasNoCoverScanAffordance(affordanceBack), false, 'MUTATION: the camera row back on the search bar FAILS findPieceHasNoCoverScanAffordance');

const noticeGone = scanScreenSource.split('{SCAN_COVER_ONLY_HINT}').join("{' '}");
assert(noticeGone !== scanScreenSource, 'mutation removed the framing notice');
assertEq(captureScreenShowsTheFramingNotice(noticeGone), false, 'MUTATION: a capture screen with no framing notice FAILS captureScreenShowsTheFramingNotice');

// ════════════════════════════════════════════════════════════════════════════
// v44 — THE OWNER'S THREE v43-CHECKLIST SCAN DEFECTS
//
// #58 (bdb27d6c) the framing tip was black-on-black and sat over the preview;
// #60 (33732422) its copy was wrong and cut in half;
// #59 (ce3a2282) a scanned PAGE of music offered the recogniser's debris
// ("Auio - Metal") as a search query — impossible now that nothing is read.
// Each surviving fix has a guard HERE, and each guard is then shown to BITE.
// ════════════════════════════════════════════════════════════════════════════
const TAKE_LINE = 'Your Take still saves to the library';

console.log('\nv44 #60 — the tip carries the owner’s words, whole');
assertEq(SCAN_TAKE_SAVES_COPY, TAKE_LINE, 'the durability copy is the owner’s exact string');
assertEq(
  framingTipCarriesTheOwnerCopy(scanScreenSource, TAKE_LINE),
  true,
  'the capture screen renders it from the named constant, as its own text',
);
assertEq(
  scanFindSource.indexOf("'Your Take still saves to the library'") >= 0,
  true,
  'and the words themselves are the shipped constant (services/scanFind)',
);
assertEq(
  scanScreenSource.indexOf('Every page you take still saves to your Library') >= 0,
  false,
  'the old half-read sentence is gone from the camera screen',
);

console.log('\nv44 #60 — the tip is never clipped');
assertEq(framingTipIsNeverClipped(scanScreenSource), true, 'no maxHeight on the tip panel, font scale capped at the measured limit');

console.log('\nv44 #58 — the tip cannot be repainted black-on-black');
assertEq(framingTipColoursCannotInvert(scanScreenSource), true, 'its colours are inline from the model, not repaintable literals');
assertEq(
  scanScreenSource.indexOf('backgroundColor: SCAN_TIP_SCRIM') >= 0 &&
    scanScreenSource.indexOf('rgba(9,11,22,0.78)') < 0,
  true,
  'the old near-black rgba fill is gone',
);

console.log('\nv44 #59 — BOTH scan doors land on the same import panel');
assertEq(
  scannedViewerSource.indexOf('<ScanFindSection') >= 0 &&
    scannedViewerSource.indexOf('onSearch={setFindQuery}') >= 0,
  true,
  'the saved-scan viewer mounts the one panel and hands its query to the one search',
);
assertEq(
  scanScreenSource.indexOf('<ScanFindSection') >= 0 && scanScreenSource.indexOf('onSearch={setFindQuery}') >= 0,
  true,
  'and so does the camera screen',
);
assertEq(
  resolveSource.indexOf('onSearch(query)') >= 0,
  true,
  'and the panel hands over the title the USER typed — there is no read to hand over',
);

console.log('\nv44 — mutations (each one MUST fail its guard)');
const oldCopy = scanScreenSource.split('{SCAN_TAKE_SAVES_LINE}').join("{'You take still saves to your library'}");
assert(oldCopy !== scanScreenSource, 'mutation reverted the tip copy');
assertEq(
  framingTipCarriesTheOwnerCopy(oldCopy, TAKE_LINE),
  false,
  'MUTATION: the old wrong copy FAILS framingTipCarriesTheOwnerCopy',
);

const clipped = scanScreenSource.split('    maxWidth: `${Math.round(SCAN_TIP_MAX_WIDTH_RATIO * 100)}%`,\n').join(
  '    maxWidth: `${Math.round(SCAN_TIP_MAX_WIDTH_RATIO * 100)}%`,\n    maxHeight: 132,\n',
);
assert(clipped !== scanScreenSource, 'mutation re-added the height cap');
assertEq(
  framingTipIsNeverClipped(clipped),
  false,
  'MUTATION: a maxHeight cap back on the tip panel FAILS framingTipIsNeverClipped',
);

const uncapped = scanScreenSource.split('maxFontSizeMultiplier={SCAN_TIP_MAX_FONT_SCALE}').join('');
assertEq(
  framingTipIsNeverClipped(uncapped),
  false,
  'MUTATION: an uncapped font scale FAILS framingTipIsNeverClipped',
);

const repainted = scanScreenSource.split('  framingHintText: {\n').join(
  "  framingHintText: {\n    color: '#ffffff',\n",
);
assert(repainted !== scanScreenSource, 'mutation put a repaintable ink literal back');
assertEq(
  framingTipColoursCannotInvert(repainted),
  false,
  'MUTATION: a `#ffffff` ink literal back on the tip FAILS framingTipColoursCannotInvert',
);

const darkFill = scanScreenSource.split('backgroundColor: SCAN_TIP_SCRIM').join("backgroundColor: 'rgba(9,11,22,0.78)'");
assertEq(
  framingTipColoursCannotInvert(darkFill),
  false,
  'MUTATION: the hard-coded panel fill back FAILS framingTipColoursCannotInvert',
);

console.log(`\n${passes} passed, ${failures} failed`);
if (failures > 0) process.exit(1);
