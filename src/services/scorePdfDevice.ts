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
import { midiBytesToBase64 } from './midiExport';
import { takePdfReadBackProblem } from './takeNotationPdf';
import {
  SCORE_PDF_FAILED_MESSAGE,
  SCORE_PDF_HOSTED_FAILED_MESSAGE,
  SCORE_PDF_MIME_TYPE,
  SCORE_PDF_STRUCTURE_INVALID_MESSAGE,
  SCORE_PDF_UNAVAILABLE_MESSAGE,
  buildScorePdf,
  scoreExportPlan,
  scorePdfFileName,
  validateScorePdf,
  type ScorePdfResult,
} from './scorePdf';

/** Where the exported PDFs are written (derived files — never the Library). */
export const SCORE_PDF_DIR = `${FileSystem.cacheDirectory ?? ''}notesnap-pdfs/`;

export type ScorePdfStatus = 'shared' | 'empty' | 'invalid' | 'unavailable' | 'failed';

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
async function shareHostedScorePdf(title: string, url: string): Promise<ScorePdfOutcome> {
  const available = await shareSheetAvailable();
  if (!available) return { status: 'unavailable', message: SCORE_PDF_UNAVAILABLE_MESSAGE, bars: 0 };

  const safeTitle = String(title ?? '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const uri = `${SCORE_PDF_DIR}${safeTitle || 'NoteSnap score'} - full score - NoteSnap.pdf`;

  try {
    const info = await FileSystem.getInfoAsync(SCORE_PDF_DIR);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(SCORE_PDF_DIR, { intermediates: true });
    }
    const download = await FileSystem.downloadAsync(url, uri);
    if (!download || download.status !== 200) {
      return { status: 'failed', message: SCORE_PDF_HOSTED_FAILED_MESSAGE, bars: 0 };
    }
    // THE SAME READ-BACK PROOF THE ABC EXPORT OWNS (v40 fix K): the file we are
    // about to hand over is the file on disk, and it starts with %PDF.
    const readBack = await readScorePdfBase64(uri);
    if (!readBack || !readBack.startsWith('JVBERi0')) {
      return { status: 'failed', message: SCORE_PDF_HOSTED_FAILED_MESSAGE, bars: 0 };
    }
    await Sharing.shareAsync(uri, {
      mimeType: SCORE_PDF_MIME_TYPE,
      dialogTitle: `${title} — full score (PDF)`,
      UTI: 'com.adobe.pdf',
    });
    return { status: 'shared', fileUri: uri, bars: 0, target: 'hosted' };
  } catch {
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
    return shareHostedScorePdf(input.title, plan.url);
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
  });

  try {
    const uri = await writeScorePdfFile(name, result.bytes);
    const readBack = await readScorePdfBase64(uri);
    const problem = takePdfReadBackProblem(readBack, result.bytes);
    if (problem) {
      return { status: 'failed', message: problem, bars: result.measureCount, bytes: result.bytes };
    }
    await Sharing.shareAsync(uri, {
      mimeType: SCORE_PDF_MIME_TYPE,
      dialogTitle: `${input.title} — transposed score (PDF)`,
      UTI: 'com.adobe.pdf',
    });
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
