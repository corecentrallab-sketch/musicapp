/**
 * G2 guard — the retired checkout endpoint answers 410 and cannot reach Stripe
 * (owner-approved 2026-12-11).
 *
 * MEASURED BEFORE THIS FIX: `POST /api/create-checkout-session` still called
 * Stripe and answered `400 {"error":"Stripe error: No such price: 'price_…'"}`.
 * The endpoint was closed because it was BROKEN, not because it had been shut:
 * a live path into a payment provider, one edit away from a working charge on an
 * account that cannot take one.
 *
 * WHAT THIS ASSERTS:
 *   1. Posting a real-looking body to the handler answers 410 Gone, with no
 *      session URL in the body — every method, not just POST.
 *   2. The handler's own source contains NO Stripe SDK import and NO Stripe API
 *      call. The fix was to DELETE the call, not to guard it behind a flag, so
 *      this scan is what keeps it deleted.
 *   3. Both server entries still route the path to this handler (otherwise the
 *      request falls through to the 404 page and the endpoint stops answering 410).
 *
 * Run with: bun test tests/checkout-gone.test.ts
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { handleCreateCheckoutSession } from "../src/services/checkout-handler";

const HERE = decodeURIComponent(new URL(".", import.meta.url).pathname);
const REPO = join(HERE, "..");
const HANDLER = join(REPO, "src", "services", "checkout-handler.ts");
const ENTRIES = [join(REPO, "serve.ts"), join(REPO, "vercel-entry.ts")];

const HANDLER_SOURCE = readFileSync(HANDLER, "utf8");

/** A body shaped exactly like the one the app used to send. */
const LIVE_SHAPED_BODY = JSON.stringify({
  priceId: "price_1U3SEAAAexample",
  deviceId: "00000000-0000-4000-8000-000000000000",
  successUrl: "https://notesnap.app/subscription/success",
  cancelUrl: "https://notesnap.app/",
});

function post(body: string): Promise<Response> {
  return Promise.resolve(
    handleCreateCheckoutSession(
      new Request("https://notesnap.app/api/create-checkout-session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      }),
    ),
  );
}

describe("G2 — the checkout endpoint is gone, not broken", () => {
  test("POST answers 410 Gone", async () => {
    const res = await post(LIVE_SHAPED_BODY);
    expect(res.status).toBe(410);
  });

  test("the 410 body is small JSON and carries no session URL", async () => {
    const res = await post(LIVE_SHAPED_BODY);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.error).toBe("This endpoint is gone.");
    expect(body.url).toBeUndefined();
    // The old failure leaked Stripe's own message to the caller.
    expect(JSON.stringify(body)).not.toContain("Stripe error");
  });

  test("no method is a way back in — GET, PUT and an empty POST are 410 too", async () => {
    for (const method of ["GET", "PUT", "DELETE"]) {
      const res = handleCreateCheckoutSession(
        new Request("https://notesnap.app/api/create-checkout-session", { method }),
      );
      expect(res.status).toBe(410);
    }
    expect((await post("")).status).toBe(410);
  });

  test("the handler source imports no Stripe SDK and makes no Stripe call", () => {
    // An import is the only way this module could ever reach Stripe.
    expect(HANDLER_SOURCE).not.toMatch(/from\s+["']stripe["']/);
    expect(HANDLER_SOURCE).not.toMatch(/require\(["']stripe["']\)/);
    expect(HANDLER_SOURCE).not.toMatch(/new\s+Stripe\s*\(/);
    // No SDK call surface either, in case someone re-adds it dynamically.
    expect(HANDLER_SOURCE).not.toMatch(/checkout\.sessions\.create/);
    expect(HANDLER_SOURCE).not.toContain("api.stripe.com");
    expect(HANDLER_SOURCE).not.toContain("STRIPE_SECRET_KEY");
    // And no price allowlist — the retired flow's entry point.
    expect(HANDLER_SOURCE).not.toContain("LIVE_PRICE_IDS");
  });

  test("both server entries still route the path to this handler", () => {
    for (const entry of ENTRIES) {
      const source = readFileSync(entry, "utf8");
      expect(source).toContain('pathname === "/api/create-checkout-session"');
      expect(source).toMatch(/handleCreateCheckoutSession\((req|webReq)\)/);
      expect(source).toContain(
        'import { handleCreateCheckoutSession } from "./src/services/checkout-handler"',
      );
    }
  });
});
