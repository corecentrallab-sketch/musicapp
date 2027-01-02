/**
 * vc79ShareParity.test.ts — the two vc78 device FAILs (owner device pass vc78,
 * 2026-12-31): step 9 (practice-video share action not visible/reachable) and
 * step 10 (hosted-edition export name parity, reader vs piece page).
 *
 * WHAT THIS SUITE PROVES:
 *   1. the video share action is PINNED outside the sheet's ScrollView, wired to
 *      `run('video')` → `sendPracticeVideo` (the .mp4), and is a 44 pt+ target;
 *   2. `videoShareAction` is the `video` destination of `videoSendActions` — never
 *      a notation PDF — and the video device half carries no PDF engine at all;
 *   3. ONE hosted-export title derivation: `hostedExportTitle(catalogueTitle,
 *      screenTitle)` in `shareScorePdf`'s hosted branch, and every surface hands
 *      over the catalogue row's own title;
 *   4. THE PARITY, on the owner's own example: the piece page's file name and
 *      share-dialog title for the hosted edition equal the reader's, from the
 *      same edition tuple;
 *   5. EVERY source predicate FAILS on a mutated copy of the REAL source.
 *
 * Plain Node, no react-native, no network. Run with: npm run test:tier1
 */
declare const require: (name: string) => any;
declare const process: { cwd(): string; exit(code: number): void };
declare const console: { log(...args: unknown[]): void; error(...args: unknown[]): void };

const fs = require('fs');
const path = require('path');

import {
  hostedEditionRefFor,
  hostedExportTitle,
  type ScoreEditionRef,
} from '../src/services/scoreEdition';
import { SCORE_PDF_MIME_TYPE, hostedScoreFileName, scorePdfFileName } from '../src/services/scorePdf';
import { pickHostedRow } from '../src/services/hostedScore';
import {
  VIDEO_SEND_VIDEO_LABEL,
  videoSendActions,
  videoShareAction,
} from '../src/services/videoSendTo';
import type { PracticeVideoRef } from '../src/services/practiceVideoRef';
import type { SavedCaptureTake } from '../src/services/midiExport';
import {
  EDITOR_SCREEN_PATH,
  HOSTED_SCORE_PATH,
  PIECE_PAGE_SCREEN_PATH,
  READER_SCREEN_PATH,
  SCORE_EDITION_PATH,
  SCORE_PDF_DEVICE_PATH,
  SCORE_PDF_SERVICE_PATH,
  SCORE_VIEWER_PATH,
  VIDEO_SEND_DEVICE_PATH,
  VIDEO_SEND_SHEET_PATH,
  VIDEO_SEND_TO_PATH,
  everyHostedExportPassesCatalogueTitle,
  exportedFileNameIsAsciiSlug,
  hostedExportUsesCatalogueTitle,
  hostedRowCarriesCatalogueTitle,
  scoreFileNamesAreSlugs,
  videoRunRoutesToVideoSender,
  videoShareActionIsOnlyTheVideo,
  videoShareActionPinnedOutsideScroll,
  videoShareAttachesTheMp4,
  videoSheetInsetsTheFrame,
} from '../src/services/vc79ShareParityContract';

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

function read(rel: string): string {
  try {
    return fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
  } catch (err) {
    console.error(`  ✗ FAILED: cannot read ${rel} (${String(err)})`);
    failures++;
    return '';
  }
}

function mutate(source: string, from: string | RegExp, to: string): string {
  return source.replace(from as any, to as any);
}

const sheet = read(VIDEO_SEND_SHEET_PATH);
const sendTo = read(VIDEO_SEND_TO_PATH);
const videoDevice = read(VIDEO_SEND_DEVICE_PATH);
const pdfDevice = read(SCORE_PDF_DEVICE_PATH);
const pdfService = read(SCORE_PDF_SERVICE_PATH);
const scoreEdition = read(SCORE_EDITION_PATH);
const hostedScore = read(HOSTED_SCORE_PATH);
const piecePage = read(PIECE_PAGE_SCREEN_PATH);
const editor = read(EDITOR_SCREEN_PATH);
const reader = read(READER_SCREEN_PATH);
const viewer = read(SCORE_VIEWER_PATH);

// ─────────────────────────────────────────────────────────────────────────────
// 1. PRACTICE-VIDEO SHARE (step 9): the button is pinned outside the scroll
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n1. video share action pinned outside the scroll (vc78 step 9)');
assert(
  videoShareActionPinnedOutsideScroll(sheet),
  'the video share button sits in the footer AFTER </ScrollView>, wired to run(\'video\'), 44 pt+ target',
);

// MUTATION PROBES — each must FAIL on the mutated copy of the real source.
assert(
  !videoShareActionPinnedOutsideScroll(
    mutate(sheet, /\{videoAction \? \([\s\S]*?\) : null\}/, ''),
  ),
  'probe: deleting the pinned footer fails the guard',
);
assert(
  !videoShareActionPinnedOutsideScroll(
    mutate(
      sheet,
      '<ScrollView',
      '<ScrollView',
    ).replace(
      '</ScrollView>',
      '{videoAction ? (<View testID="practice-video-share-footer"><TouchableOpacity testID="practice-video-share" style={[styles.videoBtn, busy === \'video\' && styles.actionBtnOff]} onPress={() => void run(\'video\')} accessibilityRole="button" accessibilityLabel={videoAction.label} accessibilityHint={videoAction.hint}><Text>{busy === \'video\' ? VIDEO_SEND_BUSY_LABEL : videoAction.label}</Text></TouchableOpacity><Text>{videoAction.hint}</Text>{lines.video ? <Text>{lines.video}</Text> : null}</View>) : null}</ScrollView>',
    ),
  ),
  'probe: moving the footer INSIDE the ScrollView fails the guard',
);
assert(
  !videoShareActionPinnedOutsideScroll(
    mutate(sheet, "onPress={() => void run('video')}", "onPress={() => void run('pdf')}"),
  ),
  'probe: wiring the pinned button to the PDF destination fails the guard',
);
assert(
  !videoShareActionPinnedOutsideScroll(
    mutate(sheet, 'bodyActions.map((action) => {', 'actions.map((action) => {'),
  ),
  'probe: rendering the video action in the scrolling body again fails the guard',
);
assert(
  !videoShareActionPinnedOutsideScroll(
    mutate(sheet, /minHeight: 52,/, 'minHeight: 20,'),
  ),
  'probe: shrinking the pinned button below 44 pt fails the guard',
);

// ─────────────────────────────────────────────────────────────────────────────
// 2. THE VIDEO ACTION IS THE VIDEO — never a notation PDF
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n2. the video share action is the video destination, never a PDF');
const usableVideo: PracticeVideoRef = {
  uri: 'file:///documents/notesnap-practice-videos/notesnap-practice-take.mp4',
  durationSec: 32,
  audioOffsetMs: 0,
  measuredOffsetMs: 0,
  filmedAt: '2026-12-31T00:00:00.000Z',
};
const takeWithNotes: SavedCaptureTake = {
  notes: [{ midi: 64, startMs: 0, durationMs: 400, confidence: 0.9 } as any],
  key: 'Am',
  durationSec: 32,
} as any;

const withBoth = videoShareAction({ video: usableVideo, take: takeWithNotes });
assert(withBoth !== null && withBoth.kind === 'video', 'videoShareAction returns the video action for a usable video');
assert(withBoth !== null && withBoth.label === VIDEO_SEND_VIDEO_LABEL, 'the pinned action is labelled "Practice video"');
const videoOnly = videoShareAction({ video: usableVideo, take: null });
assert(videoOnly !== null && videoOnly.kind === 'video', 'a video with no take still offers the video share action');
assert(videoShareAction({ video: null, take: takeWithNotes }) === null, 'no usable video → no pinned video button');
assert(videoShareAction(null) === null, 'an empty record → no pinned video button');
const listWithBoth = videoSendActions({ video: usableVideo, take: takeWithNotes });
assert(listWithBoth.length > 0 && listWithBoth[0].kind === 'video', 'the video destination is FIRST in videoSendActions');

assert(videoShareActionIsOnlyTheVideo(sendTo), 'videoShareAction is the video entry of videoSendActions');
assert(
  !videoShareActionIsOnlyTheVideo(
    mutate(sendTo, "if (action.kind === 'video') return action;", "if (action.kind === 'pdf') return action;"),
  ),
  'probe: returning the pdf action from videoShareAction fails the guard',
);
assert(
  !videoShareActionIsOnlyTheVideo(
    mutate(sendTo, /const actions = videoSendActions\(rec\);/, 'const actions = [];'),
  ),
  'probe: a videoShareAction that does not read videoSendActions fails the guard',
);

assert(videoShareAttachesTheMp4(videoDevice), 'sendPracticeVideo shares video.uri with the video mime type, no PDF engine');
assert(
  !videoShareAttachesTheMp4(mutate(videoDevice, 'videoMimeByExt(uri)', "'application/pdf'")),
  'probe: attaching a PDF mime type in the video sender fails the guard',
);
assert(
  !videoShareAttachesTheMp4(
    mutate(videoDevice, 'const uri = video.uri;', 'const uri = takePdfUri; // buildTakeNotationPdf'),
  ),
  'probe: a notation-PDF path inside the video sender fails the guard',
);

assert(videoRunRoutesToVideoSender(sheet), 'the sheet routes run(\'video\') to sendPracticeVideo, not the PDF export');
assert(
  !videoRunRoutesToVideoSender(
    mutate(sheet, "kind === 'video'\n            ? await sendPracticeVideo(sendRecord,", "kind === 'video'\n            ? await exportTakePdfFromTake(pair.take,"),
  ),
  'probe: routing the video action to the take PDF fails the guard',
);

// ─────────────────────────────────────────────────────────────────────────────
// 3. HOSTED-EDITION EXPORT NAME (step 10): one derivation, every surface
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n3. hosted-edition export name: one derivation, every surface');
assert(hostedExportUsesCatalogueTitle(pdfDevice, scoreEdition), 'shareScorePdf names a hosted export through hostedExportTitle');
assert(
  !hostedExportUsesCatalogueTitle(
    mutate(pdfDevice, 'const exportTitle = hostedExportTitle(input.hostedTitle, input.title);', 'const exportTitle = input.title;'),
    scoreEdition,
  ),
  'probe: dropping hostedExportTitle in shareScorePdf fails the guard',
);
assert(
  !hostedExportUsesCatalogueTitle(
    mutate(pdfDevice, '      exportTitle,\n      plan.url,', '      input.title,\n      plan.url,'),
    scoreEdition,
  ),
  'probe: handing input.title to shareHostedScorePdf fails the guard',
);
assert(hostedRowCarriesCatalogueTitle(hostedScore), 'HostedScoreRow carries the catalogue row title from the payload');
assert(
  !hostedRowCarriesCatalogueTitle(mutate(hostedScore, "title: rowText(row, 'title', 'title'),", '')),
  'probe: dropping the row title from pickHostedRow fails the guard',
);
assert(
  everyHostedExportPassesCatalogueTitle(piecePage, editor, reader, viewer),
  'piece page, editor (+ reader route), reader and hosted overlay all pass the catalogue title',
);
assert(
  !everyHostedExportPassesCatalogueTitle(
    mutate(piecePage, 'hostedTitle: piece.title,', ''),
    editor,
    reader,
    viewer,
  ),
  'probe: the piece page dropping its catalogue title fails the guard',
);
assert(
  !everyHostedExportPassesCatalogueTitle(
    piecePage,
    mutate(editor, '        hostedTitle: hosted?.title ?? null,\n        keyLabel: keyLabels.to,', '        keyLabel: keyLabels.to,'),
    reader,
    viewer,
  ),
  'probe: the editor export dropping the catalogue title fails the guard',
);
assert(
  !everyHostedExportPassesCatalogueTitle(
    piecePage,
    editor,
    mutate(reader, 'hostedTitle: openedHostedTitle,', ''),
    viewer,
  ),
  'probe: the reader dropping the catalogue title fails the guard',
);
assert(
  !everyHostedExportPassesCatalogueTitle(
    piecePage,
    editor,
    reader,
    mutate(viewer, 'hostedTitle: row?.title ?? null,', ''),
  ),
  'probe: the reader hosted overlay dropping the catalogue title fails the guard',
);
assert(
  !everyHostedExportPassesCatalogueTitle(
    piecePage,
    mutate(editor, '      hostedTitle: hosted?.title ?? null,\n      // THE HOSTED EDITION\'S LICENCE', '      // THE HOSTED EDITION\'S LICENCE'),
    reader,
    viewer,
  ),
  'probe: the editor not handing hostedTitle to the reader route fails the guard',
);

// ─────────────────────────────────────────────────────────────────────────────
// 4. THE PARITY, on the owner's own example (Bagatelle in A Minor (Für Elise))
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n4. parity on the owner example: one edition → one export name');
const CATALOGUE_TITLE = 'Bagatelle in A Minor (Für Elise)';
const ABC_TITLE = 'Für Elise';
assert(
  hostedExportTitle(CATALOGUE_TITLE, ABC_TITLE) === CATALOGUE_TITLE,
  'hostedExportTitle names the edition by the catalogue row, not the bundled ABC title',
);
assert(hostedExportTitle(null, ABC_TITLE) === ABC_TITLE, 'no catalogue title → the screen title (never invented)');
assert(hostedExportTitle('   ', ABC_TITLE) === ABC_TITLE, 'blank catalogue title → the screen title');

const edition: ScoreEditionRef = hostedEditionRefFor({
  pieceId: '741700db-0000-0000-0000-000000000000',
  url: 'https://notesnap.app/api/sheets/741700db.pdf',
  pageCount: 4,
  isComplete: true,
  verifiedAt: '2026-12-22',
});
assert(edition.editionKind === 'hosted', 'the hosted tuple is built by hostedEditionRefFor');

// THE PIECE PAGE's export (its title IS the catalogue row's title).
const piecePageFileName = hostedScoreFileName(CATALOGUE_TITLE, edition);
const piecePageDialog = `${CATALOGUE_TITLE} — full score (PDF)`;
// THE READER's export: the screen's own title is the ABC's, the catalogue title
// travels as hostedTitle (exactly what the editor now hands the route).
const readerExportTitle = hostedExportTitle(CATALOGUE_TITLE, ABC_TITLE);
const readerFileName = hostedScoreFileName(readerExportTitle, edition);
const readerDialog = `${readerExportTitle} — full score (PDF)`;
assert(readerFileName === piecePageFileName, 'reader export FILE NAME === piece page export file name');
assert(readerDialog === piecePageDialog, 'reader share-dialog title === piece page share-dialog title');
assert(
  readerFileName.indexOf('bagatelle-in-a-minor-fur-elise') === 0 && readerFileName.indexOf('IMSLP') < 0,
  'the export name is the slugged catalogue title (the edition source stays on the score line, never typed into the name)',
);
// The defect shape: the bundled ABC title alone produced a DIFFERENT name.
assert(
  hostedScoreFileName(ABC_TITLE, edition) !== piecePageFileName,
  'the pre-vc79 reader name ("Für Elise") is a different file name — the defect the guard catches',
);

// THE ROW'S OWN TITLE, read out of a /api/pieces payload (snake and camel).
const rows = [
  {
    id: '741700db-0000-0000-0000-000000000000',
    title: CATALOGUE_TITLE,
    composer: 'Ludwig van Beethoven',
    sheet_music_url: 'https://notesnap.app/api/sheets/741700db.pdf',
    page_count: 4,
    is_complete: true,
    verified_at: '2026-12-22',
    licence: 'Public Domain',
    edition_source: 'IMSLP #249954',
  },
];
const row = pickHostedRow(rows, { title: ABC_TITLE, composer: 'Ludwig van Beethoven' });
assert(row !== null && row.title === CATALOGUE_TITLE, 'pickHostedRow carries the catalogue row title for the ABC lookup');
assert(
  row !== null && hostedExportTitle(row.title, ABC_TITLE) === CATALOGUE_TITLE,
  'the editor/reader hosted export reads that row title → the piece page name',
);
assert(row !== null && row.editionSource === 'IMSLP #249954', 'the same row keeps its edition source (IMSLP #249954)');
const readerEdition = row
  ? hostedEditionRefFor({
      pieceId: row.pieceId,
      url: row.url,
      pageCount: row.pageCount,
      isComplete: row.isComplete,
      verifiedAt: row.verifiedAt,
    })
  : null;
assert(
  readerEdition !== null && hostedScoreFileName(hostedExportTitle(row?.title, ABC_TITLE), readerEdition) === piecePageFileName,
  'the editor-resolved row and the piece page produce the SAME export file name for the same edition',
);

// ─────────────────────────────────────────────────────────────────────────────
// 5. vc80 (owner device pass vc79): sheet frame insets + ASCII-slug file names
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n5. vc80: the sheet frame insets the viewport, exported names are ASCII slugs');
assert(videoSheetInsetsTheFrame(sheet), 'the sheet Modal is edge-to-edge and its root frame pads insets.top + insets.bottom before the header');
assert(
  !videoSheetInsetsTheFrame(mutate(sheet, 'statusBarTranslucent', '')),
  'probe: dropping statusBarTranslucent (no edge-to-edge backdrop) fails the guard',
);
assert(
  !videoSheetInsetsTheFrame(mutate(sheet, 'paddingTop: insets.top, paddingBottom: insets.bottom', 'paddingTop: 0, paddingBottom: 0')),
  'probe: removing the frame insets fails the guard',
);
assert(
  !videoSheetInsetsTheFrame(mutate(sheet, 'header: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8 }', 'header: { paddingHorizontal: 20, paddingTop: 56, paddingBottom: 8 }')),
  'probe: the fixed 56 dp header top padding coming back fails the guard',
);
assert(
  !videoSheetInsetsTheFrame(mutate(sheet, 'page: { flex: 1, minHeight: 0 }', 'page: { flex: 1 }')),
  'probe: dropping minHeight: 0 from the scroll body fails the guard',
);
assert(
  !videoSheetInsetsTheFrame(mutate(sheet, 'style={styles.footer}', 'style={[styles.footer, { paddingBottom: sheetBottomPadding(insets.bottom) }]}')),
  'probe: a second bottom inset on the footer fails the guard',
);

// THE DISPLAY TITLE KEEPS ITS ACCENT — only the FILE NAME is slugged.
assert(piecePageDialog === 'Bagatelle in A Minor (Für Elise) — full score (PDF)', 'the share-dialog display title keeps "Bagatelle in A Minor (Für Elise)"');
assert(exportedFileNameIsAsciiSlug(piecePageFileName), 'the piece-page export file name is a pure ASCII slug + .pdf');
assert(exportedFileNameIsAsciiSlug(readerFileName), 'the reader export file name is a pure ASCII slug + .pdf');
assert(
  !exportedFileNameIsAsciiSlug('Bagatelle in A Minor (Für Elise) [hosted r3f9a2b1c 741700db] - NoteSnap.pdf'),
  'probe: the old bracketed/spaced name fails the slug guard',
);
assert(
  exportedFileNameIsAsciiSlug(scorePdfFileName({ title: 'Bagatelle in A Minor (Für Elise)', keyLabel: 'F#m', offset: 2, edition })),
  'a transposed export with an edition tag is still a pure ASCII slug + .pdf',
);
assert(scoreFileNamesAreSlugs(pdfService), 'scorePdfFileName + hostedScoreFileName slug every part of the name (fileSlug)');
assert(
  !scoreFileNamesAreSlugs(mutate(pdfService, "const tag = edition ? `-${fileSlug(editionTag(edition), 'edition')}` : '';", "const tag = edition ? ` [${editionTag(edition)}]` : '';")),
  'probe: a bracketed edition tag returning to hostedScoreFileName fails the guard',
);
assert(
  !scoreFileNamesAreSlugs(mutate(pdfService, "const base = fileSlug(title, 'notesnap-score');", 'const base = String(title);')),
  'probe: an un-slugged title base fails the guard',
);
// MIME + grant pin: the share intent carries application/pdf through the FileProvider path.
assert(SCORE_PDF_MIME_TYPE === 'application/pdf', 'SCORE_PDF_MIME_TYPE is exactly application/pdf');
assert(pdfDevice.indexOf('shareFile(uri, SCORE_PDF_MIME_TYPE,') >= 0, 'both PDF branches share via shareFile(uri, SCORE_PDF_MIME_TYPE, …)');

console.log(`\nvc79ShareParity: ${passes} passed, ${failures} failed`);
if (failures > 0) process.exit(1);
