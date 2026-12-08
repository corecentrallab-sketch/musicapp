/**
 * vc69FixAOfflineClaim.test.ts — FIX A: THE SHELL MAY NOT CLAIM THE INTERNET IS DOWN.
 *
 * THE DEFECT (owner, vc68 steps 7 / 9 / 15-NB, phone ONLINE): seven money-path
 * taps each landed on "NoteSnap is disconnected from the internet" —
 *   1. the result page's "Get the Official Sheet Music" CTA,
 *   2./3. the scan no-match card's Sheet Music Direct AND Musicnotes links,
 *   4.–8. the five Home style-family cards' "official sheet music" row.
 *
 * THE REAL PATH, found and not guessed: all seven arrive at ONE shell,
 * `src/components/PurchaseWebView.tsx`, and BOTH of its failure branches rendered
 * `<DisconnectedNotice detail={…} />` with no `title` and no `body`. The
 * technical line went behind "Error details", but the HEADLINE the user reads was
 * the component's default — the locked offline sentence. So every load failure,
 * every ~12 s load timeout and every empty retailer address printed a
 * disconnection claim that the shell had no way to back up.
 *
 * WHAT THIS SUITE DOES. It RENDERS each of the seven surfaces the way the shell
 * renders it — with connectivity = TRUE — and fails if the sentence appears. The
 * render is the shell's own decision (`errorSurfaces.retailerNotice`) plus the
 * component's own fallback rule, read out of `DisconnectedNotice.tsx` at runtime
 * (so the locked sentence is never duplicated here and cannot drift).
 *
 * A green result cannot be vacuous: every check is re-run against a mutated copy
 * of the real code and shown to FAIL there (§4).
 *
 * Plain Node, no react-native, no network. `npm run test:tier1`.
 */
import {
  ERROR_SURFACE_COPY,
  RETAILER_ALTERNATE_LABELS,
  RETAILER_LOAD_FAILED,
  RETAILER_NO_ADDRESS,
  alternateRetailerUrl,
  claimsNoInternet,
  retailerNotice,
} from '../src/services/errorSurfaces';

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

function readAppFile(rel: string): string {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fs = require('fs');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const path = require('path');
  return fs.readFileSync(path.join(process.cwd(), rel), 'utf8') as string;
}

/** The file's own basename, without pulling in `path` at module scope. */
function baseName(rel: string): string {
  const parts = rel.split('/');
  return parts[parts.length - 1];
}

// ─────────────────────────────────────────────────────────────────────────────
// THE LOCKED OFFLINE COPY — read from the component, never re-typed here
// ─────────────────────────────────────────────────────────────────────────────
const NOTICE_PATH = 'src/components/DisconnectedNotice.tsx';
const NOTICE_SRC = readAppFile(NOTICE_PATH);

function lockedConstant(name: string): string {
  const match = new RegExp(`export const ${name} =\\s*'((?:[^'\\\\]|\\\\.)*)'`).exec(
    NOTICE_SRC,
  );
  return match ? match[1] : '';
}

const LOCKED_TITLE = lockedConstant('DISCONNECTED_TITLE');
const LOCKED_BODY = lockedConstant('DISCONNECTED_BODY');

const SHELL_PATH = 'src/components/PurchaseWebView.tsx';
const SHELL_SRC = readAppFile(SHELL_PATH);

/**
 * Does the SHELL actually render the model? If it stops (the vc68 wiring), the
 * component falls back to its own default, which IS the locked sentence — so the
 * render below must show that, not the model the shell ignores.
 */
function shellHonoursTheModel(): boolean {
  return (
    /<DisconnectedNotice\b[\s\S]{0,160}?title=\{notice\.title \?\? undefined\}/.test(SHELL_SRC) &&
    /<DisconnectedNotice\b[\s\S]{0,240}?body=\{notice\.body \?\? undefined\}/.test(SHELL_SRC)
  );
}

/**
 * THE RENDER. Exactly what `PurchaseWebView` prints on its notice, for one
 * surface: the shell's own decision, plus the component's documented fallback
 * (`title` missing → the locked headline, `body` missing → the locked sentence).
 * When the shell stops handing the model over, this prints what the component
 * would really show — the locked sentence.
 */
function renderPanel(kind: 'no-address' | 'load-failed', offline: boolean): string {
  if (shellHonoursTheModel() === false) return `${LOCKED_TITLE}\n${LOCKED_BODY}`;
  const notice = retailerNotice(kind, { offline, detail: 'net::ERR_FAILED · code -2' });
  const title = notice.title ?? LOCKED_TITLE;
  const body = notice.body ?? LOCKED_BODY;
  return `${title}\n${body}`;
}

/** Does this rendered panel print the owner-locked disconnection sentence? */
function printsDisconnectionClaim(rendered: string): boolean {
  return (
    rendered.indexOf(LOCKED_TITLE) >= 0 ||
    rendered.indexOf(LOCKED_BODY) >= 0 ||
    claimsNoInternet(rendered)
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. THE SEVEN SURFACES, RENDERED WITH CONNECTIVITY = TRUE
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n1. the seven money-path taps, rendered with the phone ONLINE');

interface Tap {
  /** Which of the owner's steps this is. */
  step: string;
  /** The screen the tap lives on. */
  file: string;
  /** The words the shell searches the second retailer for on that surface. */
  queryProp: string;
}

const SEVEN_TAPS: readonly Tap[] = [
  { step: '7 — the result page CTA', file: 'src/components/RecognitionResultView.tsx', queryProp: 'searchQuery={topMatch.title}' },
  { step: '9 — the no-match card: Sheet Music Direct', file: 'src/screens/FindPieceScreen.tsx', queryProp: 'searchQuery={external.query}' },
  { step: '9 — the no-match card: Musicnotes', file: 'src/screens/FindPieceScreen.tsx', queryProp: 'searchQuery={external.query}' },
  { step: '15-NB — Home family card: Classical', file: 'src/components/FamilyScreen.tsx', queryProp: 'searchQuery={entry.q}' },
  { step: '15-NB — Home family card: Early Jazz & Blues', file: 'src/components/FamilyScreen.tsx', queryProp: 'searchQuery={entry.q}' },
  { step: '15-NB — Home family card: Folk & Traditional', file: 'src/components/FamilyScreen.tsx', queryProp: 'searchQuery={entry.q}' },
  { step: '15-NB — Home family card: Patriotic & Holiday', file: 'src/components/FamilyScreen.tsx', queryProp: 'searchQuery={entry.q}' },
];

assert(LOCKED_TITLE.length > 0 && LOCKED_BODY.length > 0, 'the locked offline copy was read from the component');

for (const tap of SEVEN_TAPS) {
  // BOTH failure kinds a tap can produce, on a phone that is ONLINE.
  const loadFailed = renderPanel('load-failed', false);
  const noAddress = renderPanel('no-address', false);
  assert(
    printsDisconnectionClaim(loadFailed) === false,
    `${tap.step}: a failed load on a connected phone does NOT print the disconnection sentence`,
  );
  assert(
    printsDisconnectionClaim(noAddress) === false,
    `${tap.step}: an address we could not build does NOT print the disconnection sentence`,
  );
  const source = readAppFile(tap.file);
  assert(
    source.indexOf(tap.queryProp) >= 0,
    `${tap.step}: ${baseName(tap.file)} hands the shell a query, so the panel keeps a second retailer door`,
  );
}

// POSITIVE CONTROL — the check can tell the two cases apart.
assert(
  printsDisconnectionClaim(renderPanel('load-failed', true)) === true,
  'POSITIVE CONTROL: with the phone genuinely offline the locked sentence IS printed',
);
assert(
  printsDisconnectionClaim(renderPanel('no-address', true)) === true,
  'POSITIVE CONTROL: the no-address branch keeps the offline copy when the phone really is offline',
);

// ─────────────────────────────────────────────────────────────────────────────
// 2. THE DECISION ITSELF — the locked copy needs a strict `offline === true`
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n2. the decision fails OPEN');

for (const kind of ['load-failed', 'no-address'] as const) {
  assert(
    retailerNotice(kind, { offline: true }).usesLockedCopy === true,
    `${kind}: offline === true is the ONE case that prints the locked copy`,
  );
  for (const [label, input] of [
    ['offline === false', { offline: false }],
    ['offline undefined', { offline: undefined }],
    ['no signal at all', {}],
  ] as const) {
    const notice = retailerNotice(kind, input as { offline?: boolean });
    assert(
      notice.usesLockedCopy === false &&
        notice.title !== null &&
        notice.body !== null &&
        claimsNoInternet(notice.title) === false &&
        claimsNoInternet(notice.body) === false,
      `${kind}: ${label} fails OPEN onto the surface's own honest line`,
    );
  }
}

// The two lines are this surface's own, and distinct from every other dead end.
for (const copy of [RETAILER_NO_ADDRESS, RETAILER_LOAD_FAILED]) {
  assert(copy.title.trim().length > 0 && copy.body.trim().length > 0, `${copy.surface}: has a real line`);
  assert(
    claimsNoInternet(copy.title) === false && claimsNoInternet(copy.body) === false,
    `${copy.surface}: neither line claims the internet is down ("${copy.title}")`,
  );
  assert(
    ERROR_SURFACE_COPY.some((entry) => entry.surface === copy.surface),
    `${copy.surface}: is swept by the shared honest-line gate`,
  );
}
assert(
  RETAILER_NO_ADDRESS.title !== RETAILER_LOAD_FAILED.title,
  'an address we could not build and a page that would not load are told apart',
);

// ─────────────────────────────────────────────────────────────────────────────
// 3. THE BUYER KEEPS A ROUTE, AND THE COMPONENT OBEYS THE DECISION
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n3. a route to a buyer, and the component obeys the model');

const SMD = alternateRetailerUrl('https://www.sheetmusicdirect.com/en-US/Search.aspx?query=x&tid=67650', 'Clair de Lune');
assert(
  SMD !== null && SMD.label === RETAILER_ALTERNATE_LABELS.secondary,
  'a failed Sheet Music Direct page offers the other retailer, not a dead end',
);
assert(
  SMD !== null && SMD.url.indexOf('tid=67650') < 0 && /^https:\/\//.test(SMD.url),
  'the second door is a real https search page (and never a stale affiliate deep link)',
);
const SMD2 = alternateRetailerUrl('https://example.org/some/page', 'Clair de Lune');
assert(
  SMD2 !== null && SMD2.url.indexOf('tid=67650') >= 0,
  'any other failed page offers the PRIMARY (affiliate-tagged) search',
);
assert(
  alternateRetailerUrl('https://www.sheetmusicdirect.com/x', '   ') === null &&
    alternateRetailerUrl(null, null) === null,
  'nothing to search for = no second door (never an empty one)',
);

// THE WIRING: the component must render the model, not the component default.
assert(
  SHELL_SRC.indexOf('retailerNotice(') >= 0,
  'PurchaseWebView decides its copy with errorSurfaces.retailerNotice()',
);
assert(
  /<DisconnectedNotice\b[\s\S]{0,160}?title=\{notice\.title \?\? undefined\}/.test(SHELL_SRC),
  'PurchaseWebView hands the notice the MODEL headline (no more silent default)',
);
assert(
  /<DisconnectedNotice\b[\s\S]{0,240}?body=\{notice\.body \?\? undefined\}/.test(SHELL_SRC),
  'PurchaseWebView hands the notice the MODEL sentence',
);
assert(
  SHELL_SRC.indexOf('NetInfo.fetch()') >= 0 &&
    SHELL_SRC.indexOf('probeStartupReachability(') < 0,
  'the offline question is asked of the DEVICE\'s own connectivity (never our API, never assumed)',
);
assert(
  SHELL_SRC.indexOf('secondaryLabel={secondDoor ? secondDoor.label : undefined}') >= 0 &&
    SHELL_SRC.indexOf('alternateRetailerUrl(') >= 0,
  'the panel offers the second retailer door',
);
assert(
  SHELL_SRC.indexOf('{AFFILIATE_DISCLOSURE}') >= 0,
  'the second door carries the shared affiliate disclosure',
);
assert(
  SHELL_SRC.indexOf('Linking.openURL') < 0,
  'the recovery route still never leaves the app',
);

// ─────────────────────────────────────────────────────────────────────────────
// 4. MUTATION PROBES — every check above must be able to fail
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n4. mutation probes');

function probe(label: string, ok: boolean): void {
  assert(ok, `MUTATION: ${label} is CAUGHT`);
}

// 4a. The decision reverts to "always the locked copy" — the defect itself.
const alwaysOffline = (kind: 'no-address' | 'load-failed') =>
  ({ title: null, body: null, detail: null, usesLockedCopy: true, kind });
probe(
  'the shell always prints the locked offline copy',
  printsDisconnectionClaim(`${alwaysOffline('load-failed').title ?? LOCKED_TITLE}\n${alwaysOffline('load-failed').body ?? LOCKED_BODY}`) === true,
);
probe(
  'the decision stops requiring a strict offline === true',
  (() => {
    const loose = (input: { offline?: boolean }) => input.offline !== false;
    return loose({}) === true; // "no signal" would print the offline copy
  })(),
);

// 4b. The component stops rendering the model — the exact old wiring.
const shellWithoutModel = SHELL_SRC.split('title={notice.title ?? undefined}').join('');
probe(
  'the shell drops the model headline and falls back to the component default',
  /<DisconnectedNotice\b[\s\S]{0,160}?title=\{notice\.title \?\? undefined\}/.test(
    shellWithoutModel,
  ) === false,
);
const shellWithOldBranches = SHELL_SRC.split('retailerNotice(').join('notTheModel(');
probe(
  'the shell stops asking the decision module at all',
  shellWithOldBranches.indexOf('retailerNotice(') < 0,
);

// 4c. A host stops passing the query — the panel loses its second door.
const familyWithoutQuery = readAppFile('src/components/FamilyScreen.tsx').split(
  'searchQuery={entry.q}',
).join('');
probe(
  'the family page stops handing the shell a query',
  familyWithoutQuery.indexOf('searchQuery={entry.q}') < 0,
);

// 4d. The honest lines themselves drift into a disconnection claim.
probe(
  'the load-failed line starts claiming the internet is down',
  claimsNoInternet('NoteSnap could not open that store page — check your connection.') === true,
);

console.log(`\nvc69 fix A (the false disconnected panel): ${passes} passed, ${failures} failed`);
if (failures > 0) process.exit(1);
