/**
 * scorePdfDevice.ts — THE DEVICE HALF of "print / share as PDF" (v44 slice C).
 * The DECISION lives in the pure `scorePdf.ts`; this module does only the three
 * things that need a platform: write the bytes into the cache, read them BACK off
 * disk to prove the file is the file we built, and hand it to the OS share sheet
 * (`expo-sharing`, mimeType `application/pdf`).
 *
 * THE SAME PROOF THE TAKE PDF SHIPPED WITH (v40 fix K). The owner's take once
 * "arrived in Gmail but wouldn't open", and the lesson is not optional: a file is
 * never shared without being read back off disk and compared byte-for-byte with
 * what we wrote (`takePdfReadBackProblem`). A mismatch is refused out loud.
 *
 * NOT tier1-compiled on purpose (it imports expo-file-system / expo-sharing), the
 * same convention as takeSendDevice.ts / scoreShareDevice.ts. Everything the gate
 * asserts lives in scorePdf.ts, which this module only calls.
 */
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { shareFile } from '../../modules/notesnap-share';
import { midiBytesToBase64 } from './midiExport';
import { takePdfReadBackProblem } from './takeNotationPdf';
import { shareStagingDir } from './shareStaging';
import {
  SCORE_PDF_FAILED_MESSAGE,
  SCORE_PDF_HOSTED_FAILED_MESSAGE,
  SCORE_PDF_MIME_TYPE,
  SCORE_PDF_STRUCTURE_INVALID_MESSAGE,
  SCORE_PDF_UNAVAILABLE_MESSAGE,
  buildScorePdf,
  hostedPdfFileProblem,
  hostedScoreFileName,
  scoreExportPlan,
  scorePdfFileName,
  validateScorePdf,
  type ScorePdfResult,
} from './scorePdf';
import { hostedExportTitle, pdfEditionCheck, type ScoreEditionRef } from './scoreEdition';

/** Where the exported PDFs are written (derived files — never the Library). */
export const SCORE_PDF_DIR = shareStagingDir(
  'notesnap-pdfs',
  FileSystem.documentDirectory,
  FileSystem.cacheDirectory,
);

export type ScorePdfStatus = 'shared' | 'empty' | 'invalid' | 'unavailable' | 'failed' | 'blocked';

export interface ScorePdfOutcome {
  status: ScorePdfStatus;
  /** The written file, when one was handed to the share sheet. */
  fileUri?: string;
  /** The sentence the surface shows when something went wrong. */
  message?: string;
  /** Bars printed (0 when nothing was built). */
  bars: number;
  /** Which file went to the share sheet: the hosted edition, or the ABC. */
  target?: 'hosted' | 'abc';
  /** The bytes we built, for the caller's own read-back/log line. */
  bytes?: Uint8Array;
}

export interface ScorePdfShareInput {
  abc: string;
  title: string;
  composer?: string;
  keyLabel: string;
  offset: number;
  /**
   * THE SCORE THE SURFACE IS SHOWING, as `scoreCompleteness` reads it (VC73 P0).
   * Absent means "nothing verified", which exports the ABC as an excerpt.
   */
  score?: unknown;
  /**
   * The hosted edition this piece carries (`pieces.sheet_music_url`). When the
   * score is verified complete, THIS is what the share sheet receives — never
   * the ABC (VC73 contract §3).
   */
  hostedUrl?: string | null;
  /**
   * THE EDITION THIS FILE IS (vc74 P0): `(pieceId, editionKind, scoreRevision)`.
   * The share URI is keyed by it — never by the title — and a hosted export
   * refuses to run without it, because a file that cannot name its own edition
   * cannot be asserted to be that edition.
   */
  edition?: ScoreEditionRef | null;
  /**
   * THE CATALOGUE ROW'S OWN TITLE FOR THE HOSTED EDITION (vc79). A hosted export
   * is named by the row that hosts it — never by the bundled ABC's title — so
   * every surface exports the piece page's own name. Null/absent falls back to
   * `title` (one derivation: `scoreEdition.hostedExportTitle`).
   */
  hostedTitle?: string | null;
  /**
   * The catalog row's own `page_count` for the hosted edition (null when the
   * row has not been measured). The downloaded PDF's own page count must equal
   * it before the file reaches the share sheet.
   */
  pageCount?: number | null;
}

/** Write the PDF bytes into the cache directory and return the file URI. */
export async function writeScorePdfFile(name: string, bytes: Uint8Array): Promise<string> {
  const info = await FileSystem.getInfoAsync(SCORE_PDF_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(SCORE_PDF_DIR, { intermediates: true });
  }
  const uri = `${SCORE_PDF_DIR}${name}`;
  await FileSystem.writeAsStringAsync(uri, midiBytesToBase64(bytes), {
    encoding: FileSystem.EncodingType.Base64,
  });
  return uri;
}

/** Read a written PDF back as base64 (and report nothing rather than lie). */
export async function readScorePdfBase64(fileUri: string): Promise<string | null> {
  try {
    return await FileSystem.readAsStringAsync(fileUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
  } catch {
    return null;
  }
}

async function shareSheetAvailable(): Promise<boolean> {
  try {
    return Boolean(await Sharing.isAvailableAsync());
  } catch {
    return false;
  }
}

/**
 * THE HOSTED EDITION, HANDED OVER AS ITS OWN BYTES (VC73 P0).
 *
 * This is the branch that closes the defect: for an edition verified complete,
 * the file the share sheet receives is the hosted asset itself — downloaded,
 * read back off disk, and refused unless it really is a PDF. The ABC engraver
 * is never consulted, so a fragment cannot be exported under a full-score claim.
 */
async function discardTempFile(tempUri: string): Promise<void> {
  try {
    await FileSystem.deleteAsync(tempUri, { idempotent: true });
  } catch {
    // best effort — a stray .part file is never shared
  }
}

async function shareHostedScorePdf(
  title: string,
  url: string,
  edition: ScoreEditionRef | null,
  pageCount: number | null,
): Promise<ScorePdfOutcome> {
  // A FILE THAT CANNOT NAME ITS OWN EDITION IS NOT SHARED (vc74 P0). The
  // surface claims a verified-complete edition; without the tuple there is
  // nothing to assert that claim against.
  if (!edition || edition.editionKind !== 'hosted') {
    return { status: 'failed', message: SCORE_PDF_HOSTED_FAILED_MESSAGE, bars: 0 };
  }
  const available = await shareSheetAvailable();
  if (!available) return { status: 'unavailable', message: SCORE_PDF_UNAVAILABLE_MESSAGE, bars: 0 };

  // THE SHARE URI IS KEYED BY THE TUPLE, NEVER BY THE TITLE (vc74 P0): two
  // editions of one piece, or two pieces of one title, can never share a path.
  const uri = `${SCORE_PDF_DIR}${hostedScoreFileName(title, edition)}`;
  // ATOMIC FINALIZE (vc78, owner vc77 step 2): the download lands on a temp
  // name beside the final path and ONE rename publishes it. A share target that
  // re-fetches the content URI later (Gmail's attachment download) therefore
  // only ever sees a complete, finalized file at the final name — never a
  // partially written one, and never a half-overwritten previous edition.
  const tempUri = `${uri}.part`;

  try {
    const info = await FileSystem.getInfoAsync(SCORE_PDF_DIR);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(SCORE_PDF_DIR, { intermediates: true });
    }
    const download = await FileSystem.downloadAsync(url, tempUri);
    if (!download || download.status !== 200) {
      await discardTempFile(tempUri);
      return { status: 'failed', message: SCORE_PDF_HOSTED_FAILED_MESSAGE, bars: 0 };
    }
    // FINALIZE BEFORE ANY PROOF OR SHARE: the temp file becomes the final file
    // in one rename; everything below reads and shares `uri`, never `tempUri`.
    await FileSystem.moveAsync({ from: tempUri, to: uri });
    // THE FILE PROOF BEFORE THE SHARE INTENT (vc75 Check 2): the hosted PDF
    // must be on disk, non-empty, a real PDF, and — when the catalogue row
    // states one — exactly the page count the page claims (Für Elise: 4 pages).
    // A missing file, 0 bytes, or a fragment is refused out loud; the share
    // sheet is never opened with nothing attached.
    const fileInfo = await FileSystem.getInfoAsync(uri, { size: true });
    const readBack = await readScorePdfBase64(uri);
    const problem = hostedPdfFileProblem(fileInfo, readBack, pageCount);
    if (problem) {
      return { status: 'failed', message: problem, bars: 0 };
    }
    // THE EDITION ASSERTION (owner direction 2026-12-22, kept beside the file
    // proof): the file's own page count must be the catalog row's page count.
    const proof = pdfEditionCheck(pageCount, readBack);
    if (!proof.ok) {
      return { status: 'failed', message: SCORE_PDF_HOSTED_FAILED_MESSAGE, bars: 0 };
    }
    // THE HAND-OVER (vc77 item 1): the NoteSnap share module wraps the local
    // `file://` URI in its own FileProvider `content://` URI and starts ACTION_SEND
    // with EXTRA_STREAM, ClipData, FLAG_GRANT_READ_URI_PERMISSION and an explicit
    // read grant to com.google.android.gm, so Gmail can re-read the bytes we
    // just proved when it opens the attachment.
    await shareFile(uri, SCORE_PDF_MIME_TYPE, `${title} — full score (PDF)`);
    return { status: 'shared', fileUri: uri, bars: 0, target: 'hosted' };
  } catch {
    await discardTempFile(tempUri);
    return { status: 'failed', message: SCORE_PDF_HOSTED_FAILED_MESSAGE, bars: 0 };
  }
}

/**
 * BUILD → CHECK → WRITE → PROVE → SHARE. Never throws: every refusal is an
 * honest outcome with the sentence the reader shows.
 *
 * WHICH FILE (VC73 P0). The decision is `scoreExportPlan` in the pure
 * `scorePdf.ts`, never a choice made here: a verified-complete edition with a
 * hosted URL hands over the hosted PDF (`shareHostedScorePdf`); everything else
 * hands over the ABC it is given — the score on screen, in the key the user
 * chose, every bar of it, labelled as an excerpt.
 */
export async function shareScorePdf(input: ScorePdfShareInput): Promise<ScorePdfOutcome> {
  const plan = scoreExportPlan(input.score, input.hostedUrl);
  if (plan.target === 'hosted' && plan.url) {
    // THE EDITION'S OWN NAME (vc79): the catalogue row's title when the caller
    // holds it, so the piece page, the editor, the reader and the reader's hosted
    // overlay all export ONE file name and ONE share-dialog title for one edition.
    const exportTitle = hostedExportTitle(input.hostedTitle, input.title);
    return shareHostedScorePdf(
      exportTitle,
      plan.url,
      input.edition ?? null,
      input.pageCount ?? null,
    );
  }
  if (plan.target !== 'abc') {
    // VERIFIED COMPLETE, NO HOSTED FILE: share NOTHING (vc74 P0). The ABC
    // excerpt is not an acceptable stand-in for the edition this page claims.
    return {
      status: 'blocked',
      message: plan.notice ?? SCORE_PDF_HOSTED_FAILED_MESSAGE,
      bars: 0,
    };
  }

  const result: ScorePdfResult | null = buildScorePdf({
    abc: input.abc,
    title: input.title,
    composer: input.composer,
    keyLabel: input.keyLabel,
    offset: input.offset,
  });
  if (!result) return { status: 'empty', message: SCORE_PDF_STRUCTURE_INVALID_MESSAGE, bars: 0 };

  const check = validateScorePdf(result);
  if (!check.ok) {
    return {
      status: 'invalid',
      message: SCORE_PDF_STRUCTURE_INVALID_MESSAGE,
      bars: result.measureCount,
      bytes: result.bytes,
    };
  }

  let available = false;
  try {
    available = await shareSheetAvailable();
  } catch {
    available = false;
  }
  if (!available) {
    return { status: 'unavailable', message: SCORE_PDF_UNAVAILABLE_MESSAGE, bars: result.measureCount };
  }

  const name = scorePdfFileName({
    title: input.title,
    keyLabel: input.keyLabel,
    offset: input.offset,
    edition: input.edition ?? null,
  });

  try {
    const uri = await writeScorePdfFile(name, result.bytes);
    const readBack = await readScorePdfBase64(uri);
    const problem = takePdfReadBackProblem(readBack, result.bytes);
    if (problem) {
      return { status: 'failed', message: problem, bars: result.measureCount, bytes: result.bytes };
    }
    await shareFile(uri, SCORE_PDF_MIME_TYPE, `${input.title} — transposed score (PDF)`);
    return { status: 'shared', fileUri: uri, bars: result.measureCount, bytes: result.bytes, target: 'abc' };
  } catch {
    return {
      status: 'failed',
      message: SCORE_PDF_FAILED_MESSAGE,
      bars: result.measureCount,
      bytes: result.bytes,
    };
  }
}
