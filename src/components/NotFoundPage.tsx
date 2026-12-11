/**
 * The site's 404 — a real page, not a dead end (G1, owner-approved 2026-12-11).
 *
 * MEASURED BEFORE THIS FIX: `https://notesnap.app/<nonsense>` answered 404 with
 * 2,238 bytes whose whole body was `<div>Page not found</div>` — no nav, no home
 * link, no search and no sale point. A visitor who mistyped a URL had nowhere to
 * go, and the site's own rule ("every page carries a sale point") was broken on
 * the one page every bad link lands on.
 *
 * The page carries the three routes back into the site plus the money path:
 *   1. the normal nav (`SiteNav`, the same component every other page renders),
 *   2. an explicit link home,
 *   3. the catalogue search box — a real GET form to `/library?q=…`, the same
 *      query the site's own SearchAction JSON-LD advertises, so the search box
 *      actually filters the catalogue instead of landing on an unfiltered list,
 *   4. ONE sale point: the Sheet Music Direct affiliate search (ID 67650), the
 *      site's primary retailer, with the commission stated plainly. No urgency,
 *      no scarcity — the disclosure sits outside the tap target.
 *
 * The markup is what the guard asserts on (`tests/not-found-page.test.ts`
 * renders this component with react-dom/server and checks the served HTML), so
 * the nav, the home link, the search field and the `tid=67650` link cannot
 * silently disappear again.
 */
import type { ReactNode } from "react";

import { sheetMusicDirectSearchUrl } from "~/services/modern-retailer";
import SiteNav from "./SiteNav";

/** The SMD search the sale point points at. A 404 has no song, so it opens the
 * licensed catalogue's own search for sheet music rather than a made-up title. */
const SALE_POINT_QUERY = "sheet music";
const SALE_POINT_URL = sheetMusicDirectSearchUrl(SALE_POINT_QUERY);

export default function NotFoundPage(): ReactNode {
  return (
    <div className="min-h-dvh bg-stone-50 text-stone-800 antialiased">
      <SiteNav />

      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <span className="inline-block rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-700">
          Page not found
        </span>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-stone-900 sm:text-4xl">
          We couldn&rsquo;t find that page
        </h1>
        <p className="mt-3 max-w-2xl leading-relaxed text-stone-600">
          The link may be out of date, or the address may have a typo in it. The
          score you were after is probably still here — search the free library
          by title or composer, or start again from the home page.
        </p>

        {/* Catalogue search — the all-genres front door. A plain GET form so it
            works with JavaScript off and lands on /library?q=… . */}
        <form
          method="get"
          action="/library"
          role="search"
          className="mt-8 flex flex-col gap-3 sm:flex-row"
        >
          <input
            type="search"
            name="q"
            placeholder="Search by title or composer…"
            aria-label="Search the library by title or composer"
            className="min-h-12 flex-1 rounded-full border border-stone-300 bg-white px-5 py-3 text-sm text-stone-800 placeholder:text-stone-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-200"
          />
          <button
            type="submit"
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-amber-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-amber-700"
          >
            Search the library
          </button>
        </form>

        <ul className="mt-4 space-y-2 text-sm text-stone-600">
          <li>
            <a
              href="/"
              className="font-semibold text-amber-700 underline-offset-4 hover:underline"
            >
              Go to the NoteSnap home page
            </a>
          </li>
          <li>
            <a
              href="/library"
              className="font-semibold text-amber-700 underline-offset-4 hover:underline"
            >
              Browse the free sheet music library
            </a>
          </li>
        </ul>

        {/* The page's ONE sale point (standing rule, 11-06). Sheet Music Direct is
            the owner-approved PRIMARY retailer (affiliate ID 67650). */}
        <section
          aria-labelledby="not-found-sale-point"
          className="mt-10 rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6"
        >
          <h2
            id="not-found-sale-point"
            className="text-lg font-semibold text-stone-900"
          >
            Looking for a published edition?
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-stone-700">
            Our free library covers public-domain music. For anything else — a
            modern song, or a printed arrangement to practise from — search the
            licensed catalogue at Sheet Music Direct.
          </p>
          {SALE_POINT_URL ? (
            <a
              href={SALE_POINT_URL}
              target="_blank"
              rel="noopener noreferrer sponsored"
              aria-label="Search Sheet Music Direct for official sheet music (opens in a new tab)"
              className="mt-4 inline-flex min-h-12 items-center rounded-full bg-amber-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-amber-700"
            >
              Get the official sheet music →
            </a>
          ) : null}
          <p className="mt-3 text-xs text-stone-500">
            Opens Sheet Music Direct in a new tab. NoteSnap earns a commission on
            purchases — it never changes the price you pay.
          </p>
        </section>
      </main>
    </div>
  );
}
