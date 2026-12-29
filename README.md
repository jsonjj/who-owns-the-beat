# Who Owns the Beat?

A live classroom music workshop about creativity, recognition, control, and compensation. Studios of **4–6 people** make original synthesized music, remix and publish it, listen and vote, discover fictional industry rules, then collectively redesign them.

All music-industry rights, credits, contracts, and money in this game are fictional. Actual creative contributions are recorded separately. No account, microphone, uploaded samples, paid service, or cloud database is required. Some unequal game rules are intentionally disclosed in stages. Participants may use aliases, participate without sound, or spectate.

## Quick start on your Mac

Requires **Node.js 24.x** and npm. The build is tested against the pinned dependencies in `package-lock.json`; do not replace `npm ci` with uncontrolled dependency upgrades before a workshop.

```bash
git clone https://github.com/jsonjj/who-owns-the-beat.git
cd who-owns-the-beat
npm ci
npm run build
npm start
```

Open **http://localhost:3000/**. Choose **Host a workshop**. On first startup the server prints a private host setup key once and saves it in `.data/host-key`. For subsequent launches, read that file locally:

```bash
cat .data/host-key
```

Keep it private. Participants need only the QR link or room code, not your key. You can instead set `HOST_SETUP_SECRET` in your local `.env` (never commit it). Host sessions, co-hosts, players, and projector displays each receive independent credentials. A room code alone cannot control a workshop.

The production server serves the complete frontend and multiplayer backend from one origin. Default binding is **127.0.0.1**, available only on your Mac. Stop with **Ctrl+C**; sessions persist for recovery. No tunnel or other public exposure starts automatically.

## One-command workshop on macOS

Install Node 24, npm and cloudflared once, then run `npm run workshop` in this checkout (or the local `workshop` shortcut if installed). This launcher explicitly starts a temporary public HTTPS tunnel, updates a clean main branch by fast-forward only, installs locked dependencies/builds when needed, verifies the reachable public HTTPS app, opens the local host page (so hosting is not dependent on the temporary public DNS name), copies the private host key to the clipboard, and keeps the Mac awake. Choose **Host a workshop**, paste the key, create your room and share the participant QR code. No key is embedded in links or printed by the launcher. Keep the terminal open and stop with Ctrl+C; both launched services shut down. The app stays bound to loopback and existing session data stays in its normal data directory.

The host page uses localhost; its participant QR points to the verified public HTTPS URL. Newly issued names can take time to resolve on some networks; test on a phone before sharing. The URL changes each time the quick tunnel restarts. Rehearse on the venue network and test from a phone on cellular data. Quick tunnels have no uptime guarantee; a named tunnel is preferable for a critical event. The launcher refuses to overwrite local Git changes or use an occupied port. If you have already rehearsed this specific build and want to skip the Git update, use `npm run workshop -- --no-update`. For automation, `--no-open` and `--no-copy` suppress browser and clipboard actions.

## Rehearse with simulated classmates

To practice hosting without organizing a real class, run:

```bash
npm run rehearsal
```

This builds the current app and opens a separate local Chromium presenter window with 15 simulated players in three five-person studios. Wait for the terminal to say the current activity is ready, then use the host buttons to advance at your pace. The simulated classmates make different original tracks, vote and submit proposals, while you operate the real presenter controls. No live room, public tunnel, private setup key, or participant data is used. Listen to releases yourself during the listening activity; the simulation does not control the host's speakers. Close the rehearsal window to stop; the temporary database is removed. For a different room size, e.g. `npm run rehearsal -- 6x5`. Install Chromium first with `npx playwright install chromium` if it is missing.

The presenter guide includes current talking points and a rough activity pace estimate when enough progress has been observed. At the end, the Workshop summary downloads aggregate counts and combined policy decisions without individual ballots or student aliases.

## Development and verification

```bash
npm run dev             # server + Vite middleware hot reload at localhost:3000
npm run lint
npm run typecheck
npm test                # domain, real sockets, real browser audio and diagnostics
npx playwright install chromium
npm run build
npm run test:e2e        # independent browser sessions and accessibility/layout checks
npm run test:load       # complete 30-, 60-, and 90-client loopback rehearsals
npm run test:load -- 15x6 # one 90-client rehearsal (15 teams of six)
npm run test:load -- 20x6 --browser # 120 clients plus actual 320px/1280px ballot interaction (build first)
npx tsx scripts/stress-edge.ts 90 # independent reconnect and concurrent edit rehearsal
npm run check          # read-only local/network/configuration diagnostics
```

Install the Playwright browser before the first full test run (`npm test` also exercises real browser audio). CI installs browsers automatically. Test fixtures are synthetic aliases, never participant records. `npm test` and browser tests need permission to bind local test ports; no external services are required. Local test databases use temporary directories or `.data/` and never enter Git. Delete only your test data directories when resetting tests; do not delete an ongoing workshop database.

## Real phones on the same Wi-Fi

1. Build once with `npm run build`.
2. Run `npm run check` to find a candidate LAN address, for example `http://192.168.1.20:3000/`.
3. Copy `.env.example` to `.env` and set `PUBLIC_JOIN_URL` to the actual participant-visible address. Set `ALLOWED_ORIGINS` to that exact origin. Restart after configuration changes.
4. Start with **`npm run start:lan`**, an explicit choice to bind to all interfaces. This command does not change your firewall or router.
5. Open the LAN URL on a phone first. Then create the room through that URL, scan its QR code on another phone, join studios, test audio, and rehearse through closing.
6. Keep the Mac plugged in and awake. If you want a deliberate terminal wake lock, use `caffeinate -i npm run start:lan` and stop with Ctrl+C.

A localhost URL on a phone points to that phone. Classroom/guest Wi-Fi may isolate clients even when both devices have the same network name. Test the actual venue. If connections fail, use an explicitly approved HTTPS tunnel instead; do not assume opening a firewall port will resolve institutional isolation.

HTTP LAN is for a trusted rehearsal network. Use HTTPS for a real internet workshop or any untrusted network. Browser audio requires a tap on **Enable audio**; mobile browsers may suspend audio when backgrounded. One phone per studio can supply its audio while everyone else uses visual controls. During the listening party choose exactly one host/projector output and keep participant devices muted unless personal listening was explicitly enabled.

## Optional internet HTTPS access

`cloudflared` is optional, installed separately by you. It is already available on the initial development Mac, but this repository does not install or start it. A temporary rehearsal tunnel can be started explicitly in another terminal:

```bash
cloudflared tunnel --url http://127.0.0.1:3000
```

Set `PUBLIC_JOIN_URL` to the **actual HTTPS URL it prints** and `ALLOWED_ORIGINS` to its exact origin, then restart this app. The tunnel exposes only this app's port. It needs no inbound router port. Do not share your host key or private co-host link as the join link.

Temporary tunnel addresses change when restarted and have no uptime guarantee. Quick Tunnels have provider limits and are for rehearsal; a stable named Cloudflare Tunnel is preferable for an event. A named tunnel requires your account/domain configuration. No paid resource or domain purchase is part of the application build. Corporate networks may block tunnels or WebSockets; rehearse with actual devices and venue access. Stop the tunnel with **Ctrl+C in its terminal**, and stop the server separately. See [Cloudflare Quick Tunnel documentation](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

## GitHub Pages

The optional static URL is **https://jsonjj.github.io/who-owns-the-beat/** after the Pages workflow has successfully deployed. Consult the final delivery report or GitHub Actions for actual deployment status; a repository URL does not establish that deployment succeeded.

```bash
npm run build:pages
```

The workflow `.github/workflows/pages.yml` builds assets under `/who-owns-the-beat/`, uses hash navigation for direct links/reloads, and publishes only `dist/`. Choose **GitHub Actions** in repository Settings → Pages. No server data or credential is included in the build.

Pages alone offers **explicit solo practice**, with local starter music and all roles available to one person. This is not a live classroom room. It never silently replaces a disconnected live session. Download/open the frontend at least once before expecting a browser-loaded page to work without network; this version does not install a service worker or promise a cold offline visit.

For live multiplayer from Pages, open **Connect to a live backend**, enter your real HTTPS backend origin, and join/create there. The backend must allow exactly `https://jsonjj.github.io` in `ALLOWED_ORIGINS`. Set `PUBLIC_JOIN_URL=https://jsonjj.github.io/who-owns-the-beat/` if the QR should direct participants to Pages; each device must configure the same backend first. Prefer sending participants the self-hosted HTTPS frontend URL for the simplest single-origin experience. A secure frontend rejects insecure HTTP backends. The backend speaks this application's versioned Socket.IO protocol; an arbitrary other game server is not compatible.

## A simpler workspace

Larger, high-contrast action buttons and note pads, more readable labels and clear focus outlines help on smaller screens. Each screen prioritizes its current action; optional explanations and payout details stay available on demand. The contribution-history screen has a separate playback button for each checkpoint.

Each activity starts with one main task. The top progress strip shows the current chapter; **Studio options** opens listening, feedback and optional planning without interrupting your editor. In the note editor, tap the squares (or choose a starter), **Listen**, then **Finish my part**. Phone-sized beat pages avoid horizontal scrolling. **Change sound** and **Editing tools** keep optional controls separate. Instrument edits stay private on the device until a save succeeds; older saved local drafts can be reviewed, exported or deliberately restored. Combined-role creators get a checklist and finish all assigned instruments before readiness.

Remix starts with a simple two-half arrangement and templates. Extra mix settings and alternate versions have their own screens. A publisher chooses the cover, then credit, then reviews and listens to the release before locking it. Listening and voting are separate tasks; voters choose a first and second outside studio before confirming, and can review their saved ballot. Charts, ownership and contribution history are still separate live stages.

Host setup defaults are ready to use; team formation, roles, prizes and presets are under **Workshop options**. Host controls focus on the next step and specific outstanding work; roster, timer, audio output, exports and exceptions have separate destinations. Registered host, co-host and projector devices are selectable by name. Every live phase transition remains manual, including before and after the reveal.

Solo practice starts from the first creative activity, advances on successful saves, and skips live-only votes. **Practice menu** lets the player revisit unlocked stages or deliberately reset; revisiting earlier work rebuilds later local results rather than pretending they are still valid. A saved practice session can be resumed directly from the landing screen. Solo listening has play, pause, resume and stop; a reload keeps the music but resets playback. A solo redesign must be submitted before the results are shown. Solo practice never creates or modifies a live room.

During redesign, money, control and credit are separate question screens. Presets preview one distribution at a time, with an explicit apply or cancel choice; exact percentage controls rebalance the remaining buckets. Expand per-person payouts when needed, with hypothetical awards explicitly labeled. Teammates review the same shared version, send optional suggestions and approve that version. Majority approval and host-confirmed exceptions are unchanged. Final proposal, aggregate and before/after screens show only their current task; detailed tables remain available.

## Facilitating a session

See [facilitator guide](docs/facilitator.md), [architecture and game rules](docs/architecture.md), the preserved [complete specification](CODEX_BUILD_PROMPT.md), [initial implementation plan](docs/superpowers/plans/2026-12-10-who-owns-the-beat.md), [guided journey design](docs/superpowers/specs/2026-12-12-guided-journey-design.md), and [original audio provenance](docs/audio-provenance.md), and [verification record](docs/qa.md).

1. Create a room, set self-selected/auto/manual formation and random/preference/manual roles, timing and fictional prizes. Save a classroom preset if useful.
2. Share the actual QR/link/code. Form only studios of 4–6. **Make Teams Fair** previews a proposed reorganization; inspect, accept/cancel, or undo before lock. An impossible total such as seven cannot become competitive 4+3. Use spectators or recruit participants.
3. Review roles and briefing acknowledgments. Start Origin, Production, Remix and Release manually, with briefing between each. Pause freezes both editing and countdown. An expired timer shows overtime and leaves activity open until you close it. No readiness, timer, or submission automatically advances a stage.
4. Listen through the shuffled order with equal playback and one audio output. Open voting deliberately. Participants rank two outside studios; two-studio workshops use authorized judging or unranked, and one studio is unranked. Close voting manually; review incomplete ballots before confirming.
5. Reveal charts, then separately advance through ownership and factual contribution history. Avoid blaming the assigned publisher.
6. Open redesign for every studio, including nonwinners. The creative-member facilitator edits; everyone can suggest and approve. A shared revision needs a strict majority of the full studio (3/4, 3/5, 4/6), including disconnected members, or an explicit host-confirmed unresolved submission. Changes clear prior approvals. Missing proposals must be individually excluded with a reason, not silently treated as zero.
7. Show all proposals, then the equal-studio aggregate, then before/after person allocations. Finish with discussion and local export/delete/end controls.

The default eight creative minutes are 1:30 Origin / 3:30 Production / 2:00 Remix / 1:00 Release, excluding briefing. Presets of 4/6/10 minutes and extensions are available. Plan roughly 15–22 minutes for core activity but rehearse; real novice participants and discussion can take longer. There is no exact runtime guarantee.

## Sessions, recovery, privacy and exports

- SQLite is saved under `DATA_DIR` (default `.data/`) with WAL and transactions. Room state, stage, deadlines, accepted revisions, immutable releases, ballots, proposals and results survive server restarts. Tokens are hashed in the database. Keep the entire data directory private and make local backups only while the app is stopped, or use a SQLite-aware backup.
- Refresh uses saved device credentials and current server state. Multiple tabs using one participant identity do not create additional ballots. Separate devices need a new alias/join or an explicit primary-host recovery to preserve identity; keep recovery credentials private. A lost ordinary browser credential cannot be inferred from an alias and room code.
- A server restart preserves the deadline; it may show overtime. The host can pause, extend or continue. The server never auto-advances. Offline private drafts remain local and require a currently allowed phase/role/revision before sharing; a locked release is immutable.
- Closed sessions expire after `RETENTION_DAYS` (default 7); active workshops are not removed. Host can delete a room immediately. Deletion revokes sessions and closes connected tabs. Separately erase saved browser practice/drafts on devices or clear site data if required; disconnected devices and downloaded exports cannot be remotely erased.
- Host export downloads local JSON; WAV exports are rendered from the frozen musical data on the host. JSON defaults to aliases removed and no free-text feedback/rationale/audit. Studio names, titles, musical choices and contribution IDs remain; review content before sharing. Private retained drafts are included for local recovery, not public publication. Obtain consent before sharing any player music, aliases or results.
- Public projector payloads omit hidden credit/owner/payment fields until their stages; privacy is enforced by server-generated views. The repository and design brief are public, so a person deliberately reading the source can discover the game concept ahead of time.
- No app analytics, advertising, microphone capture or external asset uploads. Hosting providers such as GitHub/Cloudflare may independently process request metadata under their policies.

## Limits and rehearsal checklist

Browser tests establish functional behavior and rendered audio properties; they do not prove that a real phone speaker, Bluetooth output, iOS audio session or institutional network will work. Physical Mac+phone rehearsal remains required. Desktop Playwright WebKit, when tested, is not the same as physical iOS Safari.

Before class: scan QR on a second device; test Chrome and Safari/iOS if available; verify output selection and volume; complete a full mixed-size game and redesign; rehearse disconnect/reload and server restart; export a local WAV fallback; verify participant URL/room code; disable sleep deliberately; keep paper role cards and the discussion fallback ready. The app does not publicly publish music or results. Optional sampling, negotiations, marketing, live recording, and community-foundation rounds are outside the initial independent-studio mode.
