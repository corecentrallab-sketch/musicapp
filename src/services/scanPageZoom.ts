/**
 * scanPageZoom — THE PURE MATH BEHIND READING A SCANNED PAGE FULL SCREEN (vc74).
 *
 * THE OWNER'S REPORT (verbatim): *"in My Library → scanned score → tap Full
 * screen, the page image is bounded by a large white header and footer top and
 * bottom, so the music is not full screen, and tapping the page does not enlarge
 * the image."*
 *
 * TWO DEFECTS, BOTH IN THE ARITHMETIC:
 *
 *   1. THE PAGE WAS CONTAIN-FITTED INSIDE A WHITE BOX. The modal body painted
 *      `colors.bg.surface` and let the image letterbox inside it, so a portrait
 *      photo on a tall phone showed a white band above and a white band below
 *      the music — "a large white header and footer". The fit is now WIDTH-FIRST:
 *      the page is as wide as the window at zoom 1, and anything the page does
 *      not cover is the window's own dark backdrop, never a white slab.
 *   2. NOTHING COULD ENLARGE IT. A tap toggles between the fit and
 *      `SCAN_PAGE_TAP_ZOOM`; a pinch multiplies the zoom the fingers spread and
 *      is clamped to `SCAN_PAGE_MAX_ZOOM`.
 *
 * PURE: no react, no react-native, no expo — so `scripts/vc74ScanFullScreenZoom.test.ts`
 * asserts every number here directly, and the screen only wires it.
 */

/** The furthest a scanned page may be enlarged (a page is read at 2–3x, 4x is the ceiling). */
export const SCAN_PAGE_MAX_ZOOM = 4;

/** What ONE TAP enlarges a fitted page to (owner: "tapping the page does not enlarge the image"). */
export const SCAN_PAGE_TAP_ZOOM = 2;

/** What the tap control says it will do — the same words the user reads and a screen reader hears. */
export const SCAN_PAGE_ZOOM_IN_LABEL = 'Enlarge page';
export const SCAN_PAGE_ZOOM_OUT_LABEL = 'Fit page to screen';

/** A finite positive number, or 0 (junk, negatives and NaN read as 0). */
function px(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** The zoom a page may actually be shown at: 1 (the fit) up to `SCAN_PAGE_MAX_ZOOM`. */
export function clampScanZoom(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(SCAN_PAGE_MAX_ZOOM, n));
}

/**
 * WHAT ONE TAP DOES. A fitted page (zoom 1) enlarges to `SCAN_PAGE_TAP_ZOOM`;
 * an already-enlarged page goes back to the fit — a toggle, so the user is never
 * stuck zoomed in with no way back but closing the window.
 */
export function tapScanZoom(current: unknown): number {
  return clampScanZoom(current) > 1 ? 1 : SCAN_PAGE_TAP_ZOOM;
}

/**
 * WHAT A PINCH DOES: the zoom the gesture started at, multiplied by how far the
 * two fingers spread (current distance / starting distance), clamped. A junk or
 * zero starting distance leaves the zoom exactly where it was.
 */
export function pinchScanZoom(
  startZoom: unknown,
  startDistance: unknown,
  currentDistance: unknown,
): number {
  const zoom = clampScanZoom(startZoom);
  const from = Number(startDistance);
  const to = Number(currentDistance);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from <= 0 || to <= 0) return zoom;
  return clampScanZoom(zoom * (to / from));
}

/** The distance between the first two fingers of a touch event, in dp (0 when there are fewer than two). */
export function touchDistance(
  touches: ReadonlyArray<{ pageX?: unknown; pageY?: unknown }> | null | undefined,
): number {
  if (!touches || touches.length < 2) return 0;
  const a = touches[0];
  const b = touches[1];
  const dx = Number(a?.pageX) - Number(b?.pageX);
  const dy = Number(a?.pageY) - Number(b?.pageY);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return 0;
  return Math.sqrt(dx * dx + dy * dy);
}

export interface ScanPageFrame {
  width: number;
  height: number;
}

/**
 * THE BOX THE PAGE IMAGE IS DRAWN IN, at this zoom.
 *
 * WIDTH-FIRST, ALWAYS: `width = containerWidth × zoom`, so at zoom 1 the page is
 * exactly as wide as the window — edge to edge, no side band, and no white
 * letterbox above or below because the height follows the page's OWN aspect
 * ratio (`imageHeight / imageWidth`). A page taller than the window scrolls; it
 * is never shrunk to fit inside it.
 *
 * When the natural size is unknown (not measured yet, or unreadable) the frame
 * falls back to the whole window × zoom — the page still fills the screen
 * instead of collapsing to nothing.
 */
export function scanPageFrame(input: {
  containerWidth?: unknown;
  containerHeight?: unknown;
  imageWidth?: unknown;
  imageHeight?: unknown;
  zoom?: unknown;
}): ScanPageFrame {
  const containerWidth = px(input?.containerWidth);
  const containerHeight = px(input?.containerHeight);
  const zoom = clampScanZoom(input?.zoom);
  const imageWidth = px(input?.imageWidth);
  const imageHeight = px(input?.imageHeight);
  if (containerWidth <= 0) return { width: 0, height: 0 };
  if (imageWidth <= 0 || imageHeight <= 0) {
    return {
      width: Math.round(containerWidth * zoom),
      height: Math.round((containerHeight > 0 ? containerHeight : containerWidth) * zoom),
    };
  }
  return {
    width: Math.round(containerWidth * zoom),
    height: Math.round(containerWidth * (imageHeight / imageWidth) * zoom),
  };
}

/**
 * ── THE PAN (vc75, owner device pass) ───────────────────────────────────────
 * THE OWNER'S REPORT: *"Double-tap scales a scanned score to 2× off-centre, and
 * dragging/panning cannot recentre the page."*
 *
 * TWO DEFECTS, BOTH IN THE ARITHMETIC AGAIN:
 *
 *   3. THE ENLARGED PAGE HAD NO POSITION. A tap set the zoom to 2 and the page
 *      simply grew from its own top-left corner — the music the user tapped
 *      shot off to one side ("off-centre") and nothing ever moved it back.
 *   4. NOTHING COULD PAN IT. The page was only ever scrolled by a ScrollView
 *      nested inside the horizontal pager; an enlarged page could not be dragged
 *      to a different part of itself in two dimensions.
 *
 * THE MODEL: the page is a box of `scanPageFrame(...)` size drawn inside the
 * viewport at `(pan.x, pan.y)` — the box's left/top edge, in viewport dp. A pan
 * of 0,0 is the box's top-left at the viewport's top-left; a NEGATIVE pan moves
 * the box left/up, which is how an enlarged page is read across.
 *
 * Every number below is pure, so `scripts/vc75ScanZoomPan.test.ts` asserts it
 * directly and the screen only wires it.
 */

/** Where the page box's left/top edge sits inside the viewport, in dp. */
export interface ScanPagePan {
  x: number;
  y: number;
}

/** A finite number, or 0 (junk reads as 0 — never NaN into a style). */
function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * THE PAN BOUNDS. The page may only be shifted as far as its own scaled edges
 * allow: an enlarged page (content wider or taller than the viewport) slides
 * between `0` and `viewport − content` on that axis, so a drag can never throw
 * the music off screen and cannot scroll past the page's edge. On an axis where
 * the page still fits inside the viewport there is nothing to pan — it is
 * centred there (the fitted page keeps its own aspect ratio, so at zoom 1 the
 * width axis is exact and the height axis is centred).
 */
export function clampScanPan(input: {
  panX?: unknown;
  panY?: unknown;
  viewportWidth?: unknown;
  viewportHeight?: unknown;
  contentWidth?: unknown;
  contentHeight?: unknown;
}): ScanPagePan {
  const viewportWidth = px(input?.viewportWidth);
  const viewportHeight = px(input?.viewportHeight);
  const contentWidth = px(input?.contentWidth);
  const contentHeight = px(input?.contentHeight);
  return {
    x: clampAxisPan(input?.panX, viewportWidth, contentWidth),
    y: clampAxisPan(input?.panY, viewportHeight, contentHeight),
  };
}

function clampAxisPan(value: unknown, viewport: number, content: number): number {
  if (viewport <= 0) return 0;
  if (content <= viewport) return (viewport - content) / 2;
  return Math.max(viewport - content, Math.min(0, num(value)));
}

/**
 * THE CONTENT POINT UNDER A FOCAL POINT, carried to the new zoom, and where the
 * page must sit for that point to land where we want it:
 *
 *   • `centre` (a double-tap) — the point the user tapped goes to the MIDDLE of
 *     the viewport at the new zoom, so 2× opens on the music they tapped
 *     instead of on a corner.
 *   • not `centre` (a pinch) — the point under the fingers stays under the
 *     fingers, so the music does not slide out from under the hands mid-gesture.
 *
 * The result is clamped, so neither rule can leave a gap past the page's edge.
 */
function focalScanPan(
  input: {
    tapX?: unknown;
    tapY?: unknown;
    fromZoom?: unknown;
    toZoom?: unknown;
    panX?: unknown;
    panY?: unknown;
    containerWidth?: unknown;
    containerHeight?: unknown;
    imageWidth?: unknown;
    imageHeight?: unknown;
  },
  centre: boolean,
): ScanPagePan {
  const viewportWidth = px(input?.containerWidth);
  const viewportHeight = px(input?.containerHeight);
  const fromZoom = clampScanZoom(input?.fromZoom);
  const toZoom = clampScanZoom(input?.toZoom);
  const next = scanPageFrame({
    containerWidth: viewportWidth,
    containerHeight: viewportHeight,
    imageWidth: input?.imageWidth,
    imageHeight: input?.imageHeight,
    zoom: toZoom,
  });
  const focalX = num(input?.tapX);
  const focalY = num(input?.tapY);
  const panX = num(input?.panX);
  const panY = num(input?.panY);
  // The page point under the focal point, in page pixels, then scaled to the new zoom.
  const scale = toZoom / fromZoom;
  const pointX = (focalX - panX) * scale;
  const pointY = (focalY - panY) * scale;
  const targetX = centre ? viewportWidth / 2 - pointX : focalX - pointX;
  const targetY = centre ? viewportHeight / 2 - pointY : focalY - pointY;
  return clampScanPan({
    panX: targetX,
    panY: targetY,
    viewportWidth,
    viewportHeight,
    contentWidth: next.width,
    contentHeight: next.height,
  });
}

/**
 * WHAT A DOUBLE-TAP DOES TO THE PAN: centre the page on the point that was
 * tapped, at the new zoom. The tap-to-fit direction (`toZoom` back to 1) lands
 * on the fitted, centred page by the clamp itself.
 */
export function tapZoomScanPan(input: {
  tapX?: unknown;
  tapY?: unknown;
  fromZoom?: unknown;
  toZoom?: unknown;
  panX?: unknown;
  panY?: unknown;
  containerWidth?: unknown;
  containerHeight?: unknown;
  imageWidth?: unknown;
  imageHeight?: unknown;
}): ScanPagePan {
  return focalScanPan(input, true);
}

/**
 * WHAT A PINCH DOES TO THE PAN: keep the point under the fingers anchored under
 * the fingers while the spread changes the zoom, clamped to the page's edges.
 */
export function pinchZoomScanPan(input: {
  tapX?: unknown;
  tapY?: unknown;
  fromZoom?: unknown;
  toZoom?: unknown;
  panX?: unknown;
  panY?: unknown;
  containerWidth?: unknown;
  containerHeight?: unknown;
  imageWidth?: unknown;
  imageHeight?: unknown;
}): ScanPagePan {
  return focalScanPan(input, false);
}

/** One finger's position in viewport dp (`locationX/Y`, falling back to `pageX/Y`). */
function touchAxis(
  touch: { locationX?: unknown; locationY?: unknown; pageX?: unknown; pageY?: unknown } | undefined,
  local: 'locationX' | 'locationY',
  page: 'pageX' | 'pageY',
): number {
  const l = Number(touch?.[local]);
  if (Number.isFinite(l)) return l;
  const p = Number(touch?.[page]);
  return Number.isFinite(p) ? p : 0;
}

/**
 * THE MIDPOINT OF THE FIRST TWO FINGERS, in viewport dp — the focal point a
 * pinch anchors on. (0,0) when there are fewer than two fingers.
 */
export function touchMidpoint(
  touches: ReadonlyArray<{
    locationX?: unknown;
    locationY?: unknown;
    pageX?: unknown;
    pageY?: unknown;
  }> | null | undefined,
): { x: number; y: number } {
  if (!touches || touches.length < 2) return { x: 0, y: 0 };
  const a = touches[0];
  const b = touches[1];
  return {
    x: (touchAxis(a, 'locationX', 'pageX') + touchAxis(b, 'locationX', 'pageX')) / 2,
    y: (touchAxis(a, 'locationY', 'pageY') + touchAxis(b, 'locationY', 'pageY')) / 2,
  };
}

/**
 * ONE FINGER'S POSITION, in viewport dp — what a one-finger drag measures its
 * movement from. (0,0) when the touch is missing or junk.
 */
export function touchPoint(
  touch: { locationX?: unknown; locationY?: unknown; pageX?: unknown; pageY?: unknown } | null | undefined,
): { x: number; y: number } {
  return {
    x: touchAxis(touch ?? undefined, 'locationX', 'pageX'),
    y: touchAxis(touch ?? undefined, 'locationY', 'pageY'),
  };
}
