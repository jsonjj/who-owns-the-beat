# Verification record — December 12, 2026

## Local release verification

Environment: macOS, Node 24.22.0, npm 11.19.1, pinned dependencies/lockfile, actual SQLite 13.2.0 adapter and SQLite 3.54.1. Browser tests use real headless Chromium through Playwright 1.66.0. No participant records or external musical works were used.

- `npm run lint`: pass.
- `npm run typecheck`: pass.
- `npm run build`: pass.
- `npm test`: **55 tests passed across 9 files**, no skipped tests. Includes exact rational score/rounding math, exhaustive small team partitions, randomized invariants, real Socket.IO mixed 4/5/6 workshop, schema/authorization/privacy/foreign-room protections, co-host/projector revocation, token recovery, SQLite restart, editing after an expired server deadline without automatic transition, real WebAudio synthesis/rendering/transport and launch diagnostics.
- `npm run test:e2e`: **7 browser scenarios passed**. Desktop/360px phone/640px landscape, keyboardSpace/focus/native dialogEscape, reduced-motion and axe checks; actual host+player+QR/projector/reload; explicit local practice editing/audio; same-page hash join/host navigation and reload; and **16 independent browser contexts (host plus 15 players)** completing a full mixed 4/5/6 game through ended.
- Complete browser path authors all 12 source tracks using actual editors, including combined-role tabs and private drafts; exercises pause/extend/resume, three remixes, three publisher releases, normalized classroom playback, stopping the previous browser on output handoff, and a downloaded RIFF/WAVE file,15 UI ballots, separate charts/ownership/history, three facilitator drafts with majority approvals, gallery/aggregate and conserved actual-person payout comparisons.
- `npm run build:pages`: pass with repository base path and relative asset loading. Actual public Pages status is recorded by the deployment workflow, not inferred from a local build.
- `npm audit --omit=dev`: **zero known vulnerabilities** at verification. A patched ws 8.23.0 override resolves the audit finding present during initial dependency installation.
- Production startup on loopback test port 3200 and `PORT=3200 npm run check`: pass, compatible health protocol. Test instance stopped after verification. No public tunnel or firewall/router change.
- Original specification remains unchanged, blob028ce3f3eccd8553b3c70d74a875eb6de8027e65.

## December 12 experience simplification

New regressions were observed failing against the previous screens before implementing the change. Browser checks cover one-click practice entry, role/phase-specific presentation, optional sound controls with working edits, one-click audio enabling, a single remix save/select action, optional exact allocation inputs, reviewer suggestions/approval, a credit-everyone shortcut, host setup disclosures, and confirmed local practice reset. The full mixed 4/5/6 multiplayer game still traverses each live briefing and host-controlled transition. Pure tests cover next-action wording, role-specific instructions and practice-only transition counts. Keyboard skip navigation remains visible when focused and clipped otherwise.

At the same 360px viewport, the synthetic solo editor capture fell from 6,048px tall to roughly 1,800px; exact height varies with visible notices and viewport. The editor is the first workspace; mixing, planning, detailed sound settings and feedback remain accessible on demand. Original visual identity, backend permission/scoring rules and audio synthesis remain unchanged. The measurements below are the prior December 10 local load rehearsal; CI repeats both load scenarios on each verified push.

## December 12 guided journey verification

Rehearsed on the development Mac with Node 24.24.0 and the pinned lockfile. The existing staged-learning mechanics are preserved; advanced actions are separate screens rather than removed.

- Lint and TypeScript: passed.
- Unit, integration and browser-audio tests: **60 passed across 9 suites**. The earlier client-only finish mock was replaced by actual server-command assertions for failed stale saves, combined-role readiness, consumed drafts and stale phase readiness.
- Playwright: **7 passed** (40.9 seconds). Includes accessible landing at desktop/360px/landscape, invited alias-only join, rejoin, own-studio and read-only projector, private editor recovery after reload, keyboard editing and focus, hash navigation, complete solo create-to-ending/revisit/reset, focused host setup, and a complete live mixed 4/5/6 classroom with 15 participants, host and separate projector. The latter uses the real source/remix/release editors, combined roles, planning, audio handoff and RIFF/WAVE export, ranked ballots, separate reveals, suggestions, exact allocations, majority approval and person-level money conservation.
- Both normal and repository-base Pages production builds passed. Pages build output was isolated from the normal local server build.
- Both real 60-client simulations completed through ended with no disconnects. 10 studios of 6: 313 commands, 7.73 s, median/p95/max ack 135.27/957.10/1006.93 ms. 15 studios of 4: 368 commands, 6.28 s, median/p95/max ack 176.78/902.25/964.66 ms. These were concurrent development-machine load measurements, not isolated venue performance guarantees.
- Inspected synthetic mobile/desktop sequencer, landing and projector screenshots; tightened the mobile header, differentiated activity and editing menus, and made desktop completion controls non-sticky so all notes remain visible. Updated screenshots are under docs/qa-screenshots.
- Still required before the classroom: physical phones, actual venue Wi-Fi, Safari/iOS and speaker/projector rehearsal. GitHub Pages deployment is a separate remote verification, not implied by local builds.

## December 12 readability and interaction pass

- Increased regular button minimum height to 52px, primary actions to 58px, note pad targets to at least 48px, and form inputs to 54px. Increased ordinary button text to 16px, primary text to 18px, and instructional text contrast. Compact navigation exceptions preserve a 48px touch target.
- Removed redundant objectives and solo navigation, hid irrelevant one-studio selectors and harmony paging, kept detailed history and payout explanations available on demand, and made release identity and credit editable from review.
- Corrected combined-role completion indicators, hash-router skip navigation, stale solo playback after reload, solo redesign submission gating, stopped-queue track selection, and private preview interruption of classroom playback. Allocation previews do not compute hypothetical payouts for invalid totals.
- Lint/typecheck, 60 tests across 9 suites, and 7 Playwright scenarios passed (57.5s). The full mixed-size 15-participant live game and the complete solo journey passed using independent test sessions.
- Automated usability snapshots of 32 screen states at desktop, projector and phone widths (including 320px) inspected 396 enabled visible buttons. No measured button under 48px in either dimension or below 15px text, no primary button under 56px high, no sampled main paragraph/heading/label/caption under 14px, no page-width overflow, and no axe WCAG 2.1 A/AA or WCAG 2.0 A/AA findings in those states. These are scoped automated checks, not a complete accessibility certification. Representative screenshots were visually reviewed.
- Solo practice playback/reload, preset apply/cancel, example payouts, and private preview isolation have explicit browser regression checks. Production Pages-base build passed. Both 60-client load scenarios completed through ended with zero disconnects: 10x6 in 4.47s (p95 676.47ms) and 15x4 in 5.89s (p95 841.32ms). Physical-device and venue checks remain required.

## Historical measured 60-client rehearsal

`npm run test:load` uses independent real Socket.IO credentials/connections and a temporary SQLite DB. The two original scenarios completed every phase, ballots, proposals and payout-conservation checks through ended. Historical local measurements:

| Lineup | Commands | Total | Median ack | p95 ack | Maximum ack | Disconnects |
|---|---:|---:|---:|---:|---:|---:|
|10 studios × 6 players|313|2.26s|48.67ms|327.22ms|350.98ms|0|
|15 studios × 4 players|368|3.12s|87.76ms|440.57ms|471.35ms|0|

RSS is measured for a **combined server + 60 simulated-client Node process**, not isolated server memory: first scenario baseline 118.05MiB / peak 512.58MiB; second baseline 806.22MiB / peak 817.16MiB. Allocator memory from the first scenario may remain in the second baseline. These are local burst-load results, not a guarantee for every Mac or classroom network. Coalesced peer broadcasts 24 ms preserve immediate initiating-client state/acks and avoid redundant full-room fanout; phase/playback changes broadcast immediately.

## Extended burst-load rehearsal (December 27, 2026)

The default `npm run test:load` now runs four isolated workshops with distinct credentials, concurrent loopback WebSocket connections, independently created temporary SQLite databases and synthetic aliases. Every client reaches the ended phase; all participant ballots, studio results and individual payouts are asserted. Choices are spread across studios and the complete fictional $3,000 pot is conserved; every studio receives a positive award in these test ballots.

| Players / lineup | Commands | Total | Median ack | p95 ack | Maximum ack | Disconnects |
|---|---:|---:|---:|---:|---:|---:|
| 30 / 6 × 5 | 179 | 1.36s | 36.87ms | 141.59ms | 189.26ms | 0 |
| 60 / 10 × 6 | 313 | 3.74s | 88.01ms | 602.61ms | 637.13ms | 0 |
| 60 / 15 × 4 | 368 | 5.41s | 178.50ms | 833.57ms | 902.84ms | 0 |
| 90 / 15 × 6 | 458 | 7.95s | 177.93ms | 1378.80ms | 1463.22ms | 0 |

Reproducible single-profile command: `npm run test:load -- 15x6`. A fresh standalone 90-player repeat also completed successfully in 8.24s (median/p95/max acknowledgment 242.90/1143.72/1221.96ms), with zero disconnected players and total awards of exactly $3,000. Its combined server-plus-synthetic-clients Node RSS rose from 92.84 MiB to a sampled peak of 604.13 MiB. This is **not** isolated production server memory. These results are local burst-load observations, not a guarantee for classroom Wi-Fi, physical-device rendering, or audio hardware; the test uses the authoritative socket protocol, not 90 browser tabs.

An independent edge-condition rehearsal, `npx tsx scripts/stress-edge.ts 90`, also passed: 90 participants plus one spectator, 246 commands in 5.4s (median/p95/max acknowledgment 76/101/102ms), 30 duplicate browser-session connections, wave reconnect of all 90 participants, 45 help requests, and 18 concurrent edit conflicts. The harness asserts capacity, role, privacy, and authority boundaries; it accepts 30, 60 or 90 participants. It also uses a throwaway SQLite database and synthetic sessions, not the presenter's room.

## Discovered and repaired issues

Resolved dependency advisory, mismatched audio/editor instrument IDs and harmony validation, stale entity-revision overwrites, public read-only mutation loophole, immediate revocation/disconnection, mutable shareURL through a forged Host header, mobile overflow/artwork contrast and pattern ARIA, blocking toast, per-page audio-output isolation and immediate handoff stop, room-deletion acknowledgment ordering, premature offline voice cleanup truncating quiet effect tails, StrictMode invite double redemption, comparison selection/test locator issues and source/render transport transitions. Regression tests cover security and state fixes. Audio tests wait on actual audio-clock progress and check precise scheduled frequencies/boundaries; native DSP rendering equality uses both a sub-¼ PCM16 quantum peak tolerance and 1e-7 RMS tolerance, not a false bit-identical rendering claim.

## Manual checks still required

No physical second-device, iPhone/iPad, actual Safari, Bluetooth, speaker output or institutional Wi-Fi rehearsal was performed by these automated tests. A 360px/landscape browser viewport is not a physical phone test. Perform the README venue checklist before class. Public HTTPS tunneling requires the presenter's explicit runtime choice; a stable event URL/account/domain is not provisioned automatically. Balancing above 12 participants is a tested deterministic heuristic, not a proven globally optimal assignment. Public source/specification can reveal the concept to deliberate readers. Browser-only practice does not promise a cold offline visit without loading the app. The open practice tab was inspected read-only; interaction testing used isolated synthetic Playwright sessions rather than the presenter’s saved practice.

Screenshots in `docs/qa-screenshots/` contain only explicit practice or synthetic test participants. A full-browser comparison screenshot is retained under ignored `test-results/` during local QA. CI runs fresh checkout/install, lint/types/unit/integration/audio/browser/load/build/Pages-build checks and retains failure evidence.


## December 12 contrast regression pass

A real GitHub Pages-style static build reproduced the unreadable saved-practice button at 1.05:1: the practice-entry container removed the primary background but left dark primary text. Paired foreground/background variants now cover normal, hovered, pressed, disabled, danger and light-surface controls. Disabled labels no longer lose contrast through group opacity. Placeholder contrast and artwork text over decorative shapes were strengthened.

- The published practice landing regression passed for new practice, saved practice, hover, focus and mobile.
- 8/8 Playwright scenarios and 60/60 unit/integration/audio tests passed. TypeScript and lint passed.
- The expanded contrast audit produced 215 screen/interaction snapshots and 7,193 text measurements, with zero failures or unmeasured entries among the sampled text. Minimum measured contrast was 4.96:1, above the 4.5:1 target. The original Continue my practice button now measures 8.64:1 (10.08:1 hovered).
- The audit includes main journeys, secondary editor and host screens, dialogs, disabled controls, six artwork palettes, and forced hover/focus/active states. The published screenshot is docs/qa-screenshots/pages-saved-practice.png. This is a scoped Chromium contrast audit, not a guarantee for every browser, OS-native widget, or unvisited combination of app state.

## December 29 large-class usability and capacity pass

The default 30/60/60/90-player load profiles and independent 90-player mixed studio stress-edge test completed again (zero disconnected clients at the end of each full game, exact $3,000 award conservation). The 90-player default repeat had median/p95/max acknowledgment times of 217.57/1124.70/1200.96ms; the 246-command edge rehearsal had 75/101/103ms. These are local synthetic observations, not production network latency.

After building the updated frontend, `npm run test:load -- 15x6 20x6 --browser` also exercised real Chromium sessions at 320×700 and 1280×800 in the ongoing large room: page through 14 or 19 eligible releases, search a title on a later page, select it, confirm the runner-up search resets and excludes the first choice, submit the ballot, and check horizontal overflow and page errors. Two browser sessions per scenario supplement the protocol clients; the full roster is not rendered in separate browsers.

| Participants | Studios | Protocol commands | Completion | Ballots | Awards | Ack p95 |
| --- | --- | --- | --- | --- | --- | --- |
| 90 | 15 | 458 | 10.03s | 90 | 15 positive, $3,000 total | 1,337ms |
| 120 | 20 | 603 | 15.60s | 120 | 20 positive, $3,000 total | 2,005ms |

Both profiles reached ended and had zero disconnected clients. Browser interaction checks passed at both sizes with zero horizontal overflow. The 120-player profile is the server's configured maximum, not a recommendation to exceed the default 90-player workshop size without a venue rehearsal. Concurrent updates at capacity take longer; real Wi-Fi and devices still need preflight.

The UI change adds a searchable track list with result ranges, a clear search action and correct host-judging instruction; a host studio/participant filter with help-request awareness and direct recovery actions; studio readiness on completion and live help-request status; and an explicit return-to-first-track action at the end of the listening queue. TypeScript, lint, 71 unit/integration/audio tests and all 12 Playwright scenarios passed. The 320px empty ballot-search screen passed the scoped contrast, tap-target, accessibility and overflow checks.

## December 29 guided redesign, editor and presenter improvements

The redesign review now summarizes money, decision power/reuse and public credit ahead of the personal before/after payout, decision power and credit preview. The optional comparison guide previews three proposed models without changing a draft; the normal share, approve, majority and submit commands remain unchanged. Teammate payouts are expandable in review and visible with exact before/after values when choosing a money split. The final comparison includes paired proportional bars. The first browser pass caught a review summary pushed out of the viewport; the summary was moved above the impact card and the complete browser suite was rerun.

The editor exposes redo beside undo, keyboard history and playback shortcuts, optional supported-device vibration, and a listen/stop control in editing tools. Shared studio contribution cards do not expose private drafts. Mix previews highlight actual transport steps and let the user stop playback. The presenter guide shows stage instructions and a pace estimate only when at least two completions over five seconds have been observed; it never advances the workshop. The downloadable report contains aggregate counts, awards and combined rules, not participant aliases, individual ballots or private drafts.

Validation:
- 72 unit, integration and real Chromium audio tests; all 12 Playwright scenarios passed, including 15 independent browser participants with mixed 4/5/6 studios, new keyboard redo/undo checks and the redesign comparison guide. The new guide and review screens passed scoped accessibility, contrast and overflow checks.
- 120 players/20 studios, 603 protocol commands, 120 ballots, 20 positive awards totaling exactly $3,000, zero final disconnections; real 320px and 1280px ballot checks passed with no horizontal overflow. The local p95 acknowledgment was 2,356ms during the concurrent QA run. The 90-player recovery and edit-conflict rehearsal passed again (246 commands).
- `npm run rehearsal` creates an isolated local simulated workshop with 15 players and distinct original synthesized tracks; the host retains control of stage transitions. The automated headed-workflow equivalent `npx tsx scripts/load.ts 3x5 --rehearsal-check` uses real Chromium host controls through all phases, visits the presenter guide, verifies aggregate report contents and checks mobile report overflow. Final repeat: 15 ballots, 3 positive awards totaling $3,000, no disconnections. Production build and lint passed after the final report layout improvement.
- No real iPhone, Android vibration hardware, physical speakers or venue Wi-Fi were available; physical-device preflight and actual classroom rehearsal remain required. The synthetic rehearsal is not a second live workshop and does not expose a public join URL.
