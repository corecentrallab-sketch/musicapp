/**
 * G5 guard — the zero-result catalogue search is not a classical-only dead end
 * (owner picked Option A, 2026-12-13; G5-EMPTY-STATE-COPY.md).
 *
 * MEASURED BEFORE THIS FIX, live: `/library?q=zzxqqq` answered 200 and rendered
 *
 *   "No matches — try another composer"
 *   "The library currently covers public-domain classical works. Try "Bach",
 *    "Mozart", or "Clair de Lune"."
 *
 * — no route out, no sale point, and a message that told a guitarist the shop
 * was classical-only. This suite asserts the SERVED MARKUP of the replacement,
 * so the regression cannot come back quietly:
 *
 *   1. The visitor's own query is echoed in the heading.
 *   2. All five genre families appear, spelled exactly as the business plan
 *      spells them, plus a route into the library.
 *   3. Exactly ONE sale point, whose link carries the Sheet Music Direct
 *      affiliate id 67650 and the visitor's own query; its disclosure is a
 *      sibling of the link (outside the tap target).
 *   4. No overclaim: "available from", never "we found it" / "in stock" /
 *      "Get it".
 *   5. The classical-only fallback is gone — and the checker that says so is
 *      mutation-proven below, because a sweep that cannot fail is worse than no
 *      sweep.
 *
 * Run with: bun test tests/library-empty-state.test.ts
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import LibraryEmptyState from "../src/components/LibraryEmptyState";

const HERE = decodeURIComponent(new URL(".", import.meta.url).pathname);
const ROUTE = join(HERE, "..", "src", "routes", "library", "index.tsx");

const QUERY = "zzxqqq";
const HTML = renderToStaticMarkup(
  createElement(LibraryEmptyState, { query: QUERY }),
);
const EMPTY_HTML = renderToStaticMarkup(
  createElement(LibraryEmptyState, { query: "  " }),
);

const FAMILIES = [
  "Classical",
  "Early Jazz & Blues",
  "Folk & Traditional",
  "Patriotic & Holiday",
  "Early Vaudeville, Opera & Parlor",
];

/** React escapes `&` as `&amp;` in the served markup; copy assertions read the
 * text a visitor sees, not the entity. */
function asText(html: string): string {
  return html
    .replace(/&amp;/g, "&")
    .replace(/&#x27;|&rsquo;|&#39;/g, "'")
    .replace(/&quot;|&ldquo;|&rdquo;/g, '"');
}

const TEXT = asText(HTML);
const EMPTY_TEXT = asText(EMPTY_HTML);

/** The exact defect this suite exists for: a zero-result state that says the
 * library is classical works and names three classical composers. */
const CLASSICAL_ONLY =
  /Bach|Mozart|Clair de Lune|classical works|No matches — try another composer/i;

function isClassicalOnlyFallback(html: string): boolean {
  return CLASSICAL_ONLY.test(html);
}

/** The one sale-point anchor's inner text, so "outside the tap target" is
 * asserted on markup rather than trusted to the source. */
function salePointLink(html: string): { href: string; inner: string } | null {
  const match = /<a\b[^>]*href="([^"]*sheetmusicdirect[^"]*)"[^>]*>([\s\S]*?)<\/a>/i.exec(
    html,
  );
  return match ? { href: match[1], inner: match[2] } : null;
}

describe("G5 — the empty search state", () => {
  test("it renders, and it echoes the visitor's own query", () => {
    expect(HTML.length).toBeGreaterThan(500);
    expect(HTML).toContain(`Nothing matched “${QUERY}”.`);
  });

  test("it offers the five families, spelled as the plan spells them", () => {
    for (const family of FAMILIES) expect(TEXT).toContain(family);
    expect(TEXT).toContain("Browse instead");
    expect(HTML).toContain('href="/library"');
  });

  test("exactly one sale point, carrying tid=67650 and the visitor's query", () => {
    const links = HTML.match(/sheetmusicdirect\.com/g) ?? [];
    expect(links.length).toBe(1);
    const link = salePointLink(HTML);
    expect(link).not.toBeNull();
    expect(link!.href).toContain("tid=67650");
    expect(link!.href).toContain(`query=${encodeURIComponent(QUERY)}`);
  });

  test("the disclosure sits OUTSIDE the tap target", () => {
    const link = salePointLink(HTML);
    expect(link).not.toBeNull();
    expect(link!.inner).not.toMatch(/commission/i);
    expect(link!.inner).not.toMatch(/extra cost/i);
    // …and it is on the page, as its own paragraph.
    expect(HTML).toContain("We earn a commission on purchases made through this link");
    expect(HTML).toContain("at no extra cost to you");
    expect(HTML).toMatch(/<p[^>]*>\s*Opens Sheet Music Direct in a new tab\./);
  });

  test("it promises 'available from', never that we found the piece", () => {
    expect(TEXT).toContain("available from Sheet Music Direct");
    expect(TEXT).not.toMatch(/we found it/i);
    expect(TEXT).not.toMatch(/in stock/i);
    expect(TEXT).not.toMatch(/\bGet it\b/);
    expect(TEXT).toContain("Find it on Sheet Music Direct");
  });

  test("the classical-only fallback is GONE", () => {
    expect(isClassicalOnlyFallback(HTML)).toBe(false);
  });

  test("MUTATION — the old fallback markup makes the checker go red", () => {
    const oldState = `<div><h2>No matches — try another composer</h2>
      <p>The library currently covers public-domain classical works. Try
      “Bach”, “Mozart”, or “Clair de Lune”.</p></div>`;
    expect(isClassicalOnlyFallback(oldState)).toBe(true);
  });

  test("no query at all means no dead-end sale point", () => {
    expect(EMPTY_HTML).not.toContain("sheetmusicdirect.com");
    expect(EMPTY_HTML).toContain("Nothing in the library yet.");
  });
});

describe("G5 — the library route renders it instead of the old list", () => {
  const source = readFileSync(ROUTE, "utf8");

  test("the route imports and renders the empty state", () => {
    expect(source).toContain('from "~/components/LibraryEmptyState"');
    expect(source).toContain("<LibraryEmptyState");
  });

  test("the classical-only copy is not in the route", () => {
    expect(isClassicalOnlyFallback(source)).toBe(false);
  });

  test("MUTATION — putting the old copy back in the route is caught", () => {
    const mutated = source.replace(
      "<LibraryEmptyState",
      '<p>The library currently covers public-domain classical works. Try “Bach”, “Mozart”, or “Clair de Lune”.</p><LibraryEmptyState',
    );
    expect(mutated).not.toBe(source);
    expect(isClassicalOnlyFallback(mutated)).toBe(true);
  });
});
