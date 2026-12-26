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
