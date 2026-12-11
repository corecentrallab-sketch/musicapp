/**
 * SLICE 4 — THE SCORE'S OWN HEADER TEXT IS FITTED TO THE DRAWING, NOT TO THE PAPER.
 *
 * THE DEFECT the owner photographed (2026-12-11): on the score screen the composer
 * read "udwig van Beethoven" — the leading `L` was cut off at the left edge — and
 * the title ran out to the plate's right edge.
 *
 * WHERE IT WAS. `abcHtml.wrapRenderCall` shrinks any `<text>` in the drawing that is
 * wider than `layoutWidth * 0.85` (that was `src/services/abcHtml.ts:379`). Two
 * things are wrong with that line, and neither is the number 0.85:
 *
 *   1. IT MEASURES AGAINST THE WRONG BOX. `layoutWidth` is the PAPER's layout width
 *      (`paper.clientWidth / scale`). The text is not drawn in the paper — it is
 *      drawn in the SVG abcjs lays out, whose own width is `staffwidth` plus
 *      abcjs's padding (164.94 user units against a 169 px layout width at a
 *      320 dp plate). The rule therefore sized every header string to a box the
 *      string does not live in.
 *   2. IT IGNORES THE TEXT'S ANCHOR. abcjs centres the title (`text-anchor="middle"`,
 *      x = 78.5) but RIGHT-ALIGNS the composer (`text-anchor="end"`, x = 142). A
 *      string that ends at x = 142 has only 142 units of room to its left, however
 *      wide the drawing is — so a composer 143.25 wide started at −1.25 and the
 *      SVG clipped its first glyph.
 *
 * MEASURED, in a headless render of the real document at a 320 dp plate (304 px of
 * paper, reader scale 1.8), before this fix:
 *
 *   composer "Ludwig van Beethoven"  anchor end, x = 142, 143.25 wide → box −1.25…142
 *                                    → the `L` is outside the 164.94-wide drawing
 *   title    "Für Elise (opening theme)"  anchor middle, x = 78.5, 143.52 wide
 *                                    → box 6.74…150.26, i.e. 91 % of the drawing
 *
 * Five of the eight bundled melodies lost the composer's first letter this way, and
 * at 393 dp the same rule left the composer at −1.58.
 *
 * THE RULE NOW: a string's room is the room it actually has — measured from its own
 * anchor to the drawing's own edges — and after the fit its box is clamped inside
 * the drawing. `fitHeaderText` below is the ONE implementation; it is emitted into
 * the document as JavaScript and the tier1 suite EXECUTES that emitted script
 * against these measured boxes (`scripts/scoreHeaderFit.test.ts`), so the gate and
 * the device run the same arithmetic.
 */

/** Breathing room, in the drawing's own user units, between header text and the edge. */
export const HEADER_FIT_INSET_PX = 2;

/** The smallest type the fit will shrink a header string to. */
export const HEADER_FIT_MIN_FONT_PX = 6;

/**
 * The fit, as the document runs it. ES5 on purpose: it is inlined into the WebView
 * document, not transpiled.
 *
 * `anchor` is the text's own `text-anchor`; `anchorX` its `x`; `boxX`/`boxWidth` its
 * measured `getBBox()`. Returns the font size to set and a horizontal shift (dx) to
 * add to `x` — the shift only ever moves text that would otherwise be clipped.
 */
export function headerFitScript(): string {
  return [
    'function fitHeaderText(anchor, anchorX, boxX, boxWidth, viewportWidth, fontSize, inset, minFontSize) {',
    '  var room;',
    '  if (anchor === "end") room = anchorX - inset;',
    '  else if (anchor === "middle") room = 2 * Math.min(anchorX - inset, viewportWidth - inset - anchorX);',
    '  else room = viewportWidth - inset - anchorX;',
    '  if (!(room > 0)) room = 1;',
    '  var size = fontSize;',
    '  if (boxWidth > room) size = Math.max(minFontSize, fontSize * (room / boxWidth));',
    '  var ratio = fontSize > 0 ? size / fontSize : 1;',
    '  var width = boxWidth * ratio;',
    '  var left = anchorX + (boxX - anchorX) * ratio;',
    '  var shift = 0;',
    '  if (left < inset) shift = inset - left;',
    '  else if (left + width > viewportWidth - inset) shift = (viewportWidth - inset) - (left + width);',
    '  return { fontSize: size, shiftX: shift };',
    '}',
  ].join('\n');
}

/**
 * The render-call lines that apply the fit to every text node of the drawing.
 *
 * `svgWidth` is read from the SVG's own `width` — the box the text is drawn in —
 * never from the paper's layout width.
 */
export function headerFitCallScript(): string {
  return [
    '  var texts = svg.querySelectorAll("text");',
    '  var svgWidth = parseFloat(svg.getAttribute("width") || "");',
    '  if (!svgWidth || !isFinite(svgWidth)) {',
    '    try { svgWidth = svg.getBoundingClientRect().width; } catch (e) { svgWidth = layoutWidth; }',
    '  }',
    '  var FIT_INSET = ' + HEADER_FIT_INSET_PX + ';',
    '  var FIT_MIN = ' + HEADER_FIT_MIN_FONT_PX + ';',
    headerFitScript(),
    '  for (var t = 0; t < texts.length; t++) {',
    '    var node = texts[t];',
    '    var box = null;',
    '    try { box = node.getBBox(); } catch (e) { box = null; }',
    '    if (!box || !box.width) continue;',
    '    var size = parseFloat(node.getAttribute("font-size") || "");',
    '    if (!size) { try { size = parseFloat(window.getComputedStyle(node).fontSize); } catch (e) { size = 0; } }',
    '    if (!size) continue;',
    '    var anchorX = parseFloat(node.getAttribute("x") || "0");',
    '    if (!isFinite(anchorX)) anchorX = 0;',
    '    var fit = fitHeaderText(node.getAttribute("text-anchor") || "start", anchorX, box.x, box.width, svgWidth, size, FIT_INSET, FIT_MIN);',
    '    if (fit.fontSize !== size) node.setAttribute("font-size", fit.fontSize + "px");',
    '    if (fit.shiftX) node.setAttribute("x", (anchorX + fit.shiftX) + "");',
    '  }',
  ].join('\n');
}
