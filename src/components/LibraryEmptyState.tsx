/**
 * The zero-result state for the catalogue search (G5, owner picked Option A,
 * 2026-12-13 — see G5-EMPTY-STATE-COPY.md).
 *
 * MEASURED BEFORE THIS FIX: `/library?q=zzxqqq` rendered "No matches — try
 * another composer" and "The library currently covers public-domain classical
 * works. Try "Bach", "Mozart", or "Clair de Lune"." That is the wrong page for
 * three reasons: it tells a guitarist the shop is classical-only (the primary
 * audience turned away at the moment they showed intent), it offers no route
 * out, and it carries no sale point on the highest-intent page the site has.
 *
 * The state now carries the three routes the visitor needs, in that order:
 *   1. TRY AGAIN, with a reason to — the visitor's own query is echoed back, so
 *      they can see the search actually ran, and the copy names the commonest
 *      cause (spelling / diacritics / a leading article).
 *   2. BROWSE INSTEAD — the five genre families, spelled exactly as the plan
 *      spells them, plus a plain link into the unfiltered library. Family
 *      FILTERS do not exist yet; per the spec the names are shown as text and
 *      the link goes to /library — the copy does not claim a filter it lacks.
 *   3. ONE QUIET SALE POINT — Sheet Music Direct, prefilled with the visitor's
 *      own query, carrying the affiliate id through the one shared builder.
 *
 * WHAT THE COPY MUST NOT SAY: we do not know SMD stocks what they searched for
 * (27 of our own 595 piece links landed on SMD's "No Results" page on one
 * sweep), so the promise is "available from", never "we found it", and the
 * button says "Find it", never "Get it". No "or similar" substitutions, no fake
 * inventory, no second affiliate. The disclosure sits OUTSIDE the tap target.
 *
 * `tests/library-empty-state.test.ts` renders this component and asserts the
 * served markup, so the classical-only fallback cannot come back.
 */
import type { ReactNode } from "react";

import { sheetMusicDirectSearchUrl } from "~/services/modern-retailer";

/** The site's all-genres front door (11-06), spelled exactly as the business
 * plan spells it. Order matters: Classical first, then the families a guitarist
 * or a parlor-song singer would look for. */
export const LIBRARY_FAMILIES = [
  "Classical",
  "Early Jazz & Blues",
  "Folk & Traditional",
  "Patriotic & Holiday",
  "Early Vaudeville, Opera & Parlor",
] as const;

export default function LibraryEmptyState({
  query,
}: {
  query: string;
}): ReactNode {
  const term = query.trim();
  // Built through the ONE shared builder so the affiliate id can never be lost.
  // Undefined when there is nothing to search for — then there is no sale point,
  // because a link that searches for nothing is a dead end wearing a button.
  const retailerUrl = sheetMusicDirectSearchUrl(term);

  return (
    <div className="mt-8 rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-left sm:p-8">
      {/* Route 1 — try again, with the visitor's own words echoed back. */}
      <h2 className="text-lg font-semibold text-stone-900">
        {term === ""
          ? "Nothing in the library yet."
          : `Nothing matched “${term}”.`}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-stone-600">
        Spelling is usually the culprit. Try the composer&rsquo;s surname on its
        own, or the title without &ldquo;The&rdquo;.
      </p>

      {/* Route 2 — browse instead of search. */}
      <h3 className="mt-6 text-sm font-semibold tracking-wide text-stone-500 uppercase">
        Browse instead
      </h3>
      <p className="mt-2 text-sm text-stone-600">
        Five collections, all public domain:
      </p>
      <ul className="mt-3 flex flex-wrap gap-2">
        {LIBRARY_FAMILIES.map((family) => (
          <li
            key={family}
            className="rounded-full bg-stone-100 px-3 py-1.5 text-sm text-stone-700"
          >
            {family}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm">
        <a
          href="/library"
          className="font-semibold text-amber-700 underline-offset-4 hover:underline"
        >
          Browse the free library →
        </a>
      </p>

      {/* Route 3 — the page's ONE sale point, quiet and last. Sheet Music Direct
          is the owner-approved primary retailer; the disclosure is a sibling of
          the link, never inside it. */}
      {retailerUrl ? (
        <section
          aria-labelledby="library-empty-sale-point"
          className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-5"
        >
          <h3
            id="library-empty-sale-point"
            className="text-base font-semibold text-stone-900"
          >
            Looking for something we don&rsquo;t host?
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-stone-700">
            Sheet music for modern and in-copyright works is available from
            Sheet Music Direct.
          </p>
          <a
            href={retailerUrl}
            target="_blank"
            rel="noopener noreferrer sponsored"
            aria-label={`Search Sheet Music Direct for “${term}” (opens in a new tab)`}
            className="mt-4 inline-flex min-h-12 items-center rounded-full bg-amber-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-amber-700"
          >
            Find it on Sheet Music Direct →
          </a>
          <p className="mt-3 text-xs text-stone-500">
            Opens Sheet Music Direct in a new tab. We earn a commission on
            purchases made through this link, at no extra cost to you.
          </p>
        </section>
      ) : null}
    </div>
  );
}
