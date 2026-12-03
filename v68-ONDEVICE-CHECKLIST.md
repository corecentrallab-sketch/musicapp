# NoteSnap v68 — owner device checklist

Every step carries the number of the recommendation it tests. Reply with the number and **Pass / Fail / NB** — a reply without the number cannot be recorded (`recommendations.py ingest` refuses it).

## Steps — 21 to test

1. **R1**  Full screen does not fill the screen
   - SHOULD SEE: "Page does not go to full screen when the full screen icon is tapped (only the page header and footer goes away and the page does not fill the screen as it should)"
   - from: v65 #2
   - note: Never fixed. vc67 did not touch this surface.
   - Result: Pass / Fail / NB

2. **R3**  Library score is cut off in full screen
   - claimed fixed in v67 — not yet seen on a phone, so re-test it
   - SHOULD SEE: "a score in the Library eg: fur Elise still is cut off... when clicked full score - the score is cut off and it is not displaying the full score either (this problem keeps recurring)"
   - from: v65 #4, v66 A4a
   - note: v67 #3 was ambiguous - 'Stays in portrait as Auto rotate is still off on the phone' then 'Pass.' later - so this CANNOT be marked PASS on that evidence, and the lead will not guess. v68 settles it with one unambiguous step: open a Library score (Fur Elise), tap full screen, then TURN THE PHONE SIDEWAYS. Report whether the page rotates and fills the screen. Auto-rotate stays OFF - the app itself must rotate the page. If it does not rotate, this is still broken. AMBIGUITY RESOLVED 12-01: the owner confirms the vc67 PHONE test ran with auto-rotate OFF, and vc67 pins phones to PORTRAIT_UP in App.tsx - so the Library reader COULD NOT rotate on that test. 'Stays in portrait as Auto rotate is still off' was therefore expected behaviour, not a failure, and the 'Pass' referred to the cut-off fix. Rotation was never testable on vc67. The v68 step now genuinely tests it, because the new lock forces rotation with auto-rotate off.
   - Result: Pass / Fail / NB

3. **R4**  The vc65 cut-off library page and empty full screen are the same bug
   - claimed fixed in v67 — not yet seen on a phone, so re-test it
   - SHOULD SEE: "The vc65 'cut-off library page' and 'empty full screen' are the same bug — both must be gone. REPORT IF: the library score still shows the old fixed strip."
   - from: v67
   - note: Same ambiguity as R3, same single test: Library score -> full screen -> turn the phone sideways. Also report whether the old fixed strip is still visible. If either is wrong, both are still broken - they are one bug. AMBIGUITY RESOLVED 12-01: the owner confirms the vc67 PHONE test ran with auto-rotate OFF, and vc67 pins phones to PORTRAIT_UP in App.tsx - so the Library reader COULD NOT rotate on that test. 'Stays in portrait as Auto rotate is still off' was therefore expected behaviour, not a failure, and the 'Pass' referred to the cut-off fix. Rotation was never testable on vc67. The v68 step now genuinely tests it, because the new lock forces rotation with auto-rotate off.
   - Result: Pass / Fail / NB

4. **R5**  Notation editor score renders only partially
   - SHOULD SEE: "Notation Editor - sheet music full screen but sheet music renders only partially again as a dead end as it cannot be read. It is obscured."
   - from: v67
   - note: The third reader — untouched by vc67.
   - Result: Pass / Fail / NB

5. **R6**  Footer obscures page text, app-wide
   - SHOULD SEE: "the page text again is obscured again by the footer in this fix. Repair this throughout the app for all pages to resolve properly for the user to read all pages so as they are not obscured."
   - from: v66 A4b + A5 NB, repeated v67
   - note: The most repeated request in the three emails.
   - Result: Pass / Fail / NB

6. **R7**  A 3-minute take reads only ~30 bars and does not say so
   - SHOULD SEE: "the 3 minute take only shows 30 bars... If only it is one minute - then it plainly needs to say so for the user. It reads very confusingly."
   - from: v65 #3 NB
   - note: The coverage line must state what was actually read.
   - Result: Pass / Fail / NB

7. **R11**  Result page is not a sales page
   - SHOULD SEE: "Make this page a sales page for the user to click through and buy as it's not making them click through to make a sale. Too many distractions/options on the page."
   - from: v66 C1 (Fail)
   - Result: Pass / Fail / NB

8. **R12**  Retailer block is buried below the fold
   - SHOULD SEE: "too much unnecessary text under the Get official sheet music button. The other retailers are at the bottom of the page almost out of the users sight. This sales page needs position fixing so the user will click through and buy."
   - from: v66 C3/C4 NB
   - Result: Pass / Fail / NB

9. **R13**  A scan of something we do not hold must not dead-end
   - SHOULD SEE: "a scan of something we do not hold must not dead-end"
   - from: v66 C5 (Fail)
   - note: Scanner rework merged (#258), not in a build yet.
   - Result: Pass / Fail / NB

10. **R14**  Offline/error message: NoteSnap wording + a technical-error button (gif REJECTED 12-01)
   - claimed fixed in v67 — not yet seen on a phone, so re-test it
   - SHOULD SEE: "Turn airplane mode ON. Open any piece and tap the retailer button (or 'Get the official sheet music'). Do NOT wait long: within about 12 seconds the dark page is replaced by a light panel with the NoteSnap mark, 'NoteSnap is disconnected from the internet', 'To get the best from NoteSnap, connect to the internet.', and a small 'Error details' at the bottom. Tap 'Error details' - one technical line appears. No gif. Same on the family page, History and Find-a-Piece. MODERN-SONG PATH IS NOT COVERED BY THIS BUILD - do not report it as failed, it is a separate fix."
   - from: v66 C7
   - note: DECIDED 12-01 (owner asked for the lead's recommendation and accepted it): WORDING ONLY, no gif. The offline screen is a dead end - the user needs what happened and what to do next, and motion does not help. R15 means every error surface gets the same treatment, so a gif would mean an animated asset on all of them at every density, on the launch-critical path where the tab engine is the real dependency. A gif can be revisited AFTER launch, on the offline screen only. COPY (locked): [existing NoteSnap icon mark, static, small] / 'NoteSnap is disconnected from the internet' / 'To get the best from NoteSnap, connect to the internet.' / a small 'Error details' reveal at the bottom. The bottom reveal is ONE shared component with R15 and R23 - build all three as one piece of work. BUILT 12-03, merged as 458de17 (PR #261, squash) - src/components/DisconnectedNotice.tsx, locked copy verbatim, no gif. Wired into PurchaseWebView (the one shell behind the family page, piece page, History and Find-a-Piece) with onHttpError added and a ~12 s onLoadStart/onLoadEnd timer for the load that never errors; PieceDetailScreen no longer returns silently on an empty URL. Lead re-ran the full test:tier1 chain: EXIT=0, last suite RowMenu passed. NOT COVERED: ModernSongInterstitial.tsx:204 mounts its own WebView with no error handling, so the modern-song retailer tap is STILL blank offline - the primary money path. Follow-up delegation running 12-03. STILL UNPROVEN ON A DEVICE: the airplane-mode tap on each surface. v68 step must ask for it.
   - Result: Pass / Fail / NB

11. **R15**  Every error page needs an app message and a technical box
   - claimed fixed in v68 — not yet seen on a phone, so re-test it
   - SHOULD SEE: "Airplane mode ON, then close NoteSnap completely and open it again. The launch screen shows the NoteSnap mark, 'NoteSnap is disconnected from the internet', 'To get the best from NoteSnap, connect to the internet.', a 'Try again' pill and 'Continue offline'. Tap 'Continue offline' - the app opens normally and your Library still reads offline. Tap 'Error details' - one technical line appears. THEN THE OTHER SURFACES: in the tuner, start a take with the microphone blocked (another app holding it, or microphone permission off) - the page must say 'NoteSnap could not take a reading' in its own words, NOT the internet sentence, with its own Error details and a Try again that re-runs the take. With airplane mode ON, run a cloud sync - the provider card shows 'NoteSnap could not finish that sync' with a retry, not a pop-up."
   - from: v66 D6 NB
   - note: DONE IN BUILD v68 (merge 32c663c, PR #266). One component, no per-screen wording: DisconnectedNotice now takes title/body/retryLabel/secondaryLabel, the owner-locked offline copy stays byte-identical AND stays the default, and every other surface's sentence lives in src/services/errorSurfaces.ts. Converted: score PDF won't open, score won't draw (AbcScoreView had no failure callback at all - a broken score was a silent blank box), full-screen score window with no score, Library PDF reader (its Alert is gone), tuner mic/decode failure, cloud sync failed pass (a real state with a retry, not a dismissable Alert), recognition error phase, and the app's own offline start. Guard: scripts/r15ErrorSurfaces.test.ts, 68 assertions, 6 mutation probes, and every non-offline line is asserted NOT to mention the internet, the network or being offline - a mic failure must never claim the app is disconnected. DELIBERATELY NOT CONVERTED: the hum and modern-search error modals (their copy is pinned by the modernRetailerInterstitial/frontDoor guards - a separate guard change), inline chips and cards, and per-button Alerts in the cloud import/connect paths. NOT PROVEN ON A PHONE YET.
   - Result: Pass / Fail / NB

12. **R16**  D42 fires while music is audible 3-4 m away
   - SHOULD SEE: "D42... music on a speaker 3-4 m away, loud but distant... you must NOT see 'move closer to the music' — Fail on Bryan Ferry, 'More than This'"
   - from: v67 #4
   - note: Silence floor moved -40 to -50 dBFS, still fires.
   - Result: Pass / Fail / NB

13. **R17**  Improve sampling sensitivity
   - SHOULD SEE: "improve sensitivity of sampling for the next build to avoid this error again"
   - from: v67 NB
   - Result: Pass / Fail / NB

14. **R18**  Error text is crammed and poorly spaced
   - SHOULD SEE: "Error text is poorly spaced apart and crammed into the page. Fix this for next build."
   - from: v67 NB
   - Result: Pass / Fail / NB

15. **R19**  Home: the card is the single point for the sheet music
   - SHOULD SEE: "remove the button and make the card be the single point for the sheet music as it already describes the details"
   - from: v66 A1 NB
   - note: The 'View Sheet music' button is hard to read.
   - Result: Pass / Fail / NB

16. **R20**  Delete in Library - tap the ... button on the row
   - claimed fixed in v67 — not yet seen on a phone, so re-test it
   - SHOULD SEE: "Every Library row now ends in a visible ... (three dots) button. TAP IT - do not press and hold. A menu opens with Rename, Send to cloud, Share and Delete. Tap Delete; it asks 'Remove "<title>" from your library?' - confirm, and the row disappears. Long-press still opens the same menu as a shortcut."
   - from: v66 B1 NB, v67
   - note: OWNER EMAIL 12-01 11:42: 'Make sure that you add the delete option in library ... into next build.' He cites the v65 on-device email as the source. FINDING - THE FEATURE ALREADY EXISTS AND ALREADY SHIPPED IN vc67. It is NOT missing. Verified in source: src/screens/LibraryScreen.tsx renderItem() is the SINGLE row renderer for every Library item kind (pdf / scanned / abc), and line 313 gives every row onLongPress={() => showItemMenu(item)}. showItemMenu() (:233) is an Alert titled 'Library item options' containing Rename, Share, Queue and 'Delete' (:274) -> confirm 'Remove "<title>" from your library?' (:277-279) -> removeLibraryItem (:286). git show c922dc6:src/screens/LibraryScreen.tsx confirms all of it is inside the vc67 build. It was added in f224d3e (Phase 4a, file import + local library) - long before vc65. SO THIS IS A DISCOVERABILITY DEFECT, NOT A MISSING FEATURE. The owner's own original words were 'Suggest press and hold file to delete function' - we built exactly that, and he still could not find it on vc67. Press-and-hold has NO visible affordance: no icon, no hint, no chevron; the accessibilityLabel does not mention it either. A hidden gesture the owner himself proposed is still invisible in practice. NOTE ON PROVENANCE: the v65 on-device email the owner cites does NOT contain a delete item - its seven steps are version stamp, full screen, long take, library score, the read, server read, tuner. So the request did not come from that email; it does not change what we do about it. THE FIX (for the next build): make the existing menu VISIBLE. A trailing affordance on every row that opens the same showItemMenu, long-press kept as a shortcut, the existing confirm Alert kept (a destructive action must stay confirmed), 44pt target, #6F7A92 around the tappable per the design system, no new literal hex. This also surfaces Rename / Share / Queue, which are hidden for the same reason. BUILT 12-03, merged as d8a1fd6 (PR #260, squash). Every Library row now ends in a visible 44pt ellipsis trigger (colors.border.control #6F7A92, no new hex) opening the same showItemMenu; onLongPress, the row tap and the delete confirm Alert untouched. Guard scripts/libraryRowMenuTrigger.test.ts is LAST in the test:tier1 chain and passes: 'the long-press still opens the same menu', 'the menu still offers Delete', 'delete still asks before it removes anything', 'both affordances open the one showItemMenu'. Lead re-ran the whole chain: EXIT=0. Engineer proved the guard bites by no-op'ing the trigger onPress (3 failures), then restoring. STILL UNPROVEN ON A DEVICE: does the owner SEE it and find Delete in two taps? That is the whole point of the fix - v68 checklist step 16 must ask him to tap the ellipsis on a Library row, not to long-press.
   - Result: Pass / Fail / NB

17. **R21**  Library take shows only the saved date, not the original
   - SHOULD SEE: "The saved old take now saved in library shows only today's date and not the date when the original recording was taken. In library it should also show the original date as well as the date it was saved into library for look back reference."
   - from: v66 B6 NB
   - Result: Pass / Fail / NB

18. **R22**  The scan page cannot be closed — it loops back to the camera
   - SHOULD SEE: "the open page for scanning is difficult to close as it keeps looping back to take a photo. Cannot close page. Even when pressing the top back button. Repair this next build."
   - from: v66 B6
   - Result: Pass / Fail / NB

19. **R23**  The diagnostics panel dumps raw timings at the user
   - claimed fixed in v68 — not yet seen on a phone, so re-test it
   - SHOULD SEE: "Open Record your practice and finish a take, then scroll to the bottom of the review page. The timings block (total/upload/unpack/pitch/build/draw), the server line, the decoder-probe explanation and the 'Run the 3-minute decoder test' button are NOT visible any more. There is one small 'Error details' line at the bottom - tap it and the timings appear, tap again and they hide. The Done pill sits above it, not below."
   - from: v65 screenshot uploads/v65-device-result.png + v66 C7
   - note: DONE IN BUILD v68 (merge 2e66a49, PR #265). The whole technical body - stage timings, the server line, the probe explanation and the 'Run the 3-minute decoder test' button - sits behind ONE 'Error details' reveal that starts closed, reusing the R14 reveal wording rather than inventing a second one. The card moved below the Done pill, which is where the owner asked for it. The decoder's armed branch sits OUTSIDE the reveal, so closing the panel cannot kill a running decode. Guard: theProbeIsBehindOneReveal in vc60Contract.ts plus four mutations in vc60DecoderProbe.test.ts. NOT PROVEN ON A PHONE YET.
   - Result: Pass / Fail / NB

20. **R24**  The app must work in BOTH portrait and landscape, on every device
   - claimed fixed in v67 — not yet seen on a phone, so re-test it
   - SHOULD SEE: "users need to be able to use landscape - especially on tablets | it should do both portrait and landscape easily"
   - from: owner messages 2026-12-01 (two)
   - note: SCOPE (owner 12-01, two messages): both orientations, every device, and it should just work. DONE AND VERIFIED 12-01 (968fe5b): App.tsx has ONE lock for every device - lockAsync(APP_ORIENTATION_LOCK) = ALL_BUT_UPSIDE_DOWN. The tablet/phone branch is gone; unlockAsync and PORTRAIT_UP are never called. New src/services/landscapeLayout.ts (screenChrome / mediaHeightFor) is the one rule for a short box. Wired into 5 surfaces: FullScreenScore, AbcScoreView, ScannedViewerScreen, PdfViewerScreen, PracticeVideoScreen. Guard: scripts/r24Orientation.test.ts, position 123 of 124 in the test:tier1 chain, and it BITES - the old tablet branch and a fixed 220dp video frame both fail it. The lead re-ran the full chain himself; green. THE GAP THAT IS STILL OPEN: 21 screens exist, only 4 read the landscape rule. Because the lock is now app-wide, the other 17 ROTATE INTO A PORTRAIT LAYOUT. Before this change phones never rotated, so nothing could look broken sideways; now they can. This is the difference between 'it rotates' and 'it works easily', and the owner asked for the second. HELD AT 83% COMPUTE (owner 12-01) - the remaining-screen pass is NOT started. Cheapest path when compute frees: one build, one device pass in landscape, fix only the screens the owner actually finds broken - rather than adapting 17 blind. Needs a device in both orientations to prove. OWNER DEVICE OBSERVATION 12-01: 'Confirming that NoteSnap works well flipping from Portrait to Landscape mode on Vc67.' IMPORTANT - this is evidence about LAYOUT, not about the lock. vc67 is c922dc6, which still has the OLD code (phones PORTRAIT_UP, tablets unlockAsync), so it cannot prove the fix. It proves something narrower and valuable: on whatever device the owner used, landscape rendering survived. If that was a TABLET with auto-rotate on, then unlockAsync did rotate it and ALL 21 screens were exercised sideways and looked right - which would mean the 17-screen worry is overstated and the remaining pass is much smaller than feared. If it was a PHONE, vc67 pins to portrait and the only surface that can flip is the full-screen score window. DEVICE STILL UNKNOWN - asked the owner 12-01. RESOLVED BY THE OWNER 12-01: 'I checked it on my tablet... Portrait to Landscape works well on tablet.' On vc67 the phone test had auto-rotate turned OFF (our own instruction for the device pass), which is exactly why the phone never rotated. The tablet had auto-rotate ON, so unlockAsync did work there and ALL screens were exercised sideways - and they looked right. WHAT THAT MEANS: the layout worry is largely overstated. The screens do survive landscape. The remaining risk is narrower and specific - a TABLET in landscape is 1280x800 (plenty of height) but a PHONE in landscape is about 800x360, which is the genuinely tight box and has never been seen. So the big 17-screen pass is probably NOT needed; a phone-in-landscape pass is. NEXT CHEAPEST STEP: one build with the fix, then the owner tests the PHONE in landscape with auto-rotate OFF - because the new lock forces rotation regardless of that switch. That single test either closes R24 or names the handful of screens that actually break. DEVICE RESULT 12-01 (vc67, auto-rotate now ON): PHONE LANDSCAPE = FAIL - only portrait works. TABLET landscape<->portrait = PASS. THIS FAIL IS EXPECTED ON vc67 AND CONFIRMS THE DIAGNOSIS. vc67's App.tsx calls lockAsync(PORTRAIT_UP) for every phone. That is an APP-LEVEL lock and it OVERRIDES the phone's auto-rotate switch - so turning auto-rotate on cannot possibly help. The owner just proved the lock is the cause, not the system setting. IT CANNOT JUDGE THE FIX. The fix is 968fe5b (one ALL_BUT_UPSIDE_DOWN lock for every device, phone branch deleted) and NO BUILD CONTAINING IT HAS SHIPPED. vc67 predates it. So this FAIL is the before-picture, not evidence against the after. WHAT IS STILL UNPROVEN: whether a phone at roughly 800x360 - much tighter than a tablet's 1280x800 - renders properly sideways. The tablet PASS says the layouts hold when there is room; the phone is the tight case nobody has seen. Next: build 968fe5b, retest the phone in landscape with auto-rotate ON (and again with it OFF - the fix must work either way).
   - Result: Pass / Fail / NB

21. **R25**  The no-match dialog must offer a route to the buyer, after the user names the piece
   - SHOULD SEE: "Fix it. (owner 12-01, approving the lead's recommendation on OPEN-ITEMS A1)"
   - from: owner approval 2026-12-01 of the A1 recommendation
   - note: THE DEAD END: recognition fails on a modern song and the only options are Try Again and Hum. No retailer, no way to name the piece. That is the highest-intent moment in the app - someone is holding a phone up to music they want to play - answered with nothing. THE RULE THAT MUST HOLD: the retailer route appears ONLY on the results of the user's own search, never on the failed recognition. No 'Get the sheet music for this' button, no CTA implying the app identified the song. Recognition failed; the app does not know what it is and must not imply otherwise. That is the C5 rule the owner killed 11-28, and it does not get a new hat here. SHAPE: 'We couldn't identify that.' -> [ Search by name ] [ Hum it ]. The search is the one the scanner already has (scanFindView / scanFind.ts, type-a-name); reuse it, do not build a second. Retailer CTA on the results, so affiliate_cta_viewed / affiliate_cta_clicked keep measuring it. SAME COMPONENT as the N8 no-match card - build once.
   - Result: Pass / Fail / NB

## Confirmed working on a device — no need to re-test (4)

- **R2** Score does not rotate to landscape — passed on v67 (2026-12-01)
- **R8** pitch=0ms@server — never a zero — passed on v66 (2026-11-28)
- **R9** Coverage line must not repeat the take's own length — passed on v66 (2026-11-28)
- **R10** The read step line — how to see it — passed on v66 (2026-11-28)

## Known and not fixable — expect this to still happen (1)

- **K1** Heroes by David Bowie is not recognised — AudD misses it — and so does Shazam. No fingerprint database holds it. Not a NoteSnap defect; the honest answer is the affiliate route, which is what the modern-song path exists for.
