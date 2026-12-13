# Simpler game experience implementation plan

**Goal:** Show people what to do now with fewer competing controls and redundant clicks.
**Architecture:** Frontend-only progressive disclosure and role/phase-specific presentation. Native details preserve keyboard accessibility. Explicit local-practice shortcuts never change live backend transitions. Existing sound and server contracts remain authoritative.
**Stack:** Existing React/TypeScript/CSS, Vitest and Playwright; no new dependencies.

- [x] Add failing browser regressions for one-click practice start, task-first editing and secondary tools, and a host creation form with optional settings. Add pure tests for practice-only transition counts and contextual next-action labels.
- [x] Add src/client/experience.ts for phase labels and local-practice transition counts; integrate task instruction and concise practice controls into App.tsx. Keep live host pause/extend/recovery and manual boundaries.
- [x] Refocus editors.tsx on grid, sound, starter, undo, preview and appropriate enabled save. Place detailed settings and utilities in disclosures. Combine arrangement.save followed by remix.select only during live remix; stop if saving fails. Keep pre-remix candidates as planning.
- [x] Reorder App.tsx active workspace: current editor first; phase-relevant role panels; mix/feedback optional. Update Home.tsx setup disclosures and Lobby.tsx participant sharing/creation presentation.
- [x] Simplify redesign.tsx default preset/preview presentation and collapse nonfacilitator alternative editing while retaining all independent controls, consensus and review.
- [x] Update browser interactions for intentional disclosure/action changes. Run npm run lint, npm run typecheck, npm test, npm run build and npm run test:e2e. Inspect phone/desktop screenshots for focus, overflow and task hierarchy. Document actual verification.
- [ ] Review diff and clean output, commit/push changes, wait for GitHub verification/Pages and smoke published practice URL. Report changes and remaining physical-device rehearsal.
