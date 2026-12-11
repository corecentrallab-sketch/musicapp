/**
 * Score credit — the attribution line a hosted edition owes when its licence
 * requires one (slice 5b, 2026-12-11).
 *
 * WHY THIS EXISTS. Für Elise (piece 741700db-72cf-4c6d-9b61-cf1e091621ef) is the
 * first score we host under a Creative Commons Attribution licence: IMSLP file
 * #249954, typeset by Jonathan Faiman (Faiman Music, ASCAP), 2012 — **CC BY 3.0**.
 * CC BY is allowed by the 2026-12-09 licence rule (CC-BY-SA is out everywhere),
 * but ONLY with credit: attribution is a condition of the licence, not a nicety.
 * Hosting the file without the line would be a licence breach, so the page derives
 * the line from the row and never from hand-typed copy (owner rule: a user-facing
 * claim is derived from data at render time — a typed claim eventually contradicts
 * the data beside it).
 *
 * THE RULE, in one place so no surface can drift from it:
 *   - no hosted score        → no credit (we host nothing, so nothing is owed)
 *   - no licence on the row  → no credit (an unrecorded licence is not a licence)
 *   - PD                     → no credit (public domain owes no attribution)
 *   - CC BY / CC-BY (any version, incl. SA) → credit, built from `edition_source`
 *
 * A CC-BY-SA row still gets a line here rather than silence: if one ever appeared
 * it would be a licence breach to hide the attribution, and the pull that removes
 * the score is a separate job (12-09 rule). Silence is only correct where no
 * licence is recorded at all.
 */

export interface CreditPieceLike {
  /** Hosted score URL. Credit is owed for the edition we serve, nothing else. */
  sheet_music_url?: string | null;
  /** Where the edition came from, e.g. "IMSLP #249954 — typeset …". */
  edition_source?: string | null;
  /** Licence recorded on the row: "PD", "CC BY 3.0", … */
  licence?: string | null;
}

/**
 * True for a Creative Commons Attribution licence (CC BY 3.0, CC-BY, CC BY-SA…),
 * false for public domain, an unrecorded licence, or anything unrecognised.
 * Matching is case- and separator-insensitive ("CC BY 3.0", "cc-by", "CC-BY-4.0").
 */
export function isAttributionLicence(
  licence: string | null | undefined,
): boolean {
  if (typeof licence !== "string") return false;
  const normalised = licence.trim().toLowerCase().replace(/[\s_]+/g, "-");
  // "cc-by", "cc-by-sa", "cc-by-3.0" — never "public-domain" or an empty string.
  return /^cc-by(\b|-|$)/.test(normalised);
}

function hasText(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * The credit line for a piece, or null when no credit is owed.
 *
 * Für Elise returns:
 *   "Score credit: IMSLP #249954 — typeset Jonathan Faiman (Faiman Music, ASCAP),
 *    2012 · Licence: CC BY 3.0 (attribution required)."
 */
export function scoreCreditLine(piece: CreditPieceLike): string | null {
  if (!hasText(piece.sheet_music_url)) return null;
  const licence = piece.licence;
  if (!hasText(licence)) return null;
  if (!isAttributionLicence(licence)) return null;
  if (!hasText(piece.edition_source)) return null;
  const source = piece.edition_source.trim().replace(/\.+$/, "");
  return `Score credit: ${source} · Licence: ${licence.trim()} (attribution required).`;
}
