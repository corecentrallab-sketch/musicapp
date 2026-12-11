/**
 * AbcScoreView — renders ABC notation to an interactive SVG score inside a
 * WebView using ABCjs.
 *
 * v43 slice 2 (A4, owner 10-22) — ABCJS IS BUNDLED, NOT FETCHED. The document
 * used to load the renderer from a public CDN with a remote script tag.
 * With no network — or a blocked CDN — the document had no renderer at all, so
 * the score drew NOTHING and the app looked broken on exactly the surfaces that
 * promise offline. The renderer now ships inside the app
 * (`src/assets/abcjsBasic.ts`, generated from the official dist file by
 * `scripts/gen-abcjs-asset.js`, provenance + sha256 in that file's header) and
 * `generateAbcHtml` inlines it, so the viewer's document contains no remote URL
 * of any kind and renders the same on a plane as in a studio.
 *
 * This is the "renderer" for the notation editor: it draws the (possibly
 * transposed) ABC string so the user sees the result of every transpose
 * change. Re-rendering on a new ABC string is achieved by keying the HTML —
 * React reloads the WebView when `abc` changes.
 *
 * v33 slice C added the INK/PAPER seam so the SAME renderer can draw the melody
 * capture page's staff: the raw trace dimmed and the auto-cleaned line crisp
 * (see src/components/TakeStaffCard.tsx). `generateAbcHtml` is that seam — the
 * ink goes into the ABCjs options (`foregroundColor`) AND the document's own
 * CSS, so the notes, the staff lines and the title all take the colour.
 */

import { useThemedStyles } from '../services/themeStore';
import React, { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { screenChrome } from '../services/landscapeLayout';
import {
  abcHeightFromMessage,
  abcReaderContainerHeight,
  abcReaderPlateHeight,
  abcScoreContainerHeight,
  scoreReaderBand,
} from '../services/scoreHeight';
import {
  ABC_DEFAULT_BACKGROUND,
  ABC_DEFAULT_INK,
  CARD_DOCUMENT_INSET_PX,
  cardDocumentChoice,
  generateAbcHtml,
  generateAbcReaderHtml,
  generateAbcWrappedHtml,
  READER_MIN_SCALE,
  READER_SCALE,
  WRAP_DEFAULT_SCALE,
} from '../services/abcHtml';
import { readerViewportKey, readerZoomProps } from '../services/scoreReaderViewport';
import { scoreWindowDocument, scoreWindowWrapScale } from '../services/scoreWindow';
import { useFullScreenScoreWindow } from './scoreWindowContext';
// ── R15: THE ONE ERROR SURFACE ────────────────────────────────────────────────
// A score the renderer cannot draw used to be a silent blank box: the WebView had
// no failure callback at all, so a broken render looked like an empty page with no
// way out. It now renders the app's shared notice (honest line, real retry, the
// technical line behind "Error details") — and NOT the offline copy, because the
// internet is not what failed.
import { DisconnectedNotice } from './DisconnectedNotice';
import { SCORE_DRAW_ERROR, webViewFailureDetail } from '../services/errorSurfaces';

/** The ink a score is drawn in when the caller names none (near-black on paper). */
export { ABC_DEFAULT_INK, ABC_DEFAULT_BACKGROUND } from '../services/abcHtml';
/**
 * THE FLOOR THIS VIEWER CAN NEVER COLLAPSE BELOW (v36 fix 3).
 *
 * WHY IT EXISTS. The container below is `flex: 1` and its WebView is `flex: 1`.
 * That is fine inside a box with a real height (the capture page's staff card: 132,
 * the take editor: 150), but inside an AUTO-HEIGHT parent a `flex: 1` child lays
 * out at ZERO — the notation editor's score card had no height, so it opened with a
 * title, a composer line and NO SCORE. The owner hit exactly that on the saved
 * transposed copy. A floor makes the collapse structurally impossible for every
 * present and future call site.
 */
export const ABC_MIN_HEIGHT = 120;

interface AbcScoreViewProps {
  /** The ABC string (header + body) to render. */
  abc: string;
  /**
   * The ink colour: staff lines, noteheads and the title (v33 slice C). The
   * notation editor leaves this unset (near-black on white paper); the capture
   * page's staff passes the dimmed grey for the raw trace and the app's teal for
   * the auto-cleaned line.
   */
  ink?: string;
  /** The paper colour behind the staff (the surface the score sits on). */
  background?: string;
  /**
   * Whether the score itself may receive touches. DEFAULT TRUE, so every existing
   * call site is unchanged.
   *
   * A score is decoration: it is drawn to be READ, and every page that hosts one
   * scrolls (the take editor, the notation editor). A WebView is a native view
   * outside RN's responder system, so when it is allowed to take a gesture the
   * page it sits in stops scrolling from that surface — which is the owner's
   * "page does not scroll down" (v34 tried `pointerEvents="none"` on the wrapper
   * and it was not enough). Pass `interactive={false}` and the viewer CLOSES THE
   * SURFACE OFF: the WebView cannot scroll and cannot receive touch, and a
   * transparent touch shield sits on top of it that hands every gesture straight
   * back to the page's scroller.
   */
  interactive?: boolean;
  /**
   * THE HEIGHT THE DOCUMENT REPORTED (v37 item 2, backlog 9e71e467 — the
   * transposed copy re-opened showing only ~4 bars).
   *
   * WHY. A non-interactive viewer cannot scroll itself, so it can only show as
   * much of the score as its box is tall. Give it a box with a `minHeight` and
   * nothing else and a longer score is simply CLIPPED — the owner's "~4 bars".
   * The viewer's document therefore measures itself and posts its height back
   * (see services/scoreHeight.ts), and this call site gets told, so it can grow
   * the box it owns. The viewer ALWAYS applies the measured height to itself
   * when it is non-interactive (an interactive viewer keeps its caller's box);
   * the callback is for callers that own a box AROUND it.
   */
  onDocumentHeight?: (height: number) => void;
  /**
   * WHETHER THIS VIEWER MUST SHOW A WHOLE WORK, EVERY BAR (v39 Part 2, owner
   * direction 10-11, backlog 5e3dffd3). DEFAULT FALSE — every existing call site
   * is unchanged.
   *
   * WHY IT EXISTS. `interactive={false}` closes the WebView's touch surface so a
   * finger on the staff scrolls THE PAGE, which is right for a score that is
   * decoration in a page that scrolls. It stops being right for a piece longer
   * than the app's height ceiling: a non-interactive viewer cannot scroll itself
   * and its box may not grow past `ABC_SCORE_MAX_HEIGHT`, so the tail of a real
   * work is unreachable. With `wholeWork` the viewer picks its band from the
   * height its document reports (services/scoreHeight.ts):
   *
   *   • the document fits the reader ceiling → the container is given the FULL
   *     document height and stays non-interactive, so the reader's page scrolls;
   *   • the document is taller → the container is given a screen-height box and
   *     the WebView scrolls ITSELF (`scrollEnabled`), so the whole piece is
   *     reachable at any length. Nothing is clipped in either band.
   */
  wholeWork?: boolean;
  /**
   * THE SCREEN AREA THE READER CAN ACTUALLY SHOW (UX round 1 step 3, owner 10-18
   * item 1). Optional; every other call site keeps using the window height.
   *
   * WHY IT EXISTS. In the whole-work `self-scroll` band the viewer's box IS the
   * window the document scrolls inside, so it must be the area that is really
   * visible — and a full-screen reader is not a full screen: its sticky header and
   * its sticky footer sit above and below the score. Sized on `useWindowDimensions`
   * alone the box is taller than the area the user can see, the reader's own page
   * ends up with a scroll it cannot be given (the WebView owns the gesture over the
   * staff), and the last bars live below the fold — reachable only by dragging the
   * 12px margins. The reader measures its score area (`onLayout`) and hands it in
   * here, so the WebView's window IS the visible window: every bar is reachable by
   * scrolling the score itself, and the sticky footer never has to move.
   *
   * FOR A READER IT IS THE FIRST FRAME'S BOX ONLY (queue item 3): once the
   * document reports its height the plate IS the document and the reader's own
   * page scroller carries the finger (`abcReaderPlateHeight`).
   */
  viewportHeight?: number;
  /**
   * THE FULL-SCREEN READER'S SCALE (D27, owner 11-17: *"I am unable to read the
   * score as the print is so compressed… This really needs a fix."*).
   *
   * UNSET = THE CARD, and every existing call site is unchanged: the document
   * keeps `responsive: 'resize'` and `max-width: 100%`, so the score still FITS
   * its card. SET (the reader's call sites pass `READER_SCALE`) = THE READER
   * DOCUMENT: `responsive` off (abcjs throws `scale` away when it is on), the tune
   * laid out at `paperWidth / scale` with a legibility floor per bar, `scale` for
   * genuinely bigger notes, and the finished drawing fitted to the plate's own
   * width (vc69 C) — so the music wraps down the plate instead of running off it.
   *
   * THE BOX. A reader plate is given the height the DOCUMENT reported
   * (`abcReaderPlateHeight`, services/scoreHeight.ts), so the whole score is laid
   * out inline and the page hosting it scrolls to the last system — see
   * `appliedHeight` below. `viewportHeight` is the box the first frame gets before
   * the document has measured itself. It is NOT a fixed one-viewport plate: that
   * was the "two bars and 16 dp of scroll" defect (queue item 3).
   */
  readerScale?: number;
  /**
   * ── D40 ── FIT TO WIDTH, THEN WRAP DOWN THE PAGE (owner 11-21).
   *
   * WHAT THE OWNER SAW. A 32-bar take drawn as ONE unbroken system: a strip of
   * marks about four pixels tall across the full width, the rest of the screen
   * empty. The card and the full-screen reader both did it.
   *
   * WHY. The card document (`generateAbcHtml`) lays the tune out at abcjs's
   * default 740 layout px and lets `max-width: 100%` scale that drawing down into
   * the card — so a long take is SHRUNK, never wrapped. abcjs only breaks a tune
   * into systems when it is given BOTH `staffwidth` and `wrap`, and the card gave
   * it neither.
   *
   * WHAT THIS ASKS FOR. The wrapped document
   * (`abcHtml.generateAbcWrappedHtml`): the score is laid out at the width it
   * actually has, so nothing is ever scaled down, and the music continues onto
   * the next system — a few bars per line, stacked down the page — instead of
   * being crammed onto one. A bar keeps `WRAP_MIN_BAR_WIDTH_PX` of room, so more
   * bars per line never means smaller marks (the D27 legibility floor).
   *
   * SET IT FOR ANY SCORE THAT IS THE USER'S OWN TAKE — the surface knows a take
   * is long, so it asks by name. Unset, a CARD decides for itself: a short score
   * keeps the card document byte for byte, and a score too long to draw at natural
   * size in this card wraps (see `autoWrap` below and
   * `abcHtml.cardDocumentChoice`). The reader documents are unchanged either way.
   */
  wrapSystems?: boolean;
}

/**
 * Build the HTML document that renders the given ABC to SVG, scaled to fit the
 * container width — THE CARD DOCUMENT.
 *
 * v43 slice 2 (A4): the ABCjs renderer is INLINED from the app's own bundle —
 * `rendererScript` defaults to `ABCJS_BASIC_MIN_JS` (src/assets/abcjsBasic.ts,
 * abcjs 6.2.3, MIT). The document therefore carries no remote URL at all, which
 * is what makes an offline render possible; `scripts/v43Slice2.test.ts` fails if
 * a CDN host ever comes back into this function or anywhere in `src/`.
 *
 * D27: the builder itself now lives in `src/services/abcHtml.ts` (pure, so the
 * pixel harness can render the REAL document in a headless browser and measure
 * it), which also owns the READER document the full-screen window draws. This
 * re-export keeps every existing import and guard exactly where it was.
 */
export { generateAbcHtml } from '../services/abcHtml';

/**
 * The WebView's rendering key for a score (v33 §F5b, owner 10-04).
 *
 * WHY IT EXISTS. The view used to key on `abc.length` and the FIRST character of
 * the ABC string. A transposed copy of a score has very nearly the same length
 * and the same first character as the original, so re-opening the saved copy
 * reused the WebView that was already showing the ORIGINAL — the transposed score
 * never appeared. The owner hit exactly that. Keying on the WHOLE content (a
 * fingerprint over every character, plus the ink and the paper, which both change
 * the document) means any difference at all repaints.
 *
 * PURE and exported so the gate can assert the property directly: two different
 * ABCs may never share a key, and the same ABC with the same ink/paper must.
 */
export function abcRenderKey(
  abc: string,
  ink: string = ABC_DEFAULT_INK,
  background: string = ABC_DEFAULT_BACKGROUND,
): string {
  const text = typeof abc === 'string' ? abc : '';
  let hash = 2166136261;
  for (const character of text) {
    hash ^= character.charCodeAt(0);
    hash = (hash * 16777619) >>> 0;
  }
  return `abc-${text.length}-${hash.toString(36)}-${ink}-${background}`;
}

export const AbcScoreView: React.FC<AbcScoreViewProps> = ({
  abc,
  ink = ABC_DEFAULT_INK,
  background = ABC_DEFAULT_BACKGROUND,
  interactive = true,
  onDocumentHeight,
  wholeWork = false,
  viewportHeight,
  readerScale,
  wrapSystems = false,
}) => {
  const { styles, theme } = useThemedStyles(baseStyles);
  /** Inside the full-screen score window? See the document rule below (vc66 F1/F3). */
  const inScoreWindow = useFullScreenScoreWindow();
  /** The reader's viewport (the box a whole-work document that does not fit is
   *  given; it then scrolls itself inside it). The caller's own measured area wins
   *  when it has one (see `viewportHeight`); otherwise the window is the best
   *  available answer. */
  const window = useWindowDimensions();
  const measuredViewport = Math.round(Number(viewportHeight));
  /**
   * ── R24: INSIDE THE WINDOW, THE VIEWPORT IS THE WINDOW'S SCORE BOX ─────────
   * The fallback used to be the raw window height, which in landscape is the
   * whole screen — header and safe areas included — so the self-scrolling box was
   * taller than the area the user can see and the last system sat under the fold.
   * `screenChrome` answers with the box the window really gives the score
   * (services/landscapeLayout.ts), the same rule the window's own header uses.
   * A caller's own measured area still wins, as it always did.
   */
  const chrome = screenChrome({ width: window.width, height: window.height });
  const viewport =
    Number.isFinite(measuredViewport) && measuredViewport > 0
      ? measuredViewport
      : inScoreWindow
        ? chrome.scoreHeight
        : window.height;
  /**
   * WHICH DOCUMENT THIS VIEWER DRAWS (D27). Unset `readerScale` = the card, byte
   * for byte what it always was. Set = the reader: `scale` on, `responsive` off,
   * no width cap.
   */
  const reader = typeof readerScale === 'number' && Number.isFinite(readerScale) && readerScale > 0;
  /**
   * A reader is never drawn smaller than `READER_MIN_SCALE` (D27 spec §2/§5): the
   * whole point of the mode is notes the owner can read, so a stray prop can
   * shrink the drawing but never back below the floor that failed vc61.
   */
  const readerScaleValue = reader ? Math.max(READER_MIN_SCALE, readerScale) : READER_SCALE;
  /**
   * ── D37 ── A ROTATION IS A NEW DOCUMENT, AND A READER CAN BE PINCHED.
   *
   * `viewportKey` carries the window's own size into the WebView's key, so
   * turning the phone rebuilds the reader's document at the size it is now in
   * instead of leaving it laid out for the width it was built at (the landscape
   * half of the owner's 11-17 report). Empty for the card — a card reflows
   * itself (`responsive: 'resize'`) and must keep the document it has.
   *
   * `zoomProps` is the Android WebView's built-in zoom, without its +/− widget:
   * the document has always allowed `user-scalable=yes`, but a WebView ignores a
   * pinch unless built-in zoom is on. Empty for the card, so no card starts
   * zooming under a page that scrolls.
   */
  const viewportKey = reader ? readerViewportKey(window.width, window.height) : '';
  const zoomProps = readerZoomProps(reader);
  /**
   * ── D40 ── WHICH DOCUMENT DRAWS THIS SCORE (see the `wrapSystems` prop).
   *
   * `wrapped` picks the third document — fit to width, then wrap down the page —
   * AHEAD of the reader document: a long take is the one case where "a fixed
   * staffwidth, pan sideways" is the wrong trade, because the music should use the
   * height it has instead of running off the side. A wrapped CARD is drawn at
   * natural size and never shrunk (`WRAP_DEFAULT_SCALE`); a wrapped READER keeps
   * the D27 floor, since `readerScaleValue` is already clamped to `READER_MIN_SCALE`.
   *
   * ── AND A LIBRARY CARD WRAPS WHEN THE SCORE NO LONGER FITS IT (owner 11-21) ──
   * The take surfaces ask for the wrap by name. The card that draws a SAVED
   * library score cannot: whether it fits depends on the score, so the card asks
   * `cardDocumentChoice` — the score's own bar count against the width this card
   * really has (`window.width` minus the host's padding and the document's).
   *
   * A short score (the bundled four-bar excerpts, most cards) gets the card
   * document byte for byte, exactly as D27 pinned it. A score whose bars would be
   * squeezed below `CARD_MIN_BAR_WIDTH_PX` — i.e. below the size the wrapped
   * document draws them at, the owner's unreadable strip — wraps instead. The
   * READER documents are untouched: they are pinned by D27 and pan by design.
   */
  const autoWrap = useMemo(
    () =>
      !reader &&
      cardDocumentChoice(abc, window.width - CARD_DOCUMENT_INSET_PX).document === 'wrapped',
    [abc, reader, window.width],
  );
  /**
   * ── v66 F1/F2/F3 ── AND THE FULL-SCREEN WINDOW LAID THE SCORE OUT FOR ITSELF.
   *
   * The window (`components/FullScreenScore`) hands this viewer the element its
   * surface already drew, so its props are the CARD's: a reader `readerScale`,
   * which selects the fixed-width reader document. That drawing is measured once
   * from constants and never re-measured for the box it lands in, so in a window it
   * was wider than the phone (a cut-off page that pans, F3) and far shorter than
   * the screen (the page did not fill it, F1), and a rotation re-keyed the WebView
   * onto the same fixed drawing (F2). `scoreWindowDocument` is the rule: inside the
   * window the score is always laid out for the window, and outside it the
   * surface's own choice stands untouched (D27, D40b).
   */
  const wrapped =
    scoreWindowDocument({ inWindow: inScoreWindow, wrapSystems, autoWrap }) === 'wrapped';
  const wrapScale = reader ? scoreWindowWrapScale(readerScaleValue) : WRAP_DEFAULT_SCALE;
  // Use the abc text (and the ink, which changes the document) as a rendering
  // key so a fresh WebView reloads whenever the score or its colour changes.
  const html = useMemo(
    () =>
      wrapped
        ? generateAbcWrappedHtml(abc, ink, background, undefined, wrapScale)
        : reader
          ? generateAbcReaderHtml(abc, ink, background, undefined, readerScaleValue)
          : generateAbcHtml(abc, ink, background),
    [abc, ink, background, reader, readerScaleValue, wrapped, wrapScale],
  );
  const key = useMemo(
    () =>
      `${abcRenderKey(abc, ink, background)}${reader ? `-r${readerScaleValue}` : ''}${wrapped ? `-w${wrapScale}` : ''}${reader ? viewportKey : ''}`,
    [abc, ink, background, reader, readerScaleValue, wrapped, wrapScale, viewportKey],
  );
  /**
   * THE DOCUMENT'S OWN HEIGHT (v37 item 2). It is keyed on `abcRenderKey` on
   * purpose: a new ABC (or a new ink/paper) is a NEW document, so the height the
   * previous document reported says nothing about this one — a stale height must
   * never be applied to a fresh render, or the score shows the wrong box until
   * the next message arrives.
   */
  const [measured, setMeasured] = useState<{ key: string; height: number } | null>(null);
  /**
   * ── R15: A DRAWING THAT FAILED IS NOT A BLANK PAGE ──────────────────────────
   * `drawFailed` turns the box into the app's one error surface; `drawDetail` is
   * the WebView's own description for the "Error details" reveal; `drawAttempt`
   * is the retry — bumping it re-keys the WebView, which remounts the document
   * and draws the score again for real (a button that only cleared a flag would
   * be a dead button).
   */
  const [drawFailed, setDrawFailed] = useState(false);
  const [drawDetail, setDrawDetail] = useState<string | null>(null);
  const [drawAttempt, setDrawAttempt] = useState(0);
  const failDraw = React.useCallback((event: { description?: unknown; code?: unknown; url?: unknown; statusCode?: unknown }) => {
    setDrawFailed(true);
    setDrawDetail(webViewFailureDetail(event));
  }, []);
  const retryDraw = React.useCallback(() => {
    setDrawFailed(false);
    setDrawDetail(null);
    setDrawAttempt((attempt) => attempt + 1);
  }, []);
  /**
   * THE READER'S BAND (v39 Part 2). A whole-work viewer decides from the SAME
   * measurement which of its two bands it is in: inline `page` (the reader sizes
   * itself to the whole document) or `self-scroll` (the document is taller than
   * the reader ceiling, so the WebView is given a screen-height box and scrolls
   * itself — every bar reachable, nothing clipped). A non-whole-work viewer never
   * takes this path at all, so every existing call site keeps today's behaviour.
   */
  /**
   * R15: a NEW drawing clears the old failure. Keyed on the render key, so the
   * notice can never survive onto a score that draws fine.
   */
  React.useEffect(() => {
    setDrawFailed(false);
    setDrawDetail(null);
  }, [key]);

  const readerBand = reader
    ? // D27 pinned this as 'self-scroll' so the WebView could take the pan. vc69 C
      // removed the sideways pan entirely (the reader document is laid out at
      // `paperWidth / scale` and fitted to exactly that width), so the band no
      // longer decides anything for a reader: the PLATE is the document and the
      // page scroller owns the finger (see `appliedHeight` / `viewerInteractive`).
      null
    : wholeWork
      ? scoreReaderBand(measured && measured.key === key ? measured.height : null)
      : null;
  const appliedHeight = reader
    ? // THE PLATE IS THE DOCUMENT, NOT THE VIEWPORT (queue item 3 — owner device
      // pass step 3). It used to be `Math.max(ABC_MIN_HEIGHT, viewport)`: one
      // system tall, whatever the score was, so the piece below the first system
      // was drawn and unreachable and the reader's own scroller had only its 16 dp
      // bottom padding to travel over. `abcReaderPlateHeight` hands back the height
      // the DOCUMENT reported (scoreHeight.ts), so the plate grows to the whole
      // score and the reader's scroller reaches the last system; before the first
      // report it is the visible area, so the first frame already shows a staff.
      abcReaderPlateHeight({
        measuredHeight: measured && measured.key === key ? measured.height : null,
        viewportHeight: viewport,
      })
    : measured && measured.key === key
      ? wholeWork
        ? // THE READER'S BOX: the full document inline, or a screen-sized window
          // the document scrolls inside (scoreHeight.ts, abcReaderContainerHeight).
          abcReaderContainerHeight({
            measuredHeight: measured.height,
            viewportHeight: viewport,
          })
        : abcScoreContainerHeight({ interactive, measuredHeight: measured.height })
      : wholeWork
        ? // Not measured yet: a visible staff now, the real band on the next report.
          abcReaderContainerHeight({
            measuredHeight: null,
            viewportHeight: viewport,
          })
        : null;
  /**
   * WHO RECEIVES THE GESTURE. A whole-work viewer hands scrolling to the WebView
   * only in the `self-scroll` band — where the document does not fit its box and
   * the WebView is the ONLY thing that can reach the tail. In the `page` band the
   * document is fully laid out and the reader's own page scrolls it, so the touch
   * shield stays in charge exactly as it is everywhere else.
   *
   * A READER IS ALWAYS THE PAGE'S SCROLL (queue item 3). The plate is the whole
   * document (`abcReaderPlateHeight`), so the WebView has nothing of its own to
   * scroll — and a native WebView inside a React Native ScrollView takes the drag
   * and keeps it: the owner's "two bars, scrolling moves 16 dp and stops" was the
   * reader's scroller being given the plate plus its 16 dp of bottom padding
   * while the finger never reached it. With the shield in charge every vertical
   * drag scrolls the page, i.e. the plate, i.e. the last system. The sideways pan
   * this used to keep alive is gone since vc69 C fitted the drawing to the plate's
   * own width, so nothing is lost by closing the surface.
   */
  const viewerInteractive = reader ? false : wholeWork ? readerBand === 'self-scroll' : interactive;

  /**
   * The document posts `{ type: 'abc-score-height', height }` (see
   * services/scoreHeight.ts). Junk, foreign messages and an interactive viewer
   * are all ignored; the state keeps its identity when nothing changed, so a
   * repeated report cannot spin a re-render.
   */
  const handleMessage = (event: { nativeEvent: { data: string } }) => {
    const reported = abcHeightFromMessage(event.nativeEvent.data);
    if (reported === null) return;
    if (onDocumentHeight) onDocumentHeight(reported);
    setMeasured((previous) =>
      previous && previous.key === key && previous.height === reported
        ? previous
        : { key, height: reported }
    );
  };

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: background },
        // A FLEX: 1 CHILD IN AN AUTO-HEIGHT PARENT LAYS OUT AT ZERO (v36 fix 3).
        // Applying a measured height therefore also has to take the container OFF
        // the flex axis (`flex: 0` = grow 0 / shrink 0 / basis auto), or the
        // flexBasis of 0 would win over the height and nothing would grow.
        !drawFailed && appliedHeight !== null && { flex: 0, height: appliedHeight },
      ]}
    >
      {drawFailed ? (
        /* R15: the app's ONE error surface. A drawing that failed says so, offers
           a retry that really redraws, and keeps the technical line behind the
           reveal — never a silent blank box. */
        <View style={styles.failureBox}>
          <DisconnectedNotice
            title={SCORE_DRAW_ERROR.title}
            body={SCORE_DRAW_ERROR.body}
            detail={drawDetail}
            onRetry={retryDraw}
          />
        </View>
      ) : (
        <WebView
          key={`${key}-a${drawAttempt}`}
          source={{ html }}
          style={[styles.webview, { backgroundColor: background }]}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          mixedContentMode="always"
          scrollEnabled={viewerInteractive}
          // D37: a READER is pinch-zoomable (and keeps the WebView's own +/−
          // widget hidden); the card spreads nothing and is unchanged.
          {...zoomProps}
          androidLayerType={Platform.OS === 'android' ? 'hardware' : undefined}
          pointerEvents={viewerInteractive ? 'auto' : 'none'}
          onMessage={handleMessage}
          // R15: a render that never happens is a failure, not an empty page.
          onError={(event) => failDraw(event.nativeEvent)}
          onHttpError={(event) => failDraw(event.nativeEvent)}
        />
      )}
      {/* THE TOUCH SHIELD (v36 fix 1; only when the caller says the score is
          decoration). It is drawn AFTER the WebView, so it is the topmost sibling
          in this box and a finger on the staff hits THIS, never the native
          WebView — which is the part v34's wrapper `pointerEvents="none"` could not
          do (a WebView is a native view outside RN's responder system, so nothing
          in the JS tree can stop Android handing it the gesture).
          It is a `Pressable` on purpose: Pressability claims the touch-down AND
          reports `blockNativeResponder: false`, i.e. "do not disallow the native
          scroller" — the exact combination a button inside a ScrollView has, which
          is why a page still scrolls from over a button. The tap does nothing (the
          score is not a control); the finger's MOVEMENT scrolls the page. */}
      {!viewerInteractive && !drawFailed && (
        <Pressable
          style={styles.shield}
          onPress={() => undefined}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        />
      )}
    </View>
  );
};

const baseStyles = StyleSheet.create({
  /** R15: the notice's own box — the score's height rule does not apply to it. */
  failureBox: { paddingVertical: 8, justifyContent: 'center' },
  container: {
    flex: 1,
    minHeight: ABC_MIN_HEIGHT,
    backgroundColor: ABC_DEFAULT_BACKGROUND,
    borderRadius: 12,
    overflow: 'hidden',
  },
  webview: {
    flex: 1,
    backgroundColor: ABC_DEFAULT_BACKGROUND,
  },
  shield: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});
