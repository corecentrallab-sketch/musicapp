/**
 * /library — browse and search the public-domain catalog.
 *
 * This is the index child of the /library layout (src/routes/library.tsx), which
 * exists so that /library/<pieceId> can render its own page; the layout does
 * nothing but render this route or the piece route.
 *
 * The route loader fetches the first page server-side (SSR) so the initial
 * results are in the HTML; search and "load more" run client-side against the
 * same public API (same-origin /api/pieces in the browser).
 *
 * The page also opens with the Piece of the Day widget (WAVE 1a, P1): the same
 * deterministic pick the homepage and the app use, fetched server-side through
 * the handler itself (no HTTP hop), so a visitor has one concrete piece to
 * practise — and one path toward the app and the official sheet music — before
 * they search.
 *
 * WAVE 1b (P4) adds the app CTA loop to the header: the library is where practice
 * engagement starts, so the route into the app (recognition, coach, offline
 * sheets) sits with the rest of the header rather than at the foot of the page.
 */
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useCallback, useRef, useState, type FormEvent } from "react";
import AppCta from "~/components/AppCta";
import LibraryEmptyState from "~/components/LibraryEmptyState";
import PieceOfTheDay, { type DailyPiece } from "~/components/PieceOfTheDay";
import SiteFooter from "~/components/SiteFooter";
import SiteNav from "~/components/SiteNav";
import {
  CATALOG_API_BASE,
  fetchCatalogList,
  type CatalogPiece,
} from "~/lib/catalog-client";
import { LIBRARY_INDEX_INTRO, LIBRARY_INDEX_META } from "~/services/sheet-copy";

const PAGE_SIZE = 20;

/** Today's piece — same deterministic selection logic and catalog pool as the
 * homepage and the app's Daily Challenge (/api/daily-challenge). Null when the
 * catalog is unavailable; the widget then shows its honest empty state. */
const getDailyPiece = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { handleDailyChallenge } = await import(
      "~/services/daily-challenge-handler"
    );
    const res = await handleDailyChallenge(
      new Request("https://site-notesnap.vercel.app/api/daily-challenge"),
    );
    if (!res.ok) return null;
    const data = (await res.json()) as DailyPiece;
    if (!data?.piece_id || !data?.title) return null;
    return data;
  } catch (err) {
    console.error("[library] daily piece fetch failed:", err);
    return null;
  }
});

export const Route = createFileRoute("/library/")({
  /**
   * `?q=…` is the catalogue search's front door (G1, 2026-12-11). The site's own
   * SearchAction JSON-LD has always advertised `/library?q={search_term_string}`,
   * and the 404 page's search box is a plain GET form to it — but the list used to
   * read its query from local state ONLY, so both landed on an unfiltered first
   * page and the search silently did nothing. The query now comes in as a route
   * search param and the server-side loader filters on it.
   */
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" ? search.q : "",
  }),
  loaderDeps: ({ search }) => ({ q: search.q }),
  loader: async ({ deps }) => {
    const q = deps.q.trim();
    const [initial, daily] = await Promise.all([
      fetchCatalogList({
        q,
        limit: PAGE_SIZE,
        offset: 0,
        base: CATALOG_API_BASE,
      }),
      getDailyPiece(),
    ]);
    return { initial, daily, q };
  },
  head: () => ({
    meta: [
      { title: LIBRARY_INDEX_META.title },
      { name: "description", content: LIBRARY_INDEX_META.description },
      { property: "og:title", content: LIBRARY_INDEX_META.ogTitle },
      { property: "og:description", content: LIBRARY_INDEX_META.ogDescription },
      { property: "og:url", content: "https://site-notesnap.vercel.app/library" },
    ],
    links: [{ rel: "canonical", href: "https://site-notesnap.vercel.app/library" }],
  }),
  component: LibraryPage,
});

function LibraryPage() {
  const { initial, daily, q: initialQuery } = Route.useLoaderData();
  const [pieces, setPieces] = useState<CatalogPiece[]>(
    initial.success ? initial.pieces : [],
  );
  const [total, setTotal] = useState<number>(
    initial.success ? initial.total : 0,
  );
  // Seeded from `?q=…` so the box shows the query the visitor arrived with and
  // the result summary reads "N of M matches for …" instead of the full count.
  const [query, setQuery] = useState(initialQuery);
  const [appliedQuery, setAppliedQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(
    initial.success ? null : initial.error,
  );
  const requestRef = useRef(0);

  const runSearch = useCallback(async (q: string) => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setError(null);
    const result = await fetchCatalogList({ q, limit: PAGE_SIZE, offset: 0 });
    if (requestId !== requestRef.current) return; // superseded by a newer request
    setLoading(false);
    if (result.success) {
      setPieces(result.pieces);
      setTotal(result.total);
      setAppliedQuery(q);
    } else {
      setError(result.error);
    }
  }, []);

  const handleSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      void runSearch(query.trim());
    },
    [query, runSearch],
  );

  const handleRetry = useCallback(() => {
    void runSearch(appliedQuery);
  }, [appliedQuery, runSearch]);

  const loadMore = useCallback(async () => {
    if (loadingMore) return;
    const requestId = requestRef.current;
    setLoadingMore(true);
    const result = await fetchCatalogList({
      q: appliedQuery,
      limit: PAGE_SIZE,
      offset: pieces.length,
    });
    setLoadingMore(false);
    if (requestId !== requestRef.current) return;
    if (result.success) {
      setPieces((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const fresh = result.pieces.filter((p) => !seen.has(p.id));
        return [...prev, ...fresh];
      });
      setTotal(result.total);
    } else {
      setError(result.error);
    }
  }, [appliedQuery, loadingMore, pieces.length]);

  const hasMore = pieces.length < total;
  const summary =
    appliedQuery !== ""
      ? `${pieces.length} of ${total} match${total === 1 ? "" : "es"} for "${appliedQuery}"`
      : `${total} public-domain piece${total === 1 ? "" : "s"}`;

  return (
    <div className="min-h-dvh bg-stone-50 text-stone-800 antialiased">
      <SiteNav current="library" />

      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
        <span className="inline-block rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-700">
          Free sheet music library
        </span>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-stone-900 sm:text-4xl">
          Browse the library
        </h1>
        <p className="mt-3 max-w-2xl text-stone-600 leading-relaxed">
          {LIBRARY_INDEX_INTRO}
        </p>

        {/* Piece of the Day — one concrete piece to practise before searching */}
        <div className="mt-8">
          <PieceOfTheDay daily={daily} />
        </div>

        {/* App CTA loop (WAVE 1b, P4) — the same block the piece pages carry, in
            its header variant, so the promise and the link cannot drift. */}
        <div className="mt-8">
          <AppCta variant="inline" />
        </div>

        {/* Search */}
        <form
          onSubmit={handleSubmit}
          role="search"
          className="mt-8 flex flex-col gap-3 sm:flex-row"
        >
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by title or composer…"
            aria-label="Search the library by title or composer"
            className="min-h-12 flex-1 rounded-full border border-stone-300 bg-white px-5 py-3 text-sm text-stone-800 placeholder:text-stone-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-200"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-amber-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Search
          </button>
        </form>

        {error ? (
          <div
            className="mt-6 rounded-2xl border border-stone-200 bg-white p-6 text-center"
            role="alert"
          >
            <p className="text-stone-700">{error}</p>
            <button
              type="button"
              onClick={handleRetry}
              className="mt-4 rounded-full border border-stone-300 px-5 py-2 text-sm font-semibold text-stone-700 transition-colors hover:border-amber-400 hover:text-amber-700"
            >
              Try again
            </button>
          </div>
        ) : null}

        {/* No bare "0 of 0 matches" line above the empty state — the empty
            state itself says nothing matched, in the visitor's own words. */}
        {!error && !loading && pieces.length > 0 ? (
          <p className="mt-6 text-sm text-stone-500" aria-live="polite">
            {summary}
          </p>
        ) : null}

        {/* Loading (first search) */}
        {loading ? (
          <p
            className="mt-10 flex items-center gap-2 text-sm text-stone-600"
            aria-live="polite"
          >
            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-stone-300 border-t-amber-600" />
            Loading…
          </p>
        ) : null}

        {/* Results */}
        {!loading && !error ? (
          pieces.length === 0 ? (
            /* G5 (owner Option A, 2026-12-13): the zero-result state is three
               routes out — try again with the visitor's own query, browse the
               five families, and one quiet licensed-retailer link — never a
               classical-only list with nowhere to go. */
            <LibraryEmptyState query={appliedQuery} />
          ) : (
            <ul className="mt-6 space-y-4">
              {pieces.map((piece) => (
                <li key={piece.id}>
                  <article className="flex flex-col gap-4 rounded-2xl border border-stone-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-4">
                      {piece.album_art_url ? (
                        <img
                          src={piece.album_art_url}
                          alt=""
                          loading="lazy"
                          className="h-14 w-14 shrink-0 rounded-lg object-cover"
                        />
                      ) : (
                        <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-xl">
                          🎵
                        </span>
                      )}
                      <div className="min-w-0">
                        <h3 className="truncate text-lg font-semibold text-stone-900">
                          <a
                            href={`/library/${piece.id}`}
                            className="transition-colors hover:text-amber-700"
                          >
                            {piece.title}
                          </a>
                        </h3>
                        {piece.composer ? (
                          <p className="truncate text-sm text-stone-600">
                            {piece.composer}
                          </p>
                        ) : null}
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                          {piece.difficulty_label ? (
                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-700">
                              {piece.difficulty_label}
                            </span>
                          ) : null}
                          {piece.catalog ? (
                            <span className="rounded-full bg-stone-100 px-2.5 py-0.5 font-medium text-stone-600">
                              {piece.catalog}
                            </span>
                          ) : null}
                          <span className="text-stone-400">Public domain</span>
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0">
                      {piece.sheet_music_available && piece.sheet_music_url ? (
                        <a
                          href={piece.sheet_music_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-10 items-center rounded-full bg-amber-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-700"
                        >
                          View sheet →
                        </a>
                      ) : (
                        <span className="text-sm text-stone-400">
                          Score coming soon
                        </span>
                      )}
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          )
        ) : null}

        {/* Load more */}
        {!loading && !error && hasMore ? (
          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={() => void loadMore()}
              disabled={loadingMore}
              className="inline-flex min-h-11 items-center rounded-full border border-stone-300 px-6 py-2.5 text-sm font-semibold text-stone-700 transition-colors hover:border-amber-400 hover:text-amber-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loadingMore ? "Loading…" : "Load more"}
            </button>
          </div>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  );
}
