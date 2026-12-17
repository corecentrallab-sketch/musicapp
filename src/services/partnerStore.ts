/**
 * partnerStore.ts — WHAT A PAGE WITH NO HOSTED SCORE SAYS (VC73 P2, owner 12-15).
 *
 * THE DEFECT THIS REPLACES. A piece we hold no score for used to read "🎼 No
 * hosted score for this one" / "We don't hold a score for this one yet — no
 * sheet music for it in the app." That is a NO-MATCH frame: it tells the learner
 * what we lack and stops. It is a dead end with a sale point bolted underneath it.
 *
 * THE OWNER'S COPY (VC73 brief §3), word for word:
 *   "Full sheet music isn't hosted in NoteSnap — find available editions through
 *    our retail partners."
 * with ONE primary CTA — "Get sheet music" — and format/edition cues so the tap
 * has a shape before it lands (digital or printable editions, sold by the partner
 * stores; we host nothing, we take a commission, and the disclosure says so
 * OUTSIDE the tap target — design-system-v1.md §6.2).
 *
 * WHAT DID NOT CHANGE: the honest fallback stays honest. A row with no retailer
 * URL and no derivable query renders NO CTA (v471bMoneyCta `kind: 'none'`), and
 * the page still says, in the same words, that we host nothing. No invented
 * purchase link, no "coming soon", no urgency.
 *
 * PURE: no react, no react-native, no network. Guarded by
 * scripts/vc73PartnerStore.test.ts.
 */

/** The owner's sentence, verbatim. One string, so no surface can paraphrase it. */
export const PARTNER_STORE_LINE =
  "Full sheet music isn't hosted in NoteSnap — find available editions through our retail partners.";

/** The page's heading for that sentence (short enough for a card title). */
export const PARTNER_STORE_TITLE = 'Find available editions';

/** THE primary CTA on a page with no hosted score. */
export const PARTNER_STORE_CTA = 'Get sheet music';

/** The format/edition cues that sit with the CTA, outside its tap target. */
export const PARTNER_STORE_FORMATS =
  'Digital or printable editions, sold by our partner stores.';
