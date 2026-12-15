import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy \u2014 How NoteSnap Handles Your Data" },
      { name: "description", content: "How NoteSnap handles your data: microphone audio for recognition, camera captures that stay on your device, practice takes stored locally, and short pseudonymous usage events. No sale of personal data, no advertising profiling, no account." },
    ],
    links: [{ rel: "canonical", href: "https://notesnap.app/privacy" }],
  }),
  component: Privacy,
});

const CONTACT_EMAIL = "corecentrallab@gmail.com";

function ContactLink() {
  return (
    <a href={`mailto:${CONTACT_EMAIL}`} className="text-amber-600 hover:text-amber-700">
      {CONTACT_EMAIL}
    </a>
  );
}

function Privacy() {
  return (
    <div className="min-h-dvh bg-stone-50 text-stone-800 antialiased">
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <a href="/" className="text-sm text-amber-600 hover:text-amber-700">← Back to NoteSnap</a>
        <h1 className="mt-6 text-3xl font-bold tracking-tight text-stone-900 sm:text-4xl">
          Privacy Policy
        </h1>
        <p className="mt-2 text-sm text-stone-500">Last updated: 13 December 2026</p>

        <div className="mt-10 space-y-8 text-stone-600 leading-relaxed">
          <section>
            <h2 className="text-xl font-semibold text-stone-900">1. Who we are</h2>
            <p className="mt-2">
              NoteSnap is a music app made by Corecentrallab. The product is NoteSnap and the site is
              notesnap.app. If you have any question about this policy or about your data, write to{" "}
              <ContactLink />. This policy is effective from 13 December 2026.
            </p>
            <p className="mt-2">
              NoteSnap has no account and no user profile. This policy describes everything the app
              sends anywhere.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-stone-900">2. Microphone</h2>
            <p className="mt-2">
              The app uses your microphone for three things: to identify the music playing around you,
              to let you hum or whistle a melody, and to run the tuner.
            </p>
            <p className="mt-2">
              <strong className="font-semibold text-stone-800">Song recognition.</strong> The clip you
              record is uploaded over HTTPS to our own server so it can be identified. It is not
              retained once the request has completed.
            </p>
            <p className="mt-2">
              <strong className="font-semibold text-stone-800">Hum, whistle or sing.</strong> Your
              recording is uploaded over HTTPS to our own server so the melody can be matched. It is
              not sent to any third party.
            </p>
            <p className="mt-2">
              <strong className="font-semibold text-stone-800">Tuner.</strong> The tuner runs entirely
              on your device. Nothing is uploaded.
            </p>
            <p className="mt-2">
              Your audio is never sold and is never used for advertising.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-stone-900">3. Camera</h2>
            <p className="mt-2">
              The camera is used for two things: to photograph your own sheet music, which is an import
              only and is kept on your device, and to record a practice video of you playing. Those
              captures stay on the device. The camera is used only while you are actively capturing.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-stone-900">
              4. Modern-song identification and AudD
            </h2>
            <p className="mt-2">
              For modern, in-copyright songs only, the clip is forwarded to a third-party
              music-identification service, AudD, solely to identify the track. This is the only path
              in which your audio reaches a third party.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-stone-900">5. Practice takes</h2>
            <p className="mt-2">
              Recordings you make are stored on your device only. They are not uploaded to our servers
              and they are not sold. You can delete them in the app, or by removing the app.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-stone-900">6. Usage events</h2>
            <p className="mt-2">
              The app generates a random install identifier and sends short usage events to our own
              endpoint — for example, that a recognition happened. We store that identifier and the
              event, and nothing else: no IP address, no location, no device user-agent.
            </p>
            <p className="mt-2">
              This data is pseudonymous, not anonymous. It is used for reliability and product
              improvement, never for advertising, and it is never shared.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-stone-900">7. Calendar and notifications</h2>
            <p className="mt-2">
              If you set a practice reminder, one event is written to your own calendar. Reminders are
              local notifications scheduled on the device. There is no push token and no remote push
              service.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-stone-900">
              8. Retailer and affiliate links
            </h2>
            <p className="mt-2">
              Tapping a retailer link, such as Sheet Music Direct or Musicnotes, opens a third-party
              site that follows its own privacy policy. The link may carry an affiliate identifier so
              that we may earn a commission. Those sites may set their own cookies after you open
              them. No account data and no take data is passed to them.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-stone-900">
              9. Security, retention and deletion
            </h2>
            <p className="mt-2">
              All network traffic uses HTTPS/TLS. Recognition audio is not retained. The install
              identifier and its events are retained for product improvement. You can delete local
              data in the app, or by uninstalling it. For any question about your data, write to{" "}
              <ContactLink />.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-stone-900">10. What we do not do</h2>
            <p className="mt-2">
              We do not sell personal data. We do not do advertising profiling. No crash or analytics
              SDK is bundled. There is no account, no location access and no access to your contacts.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
