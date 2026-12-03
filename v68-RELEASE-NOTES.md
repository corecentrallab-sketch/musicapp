# NoteSnap vc68 — release notes (0.1.59, versionCode 68)

Built from master `fc6a531`. Every OPEN and FIXED_UNPROVEN item in
`owner-recommendations.json` is carried below, either as fixed in this build or as
still open, so `recommendations.py check --notes v68-RELEASE-NOTES.md` is green.

The on-device test plan is the generated `v68-ONDEVICE-CHECKLIST.md` (21 steps).
Nothing in this file is a claim that a fix works on a phone — only the owner's
device pass can say that.

## Fixed in vc68 — first build that contains the fix (6)

- **R13 — a scan of something we do not hold must not dead-end.** The scanner
  rework (#258) lands in a build for the first time. The panel under the camera is
  an import surface: `scanFindView(page, typedTitle)` takes the page and the user's
  own typed title and nothing else. That title goes to the app's one search; a
  no-match offers candidates rather than a dead end.
- **R14 — offline / error message wording plus an Error details reveal.** One
  shared `DisconnectedNotice` component: the existing NoteSnap mark, "NoteSnap is
  disconnected from the internet", "To get the best from NoteSnap, connect to the
  internet", and a small "Error details" reveal. No gif (owner 12-01: wording
  only). Wired into `PurchaseWebView` — the one shell behind the family page, the
  piece page, History and Find-a-Piece — and the modern-song retailer surface now
  goes through that same shell, so the airplane-mode retailer tap has an error
  surface on the primary money path.
- **R15 — every error page gets an app message and a technical box.** One
  component, no per-screen wording: `DisconnectedNotice` takes
  title/body/retryLabel/secondaryLabel, the owner-locked offline copy stays
  byte-identical and stays the default, and every other surface's sentence lives
  in `src/services/errorSurfaces.ts`. Converted: score PDF won't open, score won't
  draw, full-screen score window with no score, Library PDF reader, tuner
  mic/decode failure, cloud sync failed pass, recognition error phase, and the
  app's own offline start. Guard `scripts/r15ErrorSurfaces.test.ts` (68
  assertions) also asserts that a non-offline line never claims the app is
  disconnected. Deliberately not converted: the hum and modern-search error
  modals (their copy is pinned by other guards), inline chips and cards, and the
  per-button Alerts in the cloud import/connect paths.
- **R20 — Delete in Library is findable.** Every Library row now ends in a
  visible 44 pt ellipsis trigger (`colors.border.control` #6F7A92, no new hex)
  that opens the same "Library item options" menu as before, with Rename, Share,
  Queue and Delete; long-press is kept as a shortcut, the row tap is unchanged,
  and Delete still asks before it removes anything. Guard
  `scripts/libraryRowMenuTrigger.test.ts`.
- **R23 — the diagnostics panel stops dumping raw timings at the user.** Stage
  timings, the server line, the probe explanation and the "Run the 3-minute
  decoder test" button now sit behind one "Error details" reveal that starts
  closed, and the card sits below the Done pill. The decoder's armed branch stays
  outside the reveal, so closing the panel cannot kill a running decode.
- **R24 — portrait and landscape on every device.** `App.tsx` now has one lock
  for every device (`ALL_BUT_UPSIDE_DOWN`); the old phone/tablet branch,
  `unlockAsync` and `PORTRAIT_UP` are gone. `src/services/landscapeLayout.ts` is
  the one rule for a short box and is wired into the full-screen score window,
  the ABC score view, the scanned viewer, the Library PDF reader and the practice
  video screen. Guard `scripts/r24Orientation.test.ts`. What this build settles is
  the tight case nobody has seen: a phone at roughly 800x360, with auto-rotate
  either on or off.

## Still open in vc68 — not fixed in this build (15)

Carried in the checklist; the owner's device answer decides whether they close.

- **R1** — full screen does not fill the screen. Untouched by vc68; no change.
- **R3** — Library score cut off in full screen. The cut-off work is in; whether
  the page now rotates and fills when the phone is turned sideways is unproven
  and is checklist step 2 (auto-rotate off).
- **R4** — the vc65 cut-off page and the empty full screen are one bug, so R3's
  single test also settles this, plus "is the old fixed strip still visible?".
- **R5** — the notation editor's score renders only partially. The third reader,
  untouched by vc67 and by vc68.
- **R6** — the footer obscures page text, app-wide. Not fixed in this build; the
  most repeated request in the three owner emails and still the largest layout
  item.
- **R7** — a 3-minute take reads only ~30 bars and does not say so. The honest
  coverage line is built and wired into the practice video screen, but the read
  itself still stops short of the full take, so D21's "notes must cover the full
  3 minutes before launch" is not met. Until it is, the app says the limit before
  the user records.
- **R11** — the result page is not a sales page. Not changed in vc68.
- **R12** — the retailer block is buried below the fold. Not changed in vc68.
- **R16** — D42 fires while music is audible 3-4 m away. The silence floor moved
  from -40 to -50 dBFS and it still fires; no further change in vc68, so expect
  it to happen again.
- **R17** — improve sampling sensitivity. Not started; it is the same capture
  behaviour R16 exposes.
- **R18** — error text is crammed and poorly spaced. The new error surfaces use
  the shared component's spacing, but no typographic pass was made in this build.
- **R19** — Home's card is the single point for the sheet music, and the "View
  Sheet music" button is hard to read. Not changed in vc68.
- **R21** — a Library take shows only the saved date, not the original recording
  date. Not implemented; the row still renders the saved date alone.
- **R22** — the scan page cannot be closed and loops back to the camera. A close
  path exists in source (`navigation.goBack()`), so this is device behaviour
  rather than a missing control; vc68 does not change it and the checklist asks
  the owner to try again.
- **R25** — the no-match dialog must offer a route to the buyer after the user
  names the piece. Not built. The recognition no-match still offers Try Again and
  Hum only. The retailer route must appear only on the results of the user's own
  search, never on the failed recognition — that rule is not bent in this build.

## Confirmed on a device on an earlier build (4)

- **R2** score rotates to landscape — passed on vc67 (Home, Piece Detail,
  Recognition).
- **R8** `pitch=0ms@server` is never a zero — passed on vc66.
- **R9** the coverage line does not repeat the take's own length — passed on vc66.
- **R10** the read step line is legible — passed on vc66.

## Known and not fixable (1)

- **K1** — "Heroes" by David Bowie is not recognised. AudD misses it and so does
  Shazam; no fingerprint database holds it. Not a NoteSnap defect. The honest
  answer is the modern-song affiliate route, which is what that path exists for.

## Not in this build, by decision

- The VSM affiliate fallback door is **not** added: the VSM search path is still
  unproven, so the app keeps Sheet Music Direct as the only retailer route.
- Play Billing stays off (no `com.android.vending.BILLING` permission, no SDK);
  the closed test ships with no purchase surface.
