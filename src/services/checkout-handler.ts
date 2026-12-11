/**
 * POST /api/create-checkout-session — RETIRED. Answers 410 Gone.
 *
 * WHY THIS ENDPOINT IS GONE (G2, owner-approved 2026-12-11)
 * ---------------------------------------------------------------------------
 * The site cannot take money and was never able to. The live Stripe account is an
 * Express account tied to a DIFFERENT platform than the app's price IDs, every
 * price id it was given answered `No such price`, and the plan has no recurring
 * price at launch. The endpoint was "closed" only because it was BROKEN, and it
 * still reached Stripe on every call and answered
 * `400 {"error":"Stripe error: No such price: 'price_…'"}` — which reads to a
 * visitor like a temporary glitch, and leaves a live path into a payment provider
 * that must not be reachable before launch.
 *
 * It now answers **410 Gone** with a small JSON body and makes NO call to Stripe.
 * The Stripe SDK import, the price allowlist, the key check and the session
 * creation were DELETED rather than guarded behind a flag: a flag is one edit away
 * from coming back, and a retired money path that still exists is a defect waiting
 * for a re-wire. There is no code left in this module that can reach a payment
 * provider.
 *
 * If a purchase path returns it comes back as a NEW, tested endpoint once the
 * Play Billing / Stripe account question is settled — not by un-retiring this one.
 *
 * The guard for this is `tests/checkout-gone.test.ts`: it posts to the handler and
 * asserts 410, and it scans this file's source for any Stripe import or API call
 * (it fails if either comes back).
 */

/** Body every request gets. Deliberately small and non-actionable. */
const GONE_BODY = {
  error: "This endpoint is gone.",
  detail:
    "NoteSnap does not create checkout sessions on the website. Purchases happen inside the Android app through Google Play.",
} as const;

/**
 * Handle any request to /api/create-checkout-session.
 *
 * Every method — including POST with a valid-looking body — gets 410. Nothing is
 * parsed, so nothing can be forwarded anywhere.
 */
export function handleCreateCheckoutSession(_req: Request): Response {
  return Response.json(GONE_BODY, {
    status: 410,
    headers: {
      // 410 is permanent: a client should not retry, and no cache may keep an
      // older answer alive (the 12-09 cache defect: a stale edge answer outlived
      // the origin for a year).
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
    },
  });
}
