/**
 * G1 guard — the 404 is a real page, not a dead end (owner-approved 2026-12-11).
 *
 * MEASURED BEFORE THIS FIX: `https://notesnap.app/<nonsense>` answered 404 with a
 * 2,238-byte document whose entire body was `<div>Page not found</div>` — no nav,
 * no home link, no catalogue search, no sale point. A visitor who mistyped a URL
 * had nowhere to go.
 *
 * WHAT THIS ASSERTS (markup, not "does a component exist"):
 *   1. The 404 component the router is wired to is RENDERED here with
 *      react-dom/server, and the resulting HTML must carry the nav, a link home,
 *      the catalogue search form (`GET /library?q=…`) and one sale point whose
 *      link carries the Sheet Music Direct affiliate id 67650.
 *   2. Both wiring points — the root route's `notFoundComponent` and the router's
 *      `defaultNotFoundComponent` — must be that page. Un-wiring either one back to
 *      a bare paragraph turns this red, because the served 404 would no longer be
 *      the page whose markup is asserted above.
 *
 * Run with: bun test tests/not-found-page.test.ts
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import NotFoundPage from "../src/components/NotFoundPage";

const HERE = decodeURIComponent(new URL(".", import.meta.url).pathname);
const ROOT_ROUTE = join(HERE, "..", "src", "routes", "__root.tsx");
const ROUTER = join(HERE, "..", "src", "router.tsx");

/** The served 404 body: what a visitor actually gets inside the document shell. */
const HTML = renderToStaticMarkup(createElement(NotFoundPage));

describe("G1 — the 404 page is a real page", () => {
  test("the page renders (so the assertions below are about real markup)", () => {
    expect(HTML.length).toBeGreaterThan(1500);
    // The old 404's whole body was this one line. It must not be the page.
    expect(HTML.trim()).not.toBe("<div>Page not found</div>");
  });

  test("it carries the site's normal nav", () => {
    expect(HTML).toContain("<nav");
    // The nav is SiteNav — the same links every other page shows.
    expect(HTML).toContain('href="/library"');
    expect(HTML).toContain('href="/#pricing"');
    expect(HTML).toContain("NoteSnap");
  });

  test("it carries a link home", () => {
    expect(HTML).toContain('href="/"');
    expect(HTML).toMatch(/Go to the NoteSnap home page/);
  });

  test("it carries the catalogue search box, pointed at /library?q=", () => {
    expect(HTML).toContain("<form");
    expect(HTML).toContain('action="/library"');
    expect(HTML).toContain('method="get"');
    expect(HTML).toMatch(/<input[^>]*name="q"/);
    expect(HTML).toMatch(/type="search"/);
    expect(HTML).toMatch(/Search the library/);
  });

  test("it carries exactly one sale point, with the affiliate id on the link", () => {
    // Sheet Music Direct is the owner-approved PRIMARY retailer (ID 67650).
    expect(HTML).toContain("sheetmusicdirect.com");
    expect(HTML).toContain("tid=67650");
    expect(HTML).toContain("affiliateId=67650");
    // Disclosure sits outside the tap target.
    expect(HTML).toMatch(/earns a commission/);
    // One sale point: a single outbound retailer link on the page.
    const retailerLinks = HTML.match(/href="[^"]*sheetmusicdirect\.com[^"]*"/g) ?? [];
    expect(retailerLinks).toHaveLength(1);
  });

  test("the root route serves this page as its notFoundComponent", () => {
    const root = readFileSync(ROOT_ROUTE, "utf8");
    expect(root).toContain('import NotFoundPage from "~/components/NotFoundPage"');
    expect(root).toMatch(/notFoundComponent:\s*NotFoundPage/);
    // The dead end that shipped: a bare paragraph as the not-found component.
    expect(root).not.toContain("<div>Page not found</div>");
  });

  test("the router's own fallback is the same page", () => {
    const router = readFileSync(ROUTER, "utf8");
    expect(router).toContain('import NotFoundPage from "~/components/NotFoundPage"');
    expect(router).toMatch(/defaultNotFoundComponent:\s*NotFoundPage/);
    expect(router).not.toContain('() => <p>Not found</p>');
  });
});
