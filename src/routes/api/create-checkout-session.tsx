import { createFileRoute } from "@tanstack/react-router";

/**
 * GET /api/create-checkout-session — retired endpoint notice.
 *
 * The POST handler answers **410 Gone** and never calls Stripe (G2, owner-approved
 * 2026-12-11 — see `src/services/checkout-handler.ts`). This page used to document
 * the live Stripe Checkout flow and render the three price ids it accepted; that
 * flow does not exist any more, so the page says so instead of describing a
 * response no caller will ever get.
 */
export const Route = createFileRoute("/api/create-checkout-session")({
  component: ApiCheckoutInfo,
});

function ApiCheckoutInfo() {
  return (
    <div style={{ fontFamily: "monospace", padding: "2rem" }}>
      <h1>NoteSnap Checkout API</h1>
      <h2>POST /api/create-checkout-session — 410 Gone</h2>
      <p>
        This endpoint is retired. It answers <code>410 Gone</code> to every
        request and makes no call to any payment provider.
      </p>
      <h3>Response</h3>
      <pre>{`{
  "error": "This endpoint is gone.",
  "detail": "NoteSnap does not create checkout sessions on the website. Purchases happen inside the Android app through Google Play."
}`}</pre>
      <p>
        Purchases are handled inside the Android app through Google Play. For
        sheet music, the site links to licensed retailers — the money path on the
        web is the affiliate link on each piece page.
      </p>
    </div>
  );
}
