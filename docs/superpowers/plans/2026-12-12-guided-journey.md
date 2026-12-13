# Guided journey implementation plan

**Goal:** One task per screen throughout the existing fully functional workshop.

**Architecture:** Reuse authoritative game state and introduce a focused client navigation shell. Working editor children remain mounted behind native hidden sections; local drafts are scoped to room/participant/task and shared revisions. Narrow server additions support atomic task completion, help requests and authenticated audio-device presence.

**Tech stack:** Existing React/TypeScript, Socket.IO, Express, SQLite, Web Audio, Vitest and Playwright. No new dependencies.

## Constraints

- Manual host transitions and advisory timers; separate reveal boundaries.
- Teams 4–6, six canonical roles, publisher separate from creative roles.
- Existing ranking, normalized voting, fictional payouts and aggregation remain unchanged.
- Explicit shared saving, immutable original/checkpoints/releases and revision validation.
- No credentials in links, no participant exports without consent, no public tunnel.

## Implementation order

- [x] Add regression tests for finish sequencing, task navigation, drafts, ballot selections and allocation balancing. Run to observe meaningful failures.
- [x] Add `src/client/journey.tsx` for focused navigation, accessible focus/back behavior, local drafts, progress and completion. Add helpers to `experience.ts` and test them.
- [x] Reshape `editors.tsx`: phone beat pages, grid-first note editing, separate sound/tools, role checklist, private recovery, share-and-ready, remix templates/listening/fine-tuning/alternates.
- [x] Reshape `App.tsx` player workspace and compact header: separate work/listen/notes/completion/settings/help views, contextual status, retained editors, no duplicate success toasts.
- [x] Reshape `Home.tsx` and `Lobby.tsx`: invitation name-only entry, capability-aware Pages landing, resume practice, own studio focus, suggested studio, host formation/roster/invite views.
- [x] Reshape `stages.tsx`: release identity/credit/review, listening queue/transport, guided ballot/receipt, own results/checkpoints, audio-specific controls.
- [x] Reshape `redesign.tsx`: independent question screens, preset previews, balanced allocation and person totals, shared review/approval versions, suggestion differences, paged proposals/results.
- [x] Reshape host controls into focused attention, team/participant, audio, export and admin views; specific incomplete-work review. Register/select authenticated audio devices in `src/server/app.ts` and safe host-only views as required.
- [x] Shorten explicit solo practice and support safe revisits via its local adapter, with resume/fresh entry and complete ending.
- [x] Update meaningful browser tests for the new journey, including full mixed-size workshop and practice. Run lint, typecheck, unit/integration/audio, Playwright, load and both builds; fix failures and inspect screenshots.
- [ ] Update README and UX decisions/coverage, review diff and privacy, commit and push; verify remote head and deployment status.

Local gates completed: lint, typecheck, 60 tests in 9 suites, 7 Playwright scenarios, two 60-client simulations, normal and Pages builds, visual inspection. See docs/qa.md for evidence. The final remote deployment gate is recorded separately.

## Review gates

Each task must retain all original capabilities through focused destinations. A completion action must never mark unsaved work ready; an outdated shared proposal must never appear approved as new. Navigation must not create duplicate participants, overwrite private work, restart classroom playback or expose hidden rights/results. Revisit practice may not mutate a live session or fabricate votes. Final verification uses actual command outputs and browser screenshots.
