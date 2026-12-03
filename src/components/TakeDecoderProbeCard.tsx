/**
 * TakeDecoderProbeCard — THE OPT-IN DECODER PROBE ON THE PRACTICE-VIDEO REVIEW PAGE
 * (vc60 spec §4, VC59-DECODER-PROBE.md).
 *
 * WHAT IT DOES, AND WHAT IT MUST NOT DO. Pressing the control decodes THIS TAKE's own
 * audio file on the device, once, with the decoder the app already ships
 * (services/tunerDecoder.ts — a hidden WebView and Chromium's `decodeAudioData`), and
 * prints one measured line:
 *
 *   probe: file=2.9MB decoded=180.0s float32=63.5MB pcm16=21.2MB decode=8400ms peak_heap=? survived=yes
 *
 * It is a MEASUREMENT, not a feature:
 *   • nothing runs until the user presses the control — the WebView is not even
 *     mounted before that, so the shipped notes read cannot reach it;
 *   • it writes nothing: no History row, no change to the take, no upload (the page
 *     is an inline constant with no network of any kind);
 *   • it does not retry, does not fall back, and does not hide behind a spinner: a
 *     decode that throws, a page that never answers, or an app that dies under the
 *     decode are all reported as results.
 *
 * WHY IT IS HONEST RATHER THAN PRETTY. The next build's plan — read the video file's
 * own audio track on the device, so the 60-second server cap disappears — is worth
 * 8–12 engineer-days ONLY if a 3-minute decode survives on the handset. That is a
 * question no desk can answer, so this build asks it on the owner's phone.
 *
 * ── R23 (owner, v65 screenshot and vc66 C7) ── NOTHING TECHNICAL BEFORE THE TAP ──
 * The card used to render its whole body unconditionally on the review page: the read
 * timings label, every stage line, the server line, the probe explanation and the
 * "Run the 3-minute decoder test" button. The owner's words: *"Put an error button at
 * bottom of the page to be clicked that once clicked shows the technical error."* So
 * the entire technical body now lives behind ONE collapsed "Error details" reveal at
 * the bottom — the same control, wording and shape as `DisconnectedNotice` (owner
 * decision 2026-12-01: ONE error surface, never a second pattern). Collapsed, the page
 * shows a quiet underlined link and nothing else technical.
 *
 * The probe is still opt-in twice over: the reveal must be opened AND its own control
 * pressed. The decoder page (the WebView) stays mounted outside the reveal so closing
 * the panel mid-decode cannot kill a 3-minute measurement — it is parked off-screen
 * and renders nothing visible either way.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as FileSystem from 'expo-file-system';
import { WebView } from 'react-native-webview';
import {
  DISCONNECTED_DETAILS_LABEL,
  DISCONNECTED_DETAILS_OPEN_LABEL,
} from './DisconnectedNotice';
import { useThemedStyles } from '../services/themeStore';
import {
  READ_DRAW_NOT_MEASURED_NOTE,
  READ_TIMINGS_LABEL,
  readTimingsAudioLine,
  readTimingsLine,
  readTimingsServerLine,
  type TakeReadTiming,
} from '../services/takeReadTimings';
import { takeReadLabelLine } from '../services/takeReadLabel';
import {
  PROBE_CTA,
  PROBE_FAILED_LINE,
  PROBE_HINT,
  PROBE_LABEL,
  PROBE_MAX_READ_BYTES,
  PROBE_RISK_LINE,
  PROBE_RUNNING_LINE,
  hermesHeapBytes,
  probeLine,
  probeReadBoundLine,
} from '../services/takeDecoderProbe';
import {
  TUNER_DECODER_HTML,
  buildTunerDecodeMessage,
  parseTunerDecoderReply,
} from '../services/tunerDecoder';
import {
  pickTakeProbeSource,
  takeProbeSourceLine,
} from '../services/takeProbeSource';

/**
 * How long the probe waits for the decoder page before it calls the attempt dead.
 * Generous: a 3-minute decode on a slow handset is seconds, not minutes, but the
 * point of the bound is that the surface ALWAYS says something.
 */
export const PROBE_TIMEOUT_MS = 120000;

export interface TakeDecoderProbeCardProps {
  /**
   * ── vc64 (D34) ── THE TAKE'S AUDIO FILE, AND THE VIDEO ONLY AS THE FALLBACK.
   *
   * The card used to take ONE pre-decided `uri`, and the review page handed it
   * `ref?.uri ?? audioUriRef.current` — the camera video whenever the take had one.
   * A capped read of an MP4 prefix has no index for the tail, so the decode could
   * never finish on a real take and the probe reported a device limit that was not
   * there. The card now takes both files and lets `pickTakeProbeSource` decide:
   * AUDIO FIRST, video only when the take has no separate audio copy.
   */
  audioUri: string | null | undefined;
  /** The camera video — read only when there is no audio copy (see above). */
  videoUri?: string | null;
  /**
   * ── vc61 (spec §2) ── WHERE THE TIME WENT, FOR THE READS THAT HAVE FINISHED.
   *
   * The probe above answers "can this phone decode a whole take on its own"; this answers the
   * other question the owner's *"almost unusable"* raised: which stage of the SHIPPED read is
   * eating the seconds. Newest first, so a slow read sits beside the fast one it beat. It is
   * display only — nothing here runs, reads a file or changes a take.
   */
  readTimings?: ReadonlyArray<TakeReadTiming> | null;
}

/**
 * ── vc62 (D29) ── HOW MANY FILE BYTES A BASE64 STRING CARRIES ─────────────────
 *
 * Four characters hold three bytes, and a `=` pad takes one character's worth off.
 * Counted, not guessed: this number is printed as the probe's own measurement, so it
 * has to be the arithmetic of the string in hand rather than the size we asked for.
 * The floor at zero matters for a capped read: a header-only fragment can round to
 * nothing, and a negative byte count is not a measurement.
 */
function base64Bytes(payload: string): number {
  const text = typeof payload === 'string' ? payload : '';
  if (text.length === 0) return 0;
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((text.length * 3) / 4) - padding);
}

/** The MIME the page sniffs against (Chromium decides from the bytes). */
function probeMime(uri: string): string {
  const lower = uri.toLowerCase();
  if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) return 'audio/mp4';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  return 'audio/mp4';
}

export const TakeDecoderProbeCard: React.FC<TakeDecoderProbeCardProps> = ({
  audioUri,
  videoUri,
  readTimings,
}) => {
  const { styles } = useThemedStyles(baseStyles);
  /**
   * ── vc64 (D34) ── THE FILE THIS PROBE READS IS DECIDED HERE, ONCE ────────────
   *
   * AUDIO FIRST: the take's own .m4a is a few MB for 3 minutes and decodes in one
   * read. The video is the fallback for a take whose audio copy could not be made,
   * and `sourceLine` says on the card which of the two was read — the sentence that
   * was missing when the card claimed "this take's own audio" while the code read
   * the film.
   */
  const source = pickTakeProbeSource({ audioUri, videoUri });
  const sourceLine = takeProbeSourceLine(source);
  const uri = source?.uri ?? null;
  /** R23: the one collapsed "Error details" reveal. Closed on every visit. */
  const [open, setOpen] = useState(false);
  const [armed, setArmed] = useState(false);
  const [running, setRunning] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  /** vc62 (D29): how much of the file this attempt actually read. */
  const [readBound, setReadBound] = useState<string | null>(null);
  const webRef = useRef<WebView<{}> | null>(null);
  const readyRef = useRef(false);
  const queuedRef = useRef<string | null>(null);
  const pendingRef = useRef<string | null>(null);
  const startedAtRef = useRef(0);
  const fileBytesRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const counterRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
    };
  }, []);

  const postToPage = useCallback((payload: string) => {
    if (!readyRef.current) {
      queuedRef.current = payload;
      return;
    }
    webRef.current?.postMessage(payload);
  }, []);

  const handleReply = useCallback((raw: string) => {
    const reply = parseTunerDecoderReply(raw);
    if (reply.kind === 'ready') {
      readyRef.current = true;
      const queued = queuedRef.current;
      queuedRef.current = null;
      if (queued) webRef.current?.postMessage(queued);
      return;
    }
    if (reply.kind === 'decoded') {
      if (pendingRef.current !== reply.id) return;
      pendingRef.current = null;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
      const decodeMs = Date.now() - startedAtRef.current;
      const pcm16Bytes = base64Bytes(reply.pcm16Base64);
      const samples = Math.floor(pcm16Bytes / 2);
      const decodedSec =
        reply.sampleRate > 0 && samples > 0 ? samples / reply.sampleRate : null;
      if (!mountedRef.current) return;
      setLine(
        probeLine({
          fileBytes: fileBytesRef.current,
          decodedSec,
          sampleRate: reply.sampleRate,
          channels: reply.channels,
          pcm16Bytes,
          decodeMs,
          peakHeapBytes: hermesHeapBytes(),
          // We are printing this, so the decode returned and the screen is live.
          survived: true,
        }),
      );
      setDetail(null);
      setRunning(false);
      return;
    }
    if (reply.kind === 'error') {
      if (pendingRef.current !== reply.id) return;
      pendingRef.current = null;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
      if (!mountedRef.current) return;
      setLine(PROBE_FAILED_LINE);
      setDetail(reply.message);
      setRunning(false);
    }
  }, []);

  const run = useCallback(async () => {
    if (!uri || running) return;
    setArmed(true);
    setRunning(true);
    setLine(null);
    setDetail(null);
    setReadBound(null);
    try {
      let bytes: number | null = null;
      try {
        const info = await FileSystem.getInfoAsync(uri);
        if (info?.exists && typeof info.size === 'number') bytes = info.size;
      } catch {
        bytes = null;
      }
      fileBytesRef.current = bytes;
      /**
       * ── vc62 (D29) ── A CAPPED READ, NEVER THE WHOLE FILE IN ONE CALL ────────
       *
       * This used to read the entire take as one base64 string. A 3-minute camera
       * file is ~1 GB, so base64 alone is ~1.34 GB against a 256 MB JS heap: the
       * probe crashed on the very read it was written to measure, on vc61 again.
       * `position`/`length` are the file system's own window, so the read is bounded
       * before a byte reaches the heap, and the line below says how much was read.
       */
      const base64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
        position: 0,
        length: PROBE_MAX_READ_BYTES,
      });
      if (!mountedRef.current) return;
      const readBytes = base64Bytes(base64);
      setReadBound(probeReadBoundLine({ fileBytes: bytes, readBytes }));
      counterRef.current += 1;
      const id = `probe-${counterRef.current}`;
      pendingRef.current = id;
      startedAtRef.current = Date.now();
      postToPage(buildTunerDecodeMessage(id, base64, probeMime(uri)));
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (pendingRef.current !== id) return;
        pendingRef.current = null;
        if (!mountedRef.current) return;
        setLine(PROBE_FAILED_LINE);
        setDetail('the reader did not answer before the probe stopped waiting');
        setRunning(false);
      }, PROBE_TIMEOUT_MS);
    } catch (err) {
      if (!mountedRef.current) return;
      setLine(PROBE_FAILED_LINE);
      setDetail(err instanceof Error && err.message ? err.message : 'the file could not be read');
      setRunning(false);
    }
  }, [postToPage, running, uri]);

  return (
    <View style={styles.shell}>
      {/* ── R23 (owner, v65 screenshot / vc66 C7) ── ONE COLLAPSED "ERROR
          DETAILS" REVEAL AT THE BOTTOM — the same control, wording and shape as
          DisconnectedNotice, the app's one error surface. Before the tap this page
          shows no timings label, no stage line, no server line and no probe control;
          only this link. The decoder page below stays outside the reveal so closing
          the panel mid-decode cannot kill a 3-minute measurement. */}
      <TouchableOpacity
        style={styles.reveal}
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={
          open ? DISCONNECTED_DETAILS_OPEN_LABEL : DISCONNECTED_DETAILS_LABEL
        }
        testID="take-decoder-probe-details"
      >
        <Text style={styles.revealText}>
          {open ? DISCONNECTED_DETAILS_OPEN_LABEL : DISCONNECTED_DETAILS_LABEL}
        </Text>
      </TouchableOpacity>
      {open ? (
        <View style={styles.card}>
          {/* ── vc61 (spec §2) ── THE READ'S OWN STAGE TIMINGS, NEWEST FIRST. Real elapsed
              milliseconds measured on this phone; `?` for a stage that was not measured, and the
              staff draw is never invented (see services/takeReadTimings.ts). */}
          <Text style={styles.label}>{READ_TIMINGS_LABEL}</Text>
          {(readTimings ?? []).length === 0 ? (
            <Text style={styles.hint}>{readTimingsLine(null)}</Text>
          ) : (
            (readTimings ?? []).map((timing, index) => (
              <View key={`${timing.at}-${index}`}>
                {/* ── vc62 (D30) ── WHICH TAKE THIS READ TIMED, above its own line. */}
                {takeReadLabelLine(timing.label ?? null) ? (
                  <Text style={styles.detail}>{takeReadLabelLine(timing.label ?? null)}</Text>
                ) : null}
                <Text style={styles.line} selectable>
                  {readTimingsLine(timing)}
                </Text>
                {/* ── vc62 (D26/D32) ── THE SERVER'S SPANS AND THE ROUND TRIP ITSELF. */}
                {readTimingsServerLine(timing) ? (
                  <Text style={styles.hint} selectable>
                    {readTimingsServerLine(timing)}
                  </Text>
                ) : null}
                {readTimingsAudioLine(timing) ? (
                  <Text style={styles.detail}>{readTimingsAudioLine(timing)}</Text>
                ) : null}
              </View>
            ))
          )}
          <Text style={styles.risk}>{READ_DRAW_NOT_MEASURED_NOTE}</Text>
          <Text style={styles.label}>{PROBE_LABEL}</Text>
          <Text style={styles.hint}>{PROBE_HINT}</Text>
          {/* ── vc64 (D34) ── WHICH FILE THIS PRESS READS, before it is pressed: the
              take's audio, or — only when there is no audio copy — the camera video. */}
          <Text style={styles.source}>{sourceLine}</Text>
          <Pressable
            style={[styles.button, running && styles.buttonBusy]}
            onPress={() => void run()}
            accessibilityRole="button"
            accessibilityLabel={PROBE_CTA}
            disabled={running || !uri}
          >
            <Text style={styles.buttonText}>{PROBE_CTA}</Text>
          </Pressable>
          <Text style={styles.risk}>{PROBE_RISK_LINE}</Text>
          {running ? <Text style={styles.running}>{PROBE_RUNNING_LINE}</Text> : null}
          {/* vc62 (D29): how much of the file this attempt read — a capped read is not
              the same measurement as a whole-file one, so it is said out loud. */}
          {readBound ? (
            <Text style={styles.detail} selectable>
              {readBound}
            </Text>
          ) : null}
          {line ? (
            <Text style={styles.line} selectable>
              {line}
            </Text>
          ) : null}
          {detail ? <Text style={styles.detail}>{detail}</Text> : null}
        </View>
      ) : null}
      {armed ? (
        /* The decoder page, mounted only after the press and parked off-screen. */
        <View style={styles.host} pointerEvents="none">
          <WebView
            ref={webRef}
            source={{ html: TUNER_DECODER_HTML }}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            setSupportMultipleWindows={false}
            onMessage={(event) => handleReply(event.nativeEvent.data)}
            style={styles.web}
          />
        </View>
      ) : null}
    </View>
  );
};

const baseStyles = StyleSheet.create({
  /** R23: the shell holds the one reveal and, when it is open, the technical card. */
  shell: { marginTop: 14 },
  /**
   * R23: the collapsed control — DisconnectedNotice's reveal, unchanged in shape:
   * a quiet underlined 13 pt link in the design system's #6F7A92 (4.31:1), a 44 pt
   * tap target, and no other pixel on the page before the tap.
   */
  reveal: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  revealText: {
    color: '#6F7A92',
    fontSize: 13,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  card: {
    backgroundColor: '#12122b',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#0f3460',
    padding: 14,
    marginTop: 8,
  },
  label: { color: '#a0a0b8', fontSize: 12, fontWeight: '800', letterSpacing: 0.4 },
  hint: { color: '#7d7d99', fontSize: 11, lineHeight: 16, marginTop: 6 },
  /** vc64 (D34): which file the probe reads — said before the press, not after. */
  source: { color: '#4ecdc4', fontSize: 11, lineHeight: 16, marginTop: 6 },
  risk: { color: '#7d7d99', fontSize: 11, lineHeight: 16, marginTop: 6 },
  button: {
    marginTop: 10,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#4ecdc4',
    backgroundColor: '#16213e',
  },
  buttonBusy: { opacity: 0.6 },
  buttonText: { color: '#4ecdc4', fontSize: 13, fontWeight: '800' },
  running: { color: '#a0a0b8', fontSize: 12, marginTop: 10 },
  line: {
    color: '#eaeaff',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 10,
    fontFamily: 'monospace',
  },
  detail: { color: '#e94560', fontSize: 11, lineHeight: 16, marginTop: 6 },
  host: {
    position: 'absolute',
    left: -1000,
    top: -1000,
    width: 2,
    height: 2,
    opacity: 0,
  },
  web: { width: 2, height: 2, backgroundColor: 'transparent' },
});
