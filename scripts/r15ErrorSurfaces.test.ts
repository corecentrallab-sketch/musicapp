/**
 * r15ErrorSurfaces.test.ts — R15: ONE ERROR SURFACE, ON EVERY FULL-PAGE DEAD END.
 *
 * WHAT THIS SUITE PINS
 *   1. The LOCKED offline copy (owner 12-01, R14) is byte-identical in
 *      `components/DisconnectedNotice` and is still that component's DEFAULT, so
 *      the offline case cannot drift while the component is generalised.
 *   2. Every converted surface RENDERS the shared component and passes it its own
 *      copy from `services/errorSurfaces` — no surface keeps its own error
 *      headline. The old wording of each converted surface is asserted GONE, so a
 *      revert is caught.
 *   3. NO NON-OFFLINE SURFACE CLAIMS THE INTERNET IS DOWN. Every sentence in
 *      `ERROR_SURFACE_COPY` must fail `claimsNoInternet`, and the locked offline
 *      copy must pass it (the positive control — a detector that never fires
 *      would be a blind gate).
 *
 * MUTATION-PROVEN: each check is re-run against a mutated source and must fail
 * (see the `probe()` calls at the bottom).
 */
declare const process: { cwd(): string; exit(code: number): never };
declare const require: (name: string) => any;
declare const console: { log(...args: unknown[]): void; error(...args: unknown[]): void };

import {
  ERROR_SURFACE_COPY,
  SCORE_DRAW_ERROR,
  SCORE_OPEN_ERROR,
  SCORE_WINDOW_EMPTY,
  SYNC_ERROR,
  TUNER_MIC_ERROR,
  RECOGNITION_ERROR,
  claimsNoInternet,
  webViewFailureDetail,
} from '../src/services/errorSurfaces';
import { startupFailureDetail } from '../src/services/startupConnectivity';

let passed = 0;
let failed = 0;

function assert(ok: boolean, label: string): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.error(`  ✗ ${label}`);
  }
}

function readAppFile(rel: string): string {
  const fs = require('fs');
  const path = require('path');
  return fs.readFileSync(path.join(process.cwd(), rel), 'utf8') as string;
}

const NOTICE_PATH = 'src/components/DisconnectedNotice.tsx';
const NOTICE = readAppFile(NOTICE_PATH);

/** The LOCKED offline copy, character for character (owner 12-01). */
const LOCKED_TITLE = 'NoteSnap is disconnected from the internet';
const LOCKED_BODY = 'To get the best from NoteSnap, connect to the internet.';

// ─────────────────────────────────────────────────────────────────────────────
// 1. THE LOCKED OFFLINE COPY — byte-identical, and still the default
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n1. the locked offline copy');
assert(
  NOTICE.indexOf(`'${LOCKED_TITLE}'`) >= 0,
  'the offline headline is byte-identical to the owner-locked sentence',
);
assert(
  NOTICE.indexOf(`'${LOCKED_BODY}'`) >= 0,
  'the offline body is byte-identical to the owner-locked sentence',
);
assert(
  NOTICE.indexOf('DISCONNECTED_TITLE') >= 0 &&
    NOTICE.indexOf('DISCONNECTED_BODY') >= 0,
  'both locked sentences are exported constants (one source of truth)',
);
// The defaults: a surface with nothing to say gets the offline wording.
assert(
  /:\s*DISCONNECTED_TITLE;/.test(NOTICE),
  'the headline falls back to the locked offline headline',
);
assert(
  /:\s*DISCONNECTED_BODY;/.test(NOTICE),
  'the body falls back to the locked offline body',
);
assert(
  NOTICE.indexOf('testID="disconnected-notice"') >= 0 &&
    NOTICE.indexOf('testID="disconnected-notice-details"') >= 0,
  'the surface keeps its identity and its "Error details" reveal',
);

// ─────────────────────────────────────────────────────────────────────────────
// 2. EVERY CONVERTED SURFACE RENDERS THE SHARED COMPONENT
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n2. the converted surfaces');

interface Converted {
  path: string;
  /** The copy constant the surface hands the notice. */
  copy: string;
  /** The surface's OWN wording that must be gone (a revert detector). */
  retired: readonly string[];
}

const CONVERTED: readonly Converted[] = [
  {
    path: 'src/components/ScoreViewer.tsx',
    copy: 'SCORE_OPEN_ERROR',
    retired: ['Could not load sheet music'],
  },
  {
    path: 'src/components/AbcScoreView.tsx',
    copy: 'SCORE_DRAW_ERROR',
    retired: ['styles.sheetErrorText'],
  },
  {
    path: 'src/components/FullScreenScore.tsx',
    copy: 'SCORE_WINDOW_EMPTY',
    retired: [],
  },
  {
    path: 'src/screens/TunerScreen.tsx',
    copy: 'TUNER_MIC_ERROR',
    retired: [],
  },
  {
    path: 'src/screens/CloudSyncScreen.tsx',
    copy: 'SYNC_ERROR',
    retired: ['Sync failed ('],
  },
  {
    path: 'src/screens/PdfViewerScreen.tsx',
    copy: 'SCORE_OPEN_ERROR',
    retired: ['This PDF could not be opened.'],
  },
  {
    path: 'src/components/RecognitionResultView.tsx',
    copy: 'RECOGNITION_ERROR',
    retired: [],
  },
];

/** True when this source renders the shared notice with the named copy. */
function rendersSharedNotice(source: string, copy: string): boolean {
  const src = typeof source === 'string' ? source : '';
  if (!/from '(?:\.\.?\/)+(?:components\/)?DisconnectedNotice'/.test(src)) return false;
  if (!/<DisconnectedNotice\b/.test(src)) return false;
  return src.indexOf(copy) >= 0;
}

for (const entry of CONVERTED) {
  const source = readAppFile(entry.path);
  assert(source.length > 1000, `${entry.path} was read (${source.length} chars)`);
  assert(
    rendersSharedNotice(source, entry.copy),
    `${entry.path} renders DisconnectedNotice with ${entry.copy}`,
  );
  for (const retired of entry.retired) {
    assert(
      source.indexOf(retired) < 0,
      `${entry.path} no longer carries its own wording: "${retired}"`,
    );
  }
}

// The offline case itself: the app's start, and the retailer shell R14 built.
const APP = readAppFile('App.tsx');
assert(
  APP.indexOf("from './src/components/DisconnectedNotice'") >= 0 &&
    /<DisconnectedNotice\b/.test(APP),
  'App.tsx (the app\'s offline start) renders the shared notice',
);
assert(
  /<DisconnectedNotice\b[\s\S]{0,200}?onRetry=/.test(APP),
  'the offline start offers a real retry (a re-run of the same check)',
);
assert(
  APP.indexOf('Continue offline') >= 0,
  'the offline start never walls the user in: "Continue offline" is there',
);
assert(
  APP.indexOf('probeStartupReachability(') >= 0,
  'the offline start asks the shared reachability check (never a guess)',
);
const PURCHASE = readAppFile('src/components/PurchaseWebView.tsx');
assert(
  rendersSharedNotice(PURCHASE, 'NO_RETAILER_PAGE_DETAIL') ||
    /<DisconnectedNotice\b[\s\S]{0,80}?detail=/.test(PURCHASE),
  'the R14 retailer shell still renders the same notice (offline case unchanged)',
);

// ─────────────────────────────────────────────────────────────────────────────
// 3. NO SURFACE CLAIMS THE INTERNET IS DOWN UNLESS IT IS
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n3. honest lines');
assert(
  ERROR_SURFACE_COPY.length >= 6,
  `every converted surface has a line (${ERROR_SURFACE_COPY.length})`,
);
for (const copy of ERROR_SURFACE_COPY) {
  assert(copy.title.trim().length > 0, `${copy.surface}: has a headline`);
  assert(copy.body.trim().length > 0, `${copy.surface}: has a body`);
  assert(
    claimsNoInternet(copy.title) === false,
    `${copy.surface}: the headline does not claim the internet is down ("${copy.title}")`,
  );
  assert(
    claimsNoInternet(copy.body) === false,
    `${copy.surface}: the body does not claim the internet is down`,
  );
}
// Positive control: the detector DOES fire on the offline wording, so a passing
// sweep above means something.
assert(
  claimsNoInternet(LOCKED_TITLE) === true && claimsNoInternet(LOCKED_BODY) === true,
  'the detector fires on the LOCKED offline copy (positive control)',
);
// Distinct headlines: five different failures must not read as one.
const titles = ERROR_SURFACE_COPY.map((copy) => copy.title);
assert(
  titles.length === new Set(titles).size,
  'every surface has its own headline (no two dead ends read the same)',
);

// The two copy modules the surfaces share.
assert(
  SCORE_OPEN_ERROR.title !== SCORE_DRAW_ERROR.title,
  'a score that will not OPEN and one that will not DRAW are told apart',
);
assert(
  SCORE_WINDOW_EMPTY.title.length > 0 &&
    TUNER_MIC_ERROR.title.length > 0 &&
    SYNC_ERROR.title.length > 0 &&
    RECOGNITION_ERROR.title.length > 0,
  'every named surface carries a real line',
);

// ─────────────────────────────────────────────────────────────────────────────
// 4. THE TECHNICAL LINE (what "Error details" reveals)
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n4. the technical line');
assert(
  webViewFailureDetail({ description: 'net::ERR_FAILED', code: -2, url: 'https://x/y.pdf' }) ===
    'net::ERR_FAILED · code -2 · https://x/y.pdf',
  'a WebView failure becomes one readable line',
);
assert(
  webViewFailureDetail(null) === null && webViewFailureDetail({}) === null,
  'nothing to say = no reveal (never an empty box)',
);
assert(
  startupFailureDetail(new Error('Network request failed'), false).indexOf(
    'Network request failed',
  ) >= 0,
  'a failed launch check reports the error it really got',
);
assert(
  startupFailureDetail(new Error('aborted'), true).indexOf('timed out') >= 0,
  'a check that hit its deadline says so',
);

// ─────────────────────────────────────────────────────────────────────────────
// 5. MUTATION PROBES — the checks above must be able to fail
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n5. mutation probes');
function probe(label: string, mutated: string, check: (source: string) => boolean): void {
  assert(mutated !== null && check(mutated) === false, `MUTATION: ${label} is CAUGHT`);
}

probe(
  'the locked offline headline is paraphrased',
  NOTICE.split(LOCKED_TITLE).join('NoteSnap cannot reach the internet'),
  (src) => src.indexOf(`'${LOCKED_TITLE}'`) >= 0,
);
probe(
  'the locked offline body is paraphrased',
  NOTICE.split(LOCKED_BODY).join('Please reconnect to continue.'),
  (src) => src.indexOf(`'${LOCKED_BODY}'`) >= 0,
);
probe(
  'the notice stops defaulting to the locked copy',
  NOTICE.replace(/:\s*DISCONNECTED_TITLE;/, ":\n    '';"),
  (src) => /:\s*DISCONNECTED_TITLE;/.test(src),
);
probe(
  'the tuner drops the shared notice',
  readAppFile('src/screens/TunerScreen.tsx').replace(/<DisconnectedNotice\b/g, '<View'),
  (src) => rendersSharedNotice(src, 'TUNER_MIC_ERROR'),
);
probe(
  'the tuner is given the OFFLINE wording instead of its own line',
  readAppFile('src/screens/TunerScreen.tsx').replace(
    'title={TUNER_MIC_ERROR.title}',
    `title={'${LOCKED_TITLE}'}`,
  ),
  (src) => src.indexOf(`'${LOCKED_TITLE}'`) < 0,
);
probe(
  'a score surface gets a disconnection line it cannot back up',
  readAppFile('src/components/ScoreViewer.tsx').replace(
    'title={SCORE_OPEN_ERROR.title}',
    'title={DISCONNECTED_TITLE}',
  ),
  (src) => src.indexOf('DISCONNECTED_TITLE') < 0,
);

console.log(`\nr15 error surfaces: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
